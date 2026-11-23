/* Автоматическая проверка матрицы «вариант × состояние × тема × ширина».
   Запуск:  node tools/matrix-check.mjs <URL_до> <URL_после>
   Каждый сценарий измеряется в реальном Chromium (computed styles, клавиатура, фокус) на ОБЕИХ версиях,
   результат записывается в reports/MATRIX_TEMPLATE.csv (Факт_до / Факт_после / OK|FAIL). */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const [urlBefore, urlAfter] = process.argv.slice(2);
if (!urlBefore || !urlAfter) { console.error('usage: node tools/matrix-check.mjs <before-url> <after-url>'); process.exit(1); }

const hex = (h) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const C = {
  light: { accent: '#3659d9', accentHover: '#2344be', ink: '#18233f', muted: '#56647d', border: '#d5dbea', surface: '#ffffff', surfaceAlt: '#f8f9ff', danger: '#bb283a', dangerBg: '#fff0f2', dangerSolid: '#b42336', dangerSolidHover: '#971d2a', successBg: '#e8f9f0' },
  dark: { accent: '#90a6ff', accentHover: '#b0befd', ink: '#eef3ff', muted: '#bcc8dc', border: '#3d4b66', surface: '#18243d', surfaceAlt: '#202e4a', danger: '#ff9dab', dangerBg: '#572635', dangerSolid: '#ff9dab', dangerSolidHover: '#ffb9c3', successBg: '#174438' },
};
for (const t of Object.values(C)) for (const k of Object.keys(t)) t[k] = hex(t[k]);
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

const browser = await chromium.launch();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(url, { theme = 'light', width = 1440, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference', colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  await wait(350);
  return { page, ctx };
}
const css = (page, sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);
async function tabTo(page, selector, max = 80) {
  await page.evaluate(() => document.activeElement?.blur?.());
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return i;
  }
  return -1;
}
const lum = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const fx = (n) => Number(n).toFixed(2);

const S = [];
const add = (component, variant, state, theme, width, expected, fn, opts = {}) => S.push({ component, variant, state, theme, width, expected, fn, opts });

/* ===== 14 строк из шаблона ===== */
add('button', 'primary', 'default', 'light', 1440, 'Фон primary = токен accent (#3659d9), одинаков везде', async (p, t) => { const bg = await css(p, '#buttons .ui-button--primary', 'backgroundColor'); return [bg === C[t].accent, `bg=${bg}`]; });
add('button', 'primary', 'focus-visible', 'dark', 375, 'При Tab виден контур 3px (не none)', async (p) => { const n = await tabTo(p, '#buttons .ui-button--primary'); const o = await css(p, '#buttons .ui-button--primary', 'outlineStyle') + ' ' + await css(p, '#buttons .ui-button--primary', 'outlineWidth'); return [n > 0 && !o.startsWith('none') && o.endsWith('3px'), `tab#${n}, outline=${o}`]; });
add('button', 'danger', 'hover', 'light', 768, 'Hover danger = токен danger-solid-hover (#971d2a)', async (p, t) => { await p.hover('#buttons .ui-button--danger'); await wait(350); const bg = await css(p, '#buttons .ui-button--danger', 'backgroundColor'); return [bg === C[t].dangerSolidHover, `bg=${bg}`]; });
add('button', 'secondary', 'disabled', 'dark', 320, 'Нативный disabled: клик не срабатывает, opacity .45, cursor not-allowed', async (p) => { const sel = '#buttons button[disabled]'; await p.locator(sel).evaluate((el) => { window.__c = 0; el.addEventListener('click', () => window.__c++); }); await p.locator(sel).click({ force: true }).catch(() => {}); const c = await p.evaluate(() => window.__c); const op = await css(p, sel, 'opacity'); const cur = await css(p, sel, 'cursor'); return [c === 0 && op === '0.45' && cur === 'not-allowed', `clicks=${c}, opacity=${op}, cursor=${cur}`]; });
add('field', 'email', 'untouched-invalid', 'light', 1440, 'До взаимодействия рамка нейтральная (нет красной ошибки)', async (p, t) => { const b = await css(p, '#user-email', 'borderTopColor'); return [b === C[t].border, `border=${b}`]; });
add('field', 'email', 'invalid-after-blur', 'dark', 375, 'После blur: aria-invalid=true и рамка = токен danger', async (p, t) => { await p.focus('#user-email'); await p.locator('#user-email').blur(); await wait(300); const a = await p.getAttribute('#user-email', 'aria-invalid'); const b = await css(p, '#user-email', 'borderTopColor'); return [a === 'true' && b === C[t].danger, `aria-invalid=${a}, border=${b}`]; });
add('card', 'featured', 'long-text', 'light', 320, 'Карточка не шире экрана 320 px, нет горизонтального скролла', async (p) => { const r = await p.locator('.ui-card--featured').evaluate((el) => { const b = el.getBoundingClientRect(); return { right: Math.round(b.right), sw: document.documentElement.scrollWidth }; }); return [r.right <= 320 && r.sw <= 321, `card.right=${r.right}, scrollWidth=${r.sw}`]; });
add('card', 'default', 'nested-alert', 'dark', 375, 'Вложенный alert не наследует стили карточки: p = 13.28px и цвет ink', async (p, t) => { const sel = '.ui-card .ui-alert p'; const fs = await css(p, sel, 'fontSize'); const col = await css(p, sel, 'color'); return [fs === '13.28px' && col === C[t].ink, `font-size=${fs}, color=${col}`]; });
add('tag', 'danger', 'static', 'light', 375, 'Метка danger: фон danger-bg и текст danger, не стиль кнопки', async (p, t) => { const bg = await css(p, '#tags .ui-tag--danger', 'backgroundColor'); const col = await css(p, '#tags .ui-tag--danger', 'color'); return [bg === C[t].dangerBg && col === C[t].danger, `bg=${bg}, color=${col}`]; });
add('alert', 'warning', 'dark-contrast', 'dark', 375, 'Контраст текста на warning-alert ≥ 4.5:1', async (p) => { const col = await css(p, '.alerts-stack .ui-alert--warning p', 'color'); const bg = await css(p, '.alerts-stack .ui-alert--warning', 'backgroundColor'); const c = contrast(col, bg); return [c >= 4.5, `text=${col}, bg=${bg}, contrast=${fx(c)}`]; });
add('switch', 'enabled', 'keyboard-space', 'light', 375, 'Tab доходит до переключателя, пробел переключает', async (p) => { const n = await tabTo(p, '#switch-autosave'); if (n > 0) await p.keyboard.press('Space'); const ch = await p.locator('#switch-autosave').isChecked(); return [n > 0 && ch, `tab#${n}, checked=${ch}`]; });
add('switch', 'disabled', 'tab-skip', 'dark', 375, 'Заблокированный переключатель пропускается по Tab', async (p) => { const n = await tabTo(p, '#switch-locked'); const d = await p.locator('#switch-locked').isDisabled(); return [n === -1 && d, `reached=${n !== -1}, disabled=${d}`]; });
add('dialog', 'open', 'modal-focus', 'light', 1024, 'Диалог модальный (:modal), фокус Tab не уходит под окно', async (p) => { await p.click('#open-dialog'); const m = await p.locator('#settings-dialog').evaluate((d) => d.matches(':modal')); for (let i = 0; i < 8; i++) await p.keyboard.press('Tab'); const inside = await p.evaluate(() => document.querySelector('#settings-dialog').contains(document.activeElement)); return [m && inside, `:modal=${m}, focus inside after 8 Tab=${inside}`]; });
add('dialog', 'closed', 'escape-focus-return', 'dark', 375, 'Esc закрывает окно и возвращает фокус на кнопку-триггер', async (p) => { await p.click('#open-dialog'); await p.keyboard.press('Escape'); await wait(200); const open = await p.locator('#settings-dialog').evaluate((d) => d.open); const id = await p.evaluate(() => document.activeElement?.id); return [!open && id === 'open-dialog', `open=${open}, activeElement=#${id}`]; });

/* ===== Кнопки ===== */
add('button', 'primary', 'default', 'dark', 1440, 'Фон primary берёт токен тёмной темы', async (p, t) => { const bg = await css(p, '#buttons .ui-button--primary', 'backgroundColor'); return [bg === C[t].accent, `bg=${bg}`]; });
add('button', 'primary', 'hover', 'light', 1440, 'Hover primary = accent-hover', async (p, t) => { await p.hover('#buttons .ui-button--primary'); await wait(350); const bg = await css(p, '#buttons .ui-button--primary', 'backgroundColor'); return [bg === C[t].accentHover, `bg=${bg}`]; });
add('button', 'primary', 'active', 'light', 1440, 'При нажатии кнопка не смещена (transform none)', async (p) => { const b = await p.locator('#buttons .ui-button--primary').first().boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await wait(300); const tr = await css(p, '#buttons .ui-button--primary', 'transform'); await p.mouse.up(); return [tr === 'none' || tr === 'matrix(1, 0, 0, 1, 0, 0)', `transform=${tr}`]; });
add('button', 'primary', 'padding-in-workbench', 'light', 1440, 'Padding кнопки в #workbench совпадает с padding вне стенда (нет утечки vendor)', async (p) => { const a = await css(p, '#buttons .ui-button--primary', 'paddingLeft'); const b = await css(p, '.hero__actions .ui-button--primary', 'paddingLeft'); return [a === b, `workbench=${a}, hero=${b}`]; });
add('button', 'primary', 'border-radius', 'light', 375, 'Радиус скругления = токен radius-md (12px), глобальный button{} не сбрасывает его', async (p) => { const r = await css(p, '#buttons .ui-button--primary', 'borderTopLeftRadius'); return [r === '12px', `radius=${r}`]; });
add('button', 'secondary', 'default', 'light', 1440, 'Secondary: рамка = токен border', async (p, t) => { const b = await css(p, '#buttons .ui-button--secondary', 'borderTopColor'); return [b === C[t].border, `border=${b}`]; });
add('button', 'secondary', 'hover', 'dark', 1440, 'Hover secondary = surface-alt', async (p, t) => { await p.hover('#buttons .ui-button--secondary'); await wait(350); const bg = await css(p, '#buttons .ui-button--secondary', 'backgroundColor'); return [bg === C[t].surfaceAlt, `bg=${bg}`]; });
add('button', 'ghost', 'default', 'light', 1440, 'Ghost: прозрачный фон', async (p) => { const bg = await css(p, '#buttons .ui-button--ghost', 'backgroundColor'); return [bg === TRANSPARENT, `bg=${bg}`]; });
add('button', 'ghost', 'hover', 'light', 1440, 'Hover ghost = surface-alt', async (p, t) => { await p.hover('#buttons .ui-button--ghost'); await wait(350); const bg = await css(p, '#buttons .ui-button--ghost', 'backgroundColor'); return [bg === C[t].surfaceAlt, `bg=${bg}`]; });
add('button', 'danger', 'default', 'light', 1440, 'Danger: фон = danger-solid (#b42336), без принудительного перекрытия', async (p, t) => { const bg = await css(p, '#buttons .ui-button--danger', 'backgroundColor'); return [bg === C[t].dangerSolid, `bg=${bg}`]; });
add('button', 'danger', 'default', 'dark', 1440, 'Danger в тёмной теме берёт тёмный токен', async (p, t) => { const bg = await css(p, '#buttons .ui-button--danger', 'backgroundColor'); return [bg === C[t].dangerSolid, `bg=${bg}`]; });
add('button', 'danger', 'focus-visible', 'dark', 375, 'Danger при Tab: виден контур 3px', async (p) => { const n = await tabTo(p, '#buttons .ui-button--danger'); const ow = await css(p, '#buttons .ui-button--danger', 'outlineWidth'); const os = await css(p, '#buttons .ui-button--danger', 'outlineStyle'); return [n > 0 && os !== 'none' && ow === '3px', `tab#${n}, outline=${os} ${ow}`]; });
add('button', 'danger', 'contrast', 'dark', 375, 'Контраст текста danger-кнопки ≥ 4.5:1', async (p) => { const c = contrast(await css(p, '#buttons .ui-button--danger', 'color'), await css(p, '#buttons .ui-button--danger', 'backgroundColor')); return [c >= 4.5, `contrast=${fx(c)}`]; });
add('button', 'primary', 'contrast', 'light', 1440, 'Контраст текста primary ≥ 4.5:1', async (p) => { const c = contrast(await css(p, '#buttons .ui-button--primary', 'color'), await css(p, '#buttons .ui-button--primary', 'backgroundColor')); return [c >= 4.5, `contrast=${fx(c)}`]; });
add('button', 'sizes', 'sm<md<lg', 'light', 1440, 'Высоты: sm < обычная < lg', async (p) => { const h = await p.evaluate(() => ['.ui-button--sm', '#buttons .ui-button--primary:not(.ui-button--sm):not(.ui-button--lg)', '.ui-button--lg'].map((s) => document.querySelector('#buttons ' + s.replace('#buttons ', '')).getBoundingClientRect().height)); return [h[0] < h[1] && h[1] < h[2], `sm=${fx(h[0])}, md=${fx(h[1])}, lg=${fx(h[2])}`]; });
add('button', 'primary', 'disabled', 'light', 1440, 'Disabled: клик не срабатывает, opacity .45', async (p) => { const sel = '#buttons button[disabled]'; await p.locator(sel).evaluate((el) => { window.__c = 0; el.addEventListener('click', () => window.__c++); }); await p.locator(sel).click({ force: true }).catch(() => {}); const c = await p.evaluate(() => window.__c); const op = await css(p, sel, 'opacity'); return [c === 0 && op === '0.45', `clicks=${c}, opacity=${op}`]; });
add('button', 'primary', 'long-label', 'light', 320, 'Очень длинный текст кнопки переносится, нет overflow', async (p) => { const r = await p.evaluate(() => { const b = document.querySelector('#buttons .ui-button--primary'); b.textContent = 'ОченьДлинныйТекстКнопкиБезПробеловДляПроверкиПереносаВЛокализации'.repeat(2); return { right: Math.round(b.getBoundingClientRect().right), sw: document.documentElement.scrollWidth }; }); return [r.right <= 320 && r.sw <= 321, `button.right=${r.right}, scrollWidth=${r.sw}`]; });

/* ===== Поля ===== */
add('field', 'email', 'untouched-invalid', 'dark', 375, 'Тёмная тема: до ввода рамка нейтральная', async (p, t) => { const b = await css(p, '#user-email', 'borderTopColor'); return [b === C[t].border, `border=${b}`]; });
add('field', 'email', 'valid-after-input', 'light', 1440, 'После корректного ввода: aria-invalid=false, рамка нейтральная', async (p, t) => { await p.fill('#user-email', 'ivan@company.ru'); await p.locator('#user-email').blur(); await wait(300); const a = await p.getAttribute('#user-email', 'aria-invalid'); const b = await css(p, '#user-email', 'borderTopColor'); return [a === 'false' && b === C[t].border, `aria-invalid=${a}, border=${b}`]; });
add('field', 'name', 'submit-empty', 'light', 1440, 'Submit пустой формы: обе required-ошибки + сообщение статуса', async (p) => { await p.click('#demo-form button[type=submit]'); const a1 = await p.getAttribute('#user-name', 'aria-invalid'); const a2 = await p.getAttribute('#user-email', 'aria-invalid'); const msg = await p.textContent('#form-feedback'); return [a1 === 'true' && a2 === 'true' && msg === 'Исправьте поля формы.', `name=${a1}, email=${a2}, status="${msg}"`]; });
add('field', 'email', 'focus-visible', 'light', 1440, 'Фокус поля виден (outline 3px)', async (p) => { await p.focus('#user-email'); const os = await css(p, '#user-email', 'outlineStyle'); const ow = await css(p, '#user-email', 'outlineWidth'); return [os !== 'none' && ow === '3px', `outline=${os} ${ow}`]; });
add('field', 'email', 'focus-visible', 'dark', 375, 'Фокус поля виден в тёмной теме', async (p) => { await p.focus('#user-email'); const os = await css(p, '#user-email', 'outlineStyle'); const ow = await css(p, '#user-email', 'outlineWidth'); return [os !== 'none' && ow === '3px', `outline=${os} ${ow}`]; });
add('field', 'email', 'width', 'light', 320, 'Поле не шире экрана 320 px', async (p) => { const r = await p.locator('#user-email').evaluate((el) => Math.round(el.getBoundingClientRect().right)); return [r <= 320, `input.right=${r}`]; });
add('field', 'email', 'error-text', 'light', 375, 'Текст ошибки скрыт до взаимодействия и виден после blur', async (p) => { const a = await p.locator('#email-error').evaluate((e) => getComputedStyle(e).display); await p.focus('#user-email'); await p.locator('#user-email').blur(); await wait(200); const b = await p.locator('#email-error').evaluate((e) => getComputedStyle(e).display); return [a === 'none' && b !== 'none', `до=${a}, после blur=${b}`]; });
add('field', 'textarea', 'default', 'light', 375, 'Textarea не выходит за контейнер', async (p) => { const r = await p.locator('#user-note').evaluate((el) => Math.round(el.getBoundingClientRect().right)); return [r <= 375, `textarea.right=${r}`]; });

/* ===== Карточки ===== */
add('card', 'default', 'p-font-size', 'light', 1440, 'Текст карточки .82rem (13.12px), vendor не уменьшает до .69rem', async (p) => { const fs = await p.locator('.ui-card > p').first().evaluate((e) => getComputedStyle(e).fontSize); return [fs === '13.12px', `font-size=${fs}`]; });
add('card', 'featured', 'border', 'light', 1440, 'Featured: рамка = токен accent', async (p, t) => { const b = await css(p, '.ui-card--featured', 'borderTopColor'); return [b === C[t].accent, `border=${b}`]; });
add('card', 'default', 'grid-2col', 'light', 1024, 'На 1024 карточки в 2 колонки', async (p) => { const cols = await p.locator('.card-grid').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length); return [cols === 2, `columns=${cols}`]; });
add('card', 'default', 'mobile-1col', 'light', 375, 'На 375 карточки в 1 колонку без overflow', async (p) => { const r = await p.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.card-grid')).gridTemplateColumns.split(' ').length, sw: document.documentElement.scrollWidth })); return [r.cols === 1 && r.sw <= 376, `columns=${r.cols}, scrollWidth=${r.sw}`]; });
add('card', 'default', 'nested-alert-color', 'light', 1440, 'Текст вложенного alert не окрашен в muted карточки', async (p, t) => { const col = await css(p, '.ui-card .ui-alert p', 'color'); return [col === C[t].ink, `color=${col}`]; });

/* ===== Теги ===== */
add('tag', 'danger', 'static', 'dark', 1440, 'Danger-метка в тёмной теме: фон danger-bg', async (p, t) => { const bg = await css(p, '#tags .ui-tag--danger', 'backgroundColor'); return [bg === C[t].dangerBg, `bg=${bg}`]; });
add('tag', 'neutral', 'hover', 'light', 1440, 'Метка не интерактивна: cursor не pointer, filter none', async (p) => { await p.hover('#tags .ui-tag--neutral'); await wait(300); const cur = await css(p, '#tags .ui-tag--neutral', 'cursor'); const f = await css(p, '#tags .ui-tag--neutral', 'filter'); return [cur !== 'pointer' && f === 'none', `cursor=${cur}, filter=${f}`]; });
add('tag', 'success', 'in-card-padding', 'light', 1440, 'Padding метки в карточке = padding метки вне карточки', async (p) => { const a = await css(p, '.ui-card .ui-tag--success', 'paddingLeft'); const b = await css(p, '#tags .ui-tag--success', 'paddingLeft'); return [a === b, `в карточке=${a}, вне=${b}`]; });
add('tag', 'success', 'default', 'dark', 375, 'Success-метка: фон success-bg тёмной темы', async (p, t) => { const bg = await css(p, '#tags .ui-tag--success', 'backgroundColor'); return [bg === C[t].successBg, `bg=${bg}`]; });
add('tag', 'in-card', 'danger-independent', 'light', 375, 'Danger-метка в карточке не получает фон кнопки (#c12236)', async (p, t) => { const bg = await css(p, '.ui-card .ui-tag--danger', 'backgroundColor'); return [bg === C[t].dangerBg, `bg=${bg}`]; });

/* ===== Уведомления ===== */
add('alert', 'info', 'dark-contrast', 'dark', 375, 'Контраст info-alert ≥ 4.5:1', async (p) => { const c = contrast(await css(p, '.alerts-stack .ui-alert--info p', 'color'), await css(p, '.alerts-stack .ui-alert--info', 'backgroundColor')); return [c >= 4.5, `contrast=${fx(c)}`]; });
add('alert', 'danger', 'light-contrast', 'light', 1440, 'Контраст danger-alert ≥ 4.5:1', async (p) => { const c = contrast(await css(p, '.alerts-stack .ui-alert--danger p', 'color'), await css(p, '.alerts-stack .ui-alert--danger', 'backgroundColor')); return [c >= 4.5, `contrast=${fx(c)}`]; });
add('alert', 'danger', 'background', 'light', 1440, 'Danger-alert: фон = danger-bg (без глобального .is-danger)', async (p, t) => { const bg = await css(p, '.alerts-stack .ui-alert--danger', 'backgroundColor'); return [bg === C[t].dangerBg, `bg=${bg}`]; });
add('alert', 'success', 'dismiss-restore', 'light', 375, 'Закрытие убирает уведомление (4→3), «Восстановить» возвращает (→4)', async (p) => { const n0 = await p.locator('.alerts-stack > .ui-alert').count(); await p.locator('.alerts-stack .ui-alert__dismiss').first().click(); const n1 = await p.locator('.alerts-stack > .ui-alert').count(); await p.click('#restore-alerts'); const n2 = await p.locator('.alerts-stack > .ui-alert').count(); return [n0 === 4 && n1 === 3 && n2 === 4, `${n0}→${n1}→${n2}`]; });
add('alert', 'info', 'dismiss-focus', 'light', 1440, 'После закрытия фокус не теряется (не уходит на body)', async (p) => { await p.locator('.alerts-stack .ui-alert__dismiss').first().focus(); await p.keyboard.press('Enter'); await wait(100); const tag = await p.evaluate(() => document.activeElement?.tagName); return [tag !== 'BODY', `activeElement=${tag}`]; });

/* ===== Переключатели ===== */
add('switch', 'enabled', 'tab-reachable', 'dark', 1440, 'Переключатель в порядке Tab достижим', async (p) => { const n = await tabTo(p, '#switch-notifications'); return [n > 0, `достигнут с Tab#${n}`]; });
add('switch', 'enabled', 'focus-visible', 'light', 1440, 'Фокус переключателя виден (контур 3px на дорожке)', async (p) => { const n = await tabTo(p, '#switch-autosave'); const ow = n > 0 ? await css(p, '#switch-autosave + .ui-switch__track', 'outlineWidth') : 'n/a'; const os = n > 0 ? await css(p, '#switch-autosave + .ui-switch__track', 'outlineStyle') : 'n/a'; return [n > 0 && os !== 'none' && ow === '3px', `tab#${n}, track outline=${os} ${ow}`]; });
add('switch', 'checked', 'track-accent', 'light', 1440, 'Включённая дорожка = accent', async (p, t) => { const bg = await css(p, '#switch-notifications + .ui-switch__track', 'backgroundColor'); return [bg === C[t].accent, `bg=${bg}`]; });
add('switch', 'off', 'track-contrast', 'light', 1440, 'Контраст выключенной дорожки с фоном ≥ 3:1 (WCAG 1.4.11)', async (p) => { const c = contrast(await css(p, '#switch-autosave + .ui-switch__track', 'backgroundColor'), await css(p, '.settings-list', 'backgroundColor') === TRANSPARENT ? 'rgb(255, 255, 255)' : await css(p, '.settings-list', 'backgroundColor')); return [c >= 3, `contrast=${fx(c)}`]; });
add('switch', 'disabled', 'state', 'light', 1440, 'Disabled: нативный атрибут, дорожка opacity .4', async (p) => { const d = await p.locator('#switch-locked').isDisabled(); const op = await css(p, '#switch-locked + .ui-switch__track', 'opacity'); return [d && op === '0.4', `disabled=${d}, opacity=${op}`]; });
add('switch', 'enabled', 'toggle-feedback', 'light', 375, 'Space меняет состояние и обновляет статус-сообщение', async (p) => { await p.focus('#switch-autosave').catch(() => {}); await p.keyboard.press('Space'); const m = await p.textContent('#switch-feedback'); return [/включено/.test(m) && !/выключено/.test(m), `status="${m}"`]; });

/* ===== Диалог ===== */
add('dialog', 'open', 'modal-state', 'dark', 1440, 'Окно открыто через showModal (:modal)', async (p) => { await p.click('#open-dialog'); const m = await p.locator('#settings-dialog').evaluate((d) => d.matches(':modal')); return [m, `:modal=${m}`]; });
add('dialog', 'open', 'accessible-name', 'light', 1440, 'У диалога есть доступное имя', async (p) => { const n = await p.locator('#settings-dialog').getAttribute('aria-labelledby'); return [n === 'dialog-title', `aria-labelledby=${n}`]; });
add('dialog', 'open', 'save-closes', 'light', 375, 'Кнопка «Сохранить» закрывает окно, returnValue=save', async (p) => { await p.click('[data-open-dialog]'); await p.click('#settings-dialog button[value=save]'); const r = await p.locator('#settings-dialog').evaluate((d) => ({ open: d.open, v: d.returnValue })); return [!r.open && r.v === 'save', `open=${r.open}, returnValue=${r.v}`]; });
add('dialog', 'open', 'width', 'light', 320, 'Диалог помещается в экран 320 px', async (p) => { await p.click('#open-dialog'); const r = await p.locator('#settings-dialog').evaluate((d) => { const b = d.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; }); return [r.l >= 0 && r.r <= 320, `left=${r.l}, right=${r.r}`]; });

/* ===== Глобальное ===== */
for (const w of [320, 375, 768, 1024, 1440, 1920]) add('layout', 'page', 'no-horizontal-overflow', 'light', w, 'Нет горизонтального скролла страницы', async (p) => { const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); return [r.sw <= r.iw + 1, `scrollWidth=${r.sw}, innerWidth=${r.iw}`]; });
add('layout', 'page', 'overflow-dark', 'dark', 320, 'Тёмная тема на 320 px: нет горизонтального скролла', async (p) => { const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); return [r.sw <= r.iw + 1, `scrollWidth=${r.sw}, innerWidth=${r.iw}`]; });
add('legacy', 'widget', 'preserved', 'light', 1440, 'Vendor-виджет сохранён: шрифт Georgia, пунктирная рамка 2px, свой цвет кнопки', async (p) => { const f = await css(p, '.legacy-widget', 'fontFamily'); const bs = await css(p, '.legacy-widget', 'borderTopStyle'); const bw = await css(p, '.legacy-widget', 'borderTopWidth'); const bg = await css(p, '.legacy-action', 'backgroundColor'); return [/Georgia/.test(f) && bs === 'dashed' && bw === '2px' && bg === 'rgb(36, 59, 107)', `font=${f.slice(0, 20)}, border=${bw} ${bs}, action bg=${bg}`]; });
add('legacy', 'widget', 'isolated', 'light', 1440, 'Vendor не влияет на библиотеку: фокус-обводка input и радиус кнопок вне виджета', async (p) => { await p.focus('#user-name'); const ow = await css(p, '#user-name', 'outlineWidth'); const r = await css(p, '.hero__actions .ui-button--primary', 'borderTopLeftRadius'); return [ow === '3px' && r === '12px', `input outline=${ow}, button radius=${r}`]; });
add('theme', 'toggle', 'switch-theme', 'light', 1440, 'Кнопка темы: data-theme=dark, aria-pressed=true, цвета меняются', async (p) => { const before = await css(p, 'body', 'backgroundColor'); await p.click('#theme-toggle'); await wait(350); const th = await p.evaluate(() => document.documentElement.dataset.theme); const pr = await p.getAttribute('#theme-toggle', 'aria-pressed'); const after = await css(p, 'body', 'backgroundColor'); return [th === 'dark' && pr === 'true' && before !== after, `theme=${th}, pressed=${pr}`]; });
add('motion', 'button', 'reduced-motion', 'light', 1440, 'prefers-reduced-motion: переходы кнопки практически отключены', async (p) => { const d = await css(p, '#buttons .ui-button--primary', 'transitionDuration'); const ok = d.split(',').every((x) => parseFloat(x) < 0.001); return [ok, `transition-duration=${d}`]; }, { reduced: true });
add('motion', 'button', 'reduced-motion-hover', 'light', 1440, 'prefers-reduced-motion: hover не двигает кнопку', async (p) => { await p.hover('#buttons .ui-button--primary'); await wait(200); const tr = await css(p, '#buttons .ui-button--primary', 'transform'); return [tr === 'none', `transform=${tr}`]; }, { reduced: true });
add('a11y', 'skip-link', 'keyboard', 'light', 1440, 'Первый Tab открывает skip-link «Перейти к компонентам»', async (p) => { await p.keyboard.press('Tab'); const r = await p.evaluate(() => ({ t: document.activeElement?.textContent, y: Math.round(document.activeElement?.getBoundingClientRect().top) })); return [/Перейти/.test(r.t) && r.y >= 0, `focus="${r.t}", top=${r.y}`]; });

/* ===== запуск ===== */
async function run(url) {
  const out = [];
  for (const s of S) {
    let ok = false, fact = '';
    const { page, ctx } = await open(url, { theme: s.theme, width: s.width, reduced: s.opts.reduced });
    try { [ok, fact] = await s.fn(page, s.theme); } catch (e) { fact = 'ошибка: ' + String(e.message).split('\n')[0].slice(0, 90); ok = false; }
    await ctx.close();
    out.push({ ok, fact });
  }
  return out;
}
const before = await run(urlBefore);
const after = await run(urlAfter);
await browser.close();

const esc = (v) => String(v).replace(/;/g, ',').replace(/\r?\n/g, ' ');
const head = 'Компонент;Вариант;Состояние;Тема;Ширина_px;Ожидаемое поведение;Факт_до;Факт_после;Статус_OK_FAIL;Доказательство';
const rows = S.map((s, i) => [s.component, s.variant, s.state, s.theme, s.width, s.expected, `${before[i].ok ? 'OK' : 'FAIL'}: ${before[i].fact}`, `${after[i].ok ? 'OK' : 'FAIL'}: ${after[i].fact}`, after[i].ok ? 'OK' : 'FAIL', `tools/matrix-check.mjs, сценарий №${i + 1}`].map(esc).join(';'));
writeFileSync(new URL('../reports/MATRIX_TEMPLATE.csv', import.meta.url), '﻿' + [head, ...rows].join('\n') + '\n', 'utf8');
const bf = before.filter((r) => !r.ok).length, af = after.filter((r) => !r.ok).length;
console.log(`Сценариев: ${S.length}. До: ${S.length - bf} OK / ${bf} FAIL. После: ${S.length - af} OK / ${af} FAIL.`);
S.forEach((s, i) => { if (!after[i].ok) console.log(`  FAIL после №${i + 1} ${s.component}/${s.variant}/${s.state}/${s.theme}/${s.width}: ${after[i].fact}`); });
