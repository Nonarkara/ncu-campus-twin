import { expect, test } from '@playwright/test';
import { inspectMapGeometry } from '../tools/map-geometry.mjs';

const screenSizes = [[320, 568], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
const lenses = ['today', 'twin', 'move', 'power', 'find'];
const noReading = { source: 'Fixture', tier: 'unavailable', asOf: null };
test.setTimeout(60_000);

async function openCampus(page, news = { items: [], meta: noReading }) {
  // Geometry fixtures run offline. The independent rendered audit checks the production fonts.
  await page.route('https://**/*', route => route.abort());
  await page.route('**/api/today', route => route.fulfill({ status: 503 }));
  await page.route('**/api/live', route => route.fulfill({ json: { road: { data: [], meta: noReading } } }));
  await page.route('**/api/news', route => route.fulfill({ json: news }));
  await page.route('https://apis.youbike.com.tw/**', route => route.fulfill({ json: [] }));
  await page.route('https://tiles.openfreemap.org/**/*.pbf', route => route.fulfill({ contentType: 'application/x-protobuf', body: '' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#map[data-map-ready="true"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
}

async function checkMap(page, requireShare) {
  await expect.poll(async () => {
    const { findings } = await page.evaluate(inspectMapGeometry, { requireReady: true, requireShare });
    return findings;
  }).toEqual([]);
}

async function checkWidth(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
}

for (const [index, [width, height]] of screenSizes.entries()) {
  for (const locale of ['en-US', 'zh-TW']) {
    const english = locale === 'en-US';
    const dark = index % 2 === Number(english);
    test.describe(`${width} × ${height}, ${locale}, ${dark ? 'dark' : 'light'}`, () => {
      test.use({ viewport: { width, height }, locale, colorScheme: dark ? 'dark' : 'light', isMobile: width < 900, hasTouch: width < 900 });
      test('switches all five lenses without changing the operating map or viewport width', async ({ page }) => {
        await openCampus(page);
        await expect(page.locator('html')).toHaveAttribute('lang', english ? 'en' : 'zh-Hant');
        await expect(page.locator('html')).toHaveAttribute('data-appearance', dark ? 'dark' : 'light');
        if (width < 900) {
          const tabs = await page.getByRole('tab').evaluateAll(items => items.map(tab => {
            const { width, height } = tab.getBoundingClientRect();
            return { label: tab.textContent, width, height };
          }));
          expect(tabs.filter(tab => tab.width < 32 || tab.height < 32)).toEqual([]);
        } else {
          expect((await page.locator('.app-head .bar').boundingBox()).height).toBeLessThanOrEqual(56);
        }
        const canvas = await page.locator('#map canvas').elementHandle();
        for (const lens of lenses) {
          const tab = page.locator(`#lens-tab-${lens}`);
          await tab.click();
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          await expect(page.locator(`#lens-panel-${lens}`)).toBeVisible();
          await checkWidth(page);
          if (lens === 'today' || lens === 'twin') {
            await checkMap(page, [390, 1024, 1440].includes(width));
            expect(await canvas.evaluate(original => original === document.querySelector('#map canvas'))).toBe(true);
          }
        }
      });
    });
  }
}

test.describe('Traditional Chinese phone at enlarged text', () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', isMobile: true, hasTouch: true });
  test('keeps map instruments clear in Twin and at a selected Move stop', async ({ page }) => {
    await openCampus(page);
    await page.addStyleTag({ content: ':root { --t-body: 28px; --t-micro: 22px; --t-kpi: 36px; --t-hero: 80px; }' });
    await page.locator('#lens-tab-twin').click();
    await checkMap(page, false);
    await checkWidth(page);
    await page.locator('#lens-tab-move').click();
    const stop = page.getByRole('button', { name: '中央大學警衛室', exact: true });
    await stop.click();
    await checkMap(page, false);
    await checkWidth(page);
    await expect(page.locator('#map-region')).toBeFocused();
  });
});

test.describe('1024 px desktop Twin with news', () => {
  test.use({ viewport: { width: 1024, height: 768 }, locale: 'en-US' });
  test('keeps canvas space when the two sourced overlays and ticker are visible', async ({ page }) => {
    const now = new Date().toISOString();
    await openCampus(page, {
      meta: { source: 'Fixture News', tier: 'live', asOf: now },
      items: [{ id: 'campus-article', scope: 'ncu', topic: 'campus', lang: 'en', source: 'Fixture News',
        title: 'Published campus news', url: 'https://www.ncu.edu.tw/', firstSeenAt: now, publishedAt: now }],
    });
    await page.locator('#lens-tab-twin').click();
    await expect(page.getByRole('region', { name: 'NCU news wire' })).toBeVisible();
    await page.getByRole('button', { name: 'Drainage proxy', exact: true }).click();
    await page.getByRole('button', { name: 'District', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Method and credits' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'OSM district boundary' })).toBeVisible();
    await checkMap(page, true);
    await checkWidth(page);
  });

  test('keeps the map budget with field comparison, ticker, district and drainage', async ({ page }) => {
    const now = new Date().toISOString();
    await openCampus(page, {
      meta: { source: 'Fixture News', tier: 'live', asOf: now },
      items: [{ id: 'campus-article', scope: 'ncu', topic: 'campus', lang: 'en', source: 'Fixture News',
        title: 'Published campus news', url: 'https://www.ncu.edu.tw/', firstSeenAt: now, publishedAt: now }],
    });
    await page.locator('#lens-tab-twin').click();
    await page.getByRole('button', { name: 'Repeat change' }).click();
    await page.getByRole('button', { name: 'Open field card for largest area' }).click();
    await expect(page.locator('.field-detail').getByRole('group', { name: 'Compare satellite passes' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Compare satellite passes' })).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'NCU news wire' })).toBeVisible();
    await page.locator('#twin-layer-drainage').click();
    await page.locator('#twin-layer-district').click();
    await expect(page.getByRole('link', { name: 'Method and credits' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'OSM district boundary' })).toBeVisible();
    await checkMap(page, true);
    await checkWidth(page);
  });
});

test.describe('820 px tablet single-column panel', () => {
  test.use({ viewport: { width: 820, height: 1180 }, locale: 'en-US' });
  test('uses multi-column grids and caps chart width so rows do not stretch across void', async ({ page }) => {
    await openCampus(page);
    await checkWidth(page);
    const steadyWidth = await page.locator('.steady li').first().evaluate(el => el.getBoundingClientRect().width);
    const anchorWidth = await page.locator('.anchors .anchor-btn').first().evaluate(el => el.getBoundingClientRect().width);
    expect(steadyWidth).toBeLessThanOrEqual(420);
    expect(anchorWidth).toBeLessThanOrEqual(280);
    await page.locator('#lens-tab-power').click();
    const chartBox = await page.locator('.chart').first().boundingBox();
    expect(chartBox).not.toBeNull();
    expect(chartBox.width).toBeLessThanOrEqual(465);
  });
});
