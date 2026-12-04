/**
 * Host half: registers the local GigaAM recognizer (Sber GigaAM-v4, NeMo CTC ONNX via
 * sherpa-onnx) into ctx.speechToText. The model files are expected on disk; activation
 * performs no downloads and starts no processes. Recordings wake one managed worker
 * subprocess that serves serial transcriptions over an authenticated loopback port.
 */
import { randomBytes } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-speech-to-text-gigaam'
export const inject = ['speechToText', 'subprocess']

const workerPath = fileURLToPath(new URL('./gigaam-worker.js', import.meta.url))

/** Rejected before native inference; the loaded worker stays reusable. */
class GigaamInputError extends Error {}

const DEFAULTS = {
  providerId: 'gigaam-local',
  title: 'GigaAM-v2 (Sber, local)',
  // 'auto' is the composer's default language hint; GigaAM-v2 CTC ignores hints, so auto == ru.
  languages: ['auto', 'ru'],
  dataRoot: undefined,
  modelFile: 'model.int8.onnx',
  tokensFile: 'tokens.txt',
  vadFile: 'silero_vad.onnx',
  threads: 3,
  sampleRate: 16000,
  featureDim: 64,
  segmentSeconds: 30,
  vadThreshold: 0.5,
  minSpeechSeconds: 0.25,
  minSilenceSeconds: 0.5,
  vadOnsetPaddingSeconds: 0.3,
  maxAudioBytes: 4 * 1024 * 1024,
  prepareTimeoutMs: 180_000,
  inferenceTimeoutMs: 180_000,
  idleTimeoutMs: 1_800_000,
  graceMs: 1000,
  maxLogBytes: 65_536,
  maxResponseBytes: 128 * 1024,
  punctuation: true,
  correctionsFile: 'corrections.txt',
  correctorFile: 'corrector/Qwen3-1.7B-Q8_0.gguf',
  correctorEnabled: true,
  correctorThreads: 0,
  correctorContextSize: 4096,
  correctorTimeoutMs: 120_000,
  correctorIdleMs: 600_000,
}

const COMMA_BEFORE = ['но ', 'а ', 'что ', 'чтобы ', 'потому что ', 'который ', 'которая ', 'которые ', 'если ', 'когда ',
  'и ', 'или ', 'чтобы ', 'пока ', 'хотя ', 'поэтому ', 'потом ', 'потомучто ']

/**
 * Domain vocabulary the acoustic model mis-hears because it is not native
 * Russian: "хат-кей" for hotkey, "деп-сик" for DeepSeek, and so on.
 */
const WORD_FIXES = [
  [/\bхат[\s-]?кей(с|сов|сами|ы)?\b/gi, (match) => match.replace(/^хат/i, 'хот')],
  [/\bхот[\s-]?кей(с|сов|ами)?\b/gi, (match) => match.replace(/[\s-]/g, '')],
  [/\bдеп[\s-]?сик\b/gi, 'DeepSeek'],
  [/\bдип[\s-]?сик\b/gi, 'DeepSeek'],
  [/\bдипсик\b/gi, 'DeepSeek'],
  [/\bгига\s?чат\b/gi, 'GigaChat'],
  [/\bгига\s?ам\b/gi, 'GigaAM'],
  [/\bгигам\b/gi, 'GigaAM'],
  [/\bгига\s?эм\b/gi, 'GigaAM'],
  [/\bгига\s?им\b/gi, 'GigaAM'],
  [/\bгига\s?м\b/gi, 'GigaAM'],
  [/\bкига\s?(?:ам|эм|им|амм)?\b/gi, 'GigaAM'],
  [/\bфлаттер\b/gi, 'Flutter'],
  [/\bгитхаб\b/gi, 'GitHub'],
  [/\bдокер\b/gi, 'Docker'],
  [/\bшерпа[\s-]?оннкс\b/gi, 'sherpa-onnx'],
]

let fileFixes = []

/**
 * Repair known vocabulary confusions in one recognized segment.
 * @param text - raw recognizer output.
 */
function fixWords(text) {
  let out = String(text || '')
  for (const [pattern, replacement] of [...WORD_FIXES, ...fileFixes]) out = out.replace(pattern, replacement)
  return out
}

/** Escape one literal word for embedding into a corrections-file pattern. */
function escapeRegExp(word) {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

let correctionsStamp = -1

/**
 * Read the user-editable corrections file from the model directory: one
 * `wrong = right` pair per line, `#` comments. Reread only when the file
 * changes on disk, so edits apply without a restart.
 */
function loadCorrections(dataRoot, file) {
  let stamp = -1
  try { stamp = statSync(join(dataRoot, file)).mtimeMs } catch { stamp = -1 }
  if (stamp === correctionsStamp) return
  correctionsStamp = stamp
  fileFixes = []
  if (stamp < 0) return
  try {
    const lines = readFileSync(join(dataRoot, file), 'utf8').split(/\r?\n/)
    for (const raw of lines) {
      const line = raw.trim()
      if (line === '' || line.startsWith('#')) continue
      const at = line.indexOf('=')
      if (at < 1) continue
      const wrong = line.slice(0, at).trim()
      const right = line.slice(at + 1).trim()
      if (wrong === '' || right === '') continue
      fileFixes.push([new RegExp('(^|[^\\p{L}])' + escapeRegExp(wrong) + '(?=[^\\p{L}]|$)', 'giu'), (match, lead) => lead + right])
    }
  } catch { fileFixes = [] }
}

/**
 * Give one sentence its shape: a leading capital, commas before frequent
 * conjunctions, and a closing period. The v2 CTC model emits bare lowercase
 * text without punctuation, so this runs on the Host for every consumer.
 * @param text - one VAD segment from the recognizer.
 * @param enabled - deployment switch; false returns the text unchanged.
 */
function punctuateSentence(text, enabled) {
  const clean = fixWords(String(text || '')).replace(/\s+/g, ' ').trim()
  if (!enabled || clean === '') return clean
  let out = clean.charAt(0).toUpperCase() + clean.slice(1)
  for (const word of COMMA_BEFORE) {
    out = out.replace(new RegExp('(?<=[а-яёa-z0-9]) ' + word.trim() + ' ', 'gi'), (match) => ', ' + match.slice(1))
  }
  return /[.!?…]$/.test(out) ? out : out + '.'
}

/**
 * Build the final transcript from VAD segments. Each segment ends at a pause,
 * which is the strongest sentence boundary the recognizer offers.
 * @param segments - per-pause recognizer output.
 * @param enabled - deployment switch for sentence punctuation.
 */
function punctuate(segments, enabled) {
  const parts = segments.map((segment) => punctuateSentence(segment, enabled)).filter(Boolean)
  return parts.join(' ')
}

/** Wait for a cancellable promise without losing ownership of its settlement. */
function waitFor(pending, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => { reject(signal.reason instanceof Error ? signal.reason : new Error('GigaAM operation cancelled')) }
    signal.addEventListener('abort', abort, { once: true })
    void pending.then(resolve, reject).finally(() => { signal.removeEventListener('abort', abort) })
  })
}

/** Owns one managed worker subprocess across recordings with idle reclamation. */
class GigaamWorker {
  constructor(ctx, config) {
    this.ctx = ctx
    this.config = config
    this.worker = undefined
    this.tail = Promise.resolve()
    this.pending = 0
    this.lifetime = new AbortController()
    this.idle = undefined
    this.listeners = new Set()
    this.state = { phase: 'unprepared', steps: [ { kind: 'check', status: 'pending' }, { kind: 'load', status: 'pending' } ] }
  }

  snapshot() { return this.state }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  publish(state) {
    const previous = this.state
    this.state = { ...previous, ...state }
    for (const listener of [...this.listeners]) {
      try { listener() } catch (error) { this.ctx.logger?.warn?.('GigaAM preparation listener failed', error) }
    }
  }

  filePath(file) { return isAbsolute(file) ? file : join(this.config.dataRoot, file) }

  /** @returns the first missing model file path, or undefined when everything is present. */
  checkFiles() {
    for (const file of [this.config.modelFile, this.config.tokensFile, this.config.vadFile]) {
      const path = this.filePath(file)
      try { if (!statSync(path).isFile()) return path } catch { return path }
    }
    return undefined
  }

  /** Inspect the model directory on activation; complete files enter standby without a worker. */
  inspect() {
    const missing = this.checkFiles()
    if (missing === undefined) this.publish({ phase: 'standby' })
    else this.publish({ phase: 'unprepared', message: `Файл модели не найден: ${missing}` })
  }

  /**
   * Load the model before the first recording so the first phrase is not
   * delayed by a cold start. Silent when the model files are absent.
   */
  warm() {
    if (this.checkFiles() !== undefined) return
    if (this.worker !== undefined) return
    void this.enqueue(async (signal) => {
      await this.start(signal)
      this.publish({ phase: 'ready' })
    }).catch((error) => this.ctx.logger?.warn?.('GigaAM warm-up failed', error))
  }

  /** Host-owned preparation: verify files, then wake the worker so recognition becomes ready. */
  async prepare() {
    const missing = this.checkFiles()
    if (missing !== undefined) {
      const message = `Файл модели не найден: ${missing}`
      this.publish({ phase: 'failed', message })
      throw new Error(message)
    }
    await this.enqueue(async (signal) => {
      const bounded = AbortSignal.any([signal, AbortSignal.timeout(this.config.prepareTimeoutMs)])
      this.publish({ phase: 'loading', step: 'load', startedAt: Date.now() })
      await this.start(bounded)
      this.publish({ phase: 'ready' })
    })
  }

  /** No long-running downloads exist yet; required by the preparation contract. */
  async cancel() {}

  async transcribe(input, signal) {
    if (this.checkFiles() !== undefined) {
      throw new Error('Файлы GigaAM отсутствуют: model.int8.onnx, tokens.txt и silero_vad.onnx в каталоге модели')
    }
    // Files may have landed after activation left the provider unprepared; a complete
    // model directory makes recognition immediately available, so refresh the state.
    if (this.state.phase === 'unprepared' || this.state.phase === 'failed') {
      this.publish({ phase: 'standby' })
    }
    return await this.enqueue(async (combined) => await this.execute(input, combined), signal)
  }

  async enqueue(run, signal) {
    const combined = AbortSignal.any([signal, this.lifetime.signal])
    combined.throwIfAborted()
    if (this.pending >= 8) throw new Error('Очередь GigaAM-распознавания переполнена')
    clearTimeout(this.idle)
    this.pending += 1
    const job = this.tail.then(async () => {
      combined.throwIfAborted()
      return await run(combined)
    })
    this.tail = job.then(() => undefined, () => undefined).finally(() => {
      this.pending -= 1
      if (this.pending === 0 && !this.lifetime.signal.aborted && this.config.idleTimeoutMs > 0) {
        this.idle = setTimeout(() => {
          this.tail = this.tail.then(async () => { await this.stop() })
          void this.tail.catch((error) => this.ctx.logger?.warn?.('GigaAM idle cleanup failed', error))
        }, this.config.idleTimeoutMs)
      }
    })
    return await job
  }

  /**
   * Locate the sherpa-onnx Node binding for the worker: first the plugin's own npm
   * dependency, then the copy shipped inside the DeepSeek Harness installation.
   */
  resolveSherpaModule() {
    try {
      return dirname(createRequire(import.meta.url).resolve('sherpa-onnx-node/package.json'))
    } catch { /* fall through to the installation copy */ }
    const fallback = join(dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', 'sherpa-onnx-node')
    try { if (statSync(join(fallback, 'package.json')).isFile()) return fallback } catch { /* not found */ }
    throw new Error('Не найден модуль sherpa-onnx-node: проверьте зависимости плагина и установку DSH')
  }

  async start(signal) {
    if (this.worker?.closed) await this.stop()
    if (this.worker) return this.worker
    const token = randomBytes(32).toString('hex')
    const payload = {
      sherpaModule: this.resolveSherpaModule(),
      model: this.filePath(this.config.modelFile),
      tokens: this.filePath(this.config.tokensFile),
      vad: this.filePath(this.config.vadFile),
      sampleRate: this.config.sampleRate,
      featureDim: this.config.featureDim,
      threads: this.config.threads,
      segmentSeconds: this.config.segmentSeconds,
      vadThreshold: this.config.vadThreshold,
      minSpeechSeconds: this.config.minSpeechSeconds,
      minSilenceSeconds: this.config.minSilenceSeconds,
      vadOnsetPaddingSeconds: this.config.vadOnsetPaddingSeconds,
      maxAudioBytes: this.config.maxAudioBytes,
      corrector: this.config.correctorEnabled ? {
        model: this.filePath(this.config.correctorFile),
        fallbackDir: join(this.config.dataRoot, 'corrector'),
        threads: this.config.correctorThreads,
        contextSize: this.config.correctorContextSize,
        timeoutMs: this.config.correctorTimeoutMs,
        idleMs: this.config.correctorIdleMs,
      } : undefined,
    }
    const handle = this.ctx.subprocess.spawn({
      argv: [process.execPath, workerPath, JSON.stringify(payload)],
      cwd: this.config.dataRoot, graceMs: this.config.graceMs,
      env: { DSH_SPEECH_TOKEN: token, ELECTRON_RUN_AS_NODE: '1' },
      stdio: { stdin: 'ignore', stdout: 'pipe', stderr: { maxBytes: this.config.maxLogBytes } },
    })
    try {
      const port = await this.readReady(handle, this.config.maxLogBytes, signal)
      const worker = { handle, url: `http://127.0.0.1:${port}`, token, closed: false }
      this.worker = worker
      this.publish({ phase: 'ready' })
      const exited = () => {
        if (!worker.closed) { worker.closed = true; this.publish({ phase: 'standby' }) }
      }
      void handle.done.then(exited, exited)
      return worker
    } catch (error) {
      handle.terminate()
      await handle.waitForExit()
      throw error
    }
  }

  /** Read one bounded readiness frame `{"port":N}`; early exit rejects with the collected stderr. */
  readReady(handle, limit, signal) {
    signal.throwIfAborted()
    const stdout = handle.stdout
    if (!stdout) throw new Error('GigaAM worker stdout is unavailable')
    const pending = Promise.withResolvers()
    let text = ''
    const data = (chunk) => {
      text += chunk.toString('utf8')
      if (Buffer.byteLength(text) > limit) {
        pending.reject(new Error('GigaAM worker readiness exceeded its byte limit'))
        return
      }
      const end = text.indexOf('\n')
      if (end < 0) return
      try {
        const value = JSON.parse(text.slice(0, end))
        if (!value || !Number.isInteger(value.port) || value.port < 1 || value.port > 65535 || Object.keys(value).length !== 1) {
          throw new Error('unexpected readiness payload')
        }
        pending.resolve(value.port)
      } catch (error) { pending.reject(new Error('Invalid GigaAM worker readiness', { cause: error })) }
    }
    stdout.on('data', data)
    stdout.on('error', pending.reject)
    void handle.done.then(() => {
      const stderrText = handle.collected?.stderr?.readFrom(0)?.text ?? ''
      pending.reject(new Error(`GigaAM worker exited before readiness: ${stderrText}`))
    }, pending.reject)
    return waitFor(pending.promise, signal).finally(() => {
      stdout.off('data', data)
      stdout.off('error', pending.reject)
      stdout.resume()
    })
  }

  async execute(input, signal) {
    loadCorrections(this.config.dataRoot, this.config.correctionsFile)
    const phase = this.state.phase
    if (phase !== 'ready' && phase !== 'standby') throw new Error('Подготовьте локальный GigaAM-провайдер перед записью')
    try {
      const bounded = AbortSignal.any([signal, AbortSignal.timeout(this.config.inferenceTimeoutMs)])
      const worker = await this.start(bounded)
      const response = await fetch(`${worker.url}/transcribe?language=${encodeURIComponent(input.language ?? 'ru')}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${worker.token}`, 'content-type': 'audio/wav' },
        body: Buffer.from(input.audio), signal: bounded,
      })
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.length > this.config.maxResponseBytes) throw new Error('GigaAM transcript exceeded its byte limit')
      const value = JSON.parse(new TextDecoder().decode(bytes))
      if (!response.ok) throw new Error(String(value?.error ?? `GigaAM worker failed: ${response.status}`))
      bounded.throwIfAborted()
      return {
        text: Array.isArray(value.segments)
          ? punctuate(value.segments.map(String), this.config.punctuation)
          : punctuateSentence(String(value.text ?? ''), this.config.punctuation),
        audioSeconds: Number(value.audioSeconds ?? 0),
        inferenceSeconds: Number(value.inferenceSeconds ?? 0),
      }
    } catch (error) {
      if (error instanceof GigaamInputError) throw error
      await this.stop()
      this.publish({ phase: 'standby' })
      throw error
    }
  }

  /** Vocabulary handed to the corrector model as authoritative names. */
  correctorGlossary() {
    const names = []
    for (const [, replacement] of [...WORD_FIXES, ...fileFixes]) {
      if (typeof replacement !== 'string' || replacement === '') continue
      if (!names.includes(replacement)) names.push(replacement)
    }
    return names
  }

  /** Polish one transcript fragment with the local corrector model. */
  async correct(input, signal) {
    if (!this.config.correctorEnabled) throw new Error('Правка текста отключена')
    return await this.enqueue(async (combined) => await this.executeCorrect(input, combined), signal)
  }

  async executeCorrect(input, signal) {
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(this.config.correctorTimeoutMs)])
    const worker = await this.start(bounded)
    const response = await fetch(`${worker.url}/correct`, {
      method: 'POST',
      headers: { authorization: `Bearer ${worker.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text: String(input?.text ?? ''), glossary: this.correctorGlossary() }),
      signal: bounded,
    })
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length > this.config.maxResponseBytes) throw new Error('Corrector response exceeded its byte limit')
    const value = JSON.parse(new TextDecoder().decode(bytes))
    if (!response.ok) throw new Error(String(value?.error ?? `GigaAM worker failed: ${response.status}`))
    bounded.throwIfAborted()
    return { text: String(value.text ?? ''), inferenceSeconds: Number(value.inferenceSeconds ?? 0) }
  }

  async stop() {
    const worker = this.worker
    if (!worker) return
    worker.closed = true
    worker.handle.terminate()
    await worker.handle.waitForExit()
    this.worker = undefined
    this.publish({ phase: 'standby' })
  }

  /** Close admission, settle queued jobs, and terminate the managed worker. */
  async dispose() {
    this.listeners.clear()
    this.lifetime.abort(new Error('GigaAM provider disposed'))
    clearTimeout(this.idle)
    try { await this.tail } finally { await this.stop() }
  }
}

/**
 * Register the local recognizer; activation only inspects the model directory.
 * @param ctx - Host registry and subprocess owner.
 * @param config - validated deployment configuration from the bundle patch.
 */
export function apply(ctx, config) {
  const c = { ...DEFAULTS, ...(config ?? {}) }
  if (!c.dataRoot) throw new Error('GigaAM dataRoot is required')
  if (!Array.isArray(c.languages) || c.languages.length === 0) throw new Error('GigaAM languages must be a nonempty array')
  for (const path of [c.dataRoot]) {
    if (!isAbsolute(path)) throw new Error(`GigaAM paths must be absolute: ${path}`)
  }
  const worker = new GigaamWorker(ctx, c)
  loadCorrections(c.dataRoot, c.correctionsFile)
  ctx.effect(() => {
    const unregister = ctx.speechToText.register({
      info: {
        id: c.providerId,
        name: c.title,
        location: 'host-local',
        languages: c.languages,
        downloadSources: [],
        setupEstimate: {
          recommendedDiskBytes: 400_000_000,
          expectedMemoryBytes: 800_000_000,
          minimumMinutes: 0,
          maximumMinutes: 1,
        },
      },
      preparation: worker,
      transcribe: async (input, signal) => await worker.transcribe(input, signal),
    })
    worker.inspect()
    // Warm the model after startup has settled: loading 242 MB during boot
    // competes with the UI for CPU and makes the window feel frozen.
    setTimeout(() => { worker.warm() }, 8000)
    return async () => {
      const removing = unregister()
      await worker.dispose()
      await removing
    }
  })

  // Own local endpoint for the plugin's browser half. The composer row posts one
  // WAV phrase here; the same managed worker transcribes it. The route is local
  // only: it demands the plugin's own header, so a cross-site page cannot drive
  // the microphone model, and it is absent from compositions without a web server.
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/gigaam/transcribe',
      handler: async (request, response) => {
        const reply = (status, value) => {
          response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          response.end(JSON.stringify(value))
        }
        if (request.method !== 'POST') { request.resume(); reply(405, { error: 'Method not allowed' }); return }
        if (request.headers['x-gigaam-client'] !== '1') { request.resume(); reply(403, { error: 'Forbidden' }); return }
        const length = Number(request.headers['content-length'])
        if (!Number.isSafeInteger(length) || length < 46 || length > c.maxAudioBytes) {
          request.resume(); reply(413, { error: 'Недопустимый размер аудио' }); return
        }
        try {
          const chunks = []
          for await (const chunk of request) chunks.push(chunk)
          const audio = Buffer.concat(chunks)
          const language = new URL(request.url ?? '/', 'http://localhost').searchParams.get('language') ?? 'ru'
          const signal = AbortSignal.timeout(c.inferenceTimeoutMs)
          reply(200, await worker.transcribe({ audio, language }, signal))
        } catch (error) {
          reply(500, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    }), 'gigaam-local: transcription route')
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/gigaam/correct',
      handler: async (request, response) => {
        const reply = (status, value) => {
          response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          response.end(JSON.stringify(value))
        }
        if (request.method !== 'POST') { request.resume(); reply(405, { error: 'Method not allowed' }); return }
        if (request.headers['x-gigaam-client'] !== '1') { request.resume(); reply(403, { error: 'Forbidden' }); return }
        const length = Number(request.headers['content-length'])
        if (!Number.isSafeInteger(length) || length < 2 || length > 512 * 1024) {
          request.resume(); reply(413, { error: 'Недопустимый размер запроса' }); return
        }
        try {
          const chunks = []
          for await (const chunk of request) chunks.push(chunk)
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          const signal = AbortSignal.timeout(c.correctorTimeoutMs)
          reply(200, await worker.correct({ text: typeof parsed?.text === 'string' ? parsed.text : '' }, signal))
        } catch (error) {
          reply(500, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    }), 'gigaam-local: correction route')
  })
}
