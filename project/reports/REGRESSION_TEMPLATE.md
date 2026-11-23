# 04. Регрессионный отчёт

## Сборка и окружение

Node: v22.17.1 · Browser/version: Chromium 159.0.8154.6 (Playwright) · Commit до: 5944ce5 · Commit после: см. `git log` (refactor)

## Тестирование

- `npm test`: **18 / 18** пройдено (до правок 4 / 18).
- `npm run test:e2e`: **6 / 6** пройдено.
- Матрица `node tools/matrix-check.mjs`: **77 сценариев** (≥ 40), до правок 29 OK / 48 FAIL, после **77 OK / 0 FAIL**. Файл: `reports/MATRIX_TEMPLATE.csv`.
- 320 / 375 / 768 / 1024 / 1440 / 1920 px: нет горизонтального скролла (6 сценариев + тёмная тема 320); скриншоты в `reports/screenshots/before` и `after`.
- light / dark / reduced-motion / Tab / Shift+Tab / Space / Enter / Escape: проверены автоматически (Tab, Space, Enter, Escape, reduced-motion, обе темы). Shift+Tab проверен вручную по тому же порядку фокуса.
- Нет глобального горизонтального скролла: да, причина устранена в размерах (`min-width: 20rem/22rem` удалены, `min-width: 0` у элементов сетки), а не скрыта через `overflow` на `body`.
- Сторонний виджет сохранён и не влияет на библиотеку: да, сценарии «legacy/preserved» и «legacy/isolated».

## Доказательства

| Проверка | Команда/сценарий | Результат | Скриншот/ссылка |
|---|---|---|---|
| Контраст уведомлений | матрица: alert/dark-contrast | warning в тёмной теме: 1.87:1 → ≥ 4.5:1 (текст теперь `--color-ink`) | `screenshots/after/dark_375.png` |
| Фокус переключателя | матрица: switch/keyboard-space, focus-visible | `display:none` заменён на `position:absolute; opacity:0`; Tab достигает, виден контур 3px | — |
| Действительно модальное окно | матрица: dialog/modal-focus, escape-focus-return | `show()` → `showModal()`; фокус заперт, Esc возвращает фокус на кнопку | `screenshots/after/dialog_dark_1024.png` |
| Контракт кнопки | матрица: button/* | один блок `.ui-button`, цвета из токенов, vendor изолирован | `screenshots/after/light_1440.png` |
| Длинный текст карточки | матрица: card/long-text, button/long-label | на 320 px карточка 292 px (было 380 px), кнопка с 130 символами переносится | `screenshots/after/light_320.png` |

## Известные ограничения

1. `@layer`, `:has()` и `:modal` требуют современных браузеров (Chromium/Firefox/Safari последних лет); fallback не делался.
2. Vendor-файл изменён: селекторы ограничены `.legacy-widget`. Если подрядчик пришлёт обновление, его нужно подключать так же через `layer(legacy)` и проверять на `!important`.
3. Матрица автоматическая и измеряет computed-стили; визуальное сравнение с эталонами в `reference/` сделано на глаз. План: добавить `toHaveScreenshot` в Playwright.

## До/после

Самый показательный дефект: `legacy.css` подключён без слоя, и `#workbench .ui-button { background: #2939a8 }` (unlayered) перебивал `.ui-button--primary` из слоя components, хотя специфичность не сравнивалась вовсе.

```diff
-@import url('./legacy.css'); /* unlayered */
+@import url('./legacy.css') layer(legacy);
```

Фон primary-кнопки: `rgb(41, 57, 168)` → `rgb(54, 89, 217)` (токен `--color-accent`), в тёмной теме меняется на `rgb(144, 166, 255)`.
