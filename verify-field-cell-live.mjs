import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const origin = 'https://ncu.nonarkara.org';
const build = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const [edition] = JSON.parse(await readFile('data/field-editions.json'));
const ndvi = JSON.parse(await readFile('public/data/ndvi.json'));
const source = ndvi.grid.features.find(cell => JSON.stringify(cell.geometry.coordinates[0]) === JSON.stringify(edition.referenceCell));
assert(source, 'Published reference cell must match an exact source ring');
const folder = 'field-cell-proof';
await mkdir(folder, { recursive: true });
const runs = [];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const lang of ['en', 'zh-Hant']) {
      const en = lang === 'en';
      const viewport = { width: 390, height: 844 };
      const context = await browser.newContext({
        viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
        colorScheme: en ? 'light' : 'dark',
      });
      const page = await context.newPage();
      try {
        const url = origin + '/?field=' + edition.id + '&lang=' + lang;
        assert.equal((await page.goto(url, { waitUntil: 'domcontentloaded' })).status(), 200);
        const card = page.getByRole('region', { name: en ? 'Vegetation field check' : '植被現勘', exact: true });
        const reading = card.locator('.field-cell-reading');
        const readout = reading.getByRole('status');
        const map = page.locator('#map[data-map-ready="true"] canvas');
        await map.waitFor({ timeout: 25_000 });
        const mapCanvas = await map.elementHandle();
        const mapShare = await page.locator('#map').evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return Math.max(0, Math.min(innerHeight, bounds.bottom) - Math.max(0, bounds.top)) / innerHeight;
        });
        const inspect = card.getByRole('button', { name: en ? 'Inspect marked cell' : '查看標記網格' });
        assert.equal(await reading.locator('.field-cell-deltas').count(), 0);
        await inspect.focus();
        await page.keyboard.press('Enter');
        const numbers = [source.properties.p, source.properties.r, source.properties.d].map(value => value.toFixed(3));
        for (const value of numbers) await readout.getByText(value, { exact: false }).waitFor();
        const next = reading.getByRole('button', { name: en ? 'Next cell' : '下一格' });
        assert((await next.boundingBox()).width >= 44);
        await next.click();
        await readout.getByText(en ? 'Selected cell' : '選取網格', { exact: false }).waitFor();
        await reading.getByRole('button', { name: en ? 'Previous cell' : '上一格' }).click();
        await readout.getByText(en ? 'Marked cell' : '標記網格', { exact: false }).waitFor();
        await card.getByRole('button', { name: edition.dates[1], exact: true }).click();
        await readout.getByText(numbers[1], { exact: false }).waitFor();
        assert.equal(await readout.getByText(numbers[2], { exact: false }).count(), 0);
        assert.equal(await mapCanvas.evaluate(canvas => canvas === document.querySelector('#map[data-map-ready="true"] canvas')), true);
        const pdf = card.getByRole('link', { name: en ? 'Download PDF' : '下載 PDF', exact: true });
        assert.equal(await pdf.getAttribute('href'), '/field/' + edition.id + '/' + lang + '.pdf');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(overflow <= 2, 'Unexpected horizontal overflow');
        await page.screenshot({ path: folder + '/' + engine.name() + '-' + lang + '.png' });
        runs.push({ engine: engine.name(), lang, viewport, url, readings: numbers,
          mapReady: true, sameCanvas: true, nextCellTarget: await next.boundingBox(), overflow, firstViewportMapShare: mapShare });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

await writeFile(folder + '/field-interaction.json', JSON.stringify({ build, checkedAt: new Date().toISOString(), runs }, null, 2) + '\n');
console.log('Verified live field interaction in ' + runs.length + ' engine/language combinations.');
