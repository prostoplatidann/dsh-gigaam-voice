/**
 * Private child process entry: load the native NeMo CTC recognizer (Sber GigaAM) via
 * sherpa-onnx, listen on loopback, then print `{"port":N}` and a newline as the only stdout
 * output. The Host passes the model paths and inference settings as JSON in `argv[2]` and
 * the bearer secret in `DSH_SPEECH_TOKEN`, which is removed from the environment once read.
 * A failure before readiness writes only its message to stderr and exits with code 1.
 */
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'

const payload = JSON.parse(process.argv[2])
const token = process.env.DSH_SPEECH_TOKEN ?? ''
delete process.env.DSH_SPEECH_TOKEN

class InputError extends Error {}

const maxAudioBytes = Number(payload.maxAudioBytes ?? 4 * 1024 * 1024)
const sampleRate = Number(payload.sampleRate ?? 16000)
const featureDim = Number(payload.featureDim ?? 64)
const threads = Number(payload.threads ?? 3)
const segmentSeconds = Number(payload.segmentSeconds ?? 30)
const vadThreshold = Number(payload.vadThreshold ?? 0.5)
const minSpeechSeconds = Number(payload.minSpeechSeconds ?? 0.25)
const minSilenceSeconds = Number(payload.minSilenceSeconds ?? 0.5)
const vadOnsetPaddingSeconds = Number(payload.vadOnsetPaddingSeconds ?? 0.3)

/** GigaAM ships Russian and English; the CTC head itself needs no language hint. */
const acceptedLanguages = new Set(['ru', 'en', 'auto', ''])

const sherpa = createRequire(import.meta.url)(payload.sherpaModule ?? 'sherpa-onnx-node')

const nativeConfig = {
  featConfig: { sampleRate, featureDim },
  modelConfig: {
    nemoCtc: { model: payload.model },
    tokens: payload.tokens,
    numThreads: threads,
    provider: 'cpu',
    debug: 0,
  },
}
const recognizer = new sherpa.OfflineRecognizer(nativeConfig)
const detector = new sherpa.Vad({
  sileroVad: {
    model: payload.vad,
    threshold: vadThreshold,
    minSilenceDuration: minSilenceSeconds,
    minSpeechDuration: minSpeechSeconds,
    maxSpeechDuration: segmentSeconds,
    windowSize: 512,
  },
  sampleRate: 16000, numThreads: 1, provider: 'cpu', debug: 0,
}, segmentSeconds + minSilenceSeconds + 1)

/**
 * Validate one canonical WAV request and transcribe it with VAD segmentation.
 * @param {Uint8Array} audio - untrusted 16 kHz mono PCM16 WAV bytes.
 * @param {string} language - requested hint; CTC decoding ignores it.
 */
function transcribe(audio, language) {
  if (!acceptedLanguages.has(String(language ?? ''))) throw new InputError('GigaAM поддерживает только русский и английский')
  if (audio.byteLength < 46 || audio.byteLength > maxAudioBytes) throw new InputError('Недопустимый размер аудио')
  if (audio.byteLength % 2 !== 0 || audio.byteLength <= 44) throw new InputError('Повреждённый WAV')
  if (audio[0] !== 0x52 || audio[1] !== 0x49 || audio[2] !== 0x46 || audio[3] !== 0x46) throw new InputError('Ожидается WAV (RIFF)')
  const pcm = new DataView(audio.buffer, audio.byteOffset + 44, audio.byteLength - 44)
  const samples = Float32Array.from({ length: pcm.byteLength / 2 }, (_, i) => pcm.getInt16(i * 2, true) / 32768)
  detector.reset()
  const started = performance.now()
  const texts = []
  // Silero cannot back-date the first segment of a cold detector, so it reports a start index
  // several frames after speech actually began; restore that dropped onset from the recording.
  const onsetPadding = Math.round(vadOnsetPaddingSeconds * 16000)
  let isFirstSegment = true
  const drain = () => {
    while (!detector.isEmpty()) {
      // Electron's V8 memory cage requires copied native buffers, including VAD output.
      const segment = detector.front(false)
      let speech = segment.samples
      if (isFirstSegment) {
        isFirstSegment = false
        const from = Math.max(0, segment.start - onsetPadding)
        if (from < segment.start) {
          const restored = new Float32Array(segment.start - from + speech.length)
          restored.set(samples.subarray(from, segment.start))
          restored.set(speech, segment.start - from)
          speech = restored
        }
      }
      const stream = recognizer.createStream()
      stream.acceptWaveform({ sampleRate: 16000, samples: speech })
      recognizer.decode(stream)
      texts.push(recognizer.getResult(stream).text.trim())
      detector.pop()
    }
  }
  for (let offset = 0; offset < samples.length; offset += 512) {
    detector.acceptWaveform(samples.subarray(offset, offset + 512))
    drain()
  }
  detector.flush()
  drain()
  const segments = texts.map((text) => text.trim()).filter(Boolean)
  return {
    text: segments.join(' ').trim(),
    // VAD boundaries are natural pauses, so each segment is one sentence.
    segments,
    audioSeconds: samples.length / 16000,
    inferenceSeconds: (performance.now() - started) / 1000,
  }
}

const expected = Buffer.from(`Bearer ${token}`)
const server = createServer((request, response) => {
  const reply = (status, value) => {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  }
  const authorization = Buffer.from(request.headers.authorization ?? '')
  if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
    request.resume()
    reply(401, { error: 'Unauthorized' })
    return
  }
  const url = new URL(request.url, 'http://localhost')
  if (request.method !== 'POST' || url.pathname !== '/transcribe') {
    request.resume()
    reply(404, { error: 'Unknown endpoint' })
    return
  }
  const length = Number(request.headers['content-length'])
  if (!Number.isSafeInteger(length) || length < 46 || length > maxAudioBytes) {
    request.resume()
    reply(413, { error: 'Invalid speech audio size', code: 'invalid-input' })
    return
  }
  void (async () => {
    try {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      reply(200, transcribe(Buffer.concat(chunks), url.searchParams.get('language') ?? 'ru'))
    } catch (error) {
      reply(error instanceof InputError ? 400 : 500, {
        error: error instanceof Error ? error.message : String(error),
        ...(error instanceof InputError ? { code: 'invalid-input' } : {}),
      })
    }
  })()
})

try {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  process.stdout.write(`${JSON.stringify({ port: server.address().port })}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`, () => { process.exit(1) })
}
