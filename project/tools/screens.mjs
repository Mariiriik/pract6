/* Скриншоты для отчёта: 320/375/768/1024/1440/1920 (светлая) + тёмная тема + диалог.
   node tools/screens.mjs <URL> <before|after> */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [url, kind] = process.argv.slice(2);
const dir = new URL(`../reports/screenshots/${kind}/`, import.meta.url);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
const shot = async (name, { width, theme = 'light', dialog = false, full = true }) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  if (dialog) { await page.click('#open-dialog'); }
  await page.waitForTimeout(400);
  await page.screenshot({ path: new URL(name, dir).pathname.replace(/^\/([A-Za-z]:)/, '$1'), fullPage: full && !dialog });
  await ctx.close();
};
for (const w of [320, 375, 768, 1024, 1440, 1920]) await shot(`light_${w}.png`, { width: w });
for (const w of [375, 1440]) await shot(`dark_${w}.png`, { width: w, theme: 'dark' });
await shot('dialog_dark_1024.png', { width: 1024, theme: 'dark', dialog: true });
await browser.close();
console.log('screenshots saved:', kind);
