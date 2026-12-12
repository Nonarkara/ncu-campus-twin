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
  const engines = ['chromium', 'webkit'];
  const clean = { requestFailures: [], pageErrors: [] };
  const degraded = { requestFailures: [matchingFailure], pageErrors: [webkit] };

  it('reports clean only when every engine supplied diagnostics', () => {
    expect(glyphServiceSummary([
      { engine: 'chromium', glyphService: clean }, { engine: 'webkit', glyphService: clean },
    ], engines)).toEqual({ status: 'clean', requestFailures: 0, pageErrors: 0, engines: [], missingEngines: [] });
  });

  it('names the engines that saw a provider fault', () => {
    expect(glyphServiceSummary([
      { engine: 'chromium', glyphService: clean }, { engine: 'webkit', glyphService: degraded },
    ], engines)).toEqual({
      status: 'provider-degraded', requestFailures: 1, pageErrors: 1, engines: ['webkit'], missingEngines: [],
    });
  });

  it('keeps provider faults visible when another engine supplied no evidence', () => {
    expect(glyphServiceSummary([
      { engine: 'chromium' }, { engine: 'webkit', glyphService: degraded },
    ], engines)).toEqual({
      status: 'incomplete', requestFailures: 1, pageErrors: 1, engines: ['webkit'], missingEngines: ['chromium'],
    });
    expect(glyphServiceSummary([], engines).missingEngines).toEqual(engines);
  });
});
