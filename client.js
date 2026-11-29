/**
 * Browser half of the GigaAM voice input: owns the composer's microphone
 * activity (the bundle's own microphone row is disabled), turns speech into
 * sentences at natural pauses, inserts them into the draft through the
 * composer's own insertion action, and exposes its preferences on a dedicated
 * settings page.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-speech-to-text-gigaam',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'gigaam-voice';
    const PREFS_KEY = 'dsh.gigaam-voice.prefs';
    const DEFAULT_PREFS = { punctuation: true, hotkey: true, liveDictation: true, minPauseMs: 700 };

    const LOCALES = {
      ru: {
        dictate: 'Диктовать (GigaAM)',
        start: 'Начать диктовку',
        stop: 'Готово',
        cancel: 'Отмена',
        listening: 'Слушаю…',
        transcribing: 'Распознаю…',
        preparing: 'Готовлю модель…',
        unavailable: 'GigaAM не готов: включите бандл Voice Input и подготовьте модель',
        empty: 'Ничего не распознано',
        failed: 'Не удалось распознать: {message}',
        settingsTitle: 'Голосовой ввод GigaAM',
        settingsDesc: 'Локальное распознавание речи моделью GigaAM (Сбер). Настройки применяются сразу.',
        punctuation: 'Авто-знаки препинания',
        punctuationDesc: 'Заглавная буква в начале фразы и точка в конце. Фраза завершается на паузе.',
        liveDictation: 'Живая диктовка',
        liveDictationDesc: 'Вставлять каждое предложение в поле ввода сразу после паузы.',
        hotkey: 'Горячая клавиша',
        hotkeyDesc: 'Ctrl+Shift+M запускает и останавливает диктовку.',
        model: 'Модель',
        modelDesc: 'GigaAM-v2 CTC (русский), sherpa-onnx, полностью локально.',
      },
      en: {
        dictate: 'Dictate (GigaAM)',
        start: 'Start dictation',
        stop: 'Done',
        cancel: 'Cancel',
        listening: 'Listening…',
        transcribing: 'Transcribing…',
        preparing: 'Preparing the model…',
        unavailable: 'GigaAM is not ready: enable the Voice Input bundle and prepare the model',
        empty: 'Nothing recognized',
        failed: 'Recognition failed: {message}',
        settingsTitle: 'GigaAM voice input',
        settingsDesc: 'Local speech recognition with Sber GigaAM. Preferences apply immediately.',
        punctuation: 'Automatic punctuation',
        punctuationDesc: 'Capitalize each phrase and end it with a period; a pause ends the phrase.',
        liveDictation: 'Live dictation',
        liveDictationDesc: 'Insert each sentence into the draft right after a pause.',
        hotkey: 'Hotkey',
        hotkeyDesc: 'Ctrl+Shift+M starts and stops dictation.',
        model: 'Model',
        modelDesc: 'GigaAM-v2 CTC (Russian), sherpa-onnx, fully local.',
      },
    };

    const CSS = [
      '.gvRow{display:flex;align-items:center;gap:8px;min-height:32px}',
      '.gvBtn{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;',
      'border-radius:9999px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '@media (hover:hover){.gvBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
      '.gvBtn:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px}',
      '.gvBtn[disabled]{opacity:.45;cursor:default}',
      '.gvRec{color:#e5484d}',
      '.gvPanel{display:flex;flex-direction:column;gap:6px;min-width:0;max-width:100%}',
      '.gvLines{display:flex;flex-direction:column;gap:2px;max-height:96px;overflow:auto;font-size:12px;line-height:16px;',
      'color:var(--dsw-alias-label-secondary)}',
      '.gvLine{white-space:pre-wrap;word-break:break-word}',
      '.gvStatus{font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.gvError{font-size:12px;line-height:16px;color:#e5484d}',
      '.gvCard{display:flex;flex-direction:column;gap:14px;padding:4px 0}',
      '.gvCardTitle{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.gvCardDesc{font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}',
      '.gvPref{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}',
      '.gvPrefText{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.gvPrefTitle{font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.gvPrefDesc{font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.gvSwitch{flex:none;position:relative;width:36px;height:20px;border-radius:9999px;border:0;padding:0;cursor:pointer;',
      'background:var(--dsw-alias-border-l3);transition:background .15s ease}',
      '.gvSwitch[aria-checked=true]{background:var(--dsw-alias-label-primary)}',
      '.gvKnob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:9999px;background:#fff;',
      'transition:transform .15s ease}',
      '.gvSwitch[aria-checked=true] .gvKnob{transform:translateX(16px)}',
      '.gvSwitch:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}',
    ].join('');

    /** Load preferences from this browser's storage. */
    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
      } catch { return { ...DEFAULT_PREFS }; }
    }

    /** Persist preferences and notify subscribers. */
    function createPrefsStore() {
      let value = readPrefs();
      const listeners = new Set();
      return {
        get: () => value,
        set(patch) {
          value = { ...value, ...patch };
          try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
          for (const listener of [...listeners]) listener();
        },
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
      };
    }

    /** Encode 16 kHz mono samples as a canonical PCM16 WAV. */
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

    /** Base64 of the recording for the JSON Remote carrier. */
    function audioBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }

    /** Resample one recorded blob to 16 kHz mono WAV bytes. */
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

    /** Format one recognized phrase: optional sentence punctuation and capitalization. */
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

    /**
     * One dictation session: continuous microphone capture cut into phrases at
     * pauses, each phrase transcribed and (optionally) inserted into the draft.
     */    class Dictation {
      constructor(transcribe, prefs) {
        this.transcribe = transcribe;
        this.prefs = prefs;
        this.stream = undefined;
        this.recorder = undefined;
        this.analyser = undefined;
        this.samples = new Float32Array(256);
        this.chunks = [];
        this.timer = undefined;
        this.silenceMs = 0;
        this.aborted = false;
        this.busy = false;
        this.onPhrase = () => {};
        this.onStatus = () => {};
      }

      /** Acquire the microphone and start the first phrase. */
      async start() {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        const context = new AudioContext();
        this.context = context;
        this.analyser = context.createAnalyser();
        this.analyser.fftSize = 512;
        context.createMediaStreamSource(this.stream).connect(this.analyser);
        this.startPhrase();
        this.timer = setInterval(() => { this.monitor(); }, 100);
      }

      /** Begin recording a new phrase from the live stream. */
      startPhrase() {
        if (typeof MediaRecorder === 'undefined' || this.aborted) return;
        this.chunks = [];
        this.silenceMs = 0;
        const recorder = new MediaRecorder(this.stream);
        recorder.ondataavailable = (event) => { if (event.data.size > 0) this.chunks.push(event.data); };
        recorder.start();
        this.recorder = recorder;
      }

      /** Measure the input level and finish the phrase after a long enough pause. */
      monitor() {
        if (this.aborted || !this.analyser || this.busy) return;
        this.analyser.getFloatTimeDomainData(this.samples);
        let sum = 0;
        for (const sample of this.samples) sum += sample * sample;
        const rms = Math.sqrt(sum / this.samples.length);
        if (rms < 0.012) this.silenceMs += 100; else this.silenceMs = 0;
        if (this.silenceMs >= this.prefs.get().minPauseMs && this.recorder && this.recorder.state === 'recording') {
          void this.finishPhrase();
        }
      }

      /** Stop the current phrase, transcribe it, and start the next one. */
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
          const result = await this.transcribe(wave);
          if (this.aborted) { this.busy = false; return; }
          const phrase = formatPhrase(result, this.prefs.get().punctuation);
          if (phrase !== '') this.onPhrase(phrase);
        } catch (error) {
          if (!this.aborted) this.onStatus('error:' + (error && error.message ? error.message : String(error)));
        } finally { this.busy = false; }
      }

      /** Stop capture after transcribing the phrase in progress. */
      async stop() {
        this.aborted = true;
        clearInterval(this.timer);
        this.timer = undefined;
        const recorder = this.recorder;
        if (recorder && recorder.state === 'recording') {
          this.busy = false;
          this.aborted = false;
          await this.finishPhrase();
          this.aborted = true;
        }
        this.release();
      }

      /** Drop the recording and release the microphone. */
      release() {
        this.aborted = true;
        clearInterval(this.timer);
        this.timer = undefined;
        try { if (this.recorder && this.recorder.state === 'recording') this.recorder.stop(); } catch { /* already stopped */ }
        this.recorder = undefined;
        if (this.stream) this.stream.getTracks().forEach((track) => { track.stop(); });
        this.stream = undefined;
        this.analyser = undefined;
        if (this.context && this.context.state !== 'closed') void this.context.close();
        this.context = undefined;
      }
    }

    /** A settings switch row drawn with the host's own tokens. */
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

    /** Dedicated settings page for the plugin. */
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
        h(PrefSwitch, {
          title: t('punctuation'), desc: t('punctuationDesc'), checked: prefs.punctuation,
          onChange: (value) => store.set({ punctuation: value }),
        }),
        h(PrefSwitch, {
          title: t('liveDictation'), desc: t('liveDictationDesc'), checked: prefs.liveDictation,
          onChange: (value) => store.set({ liveDictation: value }),
        }),
        h(PrefSwitch, {
          title: t('hotkey'), desc: t('hotkeyDesc'), checked: prefs.hotkey,
          onChange: (value) => store.set({ hotkey: value }),
        }),
        h('div', { className: 'gvPref' },
          h('div', { className: 'gvPrefText' },
            h('div', { className: 'gvPrefTitle' }, t('model')),
            h('div', { className: 'gvPrefDesc' }, t('modelDesc')))));
    }

    /** Shared handle the hotkey uses to drive the mounted microphone row. */
    const controller = { toggle: () => {}, mounted: false };

    /**
     * Composer microphone row: records, cuts phrases at pauses, and inserts
     * each recognized phrase into the session draft.
     */
    function VoicePanel(props) {
      const { inputActions, locked, onActiveChange, transcribe, prefs } = props;
      const t = typeof props.t === 'function' ? props.t : (key, vars) => {
        const template = LOCALES.ru[key] || key;
        return vars ? template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name]))) : template;
      };
      const [phase, setPhase] = React.useState('idle');
      const [lines, setLines] = React.useState([]);
      const [status, setStatus] = React.useState('');
      const dictation = React.useRef(undefined);
      const expanded = phase !== 'idle';
      React.useLayoutEffect(() => {
        // The composer may omit this callback; a throw here would blank the row.
        try { if (typeof onActiveChange === 'function') onActiveChange(expanded); } catch (error) { console.warn('[gigaam-voice] onActiveChange failed:', error); }
        return () => { try { if (typeof onActiveChange === 'function') onActiveChange(false); } catch { /* ignore */ } };
      }, [expanded, onActiveChange]);

      const insert = (text) => {
        if (!inputActions || typeof inputActions.insertText !== 'function') {
          console.warn('[gigaam-voice] the composer provides no insertText action; transcript kept in the panel')
          return false;
        }
        const span = typeof inputActions.captureInsertion === 'function' ? inputActions.captureInsertion() : undefined;
        try { return inputActions.insertText(text, span) !== false; } catch (error) {
          console.warn('[gigaam-voice] insertText failed:', error)
          return false;
        }
      };

      const stop = async () => {
        const active = dictation.current;
        dictation.current = undefined;
        if (active) await active.stop();
        setPhase('idle');
        setStatus('');
      };

      const start = async () => {
        if (locked || dictation.current) return;
        const active = new Dictation(async (wave) => await transcribe(wave), prefs);
        active.onPhrase = (phrase) => {
          setLines((previous) => [...previous.slice(-4), phrase]);
          if (prefs.get().liveDictation) insert(phrase);
        };
        active.onStatus = (value) => {
          if (value === 'transcribing') setStatus('transcribing');
          else if (value.startsWith('error:')) { setStatus(''); setLines((previous) => [...previous, value.slice(6)]); }
        };
        dictation.current = active;
        setLines([]);
        setStatus('');
        setPhase('recording');
        try {
          await active.start();
        } catch (error) {
          dictation.current = undefined;
          setPhase('idle');
          setLines([t('failed', { message: error && error.message ? error.message : String(error) })]);
        }
      };

      controller.toggle = () => { if (dictation.current) void stop(); else void start(); };
      React.useEffect(() => { controller.mounted = true; return () => { controller.mounted = false; controller.toggle = () => {}; }; }, []);
      React.useEffect(() => () => { const active = dictation.current; dictation.current = undefined; if (active) active.release(); }, []);

      if (!expanded) {
        return h('div', { className: 'gvRow' },
          h('button', {
            type: 'button', className: 'gvBtn', 'aria-label': t('start'), title: t('dictate'),
            disabled: locked, onMouseDown: (event) => { event.preventDefault(); }, onClick: () => { void start(); },
          }, h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', 'aria-hidden': 'true' },
            h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3, fill: 'currentColor' }),
            h('path', { d: 'M5.5 11a6.5 6.5 0 0 0 13 0', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
            h('path', { d: 'M12 17.5V21', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))));
      }

      return h('div', { className: 'gvRow', style: { alignItems: 'flex-start' } },
        h('button', { type: 'button', className: 'gvBtn gvRec', 'aria-label': t('stop'), title: t('stop'), onClick: () => { void stop(); } },
          h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, 'aria-hidden': 'true' },
            h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor' }))),
        h('div', { className: 'gvPanel' },
          h('div', { className: 'gvStatus' }, status === 'transcribing' ? t('transcribing') : t('listening')),
          lines.length > 0 && h('div', { className: 'gvLines' },
            lines.map((line, index) => h('div', { key: index, className: 'gvLine' }, line)))));
    }

    const inject = ['slots', 'locale'];

    /** Post one WAV phrase to the plugin's own local endpoint. */
    async function transcribeWave(wave, language) {
      const response = await fetch('/api/gigaam/transcribe?language=' + encodeURIComponent(language || 'ru'), {
        method: 'POST',
        headers: { 'content-type': 'audio/wav', 'x-gigaam-client': '1' },
        body: wave,
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value && value.error ? value.error : 'HTTP ' + response.status);
      return String(value.text || '');
    }

    /** Register dictionaries, the composer microphone row, the hotkey and the settings page. */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, LOCALES), 'gigaam-voice: dictionaries');
      const t = ctx.locale.bind(NS);
      const prefs = createPrefsStore();
      // Visible in DevTools: confirms which version of this module the page loaded.
      console.info('[gigaam-voice] client ready (v0.2.1)');

      ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
        name: 'conversation.input.activity', locale: NS,
        inject: () => ({
          prefs,
          transcribe: async (wave) => await transcribeWave(wave, 'ru'),
        }),
      }, VoicePanel));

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
