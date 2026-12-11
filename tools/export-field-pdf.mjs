import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const [origin, id, output] = process.argv.slice(2);
assert(origin && /^ndvi-[a-z0-9]+$/.test(id ?? '') && output,
  'Usage: node tools/export-field-pdf.mjs <preview origin> <edition id> <new output directory>');
const base = new URL(origin);
assert(['http:', 'https:'].includes(base.protocol), 'Expected a preview URL');
const dir = resolve(output);
await mkdir(dir, { recursive: true });
const font = await readFile(new URL('./field-font/noto-sans-tc.woff', import.meta.url));
const browser = await chromium.launch();
try {
  for (const language of ['en', 'zh-Hant']) {
    const en = language === 'en';
    const context = await browser.newContext({ locale: en ? 'en-US' : 'zh-TW', colorScheme: 'light', reducedMotion: 'reduce' });
    try {
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (url.pathname === '/_field-export-font.woff') return route.fulfill({ contentType: 'font/woff', body: font });
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(new URL(`/?field=${id}&lang=${language}`, base).href, { waitUntil: 'domcontentloaded' });
      const title = en ? 'Vegetation field check' : '植被現勘';
      const card = page.getByRole('region', { name: title, exact: true });
      await card.waitFor();
      await page.waitForFunction(() => {
        const canvas = document.querySelector('.field-sketch');
        return (canvas?.getContext('2d')?.getImageData(0, 0, 1, 1).data[3] ?? 0) > 0;
      });
      await page.addStyleTag({ content: `
        @font-face { font-family: "Field PDF"; src: url("/_field-export-font.woff") format("woff"); font-weight: 100 900; }
        .field-detail, .field-detail * { font-family: "Field PDF", sans-serif !important; }
      ` });
      await page.evaluate(async title => {
        document.title = `NCU · ${title}`;
        await document.fonts.load('400 14px "Field PDF"');
        await document.fonts.ready;
      }, title);
      const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, tagged: true });
      assert.equal([...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length, 1, `${language} field PDF must have one page`);
      await writeFile(resolve(dir, `${language}.pdf`), pdf, { flag: 'wx' });
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
