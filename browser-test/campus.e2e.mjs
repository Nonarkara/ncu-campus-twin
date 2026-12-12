import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const epoch = Date.parse('2026-12-01T02:20:00Z');
const asOf = new Date('2026-12-01T02:00:00Z').toISOString();
const meta = { source: 'Fixture forecast', tier: 'forecast', asOf };
const hourly = Array.from({ length: 24 }, (_, hour) => {
  const time = new Date(Date.parse(asOf) + (hour + 8) * 3600e3).toISOString().slice(0, 16);
  return { time, hm: time.slice(11), ghi: 1000, temp: 24, precip: 0, prob: 0, gust: 5, uv: 2 };
});
const directory = JSON.parse(readFileSync(new URL('../public/data/directory.json', import.meta.url)));
const bulletin = { now: new Date(epoch).toISOString(), forecastMeta: meta, hourly, items: [], steady: [], slots: [] };

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const appErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  appErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => {
    if (entry.type() === 'error' && /same key|unique.*key/i.test(entry.text())) errors.push(entry.text());
  });
  await page.route('https://**/*', route => route.abort());
  await page.clock.install({ time: new Date(epoch + 100) });
  await page.route('**/api/live', route => route.fulfill({
    json: { road: { data: [], meta: { source: 'Fixture road', tier: 'unavailable', asOf: null } } },
  }));
  await page.route('**/api/news', route => route.fulfill({ json: { items: [], meta: { ...meta, tier: 'unavailable', asOf: null } } }));
  await page.route('https://apis.youbike.com.tw/**', route => route.fulfill({ json: [] }));
});

test.afterEach(async ({ page }) => {
  expect(appErrors.get(page)).toEqual([]);
});

test('expires an open Microgrid forecast and keeps the chart and load control', async ({ page }) => {
  let bulletinAvailable = true;
  await page.route('**/api/today', route => bulletinAvailable
    ? route.fulfill({ json: bulletin }) : route.fulfill({ status: 503 }));
  await page.goto('/');
  await page.getByRole('tab', { name: 'Microgrid' }).click();
  await expect(page.getByText('Forecast-assisted scenario', { exact: false })).toBeVisible();
  await expect(page.getByText('PV assist, first 4 h: 800 kWh', { exact: false })).toBeVisible();

  bulletinAvailable = false;
  await page.clock.fastForward(15 * 60 * 1000);
  await expect(page.getByText('Battery-only scenario', { exact: false })).toBeVisible();
  await expect(page.getByText('PV assist, first 4 h:', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('img', { name: /8-hour BESS/ })).toBeVisible();
  await expect(page.getByRole('slider')).toHaveValue('600');
});

test('keeps the map visible and returns focus to the selected Move stop', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.goto('/');
  const canvas = page.locator('.maplibregl-canvas');
  await expect(canvas).toBeVisible();
  const firstCanvas = await canvas.elementHandle();
  const mapHeightInView = () => canvas.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return Math.max(0, Math.min(bounds.bottom, innerHeight) - Math.max(bounds.top, 0));
  });
  await expect.poll(mapHeightInView).toBeGreaterThanOrEqual(505);
  await page.getByRole('tab', { name: 'Twin' }).click();
  await expect.poll(mapHeightInView).toBeGreaterThanOrEqual(505);
  await page.getByRole('tab', { name: 'Move' }).click();
  const stop = page.getByRole('button', { name: '中央大學警衛室', exact: true });
  await stop.click();
  await expect(page.getByText('300 m straight-line radius', { exact: false })).toBeVisible();
  await expect.poll(mapHeightInView).toBeGreaterThanOrEqual(505);
  expect(await canvas.evaluate((node, original) => node === original, firstCanvas)).toBe(true);
  await page.getByRole('button', { name: 'Back to campus details' }).click();
  await expect(stop).toBeFocused();
  await expect(stop).toBeInViewport();
});

test('retries a missing campus snapshot and leaves other datasets usable', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  let missing = true;
  await page.route('**/data/campus.json', route => missing
    ? route.fulfill({ json: { buildings: { features: [null] } } }) : route.continue());
  await page.goto('/');
  await expect(page.getByText('Campus map records unavailable.')).toBeVisible();
  await page.getByRole('tab', { name: 'Find' }).click();
  await expect(page.getByRole('tabpanel').getByRole('searchbox')).toBeVisible();
  missing = false;
  await page.locator('.app-head').getByRole('button', { name: 'Retry' }).click();
  const search = page.getByRole('searchbox', { name: 'Find campus building' });
  await search.fill('圖書館');
  await expect(page.locator('.search-hits').getByRole('button').first()).toBeVisible();
});

test('keeps Twin controls on the map and locates an observed repeat-change area', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.goto('/');
  await page.getByRole('tab', { name: 'Twin' }).click();
  const layers = page.locator('#map-region').getByRole('group', { name: 'Map layers' });
  const parking = layers.getByRole('button', { name: 'Parking' });
  await parking.click();
  await expect(parking).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('OSM parking · P car', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Repeat change' }).click();
  const checks = page.getByRole('region', { name: 'Vegetation field checks' });
  await expect(checks.getByRole('button', { name: /Locate/ })).toHaveCount(3);
  const locate = checks.getByRole('button', { name: /Locate/ }).first();
  await locate.click();
  await expect(page.locator('#map-region')).toBeFocused();
  await page.getByRole('button', { name: 'Back to campus details' }).click();
  await expect(locate).toBeFocused();
});

test('separates the metric scale and headway labels under enlarged phone text', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.goto('/');
  await page.addStyleTag({ content: ':root { --t-body: 28px; --t-micro: 22px; --t-kpi: 36px; --t-hero: 80px; }' });
  const scale = page.locator('.maplibregl-ctrl-scale');
  const credits = page.locator('.maplibregl-ctrl-attrib');
  await expect(scale).toBeVisible();
  await expect(credits).toBeVisible();
  const scaleBox = await scale.boundingBox();
  const creditsBox = await credits.boundingBox();
  expect(scaleBox.y + scaleBox.height).toBeLessThanOrEqual(creditsBox.y);

  await page.getByRole('tab', { name: 'Move' }).click();
  const chart = page.getByRole('img', { name: /Daily bus departure schedule/ });
  await expect(chart).toBeVisible();
  const labelsFit = await chart.locator('.headway-row > span').evaluateAll(labels => {
    const boxes = labels.map(label => label.getBoundingClientRect()).filter(box => box.width > 0);
    return boxes.every((bounds, index) => bounds.left >= 0 && (!index || boxes[index - 1].bottom <= bounds.top + 0.5));
  });
  expect(labelsFit).toBe(true);
});

test('preserves directory records, shared links, and return focus after a retry', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  let malformed = true;
  await page.route('**/data/directory.json', route => route.fulfill({
    json: malformed ? { ...directory, categories: [{ key: 'housing', entries: [null] }] } : directory,
  }));
  await page.goto('/');
  await page.getByRole('tab', { name: 'Find' }).click();
  const find = page.getByRole('tabpanel', { name: 'Find' });
  await expect(find.getByText('Directory unavailable.')).toBeVisible();
  malformed = false;
  await find.getByRole('button', { name: 'Retry' }).click();
  const search = find.getByRole('searchbox');
  await expect(search).toBeFocused();
  const officialCount = directory.categories.reduce((sum, category) => sum + category.entries.length, 0);
  await expect(find.locator('.dir > li')).toHaveCount(officialCount);

  await search.fill('dorm');
  const row = find.locator('.dir > li').filter({ has: page.getByRole('link', { name: 'Male Dorm #3', exact: true }) });
  const target = row.getByRole('button', { name: 'Map ›' });
  await expect(row.getByRole('link').first()).toHaveAttribute('href', 'https://shsd.ncu.edu.tw/Dormitory');
  await expect(find.getByRole('link', { name: 'Male Dorm #5', exact: true })).toHaveAttribute('href', 'https://shsd.ncu.edu.tw/Dormitory');
  const button = await target.elementHandle();
  await target.click();
  await expect(page.locator('#map-region')).toBeFocused();
  await page.getByRole('button', { name: 'Back to campus details' }).click();
  await expect(target).toBeFocused();
  expect(await target.evaluate((node, original) => node === original, button)).toBe(true);
  await expect(page.getByRole('complementary', { name: 'Building dossier' })).toBeVisible();
  await search.fill('nothing matches this');
  await expect(find.getByText(/No entry matches/)).toBeVisible();
  await search.fill('');
  await expect(find.locator('.dir > li')).toHaveCount(officialCount);
});

const bikeCases = [
  { name: 'missing', fields: {}, show: false },
  { name: 'blank', fields: { available_spaces: ' ', empty_spaces: '' }, show: false },
  { name: 'malformed', fields: { available_spaces: 1, empty_spaces: 40 }, show: false },
  { name: 'stale', fields: { available_spaces: 0, empty_spaces: 40, updated_at: '2026-12-01 09:20:00' }, show: false },
  { name: 'future', fields: { available_spaces: 0, empty_spaces: 40, updated_at: '2026-12-01 10:21:00' }, show: false },
  { name: 'zero and unlocated', fields: { available_spaces: 0, empty_spaces: 40, lat: null, lng: ' ' }, show: true, located: false },
  { name: 'zero and located', fields: { available_spaces: 0, empty_spaces: 40 }, show: true, located: true },
];

for (const fixture of bikeCases) {
  test(`YouBike ${fixture.name} across Today, Move and Twin`, async ({ page }) => {
    await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
    await page.route('https://apis.youbike.com.tw/**', route => route.fulfill({ json: [{
      station_no: '500304001', name_tw: '中央大學圖書館', name_en: 'Library', parking_spaces: 40,
      lat: '24.96813', lng: '121.19467', updated_at: '2026-12-01 10:19:00', ...fixture.fields,
    }] }));
    const requested = page.waitForResponse(/station-yb2/);
    await page.goto('/');
    await requested;
    await expect(page.locator('#map[data-map-ready=true]')).toBeAttached({ timeout: 15000 });
    await expect(page.getByText('YouBike dock needs rebalancing')).toHaveCount(fixture.show ? 1 : 0);
    await expect(page.getByText('0 / 40 bikes', { exact: true })).toHaveCount(fixture.show ? 1 : 0);
    for (const name of ['Move', 'Twin']) {
      await page.getByRole('tab', { name }).click();
      await expect(page.getByText('Library 0/40', { exact: true })).toHaveCount(fixture.show ? 1 : 0);
      const locate = page.getByRole('button', { name: 'Library 0/40', exact: true });
      await expect(locate).toHaveCount(fixture.located ? 1 : 0);
      if (fixture.located) {
        await locate.click();
        await expect(page.locator('#map-region')).toBeFocused();
        await page.getByRole('button', { name: 'Back to campus details' }).click();
        await expect(locate).toBeFocused();
      }
    }
  });
}

test('keeps publication and collection time distinct in the news list and ticker', async ({ page }) => {
  const seen = new Date(epoch - 15 * 60e3).toISOString();
  const article = {
    id: 'ncu-live', title: 'Published NCU article', url: 'https://www.ncu.edu.tw/',
    source: 'Fixture News', publishedAt: seen, firstSeenAt: seen, scope: 'ncu', topic: 'campus', lang: 'en',
  };
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.route('**/api/news', route => route.fulfill({ json: {
    meta: { source: 'Fixture News', tier: 'live', asOf: seen },
    items: [
      article,
      { ...article, id: 'ncu-unknown', title: 'NCU article without a date', publishedAt: null },
      { ...article, id: 'ncu-future', title: 'Future-dated NCU article', publishedAt: '2026-12-02T00:00:00Z' },
      { ...article, id: 'ncu-invalid', title: 'Invalid article', topic: 'invalid' },
    ],
  } }));
  await page.goto('/');
  const wire = page.getByRole('region', { name: 'NCU news wire' });
  const corpus = page.getByRole('region', { name: 'News corpus and analysis' });
  await expect(wire.getByRole('link')).toHaveText(article.title);
  await wire.getByRole('button', { name: 'Next headline' }).click();
  await expect(wire.getByRole('link')).toHaveText(article.title);
  await expect(corpus.getByText('1 in 24 h', { exact: false })).toBeVisible();
  await expect(corpus.getByText('Publication date unknown', { exact: false })).toBeVisible();
  await expect(corpus.getByRole('link', { name: 'Future-dated NCU article' })).toBeVisible();
  await expect(corpus.getByRole('link', { name: 'Invalid article' })).toHaveCount(0);
});

test.describe('Traditional Chinese desktop rail', () => {
  test.use({ viewport: { width: 1024, height: 768 }, locale: 'zh-TW', isMobile: false, hasTouch: false });

  test('fits the header and headline to their control sizes', async ({ page }) => {
    await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
    await page.route('**/api/news', route => route.fulfill({ json: {
      meta: { source: 'Fixture News', tier: 'live', asOf },
      items: [{
        id: 'zh-ncu', title: '中央大學校園消息'.repeat(25), url: 'https://www.ncu.edu.tw/',
        source: '校園公告', publishedAt: asOf, firstSeenAt: asOf, scope: 'ncu', topic: 'campus', lang: 'zh',
      }],
    } }));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
    const header = await page.locator('.bar').boundingBox();
    expect(header.height).toBeLessThanOrEqual(56);
    const link = page.locator('.tk-link');
    await expect(link).toBeVisible();
    const headline = await link.evaluate(node => ({ height: node.clientHeight, ellipsis: node.scrollWidth > node.clientWidth && getComputedStyle(node).textOverflow === 'ellipsis' }));
    expect(headline.height).toBeGreaterThanOrEqual(24);
    expect(headline.ellipsis).toBe(true);
  });
});

test('keeps small-screen map instruments and departure labels readable at enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.goto('/');
  const targetWidths = await page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.getBoundingClientRect().width));
  expect(Math.min(...targetWidths)).toBeGreaterThanOrEqual(32);
  await expect(page.locator('.bar .brand span')).toBeHidden();
  expect((await page.locator('.bar').boundingBox()).height).toBeLessThanOrEqual(56);
  await page.getByRole('button', { name: 'Switch to Traditional Chinese' }).click();
  await page.addStyleTag({ content: ':root { --t-body: 28px; --t-micro: 22px; --t-kpi: 36px; --t-hero: 80px; }' });
  await page.locator('#lens-tab-twin').click();
  await expect(page.locator('#map[data-map-ready=true]')).toBeAttached({ timeout: 15000 });
  const date = page.locator('#lens-panel-twin .hero .nb');
  await expect(date).toBeVisible();
  const fits = await date.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth &&
      document.documentElement.scrollWidth === document.documentElement.clientWidth;
  });
  expect(fits).toBe(true);

  const canvas = page.locator('.maplibregl-canvas');
  const attribution = page.locator('.maplibregl-ctrl-attrib-button');
  await canvas.focus();
  await page.keyboard.press('Tab');
  await expect(attribution).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.mapctl button').first()).toBeFocused();
  const scale = page.locator('.maplibregl-ctrl-scale');
  const glyphsFit = await scale.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return text.left >= box.left && text.right <= box.right;
  });
  expect(glyphsFit).toBe(true);
  const box = await attribution.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(32);
  expect(box.height).toBeGreaterThanOrEqual(32);

  await page.locator('#lens-tab-move').click();
  const ticks = page.locator('.headway-axis span');
  await expect(ticks).toHaveText(['06h', '10h', '14h', '18h', '22h']);
  const collisions = await ticks.evaluateAll(labels => {
    const glyphs = labels.map(label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return range.getBoundingClientRect();
    });
    return glyphs.flatMap((a, i) => glyphs.slice(i + 1).flatMap((b, j) =>
      Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
        ? [[labels[i].textContent, labels[i + j + 1].textContent]] : []));
  });
  expect(collisions).toEqual([]);
});

test('fits the sourced district and returns to campus when the overlay closes', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  await page.goto('/');
  await expect(page.locator('#map[data-map-ready=true]')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: 'Twin' }).click();
  const district = page.getByRole('button', { name: 'District', exact: true });
  const scale = page.locator('.maplibregl-ctrl-scale');
  await expect(scale).toHaveText(/\s+m$/);
  await district.click();
  await expect(district).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: 'OSM district boundary' })).toHaveAttribute('href', 'https://www.openstreetmap.org/relation/1526714');
  await expect(scale).toHaveText(/\s+km$/);
  await district.click();
  await expect(page.getByRole('link', { name: 'OSM district boundary' })).toHaveCount(0);
  await expect(scale).toHaveText(/\s+m$/);
  await expect(district).toBeFocused();
});

test('loads wetness on demand and retries an invalid model snapshot', async ({ page }) => {
  await page.route('**/api/today', route => route.fulfill({ json: bulletin }));
  let requests = 0;
  await page.route('**/data/terrain-wetness.json', route => ++requests === 1
    ? route.fulfill({ json: { meta: { tier: 'live' } } }) : route.continue());
  await page.goto('/');
  await page.getByRole('tab', { name: 'Twin' }).click();
  const toggle = page.getByRole('button', { name: 'Drainage proxy', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(requests).toBe(0);
  await toggle.click();
  await expect(page.getByText('Drainage proxy unavailable.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry terrain' }).click();
  await expect(page.getByRole('link', { name: 'Method and credits' })).toBeVisible();
  await expect(toggle).toBeFocused();
  await expect(page.getByText('modeled cells near campus', { exact: false })).toBeVisible();
  expect(requests).toBe(2);
  await toggle.click();
  await expect(page.getByRole('link', { name: 'Method and credits' })).toHaveCount(0);
});

test('shares a bilingual destination and restores the directory with Back', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Find' }).click();
  await page.getByRole('tabpanel').getByRole('searchbox').fill('Library');
  await page.getByRole('button', { name: 'Open destination for Library', exact: true }).click();
  const detail = page.getByRole('region', { name: 'Library', exact: true });
  await expect(detail.getByRole('link', { name: 'Official page' })).toHaveAttribute('href', /ncu\.edu\.tw/);
  await detail.getByRole('button', { name: 'Copy link' }).click();
  await expect(detail.getByRole('status')).toHaveText('Link copied');
  expect(new URL(await page.evaluate(() => navigator.clipboard.readText())).search).toBe('?place=library&lang=en');
  await page.getByRole('button', { name: 'Switch to Traditional Chinese' }).click();
  await expect(page.getByRole('heading', { name: '圖書館', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/lang=zh-Hant/);
  await page.goBack();
  await expect(page.locator('#lens-tab-find')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.shared-detail')).toHaveCount(0);
});

test('shows the office answer while campus geometry is delayed and waits for painted buildings', async ({ page }) => {
  let releaseCampus;
  const campusBlocked = new Promise(resolve => { releaseCampus = resolve; });
  await page.route('**/data/campus.json', async route => {
    await campusBlocked;
    await route.continue();
  });
  try {
    await page.goto('/?place=international-affairs&lang=en');
    const office = page.getByRole('region', { name: 'Office of International Affairs' });
    await expect(office.getByText('Teaching and Research Building (TR), first floor')).toBeVisible();
    await expect(office.getByRole('link', { name: 'Official page' })).toHaveAttribute('href', /oia\.ncu\.edu\.tw/);
    await expect(page.locator('#map canvas')).toHaveCount(1);
    await expect(page.locator('#map')).toHaveAttribute('data-map-ready', 'false');
    await expect(office.getByRole('button', { name: 'Show building on map' })).toHaveCount(0);
  } finally {
    releaseCampus();
  }
  await expect(page.locator('#map')).toHaveAttribute('data-map-ready', 'true', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Show building on map' })).toBeVisible();
});

test('keeps a fresh destination legible without a map and handles an obsolete link', async ({ page }) => {
  await page.route('**/data/campus.json', route => route.abort());
  await page.goto('/?place=international-affairs&lang=zh-Hant');
  const detail = page.getByRole('region', { name: '國際事務處' });
  await expect(detail.getByRole('link', { name: '官方網頁' })).toBeInViewport();
  await expect(detail.getByText('教學研究大樓一樓')).toBeVisible();
  await expect(detail.getByRole('button', { name: '在地圖上顯示建物' })).toHaveCount(0);
  await page.goto('/?place=retired&lang=en');
  await expect(page.getByText('This destination link is unavailable.', { exact: false })).toBeVisible();
  await expect(page.getByRole('tabpanel').getByRole('searchbox')).toBeVisible();
});

test('inspects the marked cell by keyboard and keeps its dated observations and download', async ({ page }) => {
  await page.goto('/?field=ndvi-1fg0ttv&lang=en');
  const card = page.getByRole('region', { name: 'Vegetation field check', exact: true });
  const inspect = card.getByRole('button', { name: 'Inspect marked cell' });
  const sketch = card.locator('.field-sketch');
  const originalPrintSketch = await sketch.evaluate(canvas => canvas.toDataURL());
  await inspect.focus();
  await page.keyboard.press('Enter');
  const reading = card.locator('.field-cell-reading');
  await expect(reading).toContainText('2025-11-15 · NDVI 0.451');
  await expect(reading).toContainText('NDVI change -0.328');
  await expect(reading).toContainText('NDVI change -0.314');
  await reading.getByRole('button', { name: 'Next cell' }).click();
  await expect(reading).toContainText('Selected cell');
  await expect.poll(() => sketch.evaluate((canvas, original) => {
    const screen = canvas.toDataURL();
    window.dispatchEvent(new Event('beforeprint'));
    const printed = canvas.toDataURL();
    window.dispatchEvent(new Event('afterprint'));
    return printed === original && printed !== screen && canvas.toDataURL() === screen;
  }, originalPrintSketch)).toBe(true);
  await reading.getByRole('button', { name: 'Previous cell' }).click();
  await expect(reading).toContainText('Marked cell');
  const comparisons = page.getByRole('group', { name: 'Compare satellite passes' }).filter({ visible: true });
  await comparisons.getByRole('button', { name: '2026-11-05' }).click();
  await expect(reading).toContainText('NDVI change -0.328');
  await expect(reading).not.toContainText('NDVI change -0.314');
  await expect(card.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', '/field/ndvi-1fg0ttv/en.pdf');
});

test('opens a dated field card from a fresh URL and rejects an obsolete edition', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Twin' }).click();
  await page.getByRole('button', { name: 'Repeat change' }).click();
  await page.getByRole('button', { name: 'Open field card for largest area' }).click();
  const sharedUrl = page.url();
  expect(new URL(sharedUrl).searchParams.get('field')).toMatch(/^ndvi-/);
  await page.goto(sharedUrl);
  const card = page.getByRole('region', { name: 'Vegetation field check', exact: true });
  await expect(card.getByText('44 cells · ~1.76 ha of sampled grid')).toBeVisible();
  await expect(card.getByRole('link', { name: '2025-11-15' })).toHaveAttribute('href', /S2B_51RUH_20251115/);
  await expect(card.getByRole('img', { name: /North-up diagram/ })).toBeVisible();
  await expect(card.getByText('WGS84', { exact: false })).toBeVisible();
  const compare = page.getByRole('group', { name: 'Compare satellite passes' });
  for (const name of ['2026-11-05', '2026-11-17', 'Both passes']) {
    await compare.getByRole('button', { name }).click();
    await expect(compare.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  }
  await page.emulateMedia({ media: 'print' });
  await expect(card).toBeVisible();
  await expect(page.locator('.map-col')).toBeHidden();
  await expect(card.getByRole('button', { name: 'Print field card' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.goto('/?field=ndvi-obsolete&lang=en');
  await expect(page.getByText('This field card belongs to an unavailable satellite edition.')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('serves localized field downloads and keeps the original edition after a refresh', async ({ page }) => {
  const field = '/?field=ndvi-1fg0ttv';
  const pdf = '/field/ndvi-1fg0ttv';
  const requestedPdfs = [];
  page.on('request', request => { if (request.url().endsWith('.pdf')) requestedPdfs.push(request.url()); });
  await page.goto(field + '&lang=zh-Hant');
  const active = page.getByRole('region', { name: '植被現勘', exact: true });
  const download = active.getByRole('link', { name: '下載 PDF' });
  await expect(download).toHaveAttribute('href', pdf + '/zh-Hant.pdf');
  expect(requestedPdfs).toEqual([]);
  const downloaded = page.waitForEvent('download');
  await download.click();
  expect((await downloaded).suggestedFilename()).toBe('NCU-ndvi-1fg0ttv-zh-Hant.pdf');

  const ndvi = JSON.parse(readFileSync(new URL('../public/data/ndvi.json', import.meta.url)));
  ndvi.meta.repeatScene.id = 'fixture-next-edition';
  await page.route('**/data/ndvi.json', route => route.fulfill({ json: ndvi }));
  let releaseMap;
  const mapGate = new Promise(resolve => { releaseMap = resolve; });
  await page.route('**/src/CampusMap.tsx*', async route => {
    await mapGate;
    await route.continue();
  });
  const archive = page.getByRole('region', { name: 'Archived vegetation field check' });
  try {
    await page.goto(field + '&lang=en', { waitUntil: 'domcontentloaded' });
    const shell = page.locator('#map.map-loading');
    await expect(shell).toBeVisible();
    await expect(archive.getByText('Comparison scenes 2026-11-05 / 2026-11-17')).toBeVisible();
    const mapBox = await shell.boundingBox();
    const archiveBox = await archive.boundingBox();
    expect(mapBox.height).toBeGreaterThanOrEqual(506);
    expect(archiveBox.y).toBeGreaterThanOrEqual(mapBox.y + mapBox.height);
  } finally {
    releaseMap();
  }
  const archiveDownload = archive.getByRole('link', { name: 'Download PDF' });
  await expect(archiveDownload).toHaveAttribute('href', pdf + '/en.pdf');
  expect((await archiveDownload.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('group', { name: 'Compare satellite passes' })).toHaveCount(0);
  const response = await page.request.get(pdf + '/en.pdf');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/application\/pdf/);
});

test('loads the directory on demand and skips redundant YouBike downloads when returning', async ({ page }) => {
  let dockRequests = 0;
  let directoryRequests = 0;
  await page.route('**/data/directory.json', route => {
    directoryRequests++;
    return route.continue();
  });
  await page.route('https://apis.youbike.com.tw/**', route => {
    dockRequests++;
    return route.fulfill({ json: [] });
  });
  const dock = page.waitForResponse(/station-yb2/);
  await page.goto('/');
  await dock;
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  expect(directoryRequests).toBe(0);
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(resolve => setTimeout(resolve, 75));
    }
  });
  expect(dockRequests).toBe(1);
  await page.getByRole('tab', { name: 'Find' }).click();
  await expect(page.getByRole('tabpanel').getByRole('searchbox')).toBeVisible();
  expect(directoryRequests).toBe(1);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('tab', { name: 'Find' }).click();
  expect(directoryRequests).toBe(1);
});
