import { describe, it, expect } from 'vitest';
import {
  classifyScope,
  classifyTopic,
  mergeNewsCorpus,
  parseGoogleNewsRss,
  readNewsItems,
  isRecentlyPublished,
  summarizeNews,
  toCsv,
  toJsonl,
} from '../src/shared/news';

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>中央大學攜手台電簽署微電網意向書 建置 1 MW 儲能 - 中央社</title>
    <link>https://example.com/1</link>
    <pubDate>Sun, 22 Nov 2026 04:00:00 GMT</pubDate>
    <source url="https://cna.com.tw">中央社</source>
  </item>
  <item>
    <title>桃園中壢交流道尖峰壅塞 9025A 公車班次調整 - 聯合報</title>
    <link>https://example.com/2</link>
    <pubDate>Sun, 22 Nov 2026 02:00:00 GMT</pubDate>
    <source url="https://udn.com">聯合報</source>
  </item>
</channel></rss>`;

describe('news ingestion & corpus engine', () => {
  it('parses RSS items, strips source suffix, classifies scope & topic', () => {
    const items = parseGoogleNewsRss(SAMPLE_RSS, 'taoyuan', 'zh', '2026-11-22T05:00:00.000Z');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: '中央大學攜手台電簽署微電網意向書 建置 1 MW 儲能',
      source: '中央社',
      scope: 'ncu',
      topic: 'energy',
    });
    expect(items[1]).toMatchObject({
      source: '聯合報',
      scope: 'taoyuan',
      topic: 'mobility',
    });
  });

  it('deduplicates corpus while preserving earliest firstSeenAt', () => {
    const first = parseGoogleNewsRss(SAMPLE_RSS, 'taoyuan', 'zh', '2026-11-22T05:00:00.000Z');
    const second = parseGoogleNewsRss(SAMPLE_RSS, 'taoyuan', 'zh', '2026-11-22T06:00:00.000Z');
    const merged = mergeNewsCorpus(first, second);
    expect(merged).toHaveLength(2);
    expect(merged[0].firstSeenAt).toBe('2026-11-22T05:00:00.000Z');
  });

  it('summarizes corpus stats and exports valid JSONL and CSV', () => {
    const items = parseGoogleNewsRss(SAMPLE_RSS, 'taoyuan', 'zh', '2026-11-22T05:00:00.000Z');
    const stats = summarizeNews(items, Date.parse('2026-11-22T06:00:00.000Z'));
    expect(stats).toMatchObject({ total: 2, ncuCount: 1, taoyuanCount: 1, last24h: 2 });
    expect(stats.byTopic.energy).toBe(1);
    expect(stats.byTopic.mobility).toBe(1);
    expect(toJsonl(items).trim().split('\n')).toHaveLength(2);
    expect(toCsv(items).trim().split('\n')).toHaveLength(3);
  });

  it('classifies English NCU research headlines accurately', () => {
    expect(classifyScope('National Central University launches lunar payload', 'taoyuan')).toBe('ncu');
    expect(classifyTopic('National Central University launches lunar satellite payload')).toBe('research');
  });
});

describe('untrusted feed text', () => {
  it('drops items whose link is not http(s)', () => {
    const rss = `<rss><channel><item><title>中央大學新聞標題測試一 - 某報</title><link>javascript:alert(1)</link><pubDate>Sun, 22 Nov 2026 04:00:00 GMT</pubDate></item></channel></rss>`;
    expect(parseGoogleNewsRss(rss, 'ncu', 'zh', '2026-11-22T00:00:00Z')).toEqual([]);
  });
  it('CSV export never starts a cell with a formula character', () => {
    const csv = toCsv([{ id: 'x', title: '=HYPERLINK("http://evil","click")', url: 'https://a.b', source: '+x', publishedAt: '', firstSeenAt: '', scope: 'ncu', topic: 'campus', lang: 'en' } as any]);
    const row = csv.split('\n')[1];
    expect(row).not.toMatch(/(^|,)"[=+\-@]/);
  });
});

describe('topic rules use word boundaries', () => {
  it('does not file Taiwan economy news under research or a training story under environment', () => {
    expect(classifyTopic("Taiwan's consumer confidence weakens")).toBe('civic');
    expect(classifyTopic('Teacher training programme opens in Zhongli')).toBe('civic');
    expect(classifyTopic('NCU AI lab wins award')).toBe('research');
  });
});

it('keeps unknown and future publication out of recent counts and preserves first seen through updates', () => {
  const seen = '2026-11-22T05:00:00.000Z';
  const after = '2026-11-22T05:15:00.000Z';
  const unknown = parseGoogleNewsRss(SAMPLE_RSS.replace('<pubDate>Sun, 22 Nov 2026 04:00:00 GMT</pubDate>', ''), 'ncu', 'zh', seen)[0];
  const valid = parseGoogleNewsRss(SAMPLE_RSS, 'ncu', 'zh', after)[0];
  const future = { ...valid, id: 'future', publishedAt: '2026-11-23T05:00:00Z' };
  expect(unknown).toMatchObject({ publishedAt: null, firstSeenAt: seen });
  expect(summarizeNews([unknown, future, valid], Date.parse(after)).last24h).toBe(1);
  expect(isRecentlyPublished(future, Date.parse(after), 86400e3)).toBe(false);
  expect(mergeNewsCorpus([unknown], [valid])[0]).toMatchObject({ publishedAt: valid.publishedAt, firstSeenAt: seen });
  expect(mergeNewsCorpus([valid], [unknown])[0]).toMatchObject({ publishedAt: valid.publishedAt, firstSeenAt: seen });
  expect(toCsv([unknown]).split('\n')[1]).toMatch(/^[^,]+,"","2026-11-22T05:00/);
  expect(JSON.parse(toJsonl([unknown]))).toMatchObject({ publishedAt: null, firstSeenAt: seen });
});

it('validates individual saved records and interprets historical collection-time fallbacks', () => {
  const seen = '2026-11-22T05:00:00.000Z';
  const rows = parseGoogleNewsRss(SAMPLE_RSS, 'ncu', 'zh', seen);
  const [known, legacyFallback] = [rows[0], { ...rows[1], publishedAt: '2026-11-22T13:00:00+08:00' }];
  const items = readNewsItems([null, { id: 'bad' }, { ...known, url: 'invalid' }, { ...known, topic: 'invalid' }, known, legacyFallback], Date.parse(seen), true);
  expect(items).toEqual([known, { ...legacyFallback, publishedAt: null }]);
  expect(readNewsItems([legacyFallback], Date.parse(seen))).toEqual([legacyFallback]);
});

describe('sensitive headlines stay off the campus console', () => {
  it('flags crime and sexual-violence stories, leaves campus news alone', async () => {
    const { isSensitive } = await import('../src/shared/news');
    expect(isSensitive('「今天一定要X到妳」OL加班到深夜…遭陌生男闖入壓制欲硬上')).toBe(true);
    expect(isSensitive('桃園中壢毒駕害1死6傷！ 肇事28歲男裁定收押')).toBe(true);
    expect(isSensitive('宏致30週年運動會 董座袁万丁：持續深化與中央大學產學合作培育人才')).toBe(false);
    expect(isSensitive('NCU AI lab wins award')).toBe(false);
  });
});
