# @local/dsh-speech-to-text-gigaam

DSH-плагин: локальное распознавание русской и английской речи для кнопки
голосового ввода (бандл Voice Input). Использует открытую модель Сбера
**GigaAM-v2 CTC** через `sherpa-onnx-node` в отдельном воркере-процессе.

## Возможности

- Кнопка микрофона в композере в **стоковом оформлении Voice Input**: круглая
  кнопка-триггер, волна громкости при записи, круглые кнопки «отмена» и
  «готово» — те же размеры и токены темы, что у штатного компонента.
- **Живая диктовка**: речь режется на фразы по паузам, каждая фраза
  распознаётся и сразу вставляется в черновик; последние фразы видны под волной.
- **Авто-знаки препинания**: заглавная буква и точка в конце фразы, запятые
  перед частыми союзами (включается в настройках).
- **Горячая клавиша** `Ctrl+Shift+M` — начать/закончить диктовку.
- Отдельная страница настроек плагина в разделе «Настройки → GigaAM».

## Транспорт

Клиент предпочитает `speech` Remote, если композиция его монтирует; иначе
отправляет фразу на собственный локальный маршрут `POST /api/gigaam/transcribe`
(только локально, требует заголовок `x-gigaam-client: 1`). В Desktop этот
маршрут доступен через протокол `dsh-app://app/…`.

## Установка

**Плагины → Add plugin** → выбрать эту папку (или `plugin_manager install_bundle`
с путём к папке). Требуется включённый бандл `@deepseek-ai/dsh-experimental-voice-input-bundle`.

Патч плагина отключает встроенную строку `ui-voice-input` (слот
`conversation.input.activity` одиночный) и ставит на её место свою, сохраняя
его внешний вид.

## Модель

`%DSH_HOME%\speech-to-text\gigaam\`: `model.int8.onnx` (INT8, ~226 МБ),
`tokens.txt`, `silero_vad.onnx` — из релиза
[sherpa-onnx asr-models](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)
(`sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19`).

## Конфигурация (cordis.patch.yml)

```yaml
- insert:
    - id: gigaam-local
      name: '@local/dsh-speech-to-text-gigaam'
      config:
        dataRoot: !!js dshHomePath('speech-to-text', 'gigaam')
        threads: 3
        featureDim: 64   # 80 для GigaAM-v2, 64 для GigaAM-v4
```

## Замена модели

GigaAM-v4 CTC E2E (рус+англ, с пунктуацией и заглавными): положить её
`model.int8.onnx` + `tokens.txt` из [ai-babai/gigaam-v4-onnx](https://huggingface.co/ai-babai/gigaam-v4-onnx)
в каталог модели и оставить `featureDim: 64`.
