import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const [baselineDir, baselineSha, candidateDir, candidateSha, output] = process.argv.slice(2);
if (!baselineDir || !candidateDir || !output || ![baselineSha, candidateSha].every(sha => /^[a-f0-9]{40}$/.test(sha ?? ''))) {
  throw new Error('Usage: node tools/arrival-timing.mjs <baseline dist> <baseline SHA> <candidate dist> <candidate SHA> <output.json>');
}
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json' };
const options = {
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'en-US',
};
const network = { offline: false, latency: 120, downloadThroughput: 200000, uploadThroughput: 100000,
  connectionType: 'cellular3g' };
const fileCache = new Map();
const serve = directory => new Promise(done => {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) return res.writeHead(503, { 'content-type': 'application/json' }).end('{}');
    const filename = directory + (path === '/' ? '/index.html' : path);
    try {
      if (!fileCache.has(filename)) fileCache.set(filename, gzipSync(await readFile(filename)));
      const body = fileCache.get(filename);
      res.writeHead(200, { 'content-type': mime[extname(filename)] ?? 'application/octet-stream',
        'content-encoding': 'gzip', 'content-length': body.length, 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1', () => done({ server, url: `http://127.0.0.1:${server.address().port}` }));
});

const builds = { baseline: await serve(resolve(baselineDir)), candidate: await serve(resolve(candidateDir)) };
const browser = await chromium.launch();
const browserVersion = browser.version();
const results = [];
const rounds = 9;
const journeys = ['find', 'direct'].flatMap(journey => [
  { build: 'baseline', journey }, { build: 'candidate', journey },
]);
try {
  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < journeys.length; i++) {
      const { build, journey } = journeys[(round + i) % journeys.length];
      const context = await browser.newContext(options);
      try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', network);
        await page.route('https://**/*', route => route.abort());
        await page.route('https://apis.youbike.com.tw/**', route => route.fulfill({ json: [] }));
        await page.addInitScript(({ journey }) => {
          const selector = journey === 'direct' ? '#destination-title' : '.cat[open] .dir a[href="https://oia.ncu.edu.tw/"]';
          window.__officeVisibleAt = null;
          const observer = new MutationObserver(() => {
            const node = document.querySelector(selector);
            if (node?.textContent.trim() === 'Office of International Affairs' && node.getClientRects().length) {
              window.__officeVisibleAt = performance.now();
              observer.disconnect();
            }
          });
          observer.observe(document, { childList: true, attributes: true, subtree: true, attributeFilter: ['open'] });
        }, { journey });
        const url = builds[build].url;
        await page.goto(url + (journey === 'direct' ? '/?place=international-affairs&lang=en' : '/'), { waitUntil: 'domcontentloaded' });
        let actionMs = null;
        if (journey === 'find') {
          await page.getByRole('tab', { name: 'Find' }).click();
          actionMs = await page.evaluate(() => performance.now());
          await page.getByRole('tabpanel').getByRole('searchbox').fill('Office of International Affairs');
          await page.getByRole('link', { name: 'Office of International Affairs', exact: true }).waitFor();
        } else {
          await page.getByRole('heading', { name: 'Office of International Affairs', exact: true }).waitFor();
        }
        const result = await page.evaluate(() => {
          const dir = performance.getEntriesByType('resource').find(r => new URL(r.name).pathname === '/data/directory.json');
          return { visibleMs: Math.round(window.__officeVisibleAt), detectedMs: Math.round(performance.now()), directoryRequestStartMs: dir ? Math.round(dir.startTime) : null,
            directoryResponseMs: dir ? Math.round(dir.responseEnd) : null };
        });
        if (result.visibleMs <= 0 || result.visibleMs > result.detectedMs) throw new Error('Visibility timestamp missing');
        results.push({ round, build, journey, ...result, afterFindMs: actionMs === null ? null : Math.round(result.visibleMs - actionMs) });
      } finally { await context.close(); }
    }
  }
} finally {
  await browser.close();
  Object.values(builds).forEach(build => build.server.close());
}
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return { median: sorted[Math.floor(sorted.length / 2)], mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length), min: sorted[0], max: sorted.at(-1) };
}
const summary = journeys.map(({ build, journey }) => {
  const rows = results.filter(result => result.build === build && result.journey === journey);
  return { build, journey, navigationToTextMs: stats(rows.map(row => row.visibleMs)),
    afterFindMs: journey === 'find' ? stats(rows.map(row => row.afterFindMs)) : null };
});
const report = { methodology: 'Cold Chromium contexts. Local gzip production builds. Nine rounds, rotated order. 390×844, 120 ms, 200000 B/s down. Third-party requests blocked except empty YouBike fixture and unavailable API responses. Find: open app, select Find, type the office name, wait for matching official link. Direct: open shared office URL and wait for heading. A MutationObserver recorded when each target first had rendered bounds. detectedMs shows when the automation next observed it. Automation times do not represent human task times.', builds: { baseline: baselineSha, candidate: candidateSha }, browser: browserVersion, summary, results };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
