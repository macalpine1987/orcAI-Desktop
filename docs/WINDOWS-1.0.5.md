# orcAI Desktop · реализовать поведение 1.0.5 на Windows

Единая инструкция для Cursor / разработчика на **Windows**: довести Windows-ветку до поведения macOS **1.0.5**, не меняя номер версии Windows-сборки и не копируя macOS-скрипты сборки.

Этот файл — **входная точка и полный журнал дельты 1.0.4 → 1.0.5**. Если Windows ещё не на паритете с **1.0.4**, сначала закрыть [`WINDOWS-1.0.4.md`](./WINDOWS-1.0.4.md) / журнал §1–§86 (если файлы есть в архиве handoff), затем применить §87–§92 ниже.

Файл не входит в справку приложения (`docs/manual/`). Не добавлять в `tauri.conf.json`.

macOS-штамп этой дельты: `/tmp/orcAI Desktop.app` (CFBundleShortVersionString **1.0.5**), baseline `/tmp/orcai-desktop-baseline-v1.0.5-{src,app}`. Откат исходников до 1.0.4: `/tmp/orcai-rollback-to-v1.0.4.sh`.

---

## 1. GitHub — источник истины

Репозиторий: [macalpine1987/orcAI-Desktop](https://github.com/macalpine1987/orcAI-Desktop)

| Роль | Ссылка / значение |
|------|-------------------|
| База (поведение 1.0.4) | тег [`v1.0.4`](https://github.com/macalpine1987/orcAI-Desktop/releases/tag/v1.0.4) · коммит рабочей копии до дельты: `5a03ea4` |
| Цель (поведение 1.0.5) | macOS Lab **1.0.5** (на момент написания правки могут быть ещё не запушены; смотреть эту рабочую копию / будущий тег `v1.0.5`) |
| Release + DMG | только macOS-поставка |

Сравнивать после появления тега:

```bash
git fetch https://github.com/macalpine1987/orcAI-Desktop.git tag v1.0.4 tag v1.0.5
git diff --name-status v1.0.4 v1.0.5
```

Пока тега нет — переносить по спискам файлов и описаниям §87–§92 из этой копии.

---

## 2. Как переносить (не слепой checkout)

**Запрещено:** `git checkout` всего дерева тега; полный merge `main` без разбора; копирование `scripts/build-macos-release.sh` / embed-python / AUTONOMY GATE macOS.

Версию в `package.json` / `Cargo.toml` / `tauri.conf.json` / README **не** поднимать до `1.0.5` только ради паритета с macOS (на macOS bump — штамп релиза).

Цикл:

```bash
# точечный diff / показ файла из macOS-снимка или тега
git diff v1.0.4 v1.0.5 -- apps/ui/src/hooks/useProjectRecordingActions.ts
git show v1.0.5:apps/ui/src/lib/projectImportQueue.ts
```

Переносить **поведение**, сохраняя Windows-правки (пути, DirectML, WebView2, инсталлятор, `shell_reveal` через Explorer).

---

## 3. Жёстко не переносить (macOS-only)

| Тема | Почему |
|------|--------|
| `src-tauri/src/ui_http/**`, `sidecar_http_exchange`, `sidecarFetch` / `installSidecarFetchProxy()` | Обход **WKWebView**. На Windows — обычный `fetch` |
| `macos_reveal_open_args` | Свой «показать в папке» |
| `scripts/build-macos-release.sh`, embed/verify Python, AUTONOMY GATE `.app` | Автономность macOS |
| DMG / Gatekeeper | Только macOS |
| Форк orcAI | pip dependency |

Команда **`shell_collect_matching_files`** — **переносить**: чистый Rust `std::fs`, кроссплатформенная (нужна для drop папок).

---

## 4. Каталог дельты 1.0.5 (§87–§92)

| § | Кратко |
|---|--------|
| **87** | Главная: стабильный пульс Monitor + LED шага плана (без дрожания на poll) |
| **88** | Задачи / Recent: у `pending` Duration = «—»; тикает только `running` |
| **89** | Проекты: очередь импорта WAV/TXT с LED по файлам + прогресс |
| **90** | Drop папки: рекурсивный сбор `.wav` / `.txt` + сообщения пустой папки в шапке |
| **91** | Дубликаты импорта: не создавать `name_1.*`; skip + локализованное «дубликат» |
| **92** | i18n RU/EN, CSS очереди, ACL Tauri, тесты |

Ниже — полное описание для переноса.

---

## 5. Порядок внедрения

1. §87–§88 (Home / Jobs) — независимы от Projects.
2. §91 (sidecar duplicate) + §90 (Tauri collect) — фундамент импорта.
3. §89 (очередь UI) + §92 (локали / CSS / тесты).
4. Ручная проверка: drop папки, mixed formats, повторный импорт того же имени, пульс рейки на Главной.

---

## §87. Главная · стабильный пульс Monitor + LED плана

**Проблема:** при опросе статуса плана `animation-delay` (`--home-wizard-pulse-delay`) пересчитывался на каждый poll → CSS-анимация пульса перезапускалась (дрожание лампы монитора и LED running-шага).

**Поведение:** выставлять `--home-wizard-pulse-delay` **один раз**, когда появляется рейка плана (`showWizardPlan`). Не зависеть от `wizardPlanSteps` / `monitorLive`. При скрытии рейки — `removeProperty`.

Файлы:

- `apps/ui/src/pages/home/HomeProjectCard.tsx`
- `apps/ui/src/pages/home/HomeProjectCard.test.tsx` — «keeps pulse-delay stable across plan step poll updates»
- `apps/ui/src/lib/ek4HomeGate.test.ts` (если строковый гейт смотрит в карточку)
- `apps/ui/src/pages/home/HomeWizardPlanRail.tsx` — автоскролл только по `focusId` (без лишних deps)

---

## §88. Задачи / Recent · Duration для pending

**Поведение:** в таблице **Задачи** и блоке недавних на **Главной** у статуса `pending` в колонке Duration всегда «—». Живые часы (`useNowSec`) только пока есть хотя бы одна задача `running`.

Файлы:

- `apps/ui/src/pages/JobsPage.tsx`
- `apps/ui/src/pages/home/HomeRecentJobs.tsx`
- `apps/ui/src/pages/home/HomeRecentJobs.test.tsx`

---

## §89. Проекты · очередь импорта с индикацией по файлам

**Поведение:**

- При импорте WAV или TXT сразу показывается панель очереди (над empty-state или над таблицей).
- Каждый файл: LED (`queued` / `running` / `done` / `error` / duplicate) + имя + статус.
- Общий прогресс `done/total` и полоса.
- WAV: статусы обновляются из логов job (`[i/n] name`, `OK`, `Failed:`).
- TXT: один API-вызов на файл (последовательный цикл), чтобы UI видел прогресс.
- **Отменить** во время активного импорта; после завершения — **Скрыть**.
- Аннотации: `paired` / unpaired в статусе done при наличии.

Файлы (новые):

- `apps/ui/src/lib/projectImportQueue.ts`
- `apps/ui/src/lib/projectImportQueue.test.ts`
- `apps/ui/src/components/projects/ProjectImportQueuePanel.tsx`

Файлы (изменённые):

- `apps/ui/src/hooks/useProjectRecordingActions.ts`
- `apps/ui/src/hooks/useProjectsPageModel.ts`
- `apps/ui/src/pages/ProjectsPage.tsx`
- `apps/ui/src/components/projects/ProjectRecordingsTab.tsx`
- `apps/ui/src/components/projects/ProjectAnnotationsTab.tsx`
- `apps/ui/src/styles/projects-studio.css` — блок `.ps-import-queue*`
- `apps/ui/src/lib/importProjectAudio.ts` — `onJobUpdate` / `shouldCancel` уже используются очередью

i18n: `projects.studio.importQueue.*` (см. §92).

---

## §90. Drop папки с WAV / TXT

**Поведение:**

- В drop-зону **Записей** / **Аннотаций** можно перетащить **папку** (и смесь файлов + папок).
- Хост рекурсивно собирает файлы нужного расширения (глубина ≤ 12, лимит ≤ 10 000).
- Пропускать: симлинки, `__MACOSX`, скрытые каталоги (имя с `.`), пакеты `.app`.
- Чужие форматы **внутри** папки молча игнорируются, если есть хотя бы один нужный файл.
- Папка без нужных файлов → сообщение в **шапке** (`audioImport.folderNoWavOne` / `folderNoTxtOne` или Many).
- Плоский drop чужих файлов (без папок) — прежние `wavOnly*` / `txtOnly*`.
- Для аннотаций: если в папке только `*_predicted.txt` / `*_filtered.txt` — фраза «сначала переименуйте», не «папка пуста».
- Подсказки empty-state обновлены («файлы или папка»).

Файлы (новые):

- `apps/ui/src/platform/collectMatchingFiles.ts` — `invoke("shell_collect_matching_files")`
- `apps/ui/src/lib/prepareImportDropPaths.ts` (+ `.test.ts`)

Файлы (Rust — **переносить**):

- `src-tauri/src/commands/shell_cmds.rs` — `collect_matching_files`, `shell_collect_matching_files`, unit-тесты
- `src-tauri/src/lib.rs` — зарегистрировать команду
- `src-tauri/permissions/allow-shell-helpers.toml` — добавить `shell_collect_matching_files`

Файлы (изменённые):

- `apps/ui/src/lib/importFormatNotice.ts` — `formatFolderNoWavNotice` / `formatFolderNoAnnotationsNotice`
- `apps/ui/src/hooks/useProjectRecordingActions.ts` — через `prepareWavImportDropPaths` / `prepareAnnotationImportDropPaths`

Вне Tauri (чистый Vite) collect возвращает пути как есть (папки не разворачиваются).

---

## §91. Дубликаты при копировании WAV / TXT

**Было:** при совпадении basename тихо создавались `file_1.wav` / `file_1.txt` → ломалась пара stem WAV↔TXT.

**Стало:**

- Тот же basename уже в `recordings/` или `annotations/` → **не копировать**, ошибка машины `duplicate`.
- Сравнение имени **case-insensitive** (APFS / типичный NTFS).
- Внутри одной порции два файла с одним именем → второй `duplicate`.
- Если source уже является файлом проекта (тот же resolve) — идемпотентный успех без копии.
- Существующий файл **не** перезаписывается.
- UI: локализация `audioImport.duplicate`; в очереди статус «дубликат» / `duplicate`; в шапке partial-import переводит код.

Файлы:

- `apps/sidecar/src/orcai_desktop_sidecar/project_recordings_io.py` — `DUPLICATE_IMPORT_ERROR`, отказ вместо `_unique_destination`
- `apps/sidecar/src/orcai_desktop_sidecar/project_studio_annotations.py` — отказ вместо `_unique_annotation_dest`
- `apps/sidecar/src/orcai_desktop_sidecar/project_registry.py` / `project_studio.py` — экспорт без `_unique_*`
- `apps/sidecar/tests/test_audio_import.py`, `apps/sidecar/tests/test_project_studio.py`
- `apps/ui/src/lib/importProjectAudio.ts` — `formatImportFailureReason`
- `apps/ui/src/components/projects/ProjectImportQueuePanel.tsx` — `statusDuplicate`

---

## §92. i18n, ACL, тесты

### Локали

`apps/ui/public/locales/{ru,en}/*.json`:

- `audioImport.folderNoWavOne` / `folderNoWavMany` / `folderNoTxtOne` / `folderNoTxtMany` / `duplicate`
- `projects.studio.importQueue.*` (`titleWav`, `titleAnn`, `progress`, `cancel`, `cancelling`, `dismiss`, статусы, `statusDuplicate`, `errorsFoot`)
- `projects.studio.empty.dropHint` / `annotations.dropHint` — упоминание папки

### Тесты (минимум на Windows)

```text
apps/ui: projectImportQueue, prepareImportDropPaths, importFormatNotice, importProjectAudio,
         HomeProjectCard (pulse), HomeRecentJobs (pending Duration), ek5ProjectsGate
apps/sidecar: test_audio_import.TestImportAudioDuplicates,
              ProjectStudioTests.test_import_annotations_rejects_duplicate_basename
src-tauri: cargo test collect_matching_files
```

Python для sidecar: **3.11** с orcAI (не системный 3.13). При numba: `NUMBA_CACHE_DIR` (как в §28 журнала 1.0.4).

---

## 6. Полный список путей дельты 1.0.5

```
README.md                                          # только номер 1.0.5 на macOS — на Windows не бампать
apps/sidecar/src/orcai_desktop_sidecar/project_recordings_io.py
apps/sidecar/src/orcai_desktop_sidecar/project_registry.py
apps/sidecar/src/orcai_desktop_sidecar/project_studio.py
apps/sidecar/src/orcai_desktop_sidecar/project_studio_annotations.py
apps/sidecar/tests/test_audio_import.py
apps/sidecar/tests/test_project_studio.py
apps/ui/public/locales/en/en.json
apps/ui/public/locales/ru/ru.json
apps/ui/src/components/projects/ProjectAnnotationsTab.tsx
apps/ui/src/components/projects/ProjectImportQueuePanel.tsx   # NEW
apps/ui/src/components/projects/ProjectRecordingsTab.tsx
apps/ui/src/hooks/useProjectRecordingActions.ts
apps/ui/src/hooks/useProjectsPageModel.ts
apps/ui/src/lib/ek4HomeGate.test.ts
apps/ui/src/lib/importFormatNotice.ts
apps/ui/src/lib/importFormatNotice.test.ts
apps/ui/src/lib/importProjectAudio.ts
apps/ui/src/lib/importProjectAudio.test.ts
apps/ui/src/lib/prepareImportDropPaths.ts                      # NEW
apps/ui/src/lib/prepareImportDropPaths.test.ts                 # NEW
apps/ui/src/lib/projectImportQueue.ts                          # NEW
apps/ui/src/lib/projectImportQueue.test.ts                     # NEW
apps/ui/src/platform/collectMatchingFiles.ts                   # NEW
apps/ui/src/pages/JobsPage.tsx
apps/ui/src/pages/ProjectsPage.tsx
apps/ui/src/pages/home/HomeProjectCard.tsx
apps/ui/src/pages/home/HomeProjectCard.test.tsx
apps/ui/src/pages/home/HomeRecentJobs.tsx
apps/ui/src/pages/home/HomeRecentJobs.test.tsx
apps/ui/src/pages/home/HomeWizardPlanRail.tsx
apps/ui/src/styles/projects-studio.css
src-tauri/src/commands/shell_cmds.rs
src-tauri/src/lib.rs
src-tauri/permissions/allow-shell-helpers.toml
# version pins (macOS only — не копировать ради номера):
# package.json, apps/ui/package.json, src-tauri/{Cargo.toml,Cargo.lock,tauri.conf.json}
```

---

## 7. Критерии готовности Windows (1.0.5)

- [ ] §87: пульс лампы/LED на Главной не дёргается при poll плана
- [ ] §88: pending Duration = «—» на Задачах и Recent
- [ ] §89: очередь импорта видна сразу, LED по файлам, отмена / скрыть
- [ ] §90: drop папки собирает wav/txt; пустая папка → текст в шапке; `shell_collect_matching_files` в ACL
- [ ] §91: повторный импорт того же имени → duplicate, нет `*_1.wav` / `*_1.txt`
- [ ] WKWebView-мост **не** перенесён
- [ ] `ui:test` + sidecar unittest по модулям выше зелёные на Python 3.11
- [ ] Номер версии Windows-сборки **не** обязан совпадать с 1.0.5

---

## 8. Быстрый старт для агента на Windows

1. Открыть этот файл (`docs/WINDOWS-1.0.5.md`).
2. Убедиться, что база ≥ поведения 1.0.4 (§1–§86).
3. Перенести §87→§92 по спискам файлов; Rust collect — обязательно.
4. Не копировать macOS build / AUTONOMY GATE / `ui_http`.
5. Прогнать тесты §92 и ручной сценарий drop папки + дубликат.

Вопросы по старому журналу 1.0.4 — архив handoff / [`WINDOWS-1.0.4.md`](./WINDOWS-1.0.4.md), если восстановлен рядом.
