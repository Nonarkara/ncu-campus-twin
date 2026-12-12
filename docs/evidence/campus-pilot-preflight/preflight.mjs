import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const origin = 'https://ncu.nonarkara.org';
const response = await fetch(origin + '/api/health');
assert.equal(response.status, 200);
const health = await response.json();
assert.equal(health.build, '9950df9010828d2a9aba9235c2eea34102d8297b');
const [edition] = JSON.parse(await readFile('data/field-editions.json', 'utf8'));
const results = [];
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const lang of ['en', 'zh-Hant']) {
      const en = lang === 'en';
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      const checks = [];
      const go = async query => {
        const response = await page.goto(origin + '/?' + query + 'lang=' + lang, {waitUntil: 'domcontentloaded', timeout: 30000});
        assert([200, 304].includes(response.status()));
      };
      const destinations = [
        { id: 'library', name: en ? 'Library' : '圖書館', query: en ? 'Library' : '圖書館', building: en ? 'Main Library' : '總圖書館', official: 'www.lib.ncu.edu.tw' },
        { id: 'international-affairs', name: en ? 'Office of International Affairs' : '國際事務處', query: en ? 'International Affairs' : '國際事務處', building: en ? 'Teaching and Research Building (TR), first floor' : '教學研究大樓一樓', official: 'oia.ncu.edu.tw' },
      ];
      const checkCard = async dest => {
        const region = page.getByRole('region', { name: dest.name, exact: true });
        await region.getByText(dest.building, { exact: true }).waitFor({timeout: 20000});
        assert.equal(new URL(await region.getByRole('link', { name: en ? 'Official page' : '官方網頁' }).getAttribute('href')).hostname, dest.official);
      };
      for (const dest of destinations) {
        await go('place=' + dest.id + '&');
        await checkCard(dest);
        checks.push(dest.id + ' shared card');
        await go('');
        await page.getByRole('tab', {name: en ? 'Find' : '查詢', exact: true}).click();
        await page.getByRole('searchbox', {name: en ? 'Search directory' : '搜尋名錄'}).fill(dest.query);
        await page.getByRole('button', {name: en ? 'Open destination for ' + dest.name : '開啟' + dest.name + '目的地', exact: true}).click();
        await checkCard(dest);
        checks.push(dest.id + ' from home');
      }
      await go('field=' + edition.id + '&');
      const link = page.getByRole('link', { name: en ? 'Download PDF' : '下載 PDF', exact: true });
      await link.waitFor({timeout: 20000});
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      assert.equal(createHash('sha256').update(await readFile(await download.path())).digest('hex'), edition.pdf[lang]);
      checks.push('field PDF downloaded with edition checksum');
      const blocked = new Set();
      await context.route(url => url.origin === origin && (/^\/assets\/CampusMap-.*\.js$/.test(url.pathname) || url.pathname === '/data/campus.json'), route => {
        blocked.add(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await go('place=international-affairs&');
      await page.getByText(en ? 'Campus map unavailable.' : '校園地圖目前無法載入。', {exact:true}).waitFor({timeout:20000});
      await checkCard(destinations[1]);
      assert(blocked.has('/data/campus.json'));
      assert([...blocked].some(path => path.startsWith('/assets/CampusMap-')));
      checks.push('office card and official link visible with both map requests blocked');
      await context.close();
      results.push({ engine:engine.name(), lang, checks });
    }
  } finally {
    await browser.close();
  }
}
console.log(JSON.stringify({ checkedAt:new Date().toISOString(), version:health.version, build:health.build, health:health.status, profile:'desktop browsers at 390×844', results }, null, 2));
