/** Standalone GigaAM worker test: spawn the worker, POST a Russian WAV, print the transcript. */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const pluginDir = 'C:/Users/danil/Documents/deepseek-harness/default-workspace/plugins/dsh-speech-to-text-gigaam'
const modelDir = 'C:/Users/danil/.dsh/speech-to-text/gigaam'
const sherpaModule = 'C:/Users/danil/AppData/Local/Programs/DeepSeek Harness/resources/app.asar/dsh/node_modules/sherpa-onnx-node'
const payload = {
  sherpaModule,
  model: modelDir + '/sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19/model.int8.onnx',
  tokens: modelDir + '/sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19/tokens.txt',
  vad: modelDir + '/silero_vad.onnx',
  sampleRate: 16000, featureDim: 80, threads: 3,
  segmentSeconds: 30, vadThreshold: 0.5, minSpeechSeconds: 0.25, minSilenceSeconds: 0.5,
  vadOnsetPaddingSeconds: 0.3, maxAudioBytes: 4 * 1024 * 1024,
}
const token = randomBytes(32).toString('hex')
const child = spawn(process.execPath, [pluginDir + '/gigaam-worker.js', JSON.stringify(payload)], {
  env: { ...process.env, DSH_SPEECH_TOKEN: token, ELECTRON_RUN_AS_NODE: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let ready = ''
child.stdout.on('data', (c) => { ready += c.toString('utf8') })
child.stderr.on('data', (c) => process.stderr.write('[worker] ' + c.toString('utf8')))
const port = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('worker readiness timeout; stdout: ' + ready)), 120_000)
  const poll = setInterval(() => {
    const end = ready.indexOf('\n')
    if (end >= 0) { clearInterval(poll); clearTimeout(timer); resolve(JSON.parse(ready.slice(0, end)).port) }
  }, 50)
})
console.log('worker ready on port', port)
const wav = readFileSync(modelDir + '/example.wav')
const started = Date.now()
const response = await fetch(`http://127.0.0.1:${port}/transcribe?language=ru`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/wav' },
  body: wav,
})
const result = await response.json()
console.log('HTTP', response.status, '| wall', ((Date.now() - started) / 1000).toFixed(2), 's')
console.log(JSON.stringify(result, null, 2))
child.kill()
process.exit(0)
