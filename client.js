/**
 * Browser half of the GigaAM voice input. A second composer card sits directly
 * above the real one, sharing its width, surface, radius and stroke, and shows
 * live dictation: speech is cut into phrases at pauses, each phrase is
 * transcribed and inserted into the draft as it arrives.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-speech-to-text-gigaam',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'gigaam-voice';
    const PREFS_KEY = 'dsh.gigaam-voice.prefs';
    const DEFAULT_PREFS = {
      punctuation: false,
      minPauseMs: 800,
      silenceThreshold: 0.01,
      deviceId: '',
      collapsed: false,
      wholeClip: false,
      finalPass: true,
      polish: true,
      noiseSuppression: false,
      hotkeyStart: 'Ctrl+Shift+M',
      hotkeyStop: 'Ctrl+Shift+Space',
      hotkeySend: 'Ctrl+Shift+Enter',
      prefsVersion: 2,
    };

    const RU = {
      idle: 'Живая диктовка — нажмите и говорите',
      starting: 'Запрашиваю микрофон…',
      listening: 'Слушаю…',
      transcribing: 'Распознаю…',
      stop: 'Готово',
      start: 'Диктовать',
      hint: 'Верхняя рамка показывает последнюю распознанную фразу; весь текст копится в черновике. После «Готово» фрагмент перепроверяется целиком и правится мини-моделью — здесь появится «до правки» и «после».',
      noMic: 'Микрофон недоступен в этом окне',
      noInsert: 'Поле ввода недоступно — текст остаётся здесь',
      failed: 'Ошибка: {message}',
      settings: 'Настройки',
      collapse: 'Свернуть',
      expand: 'Развернуть',
      punctuation: 'Знаки препинания',
      wholeClip: 'Весь фрагмент целиком',
      finalPass: 'Финальная проверка целиком',
      polish: 'Правка мини-моделью',
      noise: 'Подавление шума',
      finalCheck: 'Перепроверяю фрагмент…',
      polishing: 'Правка текста…',
      was: 'Было в черновике:',
      now: 'Стало (после правки):',
      recheckNote: 'текст улучшила перепроверка целиком',
      polishDone: 'Правка мини-моделью: исправлено',
      polishSame: 'Правка мини-моделью: изменений нет',
      polishFailed: 'Правка мини-моделью: не выполнена',
      polishOff: 'Правка мини-моделью: выключена',
      polishingBody: 'Правлю текст мини-моделью…',
      microphone: 'Микрофон',
      microphoneDefault: 'Системный по умолчанию',
      pause: 'Пауза, мс',
      threshold: 'Порог тишины',
      hotkeyStart: 'Начать',
      hotkeyStop: 'Закончить',
      hotkeySend: 'Распознать и отправить',
    };

    // Geometry copied from the composer card, with literal fallbacks: this slot
    // renders outside the card's own style scope, so an undefined custom
    // property would otherwise collapse the width constraint.
    const CSS = [
      '.gvWrap{display:flex;justify-content:center;width:100%;box-sizing:border-box;',
      'padding:0 var(--dsh-composer-side-clearance,16px)}',
      '.gvCard{box-sizing:border-box;width:100%;max-width:var(--dsh-composer-card-max-width,952px);',
      'margin:0 auto;display:flex;flex-direction:column;gap:10px;padding:10px 12px;border:0;',
      'border-radius:var(--dsw-radius-panel,12px);background:var(--dsw-specific-input-major,#2b2b2b);',
      'box-shadow:var(--dsw-elevation-soft),inset 0 0 0 0.5px var(--dsw-alias-border-l2,rgba(255,255,255,.12))}',
      '.gvCardSlim{gap:0;padding:8px 12px}',
      '.gvHead{display:flex;align-items:center;gap:8px;min-width:0}',
      '.gvBtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border:0;',
      'border-radius:9999px;flex:none;background:var(--dsw-specific-selector);',
      'color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;',
      'cursor:pointer;transition:background .15s ease,color .15s ease}',
      '@media (hover:hover){.gvBtn:hover{background:var(--dsw-alias-interactive-bg-hover-solid);',
      'color:var(--dsw-alias-label-primary)}}',
      '.gvBtn:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvBtnStop{color:var(--dsw-alias-state-error-primary)}',
      '.gvIcon{width:26px;height:26px;padding:0;border:0;border-radius:8px;flex:none;display:inline-flex;',
      'align-items:center;justify-content:center;background:transparent;',
      'color:var(--dsw-alias-label-tertiary);cursor:pointer}',
      '@media (hover:hover){.gvIcon:hover{background:var(--dsw-alias-interactive-bg-hover);',
      'color:var(--dsw-alias-label-primary)}}',
      '.gvIcon:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvGrow{flex:1;min-width:0}',
      '.gvWave{display:block;flex:1;width:0;height:22px;min-width:40px;color:var(--dsw-alias-label-secondary)}',
      '.gvStatus{font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;',
      'overflow:hidden;text-overflow:ellipsis}',
      '.gvText{font-size:var(--dsh-content-font-size,14px);line-height:calc(24px + var(--dsh-content-font-delta,0px));',
      'color:var(--dsw-alias-label-primary);max-height:120px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
      '.gvText.gvRaw{color:var(--dsw-alias-label-tertiary);max-height:80px}',
      '.gvSub{font-size:11px;line-height:14px;margin-top:8px;color:var(--dsw-alias-label-tertiary)}',
      '.gvResult{font-size:12px;line-height:16px;margin-top:8px;color:var(--dsw-alias-label-secondary)}',
      '.gvError{font-size:12px;line-height:17px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}',
      '.gvSettings{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding-top:2px;font-size:12px;',
      'line-height:16px;color:var(--dsw-alias-label-secondary)}',
      '.gvSetting{display:inline-flex;align-items:center;gap:6px;cursor:pointer}',
      '.gvSetting input[type=checkbox]{accent-color:var(--dsw-alias-state-business-primary);margin:0}',
      '.gvKey{width:112px;box-sizing:border-box;padding:3px 8px;border:0.5px solid var(--dsw-alias-border-l1);',
      'border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);',
      'font:inherit;font-size:12px;text-align:center;cursor:pointer}',
      '.gvKey:focus{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvSelect{max-width:190px;padding:3px 8px;border:0.5px solid var(--dsw-alias-border-l1);border-radius:6px;',
      'background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
      '.gvNumber{width:74px;padding:3px 8px;border:0.5px solid var(--dsw-alias-border-l1);border-radius:6px;',
      'background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}',
      '.gvRange{width:110px;accent-color:var(--dsw-alias-state-business-primary)}',
      '.gvValue{min-width:34px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
    ].join('');

    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        const merged = { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
        if (parsed && parsed.prefsVersion === undefined) {
          // v1 prefs: lift the tighter phrase pause to the calmer default.
          if (merged.minPauseMs === 550) merged.minPauseMs = 800;
        }
        return merged;
      } catch { return { ...DEFAULT_PREFS }; }
    }

    function createPrefsStore() {
      let value = readPrefs();
      const listeners = new Set();
      return {
        get: () => value,
        set(patch) {
          value = { ...value, ...patch };
          try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(value)); } catch { /* storage unavailable */ }
          for (const listener of [...listeners]) listener();
        },
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
      };
    }

    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2);
      const view = new DataView(bytes.buffer);
      const text = (at, value) => { for (let i = 0; i < value.length; i += 1) bytes[at + i] = value.charCodeAt(i); };
      text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      for (let i = 0; i < samples.length; i += 1) {
        const value = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      }
      return bytes;
    }

    async function decodeToSamples(blob) {
      const context = new AudioContext();
      try {
        const decoded = await context.decodeAudioData(await blob.arrayBuffer());
        const frames = Math.max(1, Math.floor(decoded.duration * 16000));
        const offline = new OfflineAudioContext(1, frames, 16000);
        const source = offline.createBufferSource();
        source.buffer = decoded;
        source.connect(offline.destination);
        source.start();
        const rendered = await offline.startRendering();
        return rendered.getChannelData(0).slice();
      } finally { void context.close(); }
    }

    const COMMA_BEFORE = ['но', 'а', 'что', 'чтобы', 'потому что', 'который', 'которая', 'которые', 'если', 'когда', 'или', 'пока', 'хотя', 'поэтому'];

    /**
     * Words the acoustic model reliably mis-hears because they are not native
     * Russian vocabulary. Applied as whole-word replacements after recognition.
     */
    const WORD_FIXES = [
      [/\bхат[\s-]?кей(?:с|с|сов|сами)?\b/gi, (match) => match.replace(/хат/i, 'хот')],
      [/\bхот[\s-]?кей\b/gi, 'хоткей'],
      [/\bдеп[\s-]?сик\b/gi, 'DeepSeek'],
      [/\bдип[\s-]?сик\b/gi, 'DeepSeek'],
      [/\bгига\s?чат\b/gi, 'GigaChat'],
      [/\bгига\s?ам\b/gi, 'GigaAM'],
      [/\bгигам\b/gi, 'GigaAM'],
      [/\bгига\s?эм\b/gi, 'GigaAM'],
      [/\bгига\s?им\b/gi, 'GigaAM'],
      [/\bгига\s?м\b/gi, 'GigaAM'],
      [/\bкига\s?(?:ам|эм|им|амм)?\b/gi, 'GigaAM'],
      [/\bшерпа\s?оннкс\b/gi, 'sherpa-onnx'],
      [/\bфлаттер\b/gi, 'Flutter'],
      [/\bдокер\b/gi, 'Docker'],
      [/\bгитхаб\b/gi, 'GitHub'],
      [/\bкоммит\b/gi, 'коммит'],
      [/\bрепозиторий\b/gi, 'репозиторий'],
    ];

    /** Apply the domain vocabulary fixes to one recognized phrase. */
    function fixWords(text) {
      let out = String(text || '');
      for (const [pattern, replacement] of WORD_FIXES) out = out.replace(pattern, replacement);
      return out;
    }

    /** Join one batch of phrase samples with short silence gaps between them. */
    function concatWithGaps(list, gap) {
      let total = 0;
      for (const samples of list) total += samples.length;
      total += gap * Math.max(0, list.length - 1);
      const joined = new Float32Array(total);
      let at = 0;
      for (const samples of list) {
        joined.set(samples, at);
        at += samples.length + gap;
      }
      return joined;
    }

    /** Fallback punctuation for models that emit bare lowercase text. */
    function formatPhrase(text, punctuation) {
      const clean = fixWords(text).replace(/\s+/g, ' ').trim();
      if (clean === '' || !punctuation) return clean;
      let out = clean.charAt(0).toUpperCase() + clean.slice(1);
      for (const word of COMMA_BEFORE) {
        out = out.replace(new RegExp('(?<=[а-яёa-z0-9]) ' + word + ' ', 'gi'), (match) => ', ' + match.slice(1));
      }
      return /[.!?…]$/.test(out) ? out : out + '.';
    }

    /**
     * Continuous capture cut into phrases at pauses.
     *
     * Recording never waits for recognition: each phrase owns its own recorder
     * and chunk buffer, the next recorder starts immediately, and transcription
     * runs on an ordered background queue. Speech said while an earlier phrase
     * is still being recognized is therefore captured, not lost.
     */
    class Dictation {
      constructor(transcribe, prefs, onPhrase, onStatus, onFinal) {
        this.transcribe = transcribe;
        this.prefs = prefs;
        this.onPhrase = onPhrase;
        this.onStatus = onStatus;
        this.onFinal = onFinal;
        this.samples = new Float32Array(512);
        this.silenceMs = 0;
        this.speaking = false;
        this.aborted = false;
        this.level = 0;
        this.phrase = undefined;
        this.pending = 0;
        this.queue = Promise.resolve();
        this.recorded = [];
        this.inserted = '';
        this.usedWholeClip = false;
      }

      async start() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          throw new Error('navigator.mediaDevices недоступен');
        }
        const deviceId = this.prefs.get().deviceId;
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: this.prefs.get().noiseSuppression === true,
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
          video: false,
        });
        const Context = window.AudioContext || window.webkitAudioContext;
        this.context = new Context();
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 512;
        this.context.createMediaStreamSource(this.stream).connect(this.analyser);
        this.usedWholeClip = this.prefs.get().wholeClip === true;
        this.recorded = [];
        this.inserted = '';
        this.openPhrase();
        this.timer = setInterval(() => { this.monitor(); }, 100);
      }

      /** Start one phrase: its own recorder and chunk buffer, independent of others. */
      openPhrase() {
        if (typeof MediaRecorder === 'undefined' || this.aborted || !this.stream) return;
        const recorder = new MediaRecorder(this.stream);
        const phrase = { recorder, chunks: [], mime: recorder.mimeType };
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) phrase.chunks.push(event.data);
        };
        recorder.start(250);
        this.phrase = phrase;
        this.silenceMs = 0;
        this.speaking = false;
      }

      amplitude() {
        if (!this.analyser) return 0;
        this.analyser.getFloatTimeDomainData(this.samples);
        let sum = 0;
        for (const sample of this.samples) sum += sample * sample;
        return Math.sqrt(sum / this.samples.length);
      }

      /** Cut a phrase only after real speech is followed by a pause. */
      monitor() {
        if (this.aborted) return;
        // Whole-clip mode keeps one recorder until the user stops: the model then
        // sees the full context and returns one punctuated passage.
        if (this.prefs.get().wholeClip === true) return;
        const level = this.amplitude();
        this.level = level;
        const threshold = Number(this.prefs.get().silenceThreshold) || 0.01;
        if (level > threshold) {
          this.speaking = true;
          this.silenceMs = 0;
          return;
        }
        if (!this.speaking) return;
        this.silenceMs += 100;
        if (this.silenceMs >= this.prefs.get().minPauseMs) this.cutPhrase();
      }

      /**
       * Close the current phrase and open the next one immediately, then queue
       * its transcription. Capture resumes before recognition starts.
       */
      cutPhrase() {
        const phrase = this.phrase;
        if (!phrase || this.aborted) return;
        this.phrase = undefined;
        this.speaking = false;
        this.silenceMs = 0;
        this.openPhrase();
        try {
          phrase.recorder.onstop = () => { this.enqueue(phrase); };
          phrase.recorder.stop();
        } catch {
          this.enqueue(phrase);
        }
      }

      /** Run one transcription after the previous one settles, preserving order. */
      enqueue(phrase) {
        this.pending += 1;
        this.onStatus('transcribing');
        this.queue = this.queue
          .then(() => this.transcribeChunks(phrase.chunks, phrase.mime))
          .catch(() => undefined)
          .then(() => {
            this.pending -= 1;
            if (this.pending === 0 && !this.aborted) this.onStatus('listening');
          });
      }

      /** Convert captured chunks to text and hand the phrase to the caller. */
      async transcribeChunks(chunks, mimeType) {
        if (!chunks || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        if (blob.size < 400) return;
        try {
          const samples = await decodeToSamples(blob);
          this.recorded.push(samples);
          const wave = encodeWave(samples);
          const raw = await this.transcribe(wave);
          const phrase = formatPhrase(raw, this.prefs.get().punctuation);
          if (phrase !== '') {
            this.inserted += (this.inserted === '' ? '' : ' ') + phrase;
            this.onPhrase(phrase);
          }
        } catch (error) {
          this.onStatus('error:' + (error && error.message ? error.message : String(error)));
        }
      }

      /** Finish capture, flush the last phrase, and wait for pending results. */
      async stop() {
        clearInterval(this.timer);
        this.timer = undefined;
        const phrase = this.phrase;
        this.phrase = undefined;
        if (phrase) {
          await new Promise((resolve) => {
            phrase.recorder.onstop = () => { resolve(); };
            try { phrase.recorder.stop(); } catch { resolve(); }
          });
          this.pending += 1;
          this.queue = this.queue.then(() => this.transcribeChunks(phrase.chunks, phrase.mime)).catch(() => undefined);
        }
        this.teardownMedia();
        await this.queue;
        try { await this.finishPass(); } catch (error) {
          this.onStatus('error:' + (error && error.message ? error.message : String(error)));
        }
      }

      /**
       * Final pass: re-transcribe the whole session clip in large batches so
       * the recognizer sees full context, then hand the result — optionally
       * polished by the local corrector model — to the caller.
       */
      async finishPass() {
        if (this.aborted || this.prefs.get().finalPass !== true) return;
        const hasText = this.inserted !== '';
        const parts = this.usedWholeClip ? [] : this.recorded.filter((samples) => samples.length > 0);
        if (parts.length === 0 && !(this.usedWholeClip && hasText)) return;
        this.onStatus('finalCheck');
        let whole = this.usedWholeClip ? this.inserted : '';
        if (!this.usedWholeClip) {
          const batchBytes = 3_200_000;
          let current = [];
          let currentBytes = 44;
          const flushBatch = async () => {
            if (current.length === 0) return;
            const samples = concatWithGaps(current, Math.round(0.15 * 16000));
            current = [];
            currentBytes = 44;
            const text = await this.transcribe(encodeWave(samples));
            whole += (whole === '' ? '' : ' ') + String(text || '').trim();
          };
          for (const samples of parts) {
            const bytes = 44 + samples.length * 2;
            if (currentBytes + bytes > batchBytes) await flushBatch();
            current.push(samples);
            currentBytes += bytes;
          }
          await flushBatch();
          whole = whole.trim();
        }
        if (whole === '') return;
        let final = whole;
        let polished = false;
        let seconds = 0;
        let reason = '';
        if (this.prefs.get().polish === true) {
          this.onStatus('polishing');
          // Two attempts: the first can catch the corrector mid-reload after
          // an idle unload.
          for (let attempt = 0; attempt < 2 && !polished; attempt += 1) {
            if (attempt > 0) await new Promise((resolve) => { setTimeout(resolve, 2000); });
            try {
              const response = await fetch('/api/gigaam/correct', {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-gigaam-client': '1' },
                body: JSON.stringify({ text: whole }),
              });
              const value = await response.json().catch(() => ({}));
              if (response.ok && value && typeof value.text === 'string' && value.text.trim() !== '') {
                final = value.text.trim();
                polished = true;
                seconds = Number(value.inferenceSeconds) || 0;
              } else {
                reason = String((value && value.error) || 'HTTP ' + response.status);
                console.warn('[gigaam-voice] polish failed:', response.status, reason);
              }
            } catch (failure) {
              reason = failure && failure.message ? failure.message : String(failure);
              console.warn('[gigaam-voice] polish failed:', reason);
            }
          }
          // Full before/after in the console for anyone verifying the edit.
          console.info('[gigaam-voice] polish:',
            polished ? seconds + 's' : 'failed: ' + reason,
            '\n— до правки:', whole,
            '\n— после правки:', final);
        }
        this.onFinal?.({
          final,
          whole,
          draft: this.inserted,
          changed: final !== this.inserted,
          polished,
          seconds,
          reason,
        });
      }

      /** Stop the media pipeline without invalidating the session: after this
       * the pending transcriptions and the final pass still run. */
      teardownMedia() {
        if (this.stream) this.stream.getTracks().forEach((track) => { track.stop(); });
        this.stream = undefined;
        this.analyser = undefined;
        if (this.context && this.context.state !== 'closed') void this.context.close();
        this.context = undefined;
      }

      /** Full teardown: used when the card unmounts mid-session. */
      release() {
        this.aborted = true;
        clearInterval(this.timer);
        this.timer = undefined;
        const phrase = this.phrase;
        this.phrase = undefined;
        try { if (phrase && phrase.recorder.state === 'recording') phrase.recorder.stop(); } catch { /* stopped */ }
        this.teardownMedia();
      }
    }

    function Waveform({ dictation }) {
      const svg = React.useRef(null);
      React.useEffect(() => {
        const element = svg.current;
        if (!element) return undefined;
        const bars = Array.from(element.querySelectorAll('line')).reverse().map((line) => ({ line, level: 0 }));
        let frame = 0;
        let previous = -Infinity;
        const draw = (now) => {
          if (now - previous >= 50) {
            previous = now;
            let next = dictation ? dictation.amplitude() : 0;
            for (const bar of bars) {
              const previousLevel = bar.level;
              bar.level = next;
              next = previousLevel;
              const height = 1 + Math.min(1, bar.level * 5) * 17;
              bar.line.setAttribute('y1', String(20 - height));
              bar.line.setAttribute('y2', String(20 + height));
            }
          }
          frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
        return () => { cancelAnimationFrame(frame); };
      }, [dictation]);
      return h('svg', { ref: svg, className: 'gvWave', viewBox: '0 0 640 40', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
        Array.from({ length: 80 }, (_, index) => h('line', {
          key: index, x1: index * 8 + 4, x2: index * 8 + 4, y1: 19, y2: 21,
          stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', opacity: 0.25 + index / 120,
        })));
    }

    function MicrophoneIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: 9.25, y: 2.75, width: 5.5, height: 10.5, rx: 2.75, stroke: 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M5.75 11a6.25 6.25 0 0 0 12.5 0', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', { d: 'M12 17.25v3.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }

    function StopIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 12, height: 12, 'aria-hidden': 'true' },
        h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: 'currentColor' }));
    }

    const controller = { toggle: () => {}, stop: () => {}, send: async () => {}, mounted: false };

    /** Physical-key code for one binding token, so layout never changes the match. */
    function tokenToCode(token) {
      const lower = token.toLowerCase();
      if (lower === 'space') return 'Space';
      if (lower === 'enter') return 'Enter';
      if (lower === 'tab') return 'Tab';
      if (lower === 'escape' || lower === 'esc') return 'Escape';
      if (/^f\d{1,2}$/.test(lower)) return lower.toUpperCase();
      if (token.length === 1) {
        const upper = token.toUpperCase();
        if (/[A-Z]/.test(upper)) return 'Key' + upper;
        if (/[0-9]/.test(upper)) return 'Digit' + upper;
        return upper;
      }
      return token;
    }

    /** Readable token for one physical-key code. */
    function codeToToken(code) {
      if (code.startsWith('Key')) return code.slice(3);
      if (code.startsWith('Digit')) return code.slice(5);
      if (code === 'Space') return 'Space';
      if (code === 'Enter') return 'Enter';
      if (code === 'Tab') return 'Tab';
      if (code === 'Escape') return 'Esc';
      return code;
    }

    function parseHotkey(spec) {
      const parts = String(spec || '').split('+').map((part) => part.trim()).filter(Boolean);
      const modifiers = parts.map((part) => part.toLowerCase());
      const keyToken = parts.filter((part) => !['ctrl', 'shift', 'alt', 'meta'].includes(part.toLowerCase()))[0] || 'M';
      return {
        ctrl: modifiers.includes('ctrl'), shift: modifiers.includes('shift'),
        alt: modifiers.includes('alt'), meta: modifiers.includes('meta'),
        code: tokenToCode(keyToken),
      };
    }

    function matchesHotkey(event, combo) {
      if (event.ctrlKey !== combo.ctrl || event.shiftKey !== combo.shift) return false;
      if (event.altKey !== combo.alt || event.metaKey !== combo.meta) return false;
      return event.code === combo.code;
    }

    function describeEvent(event) {
      const parts = [];
      if (event.ctrlKey) parts.push('Ctrl');
      if (event.shiftKey) parts.push('Shift');
      if (event.altKey) parts.push('Alt');
      if (event.metaKey) parts.push('Meta');
      parts.push(codeToToken(event.code));
      return parts.join('+');
    }

    /** The dictation card: a second composer panel above the real one. */
    function DictationCard(props) {
      const prefs = props.prefs;
      const transcribe = props.transcribe;
      const inputActions = props.inputActions;
      const [, setRevision] = React.useState(0);
      React.useEffect(() => prefs.subscribe(() => setRevision((value) => value + 1)), [prefs]);
      const [phase, setPhase] = React.useState('idle');
      const [status, setStatus] = React.useState('idle');
      const [error, setError] = React.useState('');
      const [showSettings, setShowSettings] = React.useState(false);
      const [devices, setDevices] = React.useState([]);
      const [live, setLive] = React.useState('');
      const [result, setResult] = React.useState(undefined);
      const dictation = React.useRef(undefined);
      const liveBox = React.useRef(null);
      // Where this session's dictation sits in the draft: the final pass
      // replaces exactly this range, never the whole draft.
      const session = React.useRef({ start: undefined, end: undefined });
      // Exact text this session inserted into the draft, for string-based
      // replacement of the final pass.
      const sessionText = React.useRef('');
      // Subtitles stay scrolled to the newest phrase.
      React.useEffect(() => {
        const element = liveBox.current;
        if (element) element.scrollTop = element.scrollHeight;
      }, [live]);

      /** Audio inputs are only named after a grant, so this runs post-permission. */
      const refreshDevices = async () => {
        try {
          const list = await navigator.mediaDevices.enumerateDevices();
          setDevices(list.filter((device) => device.kind === 'audioinput'));
        } catch { setDevices([]); }
      };

      const insert = (phrase) => {
        if (!inputActions || typeof inputActions.insertText !== 'function') { setError(RU.noInsert); return; }
        try {
          const span = typeof inputActions.captureInsertion === 'function' ? inputActions.captureInsertion() : undefined;
          // Every phrase carries a trailing space, so consecutive phrases and
          // separate dictation sessions both stay separated — the previous
          // phrase already left the separator behind.
          const ok = inputActions.insertText(phrase + ' ', span);
          if (ok === false) setError(RU.noInsert);
          else if (typeof inputActions.captureInsertion === 'function') {
            // Remember where this session's dictation ends: the final pass
            // replaces exactly this range, never the whole draft.
            session.current.end = inputActions.captureInsertion();
          }
        } catch (failure) {
          console.warn('[gigaam-voice] insertText failed:', failure);
          setError(RU.noInsert);
        }
      };

      /** Live draft text straight from the conversation editor, if readable. */
      const draftText = () => {
        try {
          const shell = props.conversation?.input?.shell?.(props.sessionId);
          const detect = shell?.projection?.detectText;
          return typeof detect === 'string' ? detect : undefined;
        } catch { return undefined; }
      };

      const stop = async () => {
        const active = dictation.current;
        dictation.current = undefined;
        if (active) await active.stop();
        setPhase('idle');
        setStatus('idle');
      };

      const start = async () => {
        if (dictation.current) return;
        setError(''); setPhase('starting'); setStatus('starting');
        setLive(''); setResult(undefined);
        const startSpan = inputActions && typeof inputActions.captureInsertion === 'function'
          ? inputActions.captureInsertion() : undefined;
        session.current = { start: startSpan, end: undefined };
        sessionText.current = '';
        const active = new Dictation(
          transcribe, prefs,
          (phrase) => {
            // The card subtitles only the newest recognized phrase; the draft
            // below keeps the whole accumulating text.
            setLive(phrase);
            sessionText.current += (sessionText.current === '' ? '' : ' ') + phrase;
            insert(phrase);
          },
          (value) => {
            if (value === 'transcribing') setStatus('transcribing');
            else if (value === 'finalCheck') setStatus('finalCheck');
            else if (value === 'polishing') setStatus('polishing');
            else if (value === 'listening') setStatus('listening');
            else if (value.startsWith('error:')) {
              setStatus('listening');
              setError(RU.failed.replace('{message}', value.slice(6)));
            }
          },
          (report) => {
            // The card shows what the model did AND what changed in the draft.
            const attempted = prefs.get().polish === true;
            const full = {
              ...report,
              final: String(report.final || ''),
              draft: String(report.draft || ''),
              whole: String(report.whole || ''),
              polished: report.polished === true,
              attempted,
              seconds: Number(report.seconds) || 0,
              reason: String(report.reason || ''),
            };
            setResult(full);
            // The polished text replaces exactly this session's dictation —
            // anything else in the draft (earlier sessions, manual typing)
            // stays untouched.
            if (!full.changed) return;
            const finalText = full.final;
            const capture = inputActions && typeof inputActions.captureInsertion === 'function'
              ? inputActions.captureInsertion() : undefined;
            let done = false;
            // Primary: find this session's exact text at the end of the live
            // draft and replace precisely that range — boundary characters
            // of the surrounding text survive.
            const detect = draftText();
            const ours = sessionText.current;
            if (typeof detect === 'string' && ours !== '' && capture
              && typeof inputActions.insertText === 'function') {
              const trimmed = detect.trimEnd();
              if (trimmed.endsWith(ours)) {
                try {
                  done = inputActions.insertText(finalText + ' ', {
                    start: trimmed.length - ours.length,
                    end: detect.length,
                    draftRev: capture.draftRev,
                  }) === true;
                } catch (failure) {
                  console.warn('[gigaam-voice] span replacement failed:', failure);
                }
              }
            }
            // Fallback: the span recorded at capture time.
            const range = session.current;
            if (!done && range.start && range.end && capture
              && typeof inputActions.insertText === 'function') {
              try {
                done = inputActions.insertText(finalText + ' ', {
                  start: range.start.start, end: range.end.end, draftRev: capture.draftRev,
                }) === true;
              } catch (failure) {
                console.warn('[gigaam-voice] span replacement failed:', failure);
              }
            }
            if (done) return;
            // Started from an empty draft: the whole draft is ours anyway.
            if ((!range.start || range.start.start === 0) && inputActions
              && typeof inputActions.setDraft === 'function') {
              try { inputActions.setDraft(finalText); done = true; } catch (failure) {
                console.warn('[gigaam-voice] setDraft failed:', failure);
              }
            }
            if (!done) console.warn('[gigaam-voice] итог правки не вставлен — черновик оставлен как был');
          },
        );
        dictation.current = active;
        try {
          await active.start();
          setPhase('recording');
          setStatus('listening');
          void refreshDevices();
        } catch (failure) {
          dictation.current = undefined;
          setPhase('idle');
          setStatus('idle');
          const message = failure && failure.name === 'NotAllowedError'
            ? 'доступ к микрофону запрещён'
            : (failure && failure.message ? failure.message : String(failure));
          setError(RU.failed.replace('{message}', message));
        }
      };

      controller.toggle = () => { if (dictation.current) void stop(); else void start(); };
      controller.stop = () => { if (dictation.current) void stop(); };
      controller.send = async () => {
        const active = dictation.current;
        if (!active) return;
        dictation.current = undefined;
        await active.stop();
        setPhase('idle');
        setStatus('idle');
        if (inputActions && typeof inputActions.submit === 'function') {
          try { inputActions.submit(); } catch (failure) { console.warn('[gigaam-voice] submit failed:', failure); }
        }
      };
      React.useEffect(() => {
        controller.mounted = true;
        return () => {
          controller.mounted = false;
          controller.toggle = () => {}; controller.stop = () => {}; controller.send = async () => {};
        };
      }, []);
      React.useEffect(() => () => {
        const active = dictation.current;
        dictation.current = undefined;
        if (active) active.release();
      }, []);

      const recording = phase === 'recording' || phase === 'starting';
      const settings = prefs.get();
      const sliders = h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M4 8h10M18 8h2M4 16h2M10 16h10', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }),
        h('circle', { cx: 16, cy: 8, r: 2, stroke: 'currentColor', strokeWidth: 1.9 }),
        h('circle', { cx: 8, cy: 16, r: 2, stroke: 'currentColor', strokeWidth: 1.9 }));

      const statusText = status === 'transcribing' ? RU.transcribing
        : status === 'finalCheck' ? RU.finalCheck
          : status === 'polishing' ? RU.polishing
            : status === 'listening' ? RU.listening
              : status === 'starting' ? RU.starting
                : RU.idle;

      // Final-pass report: the verdict is about the model's own edit (whole-clip
      // text vs polished); the body shows the observable draft change.
      const title = !result ? ''
        : result.polished ? (result.whole !== result.final ? RU.polishDone : RU.polishSame)
          : (result.attempted ? RU.polishFailed : RU.polishOff);
      const resultBlock = !result ? null : [
        h('div', { key: 'title', className: 'gvResult' },
          title
          + (result.polished && result.whole === result.final && result.changed
            ? ' · ' + RU.recheckNote : '')
          + (result.seconds > 0 ? ' · ' + result.seconds.toFixed(1).replace('.', ',') + ' с' : '')
          + (result.reason ? ' — ' + (result.reason.length > 90 ? result.reason.slice(0, 87) + '…' : result.reason) : '')),
        ...(result.changed && result.draft !== result.final ? [
          h('div', { key: 'wasLabel', className: 'gvSub' }, RU.was),
          h('div', { key: 'wasText', className: 'gvText gvRaw' }, result.draft),
          h('div', { key: 'nowLabel', className: 'gvSub' }, RU.now),
        ] : []),
        h('div', { key: 'nowText', className: 'gvText' }, result.final),
      ];

      const hotkeyFields = [
        ['hotkeyStart', RU.hotkeyStart],
        ['hotkeyStop', RU.hotkeyStop],
        ['hotkeySend', RU.hotkeySend],
      ];
      const hotkeyRow = (field, label) => h('div', { key: field, className: 'gvSetting' },
        h('span', null, label),
        h('input', {
          className: 'gvKey', type: 'text', readOnly: true, value: settings[field],
          onKeyDown: (event) => {
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
            event.preventDefault();
            prefs.set({ [field]: describeEvent(event) });
            event.target.blur();
          },
        }));
      const settingsBlock = showSettings
        ? h('div', { className: 'gvSettings' },
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: settings.punctuation === true,
              onChange: (event) => { prefs.set({ punctuation: event.target.checked }); },
            }),
            RU.punctuation),
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: settings.wholeClip === true,
              onChange: (event) => { prefs.set({ wholeClip: event.target.checked }); },
            }),
            RU.wholeClip),
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: settings.finalPass === true,
              onChange: (event) => { prefs.set({ finalPass: event.target.checked }); },
            }),
            RU.finalPass),
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: settings.polish === true,
              onChange: (event) => { prefs.set({ polish: event.target.checked }); },
            }),
            RU.polish),
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: settings.noiseSuppression === true,
              onChange: (event) => { prefs.set({ noiseSuppression: event.target.checked }); },
            }),
            RU.noise),
          h('div', { className: 'gvSetting' },
            h('span', null, RU.microphone),
            h('select', {
              className: 'gvSelect',
              value: settings.deviceId || '',
              onFocus: () => { void refreshDevices(); },
              onChange: (event) => { prefs.set({ deviceId: event.target.value }); },
            },
            h('option', { value: '' }, RU.microphoneDefault),
            ...devices.map((device, index) => h('option', { key: device.deviceId || index, value: device.deviceId },
              device.label || ('Микрофон ' + (index + 1)))))),
          h('div', { className: 'gvSetting' },
            h('span', null, RU.pause),
            h('input', {
              className: 'gvNumber', type: 'number', min: 200, max: 2000, step: 50,
              value: settings.minPauseMs,
              onChange: (event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) prefs.set({ minPauseMs: Math.min(2000, Math.max(200, value)) });
              },
            })),
          h('div', { className: 'gvSetting' },
            h('span', null, RU.threshold),
            h('input', {
              className: 'gvRange', type: 'range', min: 0.004, max: 0.05, step: 0.002,
              value: settings.silenceThreshold,
              onChange: (event) => { prefs.set({ silenceThreshold: Number(event.target.value) }); },
            }),
            h('span', { className: 'gvValue' }, String(settings.silenceThreshold))),
          ...hotkeyFields.map(([field, label]) => hotkeyRow(field, label)))
        : null;

      const trigger = recording
        ? h('button', {
          type: 'button', className: 'gvBtn gvBtnStop', title: RU.stop,
          onMouseDown: (event) => { event.preventDefault(); },
          onClick: () => { void stop(); },
        }, h(StopIcon), RU.stop)
        : h('button', {
          type: 'button', className: 'gvBtn', title: RU.start,
          onMouseDown: (event) => { event.preventDefault(); },
          onClick: () => { void start(); },
        }, h(MicrophoneIcon), RU.start);

      const chevron = (up) => h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6',
          stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        }));

      // Collapsed: one slim bar in the same card stack, with the live status.
      if (settings.collapsed === true && !recording) {
        return h(React.Fragment, null,
          h('style', { key: 'gv-style' }, CSS),
          h('div', { className: 'gvWrap' },
            h('div', { className: 'gvCard gvCardSlim' },
              h('div', { className: 'gvHead' },
                h('button', {
                  type: 'button', className: 'gvBtn', title: RU.start,
                  onMouseDown: (event) => { event.preventDefault(); },
                  onClick: () => { void start(); },
                }, h(MicrophoneIcon), RU.start),
                h('span', { className: 'gvStatus gvGrow' }, result ? title : RU.idle),
                h('button', {
                  type: 'button', className: 'gvIcon', title: RU.expand,
                  onClick: () => { prefs.set({ collapsed: false }); },
                }, chevron(true))))));
      }

      return h(React.Fragment, null,
        h('style', { key: 'gv-style' }, CSS),
        h('div', { className: 'gvWrap' },
          h('div', { className: 'gvCard' },
            h('div', { className: 'gvHead' },
              trigger,
              recording && status === 'listening'
                ? h(Waveform, { dictation: dictation.current })
                : h('span', { className: 'gvStatus gvGrow' }, statusText),
              h('button', {
                type: 'button', className: 'gvIcon', title: RU.settings,
                onClick: () => { setShowSettings((value) => !value); },
              }, sliders),
              h('button', {
                type: 'button', className: 'gvIcon', title: RU.collapse,
                onClick: () => { prefs.set({ collapsed: true }); },
              }, chevron(false))),
            live !== '' && !result ? h('div', { className: 'gvText', ref: liveBox }, live) : null,
            status === 'polishing' && !result && live === ''
              && h('div', { className: 'gvResult' }, RU.polishingBody),
            resultBlock,
            error === '' && !showSettings && !recording && live === '' && !result
              && h('div', { className: 'gvStatus' }, RU.hint),
            error !== '' && h('div', { className: 'gvError' }, error),
            settingsBlock)));
    }

    function toBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }

    /**
     * Transcribe one WAV phrase. The speech Remote is the primary path (the
     * Voice Input bundle mounts it); both `remote` and `remote.speech` are
     * declared because the Cordis proxy validates every level of the path.
     * The plugin's own Host route is the fallback when the Remote is absent.
     */
    function createTranscriber(ctx) {
      return async (wave) => {
        try {
          const result = await ctx.remote.speech.transcribe({
            audioBase64: toBase64(wave), providerId: 'gigaam-local', language: 'ru',
          });
          if (result && result.ok === true) return String(result.value.text || '');
          throw new Error(result && result.error ? result.error.message : 'speech request failed');
        } catch (failure) {
          if (!(failure instanceof TypeError) && !/without inject/.test(String(failure && failure.message))) throw failure;
          // Remote unavailable in this assembly: use the plugin's own route.
          const response = await fetch('/api/gigaam/transcribe?language=ru', {
            method: 'POST',
            headers: { 'content-type': 'audio/wav', 'x-gigaam-client': '1' },
            body: wave,
          });
          const value = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(value && value.error ? value.error : 'HTTP ' + response.status);
          return String(value.text || '');
        }
      };
    }

    const inject = ['slots', 'locale', 'remote', 'remote.speech', 'sessions'];

    function apply(ctx) {
      try {
        ctx.effect(() => ctx.locale.register(NS, { ru: RU, en: RU }), 'gigaam-voice: dictionaries');
        const prefs = createPrefsStore();
        const transcribe = createTranscriber(ctx);
        console.info('[gigaam-voice] card ready (v1.1.7)');

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'gigaam-voice', order: 10, locale: NS,
          inject: (sessionId) => {
            // The session-scoped conversation service gives the card read
            // access to the live draft text.
            let conversation;
            try {
              const actx = ctx.sessions?.scope?.(sessionId);
              conversation = actx?.get?.('conversation');
            } catch { /* conversation service unavailable */ }
            return { prefs, transcribe, conversation, sessionId };
          },
        }, DictationCard));

        ctx.effect(() => {
          const onKey = (event) => {
            if (!controller.mounted) return;
            const settings = prefs.get();
            if (matchesHotkey(event, parseHotkey(settings.hotkeyStart))) {
              event.preventDefault();
              controller.toggle();
            } else if (matchesHotkey(event, parseHotkey(settings.hotkeyStop))) {
              event.preventDefault();
              controller.stop();
            } else if (matchesHotkey(event, parseHotkey(settings.hotkeySend))) {
              event.preventDefault();
              void controller.send();
            }
          };
          window.addEventListener('keydown', onKey);
          return () => { window.removeEventListener('keydown', onKey); };
        }, 'gigaam-voice: hotkeys');
      } catch (error) {
        console.error('[gigaam-voice] activation failed:', error);
      }
    }

    return { inject, apply };
  },
});
