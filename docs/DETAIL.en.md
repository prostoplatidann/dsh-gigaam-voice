# GigaAM voice input (Sber, local)

## What it is

This plugin adds a local speech recognition provider `gigaam-local` to the
DeepSeek Harness voice input (the **Voice Input** bundle). It runs Sber's open
**GigaAM-v2 CTC** model ([salute-developers/GigaAM](https://github.com/salute-developers/GigaAM),
MIT license) converted for [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)
(`sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19`).

- Languages: **Russian** and English.
- Everything runs on this computer (CPU); audio never leaves the machine.
- Inference runs in a managed worker subprocess through `sherpa-onnx-node`, the
  same kernel DSH uses for local SenseVoice.

## Model files

Expected in `%DSH_HOME%\speech-to-text\gigaam`: `model.int8.onnx` (~226 MB),
`tokens.txt`, `silero_vad.onnx`. If a file is missing, the preparation state
reports the exact path; place the files there and run preparation again.

## Usage

1. Enable the **Voice Input** bundle in Plugins (microphone between the model
   selector and Send).
2. In Voice Input details pick the recognizer **GigaAM-v2 (Sber, local)** and
   the language `ru` (or `en`).
3. Click the microphone, allow access, press Stop — the transcript lands in the
   composer draft for editing before sending.

## Limitations

- Complete-recording transcription only (no streaming captions).
- CPU inference: the first recording wakes the worker in ~1–3 seconds.
- The v2 model emits lowercase text without punctuation; the newer GigaAM-v4
  CTC E2E (punctuation + capitalization) can replace it later by placing its
  files and setting `featureDim: 64`.
