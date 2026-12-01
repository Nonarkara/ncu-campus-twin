import { test, expect } from '@playwright/test';

const epoch = Date.parse('2026-12-01T02:20:00Z');
const asOf = new Date('2026-12-01T02:00:00Z').toISOString();
const meta = { source: 'Fixture forecast', tier: 'forecast', asOf };
const hourly = Array.from({ length: 24 }, (_, hour) => {
  const time = new Date(Date.parse(asOf) + (hour + 8) * 3600e3).toISOString().slice(0, 16);
  return { time, hm: time.slice(11), ghi: 1000, temp: 24, precip: 0, prob: 0, gust: 5, uv: 2 };
});
const bulletin = { now: new Date(epoch).toISOString(), forecastMeta: meta, hourly, items: [], steady: [], slots: [] };

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(epoch + 100) });
  await page.route('**/api/live', route => route.fulfill({
    json: { road: { data: [], meta: { source: 'Fixture road', tier: 'unavailable', asOf: null } } },
  }));
  await page.route('**/api/news', route => route.fulfill({ json: { items: [], meta, stats: {} } }));
  await page.route('https://apis.youbike.com.tw/**', route => route.fulfill({ json: [] }));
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
