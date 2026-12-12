import { describe, expect, it } from 'vitest';
import { glyphServiceSummary, isOpenFreeMapGlyph, releaseBrowserIssues } from '../tools/release-browser-issues.mjs';

const url = 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf';
const webkit = '/tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf due to access control checks.';
const matchingFailure = { url, reason: 'Origin https://ncu.nonarkara.org is not allowed by Access-Control-Allow-Origin. Status code: 503' };

describe('production release browser diagnostics', () => {
  it('records the observed WebKit error when the same glyph request failed', () => {
    const fullMessage = `Fetch API cannot load ${url} due to access control checks.`;
    const result = releaseBrowserIssues([webkit, fullMessage], [matchingFailure], []);
    expect(result.unexpectedErrors).toEqual([]);
    expect(result.glyphService).toEqual({ requestFailures: [matchingFailure], pageErrors: [webkit, fullMessage] });
  });

  it('requires a failed request for the exact glyph range before accepting the error', () => {
    expect(releaseBrowserIssues([webkit], [], []).unexpectedErrors).toEqual([webkit]);
    expect(releaseBrowserIssues([webkit], [{ ...matchingFailure, url: url.replace('0-255', '256-511') }], []).unexpectedErrors)
      .toEqual([webkit]);
    expect(releaseBrowserIssues([webkit], [{ url, status: 503 }], []).unexpectedErrors).toEqual([webkit]);
  });

  it('keeps unexpected errors and connection-policy blocks visible to the verifier', () => {
    const errors = ['TypeError: renderDestination is not a function',
      `A first-party map error while loading ${url}`, webkit.replace('openfreemap.org', 'openfreemap.org.example')];
    const policy = ['https://tiles.openfreemap.org'];
    const result = releaseBrowserIssues([webkit, ...errors], [matchingFailure], policy);
    expect(result.unexpectedErrors).toEqual(errors);
    expect(result.blockedConnections).toEqual(policy);
    expect(result.glyphService.pageErrors).toEqual([webkit]);
  });

  it('matches the exact HTTPS glyph endpoint', () => {
    expect(isOpenFreeMapGlyph(url)).toBe(true);
    for (const other of [url.replace('https:', 'http:'), url.replace('openfreemap.org', 'openfreemap.org.example'),
      url.replace('/fonts/', '/other/'), url + '?test', url.replace('/0-255.pbf', '/status')]) {
      expect(isOpenFreeMapGlyph(other)).toBe(false);
    }
  });
});

describe('glyph service summary', () => {
  it('is silent when no engine saw a glyph fault', () => {
    expect(glyphServiceSummary([
      { engine: 'chromium', glyphService: { requestFailures: [], pageErrors: [] } },
      { engine: 'webkit', glyphService: { requestFailures: [], pageErrors: [] } },
    ])).toEqual({ requestFailures: 0, pageErrors: 0, engines: [] });
  });

  it('names the engines that saw faults, so a tolerated outage cannot hide', () => {
    expect(glyphServiceSummary([
      { engine: 'chromium', glyphService: { requestFailures: [matchingFailure], pageErrors: [webkit] } },
      { engine: 'webkit', glyphService: { requestFailures: [], pageErrors: [] } },
    ])).toEqual({ requestFailures: 1, pageErrors: 1, engines: ['chromium'] });
  });

  it('treats a journey with no glyph record as clean', () => {
    expect(glyphServiceSummary([{ engine: 'chromium' }])).toEqual({ requestFailures: 0, pageErrors: 0, engines: [] });
    expect(glyphServiceSummary([])).toEqual({ requestFailures: 0, pageErrors: 0, engines: [] });
  });
});
