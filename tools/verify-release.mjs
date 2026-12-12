import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { chromium, webkit } from 'playwright';
import { glyphServiceSummary, isOpenFreeMapGlyph, releaseBrowserIssues } from './release-browser-issues.mjs';

const base = new URL(process.argv[2] ?? 'https://ncu.nonarkara.org');
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const editions = JSON.parse(await readFile('data/field-editions.json', 'utf8'));

const request = async path => {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, path);
  return response;
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const health = await (await request('/api/health')).json();
assert.equal(health.build, sha, 'The production Worker build must match the verified checkout');
const localHtml = await readFile('dist/index.html', 'utf8');
assert.equal(await (await request('/')).text(), localHtml, 'Production HTML must match dist');
const files = ['/data/directory.json', '/data/ndvi.json'];
for (const file of await readdir('dist/assets')) files.push(`/assets/${file}`);
const pdfs = new Map();
for (const edition of editions) {
  for (const [language, digest] of Object.entries(edition.pdf)) {
    const path = `/field/${edition.id}/${language}.pdf`;
    pdfs.set(path, digest);
    files.push(path);
  }
}
const assets = await Promise.all(files.map(async path => {
  const expected = hash(await readFile('dist' + path));
  const response = await request(path);
  const received = hash(Buffer.from(await response.arrayBuffer()));
  assert.equal(received, expected, path);
  if (pdfs.has(path)) {
    assert.match(response.headers.get('content-type') ?? '', /^application\/pdf\b/i, path);
    assert.equal(received, pdfs.get(path), path + ' must match the edition checksum');
  }
  return { path, sha256: received };
}));

async function verifyEngine(engine) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      reducedMotion: 'reduce', locale: 'en-US', acceptDownloads: true,
    });
    const errors = [];
    const glyphFailures = [];
    const blockedConnections = [];
    context.on('requestfailed', request => {
      const url = request.url();
      const reason = request.failure()?.errorText;
      if (isOpenFreeMapGlyph(url) && reason && !/cancell?ed|ERR_ABORTED/i.test(reason)) {
        glyphFailures.push({ url, reason });
      }
    });
    context.on('response', response => {
      const url = response.url();
      const status = response.status();
      if (isOpenFreeMapGlyph(url) && status >= 400) glyphFailures.push({ url, status });
    });
    await context.exposeFunction('recordBlockedConnection', uri => { blockedConnections.push(uri); });
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => {
        if (event.disposition === 'enforce' && event.effectiveDirective === 'connect-src') {
          window.recordBlockedConnection(event.blockedURI);
        }
      });
    });
    const go = async path => {
      // Preserve in-flight requests from earlier journeys for their diagnostics.
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
      assert.equal(response?.status(), 200, path);
      return page;
    };

    const libraryPage = await go('/?place=library&lang=en');
    const library = libraryPage.getByRole('region', { name: 'Library', exact: true });
    await library.getByText('Main Library', { exact: true }).waitFor();
    const officePage = await go('/?place=international-affairs&lang=zh-Hant');
    const office = officePage.getByRole('region', { name: '國際事務處', exact: true });
    await office.getByText('教學研究大樓一樓', { exact: true }).waitFor();

    for (const edition of editions) {
      for (const language of ['en', 'zh-Hant']) {
        const page = await go(`/?field=${edition.id}&lang=${language}`);
        const name = language === 'en' ? 'Download PDF' : '下載 PDF';
        const link = page.getByRole('link', { name, exact: true });
        await link.waitFor();
        const path = `/field/${edition.id}/${language}.pdf`;
        assert.equal(await link.getAttribute('href'), path);
        const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
        assert.equal(await download.failure(), null, path);
        assert.equal(hash(await readFile(await download.path())), pdfs.get(path), path);
      }
    }
    const issues = releaseBrowserIssues(errors, glyphFailures, blockedConnections);
    assert.deepEqual(issues.blockedConnections, [], `${engine.name()} reported blocked app connections`);
    assert.deepEqual(issues.unexpectedErrors, [], `${engine.name()} reported unexpected page errors`);
    return { engine: engine.name(), viewport: '390×844', destinationLinks: 2, fieldDownloads: pdfs.size,
      glyphService: issues.glyphService };
  } finally {
    await browser.close();
  }
}
const engines = [chromium, webkit];
const journeys = [];
const failedEngines = [];
for (const engine of engines) {
  try {
    journeys.push(await verifyEngine(engine));
  } catch (error) {
    failedEngines.push({ engine: engine.name(), error: error.message });
    console.error(`${engine.name()} release verification failed: ${error.message}`);
  }
}

const glyphService = glyphServiceSummary(journeys, engines.map(engine => engine.name()));
if (glyphService.requestFailures || glyphService.pageErrors) {
  console.error(`Map glyph service: ${glyphService.requestFailures} failed request(s) and ${glyphService.pageErrors} page error(s) in ${glyphService.engines.join(', ')}. Map labels may be missing. This does not fail the release.`);
}
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), origin: base.origin, health, assets, journeys,
  failedEngines, glyphService }, null, 2));
if (glyphService.status === 'incomplete') process.exitCode = 1;
