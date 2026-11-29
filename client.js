/**
 * Browser half of the GigaAM voice input. It adds a live dictation panel beside
 * the composer and a settings page; the bundle's own microphone button keeps its
 * canonical design and stays the primary control.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-speech-to-text-gigaam',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'gigaam-voice';
    const PREFS_KEY = 'dsh.gigaam-voice.prefs';
    const DEFAULT_PREFS = { punctuation: true, hotkey: true, minPauseMs: 700, panel: true };

    const LOCALES = {
      ru: {
        panelTitle: 'Живая диктовка',
        start: 'Начать живую диктовку',
        stop: 'Закончить',
        listening: 'Слушаю…',
        transcribing: 'Распознаю…',
        idle: 'Панель живой диктовки',
        empty: 'Скажите что-нибудь — текст появится здесь и в поле ввода.',
        failed: 'Не удалось распознать: {message}',
        noInsert: 'Черновик недоступен: текст остаётся в панели.',
        settingsTitle: 'Голосовой ввод GigaAM',
        settingsDesc: 'Локальное распознавание речи моделью GigaAM (Сбер). Настройки применяются сразу.',
        punctuation: 'Авто-знаки препинания',
        punctuationDesc: 'Заглавная буква в начале фразы и точка в конце; фраза завершается на паузе.',
        hotkey: 'Горячая клавиша',
        hotkeyDesc: 'Ctrl+Shift+M запускает и останавливает живую диктовку.',
        panel: 'Панель живой диктовки',
        panelDesc: 'Показывать панель с черновиком у поля ввода.',
        model: 'Модель',
        modelDesc: 'GigaAM-v2 CTC (русский), sherpa-onnx, полностью локально.',
      },
      en: {
        panelTitle: 'Live dictation',
        start: 'Start live dictation',
        stop: 'Stop',
        listening: 'Listening…',
        transcribing: 'Transcribing…',
        idle: 'Live dictation panel',
        empty: 'Speak and the text appears here and in the draft.',
        failed: 'Recognition failed: {message}',
        noInsert: 'Draft unavailable: the text stays in the panel.',
        settingsTitle: 'GigaAM voice input',
        settingsDesc: 'Local speech recognition with Sber GigaAM. Preferences apply immediately.',
        punctuation: 'Automatic punctuation',
        punctuationDesc: 'Capitalize each phrase and end it with a period; a pause ends the phrase.',
        hotkey: 'Hotkey',
        hotkeyDesc: 'Ctrl+Shift+M starts and stops live dictation.',
        panel: 'Live dictation panel',
        panelDesc: 'Show the draft panel beside the composer.',
        model: 'Model',
        modelDesc: 'GigaAM-v2 CTC (Russian), sherpa-onnx, fully local.',
      },
    };

    const CSS = [
      '.gvDock{display:flex;flex-direction:column;gap:4px;padding:6px 2px 0;min-width:0}',
      '.gvHead{display:flex;align-items:center;gap:8px;min-width:0}',
      '.gvRound{width:24px;height:24px;padding:0;border:0;border-radius:50%;flex:none;display:inline-flex;',
      'align-items:center;justify-content:center;background:var(--dsw-specific-selector);',
      'color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '@media (hover:hover){.gvRound:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid);',
      'color:var(--dsw-alias-label-primary)}}',
      '.gvRound:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvRound[disabled]{opacity:.45;cursor:default}',
      '.gvLabel{font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap;',
      'overflow:hidden;text-overflow:ellipsis;min-width:0}',
      '.gvWave{display:block;flex:1;width:0;height:18px;min-width:24px;color:var(--dsw-alias-label-secondary)}',
      '.gvText{font-size:12px;line-height:17px;color:var(--dsw-alias-label-primary);max-height:52px;overflow:auto;',
      'white-space:pre-wrap;word-break:break-word;padding-left:32px}',
      '.gvHint{font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary);padding-left:32px}',
      '.gvError{font-size:12px;line-height:17px;color:var(--dsw-alias-state-error-primary);padding-left:32px;',
      'overflow-wrap:anywhere}',
      '.gvCard{display:flex;flex-direction:column;gap:14px;padding:4px 0}',
      '.gvCardTitle{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.gvCardDesc{font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}',
      '.gvPref{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}',
      '.gvPrefText{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.gvPrefTitle{font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.gvPrefDesc{font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.gvSwitch{flex:none;position:relative;width:36px;height:20px;border-radius:9999px;border:0;padding:0;',
      'cursor:pointer;background:var(--dsw-alias-border-l3);transition:background .15s ease}',
      '.gvSwitch[aria-checked=true]{background:var(--dsw-alias-state-business-primary)}',
      '.gvKnob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:9999px;background:#fff;',
      'transition:transform .15s ease}',
      '.gvSwitch[aria-checked=true] .gvKnob{transform:translateX(16px)}',
      '.gvSwitch:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}',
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

    const COMMA_BEFORE = ['но ', 'а ', 'что ', 'чтобы ', 'потому что ', 'который ', 'которая ', 'которые ', 'если ', 'когда '];

    function formatPhrase(text, punctuation) {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (clean === '') return '';
      if (!punctuation) return clean;
      let out = clean.charAt(0).toUpperCase() + clean.slice(1);
      for (const word of COMMA_BEFORE) {
        out = out.replace(new RegExp('(?<=[а-яёa-z0-9]) ' + word, 'gi'), (match) => ', ' + match.slice(1));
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

    /** Live amplitude bars, animated outside React state. */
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

    function StopIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 12, height: 12, 'aria-hidden': 'true' },
        h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: 'currentColor' }));
    }

    function MicrophoneIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: 9.25, y: 2.75, width: 5.5, height: 10.5, rx: 2.75, stroke: 'currentColor', strokeWidth: 1.9 }),
        h('path', { d: 'M5.75 11a6.25 6.25 0 0 0 12.5 0', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }),
        h('path', { d: 'M12 17.25v3.5', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }));
    }

    function PrefSwitch({ title, desc, checked, onChange }) {
      return h('div', { className: 'gvPref' },
        h('div', { className: 'gvPrefText' },
          h('div', { className: 'gvPrefTitle' }, title),
          h('div', { className: 'gvPrefDesc' }, desc)),
        h('button', {
          type: 'button', className: 'gvSwitch', role: 'switch', 'aria-checked': checked ? 'true' : 'false',
          'aria-label': title, onClick: () => { onChange(!checked); },
        }, h('span', { className: 'gvKnob' })));
    }

    function SettingsPage(props) {
      const { store } = props;
      const t = typeof props.t === 'function' ? props.t : (key) => (LOCALES.ru[key] || key);
      const [, setRevision] = React.useState(0);
      React.useEffect(() => store.subscribe(() => setRevision((value) => value + 1)), [store]);
      const prefs = store.get();
      return h('div', { className: 'gvCard' },
        h('div', null,
          h('div', { className: 'gvCardTitle' }, t('settingsTitle')),
          h('div', { className: 'gvCardDesc' }, t('settingsDesc'))),
        h(PrefSwitch, { title: t('punctuation'), desc: t('punctuationDesc'), checked: prefs.punctuation,
          onChange: (value) => store.set({ punctuation: value }) }),
        h(PrefSwitch, { title: t('panel'), desc: t('panelDesc'), checked: prefs.panel,
          onChange: (value) => store.set({ panel: value }) }),
        h(PrefSwitch, { title: t('hotkey'), desc: t('hotkeyDesc'), checked: prefs.hotkey,
          onChange: (value) => store.set({ hotkey: value }) }),
        h('div', { className: 'gvPref' },
          h('div', { className: 'gvPrefText' },
            h('div', { className: 'gvPrefTitle' }, t('model')),
            h('div', { className: 'gvPrefDesc' }, t('modelDesc')))));
    }

    const controller = { toggle: () => {}, mounted: false };

    /** Live draft panel beside the composer; the stock microphone stays untouched. */
    function DictationPanel(props) {
      const { inputActions, prefs } = props;
      const t = typeof props.t === 'function' ? props.t : (key, vars) => {
        const template = LOCALES.ru[key] || key;
        return vars ? template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name]))) : template;
      };
      const [, setRevision] = React.useState(0);
      React.useEffect(() => prefs.subscribe(() => setRevision((value) => value + 1)), [prefs]);
      const [phase, setPhase] = React.useState('idle');
      const [text, setText] = React.useState('');
      const [error, setError] = React.useState('');
      const [warn, setWarn] = React.useState('');
      const [status, setStatus] = React.useState('listening');
      const dictation = React.useRef(undefined);

      const insert = (phrase) => {
        if (!inputActions || typeof inputActions.insertText !== 'function') {
          setWarn(t('noInsert'));
          return;
        }
        try {
          const span = typeof inputActions.captureInsertion === 'function' ? inputActions.captureInsertion() : undefined;
          inputActions.insertText(phrase, span);
          setWarn('');
        } catch (failure) {
          console.warn('[gigaam-voice] insertText failed:', failure);
          setWarn(t('noInsert'));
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
        const active = new Dictation(async (wave) => await transcribeWave(props.ctx, wave, 'ru'), prefs);
        active.onPhrase = (phrase) => {
          setText((previous) => (previous === '' ? phrase : previous + ' ' + phrase));
          insert(phrase);
        };
        active.onStatus = (value) => {
          if (value === 'transcribing' || value === 'listening') setStatus(value);
          else if (value.startsWith('error:')) { setStatus('listening'); setError(t('failed', { message: value.slice(6) })); }
        };
        dictation.current = active;
        setPhase('recording');
        setStatus('listening');
        try { await active.start(); } catch (failure) {
          dictation.current = undefined;
          setPhase('idle');
          setError(t('failed', { message: failure && failure.message ? failure.message : String(failure) }));
        }
      };

      controller.toggle = () => { if (dictation.current) void stop(); else void start(); };
      React.useEffect(() => {
        controller.mounted = true;
        return () => { controller.mounted = false; controller.toggle = () => {}; };
      }, []);
      React.useEffect(() => () => { const active = dictation.current; dictation.current = undefined; if (active) active.release(); }, []);

      if (prefs.get().panel === false) return null;

      return h('div', { className: 'gvDock' },
        h('div', { className: 'gvHead' },
          h('button', {
            type: 'button', className: 'gvRound',
            'aria-label': phase === 'recording' ? t('stop') : t('start'),
            title: phase === 'recording' ? t('stop') : t('start'),
            onClick: () => { if (dictation.current) void stop(); else void start(); },
          }, phase === 'recording' ? h(StopIcon) : h(MicrophoneIcon)),
          phase === 'recording' && status === 'listening'
            ? h(Waveform, { dictation: dictation.current })
            : h('span', { className: 'gvLabel' }, t('panelTitle'))),
        text !== '' && h('div', { className: 'gvText' }, text),
        text === '' && phase === 'idle' && error === '' && h('div', { className: 'gvHint' }, t('empty')),
        warn !== '' && h('div', { className: 'gvHint' }, warn),
        error !== '' && h('div', { className: 'gvError' }, error));
    }

    /** Base64 of one recording, for the speech Remote carrier. */
    function toBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }

    /**
     * Transcribe one WAV phrase: prefer the speech Remote the Voice Input bundle
     * mounts, otherwise fall back to this plugin's own local route.
     */
    async function transcribeWave(ctx, wave, language) {
      const speech = ctx.get('remote')?.speech;
      if (speech !== undefined) {
        const result = await speech.transcribe({ audioBase64: toBase64(wave), providerId: 'gigaam-local', language });
        if (result && result.ok === true) return String(result.value.text || '');
        throw new Error(result && result.error ? result.error.message : 'speech request failed');
      }
      const response = await fetch('/api/gigaam/transcribe?language=' + encodeURIComponent(language || 'ru'), {
        method: 'POST',
        headers: { 'content-type': 'audio/wav', 'x-gigaam-client': '1' },
        body: wave,
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value && value.error ? value.error : 'HTTP ' + response.status);
      return String(value.text || '');
    }

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, LOCALES), 'gigaam-voice: dictionaries');
      const t = ctx.locale.bind(NS);
      const prefs = createPrefsStore();
      console.info('[gigaam-voice] panel + settings ready (v0.5.0)');

      // List slot beside the composer: the bundle's own microphone keeps its seat.
      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
        name: 'conversation.composer.dock', locale: NS,
        inject: () => ({ prefs, ctx, t }),
      }, DictationPanel));

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section', id: 'gigaam-voice', order: 60, label: () => t('settingsTitle'), locale: NS,
        inject: () => ({ store: prefs }),
      }, SettingsPage));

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
    }

    return { inject, apply };
  },
});
