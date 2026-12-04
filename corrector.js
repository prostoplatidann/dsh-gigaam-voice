/**
 * Local readability corrector for dictation transcripts: a small GGUF chat
 * model (Qwen3-1.7B by default) loaded through node-llama-cpp. The model file
 * lives next to the GigaAM model under the DSH home; recognition data never
 * leaves the machine. One lazy session is kept and disposed after an idle
 * timeout, so RAM returns when the corrector goes unused.
 */
import { createRequire } from 'node:module'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const THINK_OPEN = 'ilight'
const THINK_CLOSE = 'iput'

let session = undefined
let loadPromise = undefined
let unloadTimer = undefined

/** Locate the node-llama-cpp module: the plugin's own tree first, then the model directory. */
async function loadLlamaModule(fallbackDir) {
  const candidates = [createRequire(import.meta.url)]
  if (fallbackDir) candidates.push(createRequire(join(fallbackDir, 'package.json')))
  for (const req of candidates) {
    try {
      const entry = req.resolve('node-llama-cpp')
      return await import(pathToFileURL(entry).href)
    } catch { /* try the next candidate location */ }
  }
  throw new Error('Не найден модуль node-llama-cpp: установите его в каталоге плагина или каталоге модели')
}

async function ensureSession({ modelPath, fallbackDir, threads, contextSize, log }) {
  if (session) return session
  if (!loadPromise) {
    loadPromise = (async () => {
      const mod = await loadLlamaModule(fallbackDir)
      const llama = await mod.getLlama({ build: 'never' })
      const model = await llama.loadModel({ modelPath })
      let context
      try { context = await model.createContext(threads > 0 ? { threads } : {}) }
      catch { context = await model.createContext() }
      session = {
        mod, llama, model, context,
        chat: new mod.LlamaChatSession({ contextSequence: context.getSequence() }),
      }
      return session
    })().catch((error) => {
      loadPromise = undefined
      throw error
    })
  }
  try {
    return await loadPromise
  } catch (error) {
    log?.('Не удалось загрузить модель правщика', error)
    throw error
  }
}

/** Drop the session and free the model RAM. */
export async function dropSession() {
  clearTimeout(unloadTimer)
  unloadTimer = undefined
  const current = session
  session = undefined
  loadPromise = undefined
  if (!current) return
  try { current.chat?.dispose?.() } catch { /* already disposed */ }
  try { await current.context?.dispose() } catch { /* already disposed */ }
  try { await current.model?.dispose() } catch { /* already disposed */ }
}

function scheduleUnload(idleMs) {
  clearTimeout(unloadTimer)
  if (idleMs <= 0) return
  unloadTimer = setTimeout(() => { void dropSession() }, idleMs)
  unloadTimer.unref?.()
}

/** Qwen3 hybrid models may emit a thinking block even when asked not to. */
function stripThinking(text) {
  let out = String(text ?? '')
  const close = out.indexOf(THINK_CLOSE)
  if (close >= 0) return out.slice(close + THINK_CLOSE.length)
  const open = out.indexOf(THINK_OPEN)
  if (open >= 0) return out.slice(open + THINK_OPEN.length)
  return out
}

/** Pull the corrected text out of a possibly chatty model answer. */
function extractAnswer(answer) {
  let out = stripThinking(answer)
  // Models like to explain around the answer; the longest «...» quoted block
  // is the corrected text they were asked for.
  const quoted = [...out.matchAll(/«([^»]{10,})»/g)].map((match) => match[1].trim())
  if (quoted.length > 0) out = quoted.reduce((best, current) => (current.length > best.length ? current : best), '')
  out = out.replace(/^(?:исправленная\s+)?(?:исправленный\s+)?(?:расшифровка|текст|вариант|ответ|итог)\s*:\s*/i, '')
  out = out.replace(/^«\s*/, '').replace(/\s*»$/, '')
  out = out.replace(/\*\*/g, '').replace(/#+\s*/g, '').replace(/\s+/g, ' ').trim()
  return out
}

/**
 * Rewrite one transcript fragment for readability without changing its meaning.
 * @param input - { text, glossary?, modelPath, fallbackDir?, threads?, contextSize?,
 *                  timeoutMs?, idleMs?, log? }
 * @returns { text, inferenceSeconds } — the corrected text, or the input when
 *          the model output fails the sanity bounds.
 */
export async function polish(input) {
  const {
    text, glossary = [], modelPath, fallbackDir, threads = 0, contextSize = 4096,
    timeoutMs = 120_000, idleMs = 600_000, log, debug = false,
  } = input ?? {}
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (raw === '') return { text: '', inferenceSeconds: 0 }
  if (statSync(modelPath).size < 1024 * 1024) throw new Error('Файл модели правщика отсутствует или слишком мал')
  const started = performance.now()
  const state = await ensureSession({ modelPath, fallbackDir, threads, contextSize, log })
  const names = glossary.filter((name) => typeof name === 'string' && name.trim() !== '').slice(0, 40)
  const prompt = [
    'Ты исправляешь расшифровки голосовой диктовки на русском языке. В сырой расшифровке бывают ошибки распознавания: разрезанные и слипшиеся слова, пропущенные буквы, отсутствие пунктуации, строчные имена.',
    names.length > 0 ? 'Названия и термины пиши точно так: ' + names.join(', ') + '.' : '',
    'Правила: не перефразируй и не сокращай, сохраняй все слова и смысл; обрывок слова от края фразы приклей к слову или убери, если это дубль; расставь точки и запятые.',
    'Заглавными пиши только первое слово предложения и имена из списка терминов; обычные слова — строчными.',
    '',
    'Пример 1.',
    'Сырая расшифровка: «превет как дела что нового слышал деп сик выкатил обновление»',
    'Исправленная расшифровка: «Привет, как дела? Что нового? Слышал, DeepSeek выкатил обновление?»',
    '',
    'Пример 2.',
    'Сырая расшифровка: «проверь плагин гига м на гитхаб и скажи что там с флаттер»',
    'Исправленная расшифровка: «Проверь плагин GigaAM на GitHub и скажи, что там с Flutter.»',
    '',
    'Теперь исправь.',
    'Сырая расшифровка: «' + raw + '»',
    'Исправленная расшифровка:',
    '/no_think',
  ].filter(Boolean).join('\n')
  const maxTokens = Math.min(3072, Math.max(256, Math.ceil(raw.length / 2) + 256))
  let answer
  try {
    answer = await state.chat.prompt(prompt, { temperature: 0, maxTokens, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    await dropSession()
    throw error
  }
  scheduleUnload(idleMs)
  const cleaned = extractAnswer(answer)
  const sane = cleaned !== '' && cleaned.length >= raw.length * 0.55 && cleaned.length <= raw.length * 2 + 64
  return { text: sane ? cleaned : raw, inferenceSeconds: (performance.now() - started) / 1000, ...(debug ? { rawAnswer: String(answer ?? '') } : {}) }
}
