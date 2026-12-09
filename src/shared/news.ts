// Open-news ingestion, classification, deduplication, and analytics for NCU & Taoyuan.
// Pure functions, zero dependencies — runs identically in Cloudflare Worker and Node CLI.
import type { Meta } from './today';
import { instantMillis } from './instant.ts';

export type NewsScope = 'ncu' | 'taoyuan';
export type NewsTopic = 'energy' | 'mobility' | 'environment' | 'research' | 'campus' | 'civic';

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string | null; // Source publication time, when supplied
  firstSeenAt: string; // ISO-8601
  scope: NewsScope;
  topic: NewsTopic;
  lang: 'zh' | 'en';
}

export interface NewsStats {
  total: number;
  ncuCount: number;
  taoyuanCount: number;
  last24h: number;
  byTopic: Record<NewsTopic, number>;
  topSources: { source: string; count: number }[];
}

export interface NewsPayload {
  meta: Meta;
  items: NewsItem[];
  stats: NewsStats;
}

const TOPICS = ['energy', 'mobility', 'environment', 'research', 'campus', 'civic'];
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function webLink(value: string): boolean {
  try {
    const parsed = new URL(value);
    return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch { return false; }
}

export function readNewsItems(rows: unknown[], now: number, legacy = false): NewsItem[] {
  const byId = new Map<string, NewsItem>();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const { id, title, url, source, scope, topic, lang, firstSeenAt, publishedAt } = row as Record<string, unknown>;
    if (!nonempty(id) || !nonempty(title) || !nonempty(url) || !webLink(url) || !nonempty(source) ||
        (scope !== 'ncu' && scope !== 'taoyuan') || (lang !== 'en' && lang !== 'zh') ||
        typeof topic !== 'string' || !TOPICS.includes(topic) ||
        typeof firstSeenAt !== 'string' || !(instantMillis(firstSeenAt) <= now)) continue;
    if (publishedAt != null && (typeof publishedAt !== 'string' || !Number.isFinite(instantMillis(publishedAt)))) continue;
    // Prior ingestion used the collection instant as the publication fallback.
    const publication = legacy && instantMillis(publishedAt) === instantMillis(firstSeenAt) ? null : publishedAt ?? null;
    const item: NewsItem = { id, title, url, source, scope, topic: topic as NewsTopic, lang, firstSeenAt, publishedAt: publication };
    const earlier = byId.get(id);
    if (!earlier || instantMillis(firstSeenAt) < instantMillis(earlier.firstSeenAt)) byId.set(id, item);
  }
  return [...byId.values()];
}

export function isRecentlyPublished(item: NewsItem, now: number, limit: number): boolean {
  const age = now - instantMillis(item.publishedAt);
  return age >= 0 && age < limit;
}

export const NEWS_FEEDS: { id: string; url: string; defaultScope: NewsScope; lang: 'zh' | 'en' }[] = [
  {
    id: 'ncu-zh',
    url: 'https://news.google.com/rss/search?q=%22%E4%B8%AD%E5%A4%AE%E5%A4%A7%E5%AD%B8%22&hl=zh-TW&gl=TW&ceid=TW:zh-Hant',
    defaultScope: 'ncu',
    lang: 'zh',
  },
  {
    id: 'taoyuan-zh',
    url: 'https://news.google.com/rss/search?q=%E6%A1%83%E5%9C%92+%E4%B8%AD%E5%A3%A2&hl=zh-TW&gl=TW&ceid=TW:zh-Hant',
    defaultScope: 'taoyuan',
    lang: 'zh',
  },
  {
    id: 'ncu-en',
    url: 'https://news.google.com/rss/search?q=%22National+Central+University%22+Taiwan&hl=en-US&gl=US&ceid=US:en',
    defaultScope: 'ncu',
    lang: 'en',
  },
];

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[\s\p{P}]+/gu, '');
}

export function classifyScope(title: string, defaultScope: NewsScope): NewsScope {
  if (/中央大學|中大(?![路湖])|national central university|\bncu\b/i.test(title)) return 'ncu';
  return defaultScope === 'ncu' && /中大|中央/i.test(title) ? 'ncu' : 'taoyuan';
}

/** Crime and sexual-violence headlines are not campus operations data: they never reach the console's lists or wire.
 *  (Audit 2026-12-09: the default corpus view opened on an assault story from the Taoyuan feed.) */
const SENSITIVE = /性侵|性騷|強制猥褻|猥褻|硬上|強姦|強暴|姦|殺人|命案|屍|槍擊|砍人|毒駕|酒駕|肇事|身亡|死亡車禍|詐騙|綁架|自殺|\b(rape|sexual assault|murder|homicide|stabbing|shooting|suicide)\b/i;
export function isSensitive(title: string): boolean { return SENSITIVE.test(title); }

export function classifyTopic(title: string): NewsTopic {
  // English terms need word boundaries: bare 'ai' matched 'Taiwan', 'rain' matched 'training'.
  if (/微電網|太陽能|光電|儲能|停電|台電|電網|淨零|碳中和|綠能|節能|氫能/.test(title) || /\b(microgrid|solar|energy|carbon|power grid|outage)\b/i.test(title)) return 'energy';
  if (/公車|9025|高鐵|捷運|國道|交流道|交通|停車|YouBike|鐵路|火車|塞車|轉運/.test(title) || /\b(bus|buses|transit|traffic|railway|metro|MRT)\b/i.test(title)) return 'mobility';
  if (/豪雨|大雨|颱風|空品|PM2\.?5|高溫|地震|水情|降雨|淹水|氣象|生態|環境/.test(title) || /\b(weather|rainfall|typhoon|earthquake|air quality|climate|flood)\b/i.test(title)) return 'environment';
  if (/衛星|太空|遙測|人工智慧|實驗室|研究|量子|晶片|半導體|產學|鹿林|USR/.test(title) || /\bAI\b/.test(title) || /\b(satellite|space|research|laboratory|quantum|semiconductor)\b/i.test(title)) return 'research';
  if (/宿舍|招生|校長|總務|校慶|開學|學生|運動會|獎學金|圖書館|教授/.test(title) || /\b(campus|students?|dorm|university)\b/i.test(title)) return 'campus';
  return 'civic';
}

function hashId(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function parseGoogleNewsRss(
  xml: string,
  defaultScope: NewsScope,
  lang: 'zh' | 'en',
  nowIso: string,
  limit = 25,
): NewsItem[] {
  const items: NewsItem[] = [];
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);
  for (const m of matches) {
    if (items.length >= limit) break;
    const block = m[1];
    const rawTitle = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const url = decodeXml(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
    const pubRaw = decodeXml(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
    const srcTag = decodeXml(block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '');
    if (!rawTitle || !webLink(url)) continue; // feed text is untrusted: only web links reach an href

    // Strip trailing " - SourceName" that Google News appends to titles
    let title = rawTitle;
    let source = srcTag || 'Google News';
    const suffix = ` - ${source}`;
    if (srcTag && title.endsWith(suffix)) {
      title = title.slice(0, -suffix.length).trim();
    } else if (!srcTag) {
      const idx = title.lastIndexOf(' - ');
      if (idx > 12) {
        source = title.slice(idx + 3).trim();
        title = title.slice(0, idx).trim();
      }
    }

    const rfc822 = /^(?:[A-Z][a-z]{2}, )?\d{1,2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}(?::\d{2})? (?:UT|UTC|GMT|[+-]\d{4})$/;
    const parsedMs = rfc822.test(pubRaw) ? Date.parse(pubRaw) : instantMillis(pubRaw);
    const publishedAt = Number.isNaN(parsedMs) ? null : new Date(parsedMs).toISOString();
    const norm = normalizeTitle(title);
    if (!norm) continue;

    items.push({
      id: hashId(norm),
      title,
      url,
      source,
      publishedAt,
      firstSeenAt: nowIso,
      scope: classifyScope(title, defaultScope),
      topic: classifyTopic(title),
      lang,
    });
  }
  return items;
}

export function mergeNewsCorpus(existing: NewsItem[], incoming: NewsItem[], maxItems = 300): NewsItem[] {
  const byId = new Map<string, NewsItem>();
  for (const it of existing) byId.set(it.id, it);
  for (const it of incoming) {
    const prev = byId.get(it.id);
    if (prev) {
      // Preserve earliest firstSeenAt and upgrade scope to 'ncu' if matched
      byId.set(it.id, {
        ...it,
        firstSeenAt: instantMillis(prev.firstSeenAt) < instantMillis(it.firstSeenAt) ? prev.firstSeenAt : it.firstSeenAt,
        publishedAt: it.publishedAt ?? prev.publishedAt,
        scope: prev.scope === 'ncu' || it.scope === 'ncu' ? 'ncu' : 'taoyuan',
      });
    } else {
      byId.set(it.id, it);
    }
  }
  return [...byId.values()]
    .sort((a, b) => instantMillis(b.publishedAt ?? b.firstSeenAt) - instantMillis(a.publishedAt ?? a.firstSeenAt))
    .slice(0, maxItems);
}

export function summarizeNews(items: NewsItem[], nowMs = Date.now()): NewsStats {
  const byTopic: Record<NewsTopic, number> = {
    energy: 0, mobility: 0, environment: 0, research: 0, campus: 0, civic: 0,
  };
  const srcCounts = new Map<string, number>();
  let ncuCount = 0, taoyuanCount = 0, last24h = 0;

  for (const it of items) {
    if (it.scope === 'ncu') ncuCount++;
    else taoyuanCount++;
    if (isRecentlyPublished(it, nowMs, 24 * 3600e3)) last24h++;
    byTopic[it.topic] = (byTopic[it.topic] ?? 0) + 1;
    srcCounts.set(it.source, (srcCounts.get(it.source) ?? 0) + 1);
  }

  const topSources = [...srcCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([source, count]) => ({ source, count }));

  return { total: items.length, ncuCount, taoyuanCount, last24h, byTopic, topSources };
}

export function toJsonl(items: NewsItem[]): string {
  return items.map(it => JSON.stringify(it)).join('\n') + (items.length ? '\n' : '');
}

// Quote every cell, and defuse a leading = + - @ tab or CR so a spreadsheet never runs a headline as a formula (OWASP CSV injection).
const csvEsc = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
export function toCsv(items: NewsItem[]): string {
  const header = 'id,publishedAt,firstSeenAt,scope,topic,lang,source,title,url';
  const rows = items.map(it =>
    [it.id, it.publishedAt ?? '', it.firstSeenAt, it.scope, it.topic, it.lang, it.source, it.title, it.url].map(csvEsc).join(','),
  );
  return [header, ...rows].join('\n') + '\n';
}
