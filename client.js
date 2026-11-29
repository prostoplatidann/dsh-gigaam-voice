/**
 * Browser half of the GigaAM voice input. A live-dictation card sits directly
 * above the composer card, full width, so it reads as a second panel; the
 * bundle's own microphone button keeps its canonical design and stays primary.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-speech-to-text-gigaam',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'gigaam-voice';
    const PREFS_KEY = 'dsh.gigaam-voice.prefs';
    const DEFAULT_PREFS = { punctuation: true, hotkey: true, minPauseMs: 700, visible: true };

    const RU = {
      title: 'Живая диктовка',
      start: 'Начать живую диктовку',
      stop: 'Закончить',
      listening: 'Слушаю…',
      transcribing: 'Распознаю…',
      hint: 'Нажмите микрофон и говорите — текст появится здесь по фразам.',
      failed: 'Не удалось распознать: {message}',
      noInsert: 'Поле ввода недоступно — текст остаётся здесь.',
      settings: 'Настройки',
      punctuation: 'Знаки препинания',
      hotkey: 'Горячая клавиша Ctrl+Shift+M',
      model: 'GigaAM-v2 CTC · локально',
      hide: 'Свернуть',
    };

    // Card chrome mirrors the composer card: same width cap, radius, surface,
    // hairline stroke and elevation, so the panel reads as a second panel.
    const CSS = [
      '.gvCard{box-sizing:border-box;width:100%;max-width:var(--dsh-composer-card-max-width);',
      'margin:0 auto;display:flex;flex-direction:column;gap:8px;padding:10px 12px;',
      'border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-panel);',
      'background:var(--dsw-specific-input-major);box-shadow:var(--dsw-elevation-soft)}',
      '.gvHead{display:flex;align-items:center;gap:8px;min-width:0}',
      '.gvPill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border:0;',
      'border-radius:9999px;flex:none;background:var(--dsw-specific-selector);',
      'color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer;',
      'transition:background .15s ease,color .15s ease}',
      '@media (hover:hover){.gvPill:hover{background:var(--dsw-alias-interactive-bg-hover-solid);',
      'color:var(--dsw-alias-label-primary)}}',
      '.gvPill:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvIcon{width:26px;height:26px;padding:0;border:0;border-radius:8px;flex:none;display:inline-flex;',
      'align-items:center;justify-content:center;background:transparent;',
      'color:var(--dsw-alias-label-tertiary);cursor:pointer}',
      '@media (hover:hover){.gvIcon:hover{background:var(--dsw-alias-interactive-bg-hover);',
      'color:var(--dsw-alias-label-primary)}}',
      '.gvIcon:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvGrow{flex:1;min-width:0}',
      '.gvWave{display:block;flex:1;width:0;height:22px;min-width:40px;color:var(--dsw-alias-label-secondary)}',
      '.gvText{font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);',
      'max-height:132px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
      '.gvHint{font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}',
      '.gvError{font-size:12px;line-height:17px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}',
      '.gvSettings{display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding-top:2px;font-size:12px;',
      'line-height:16px;color:var(--dsw-alias-label-secondary)}',
      '.gvSetting{display:inline-flex;align-items:center;gap:6px;cursor:pointer}',
      '.gvSetting input{accent-color:var(--dsw-alias-state-business-primary);margin:0}',
    ].join('');

    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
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

    async function toWave(blob) {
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
        return encodeWave(rendered.getChannelData(0));
      } finally { void context.close(); }
    }

    const COMMA_BEFORE = ['но', 'а', 'что', 'чтобы', 'потому что', 'который', 'которая', 'которые', 'если', 'когда', 'или', 'пока', 'хотя', 'поэтому'];

    function formatPhrase(text, punctuation) {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (clean === '') return '';
      if (!punctuation) return clean;
      let out = clean.charAt(0).toUpperCase() + clean.slice(1);
      for (const word of COMMA_BEFORE) {
        out = out.replace(new RegExp('(?<=[а-яёa-z0-9]) ' + word + ' ', 'gi'), (match) => ', ' + match.slice(1));
      }
      return /[.!?…]$/.test(out) ? out : out + '.';
    }

    /** Continuous capture cut into phrases at pauses. */
    class Dictation {
      constructor(transcribe, prefs) {
        this.transcribe = transcribe;
        this.prefs = prefs;
        this.samples = new Float32Array(256);
        this.chunks = [];
        this.silenceMs = 0;
        this.busy = false;
        this.aborted = false;
        this.onPhrase = () => {};
        this.onStatus = () => {};
      }

      async start() {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        this.context = new AudioContext();
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 512;
        this.context.createMediaStreamSource(this.stream).connect(this.analyser);
        this.startPhrase();
        this.timer = setInterval(() => { this.monitor(); }, 100);
      }

      startPhrase() {
        if (typeof MediaRecorder === 'undefined' || this.aborted) return;
        this.chunks = [];
        this.silenceMs = 0;
        const recorder = new MediaRecorder(this.stream);
        recorder.ondataavailable = (event) => { if (event.data.size > 0) this.chunks.push(event.data); };
        recorder.start();
        this.recorder = recorder;
      }

      amplitude() {
        if (!this.analyser) return 0;
        this.analyser.getFloatTimeDomainData(this.samples);
        let sum = 0;
        for (const sample of this.samples) sum += sample * sample;
        return Math.sqrt(sum / this.samples.length);
      }

      monitor() {
        if (this.aborted || this.busy) return;
        if (this.amplitude() < 0.012) this.silenceMs += 100; else this.silenceMs = 0;
        if (this.silenceMs >= this.prefs.get().minPauseMs && this.recorder && this.recorder.state === 'recording') {
          void this.finishPhrase();
        }
      }

      async finishPhrase() {
        const recorder = this.recorder;
        if (!recorder || recorder.state !== 'recording') return;
        this.busy = true;
        const chunks = this.chunks;
        this.chunks = [];
        await new Promise((resolve) => {
          recorder.onstop = () => { resolve(); };
          try { recorder.stop(); } catch { resolve(); }
        });
        this.recorder = undefined;
        if (this.aborted) { this.busy = false; return; }
        this.startPhrase();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (blob.size < 2000) { this.busy = false; return; }
        try {
          const wave = await toWave(blob);
          if (this.aborted) { this.busy = false; return; }
          this.onStatus('transcribing');
          const text = await this.transcribe(wave);
          if (this.aborted) { this.busy = false; return; }
          const phrase = formatPhrase(text, this.prefs.get().punctuation);
          if (phrase !== '') this.onPhrase(phrase);
          this.onStatus('listening');
        } catch (error) {
          if (!this.aborted) this.onStatus('error:' + (error && error.message ? error.message : String(error)));
        } finally { this.busy = false; }
      }

      async stop() {
        const recorder = this.recorder;
        if (recorder && recorder.state === 'recording') await this.finishPhrase();
        this.release();
      }

      release() {
        this.aborted = true;
        clearInterval(this.timer);
        this.timer = undefined;
        try { if (this.recorder && this.recorder.state === 'recording') this.recorder.stop(); } catch { /* stopped */ }
        this.recorder = undefined;
        if (this.stream) this.stream.getTracks().forEach((track) => { track.stop(); });
        this.stream = undefined;
        this.analyser = undefined;
        if (this.context && this.context.state !== 'closed') void this.context.close();
        this.context = undefined;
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
      return h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: 9.25, y: 2.75, width: 5.5, height: 10.5, rx: 2.75, stroke: 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M5.75 11a6.25 6.25 0 0 0 12.5 0', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', { d: 'M12 17.25v3.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }

    function StopIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 12, height: 12, 'aria-hidden': 'true' },
        h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: 'currentColor' }));
    }

    const controller = { toggle: () => {}, mounted: false };

    /** Full-width dictation card above the composer. */
    function DictationCard(props) {
      const { prefs, transcribe, inputActions } = props;
      const [, setRevision] = React.useState(0);
      React.useEffect(() => prefs.subscribe(() => setRevision((value) => value + 1)), [prefs]);
      const [phase, setPhase] = React.useState('idle');
      const [text, setText] = React.useState('');
      const [error, setError] = React.useState('');
      const [warn, setWarn] = React.useState('');
      const [status, setStatus] = React.useState('listening');
      const [showSettings, setShowSettings] = React.useState(false);
      const dictation = React.useRef(undefined);

      const insert = (phrase) => {
        if (!inputActions || typeof inputActions.insertText !== 'function') { setWarn(RU.noInsert); return; }
        try {
          const span = typeof inputActions.captureInsertion === 'function' ? inputActions.captureInsertion() : undefined;
          inputActions.insertText(phrase, span);
          setWarn('');
        } catch (failure) {
          console.warn('[gigaam-voice] insertText failed:', failure);
          setWarn(RU.noInsert);
        }
      };

      const stop = async () => {
        const active = dictation.current;
        dictation.current = undefined;
        if (active) await active.stop();
        setPhase('idle');
      };

      const start = async () => {
        if (dictation.current) return;
        setError(''); setWarn(''); setText('');
        const active = new Dictation(transcribe, prefs);
        active.onPhrase = (phrase) => {
          setText((previous) => (previous === '' ? phrase : previous + ' ' + phrase));
          insert(phrase);
        };
        active.onStatus = (value) => {
          if (value === 'transcribing' || value === 'listening') setStatus(value);
          else if (value.startsWith('error:')) { setStatus('listening'); setError(RU.failed.replace('{message}', value.slice(6))); }
        };
        dictation.current = active;
        setPhase('recording');
        setStatus('listening');
        try { await active.start(); } catch (failure) {
          dictation.current = undefined;
          setPhase('idle');
          setError(RU.failed.replace('{message}', failure && failure.message ? failure.message : String(failure)));
        }
      };

      controller.toggle = () => { if (dictation.current) void stop(); else void start(); };
      React.useEffect(() => {
        controller.mounted = true;
        return () => { controller.mounted = false; controller.toggle = () => {}; };
      }, []);
      React.useEffect(() => () => { const active = dictation.current; dictation.current = undefined; if (active) active.release(); }, []);

      if (prefs.get().visible === false) return null;

      const recording = phase === 'recording';
      const sliders = h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M4 8h10M18 8h2M4 16h2M10 16h10', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }),
        h('circle', { cx: 16, cy: 8, r: 2, stroke: 'currentColor', strokeWidth: 1.9 }),
        h('circle', { cx: 8, cy: 16, r: 2, stroke: 'currentColor', strokeWidth: 1.9 }));
      return h('div', { className: 'gvCard' },
        h('div', { className: 'gvHead' },
          recording
            ? h('button', {
              type: 'button', className: 'gvPill',
              'aria-label': RU.stop, title: RU.stop,
              onClick: () => { void stop(); },
            }, h(StopIcon), RU.stop)
            : h('button', {
              type: 'button', className: 'gvPill',
              'aria-label': RU.start, title: RU.start,
              onClick: () => { void start(); },
            }, h(MicrophoneIcon), RU.title),
          recording && status === 'listening'
            ? h(Waveform, { dictation: dictation.current })
            : h('span', { className: 'gvGrow' }),
          h('button', {
            type: 'button', className: 'gvIcon', 'aria-label': RU.settings, title: RU.settings,
            onClick: () => { setShowSettings((value) => !value); },
          }, sliders),
          h('button', {
            type: 'button', className: 'gvIcon', 'aria-label': RU.hide, title: RU.hide,
            onClick: () => { prefs.set({ visible: false }); },
          }, h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' },
            h('path', { d: 'M6 9l6 6 6-6', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' })))),
        status === 'transcribing' && h('div', { className: 'gvHint' }, RU.transcribing),
        text !== '' && h('div', { className: 'gvText' }, text),
        text === '' && error === '' && !showSettings && !recording && h('div', { className: 'gvHint' }, RU.hint),
        warn !== '' && h('div', { className: 'gvHint' }, warn),
        error !== '' && h('div', { className: 'gvError' }, error),
        showSettings && h('div', { className: 'gvSettings' },
          h('label', { className: 'gvSetting' },
            h('input', {
              type: 'checkbox', checked: prefs.get().punctuation !== false,
              onChange: (event) => { prefs.set({ punctuation: event.target.checked }); },
            }),
            RU.punctuation),
          h('span', { className: 'gvSetting' }, RU.hotkey),
          h('span', { className: 'gvSetting' }, RU.model)));
    }

    function toBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }

    /** Prefer the speech Remote; fall back to this plugin's own local route. */
    function createTranscriber(ctx) {
      return async (wave) => {
        const speech = ctx.get('remote')?.speech;
        if (speech !== undefined) {
          const result = await speech.transcribe({ audioBase64: toBase64(wave), providerId: 'gigaam-local', language: 'ru' });
          if (result && result.ok === true) return String(result.value.text || '');
          throw new Error(result && result.error ? result.error.message : 'speech request failed');
        }
        const response = await fetch('/api/gigaam/transcribe?language=ru', {
          method: 'POST',
          headers: { 'content-type': 'audio/wav', 'x-gigaam-client': '1' },
          body: wave,
        });
        const value = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(value && value.error ? value.error : 'HTTP ' + response.status);
        return String(value.text || '');
      };
    }

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      try {
        ctx.effect(() => ctx.locale.register(NS, { ru: RU, en: RU }), 'gigaam-voice: dictionaries');
        const prefs = createPrefsStore();
        const transcribe = createTranscriber(ctx);
        console.info('[gigaam-voice] card ready (v0.7.0)');

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'gigaam-voice', order: 10, locale: NS,
          inject: (owner) => ({ prefs, transcribe, inputActions: owner && owner.inputActions }),
        }, DictationCard));

        ctx.effect(() => {
          const onKey = (event) => {
            if (!prefs.get().hotkey) return;
            if (!event.ctrlKey || !event.shiftKey || event.altKey) return;
            if (event.code !== 'KeyM') return;
            if (!controller.mounted) return;
            event.preventDefault();
            controller.toggle();
          };
          window.addEventListener('keydown', onKey);
          return () => { window.removeEventListener('keydown', onKey); };
        }, 'gigaam-voice: hotkey');
      } catch (error) {
        console.error('[gigaam-voice] activation failed:', error);
      }
    }

    return { inject, apply };
  },
});
