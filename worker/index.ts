// Edge: static assets + /api/today. Fetches open feeds, wraps each in {source, tier, asOf}, runs the Today engine.
import pkg from '../package.json';
import { BUILD_SHA } from '../src/shared/build-info.generated';
import { buildToday, type Feed, type Forecast, type Air } from '../src/shared/today';
import { instantMillis } from '../src/shared/instant';
import { stationFeed } from '../src/shared/station-aqi';
import { readStationAqi, updateStationAqi } from './station-aqi';
import { LOCAL_LIVE_MAX_AGE_MS, latestObservation, parseVDLive, readRoadRows, type Live } from '../src/shared/live';
import {
  NEWS_FEEDS,
  mergeNewsCorpus,
  parseGoogleNewsRss,
  readNewsItems,
  summarizeNews,
  toCsv,
  toJsonl,
  type NewsItem,
  type NewsPayload,
} from '../src/shared/news';

interface Env { ASSETS: Fetcher; LIVE: KVNamespace; DEV?: string; BUILD?: string }
const LAT = 24.9684, LON = 121.1916; // OSM relation/18727079 centre

async function getJson<T>(url: string, ms = 12000): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'ncu-campus-twin/0.1' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json() as Promise<T>;
}

interface OpenMeteoForecastRaw {
  hourly?: {
    time?: string[];
    precipitation?: number[];
    precipitation_probability?: number[];
    temperature_2m?: number[];
    wind_gusts_10m?: number[];
    uv_index?: number[];
    shortwave_radiation?: number[];
  };
}

interface OpenMeteoAirRaw {
  current?: { time?: string; pm2_5?: number | null };
}

async function forecast(now: Date): Promise<Feed<Forecast>> {
  const source = 'Open-Meteo forecast';
  try {
    const j = await getJson<OpenMeteoForecastRaw>(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&timezone=Asia%2FTaipei&forecast_days=2` +
      '&hourly=precipitation,precipitation_probability,temperature_2m,wind_gusts_10m,uv_index,shortwave_radiation&wind_speed_unit=ms');
    const h = j.hourly;
    if (!h || ![h.time, h.precipitation, h.precipitation_probability, h.temperature_2m, h.wind_gusts_10m, h.uv_index].every(Array.isArray)) {
      throw new Error('Incomplete hourly forecast');
    }
    // asOf = the forecast hour the 'now' values come from (Asia/Taipei slot), not the request time
    const slot = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 13) + ':00';
    const asOf = (h.time as string[]).includes(slot) ? `${slot}:00+08:00` : null;
    return { meta: { source, tier: 'forecast', asOf },
      data: {
        time: h.time!,
        precip: h.precipitation!,
        prob: h.precipitation_probability!,
        temp: h.temperature_2m!,
        gust: h.wind_gusts_10m!,
        uv: h.uv_index!,
        ghi: h.shortwave_radiation,
      } };
  } catch { return { data: null, meta: { source, tier: 'unavailable', asOf: null } }; }
}

/** Open-Meteo CAMS modeled PM2.5 fallback. (The Civil IoT integration left the request path on 2026-12-01. Archive in var/civiliot/. Official MOENV station AQI is served via /api/live.) */
async function air(): Promise<Feed<Air>> {
  const source = 'Open-Meteo CAMS model';
  try {
    const j = await getJson<OpenMeteoAirRaw>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=pm2_5&timezone=Asia%2FTaipei`);
    if (typeof j.current?.pm2_5 !== 'number' || !j.current.time) {
      throw new Error('Incomplete CAMS response');
    }
    const t = `${j.current.time}:00+08:00`; // Open-Meteo returns local time (timezone=Asia/Taipei) without an offset
    return { data: { pm25: j.current.pm2_5, n: 0, observedAt: t }, meta: { source, tier: 'modeled', asOf: t } };
  } catch { return { data: null, meta: { source, tier: 'unavailable', asOf: null } }; }
}

const SECURITY: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com", "img-src 'self' data: blob: https://wmts.nlsc.gov.tw",
    "connect-src 'self' https://api.open-meteo.com https://wmts.nlsc.gov.tw https://apis.youbike.com.tw https://tiles.openfreemap.org", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; '),
};
function secure(res: Response) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) r.headers.set(k, v);
  return r;
}

export default {
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(updateStationAqi(env.LIVE, _e.scheduledTime));
    // Record why a pull failed so /api/live can say so; the last good reading stays in place.
    ctx.waitUntil(pullRoad(env).catch(e => env.LIVE.put('road_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`)));
    // Refresh NCU & Taoyuan news corpus every 15 min (on 00, 15, 30, 45)
    if (new Date().getMinutes() % 15 < 5) {
      ctx.waitUntil(pullNews(env).catch(() => {}));
    }
  },
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol === 'http:' && !local && !env.DEV) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === '/api/health') return secure(await health(env));
    if (url.pathname === '/api/live') return secure(await live(env));
    if (url.pathname === '/api/news') return secure(await news(env, url, ctx));
    if (url.pathname === '/api/today') return secure(await today(url, ctx));
    if (url.pathname.startsWith('/api/')) {
      return secure(new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      }));
    }
    const assetRes = await env.ASSETS.fetch(req);
    if (assetRes.status === 404) {
      return secure(new Response('Not found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      }));
    }
    return secure(assetRes);
  },
};

const NEWS_SRC = 'Google News RSS (NCU + Taoyuan)';
const NEWS_REFRESH_MS = 15 * 60e3;
const NEWS_STALE_MS = 60 * 60e3;

function decodeKV(raw: string | null): unknown {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function readLiveValue(kv: KVNamespace, key: string, cacheTtl: number) {
  return kv.get(key, { cacheTtl }).catch(() => null);
}

function elapsed(at: string | null, now = Date.now()): number {
  const age = now - instantMillis(at);
  return Number.isFinite(age) && age >= 0 ? age : Infinity;
}

interface NewsStore { updatedAt: string | null; items: NewsItem[]; version?: 2 }

function newsSnapshot(raw: string | null, now = Date.now()): NewsStore | null {
  const value = decodeKV(raw);
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) return null;
  const items = readNewsItems(value.items, now, !('version' in value && value.version === 2));
  const updatedAt = items.length && 'updatedAt' in value && typeof value.updatedAt === 'string' && Number.isFinite(elapsed(value.updatedAt, now))
    ? value.updatedAt : null;
  return { updatedAt, items, version: 2 };
}

function newsTier(store: NewsStore | null, now = Date.now()) {
  if (!store?.items.length) return 'unavailable';
  return elapsed(store.updatedAt, now) < NEWS_STALE_MS ? 'live' : 'stale';
}

async function pullNews(env: Env): Promise<NewsStore> {
  const nowIso = new Date().toISOString();
  await env.LIVE.put('news_attempt', nowIso);
  const fetched = await Promise.allSettled(
    NEWS_FEEDS.map(async f => {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'ncu-campus-twin/0.6' } });
      if (!r.ok) throw new Error(`${r.status}`);
      return parseGoogleNewsRss(await r.text(), f.defaultScope, f.lang, nowIso, 25);
    }),
  );
  const incoming = fetched.flatMap(res => (res.status === 'fulfilled' ? res.value : []));
  const previous = newsSnapshot(await env.LIVE.get('news_db'));
  if (!incoming.length) return previous ?? { updatedAt: null, items: [] };
  const store: NewsStore = { version: 2, updatedAt: new Date().toISOString(), items: mergeNewsCorpus(previous?.items ?? [], incoming, 300) };
  await env.LIVE.put('news_db', JSON.stringify(store));
  return store;
}

async function news(env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const [raw, attempt] = await Promise.all([
    readLiveValue(env.LIVE, 'news_db', 120),
    readLiveValue(env.LIVE, 'news_attempt', 60),
  ]);
  let store = newsSnapshot(raw);
  if (elapsed(attempt ?? store?.updatedAt ?? null) > NEWS_REFRESH_MS) {
    if (store) ctx.waitUntil(pullNews(env).catch(() => {}));
    else store = await pullNews(env).catch(() => null);
  }
  store ??= { updatedAt: null, items: [] };

  const fmt = url.searchParams.get('format');
  if (fmt === 'jsonl') {
    return new Response(toJsonl(store.items), {
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'content-disposition': 'attachment; filename="ncu-taoyuan-news.jsonl"',
        'cache-control': 'public, max-age=120',
      },
    });
  }
  if (fmt === 'csv') {
    return new Response(toCsv(store.items), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="ncu-taoyuan-news.csv"',
        'cache-control': 'public, max-age=120',
      },
    });
  }

  const payload: NewsPayload = {
    meta: { source: NEWS_SRC, tier: newsTier(store), asOf: store.updatedAt },
    items: store.items,
    stats: summarizeNews(store.items),
  };
  return new Response(JSON.stringify(payload), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120' },
  });
}

const ROAD_SRC = 'Freeway Bureau VD (MOTC)';

/** Cron, every 5 min: fetch the ~5 MB detector file once, keep the last good reading in KV (global).
 *  Some edge locations cannot reach the source, so requests never fetch it themselves. */
async function pullRoad(env: Env) {
  const r = await fetch('https://tisvcloud.freeway.gov.tw/history/motc20/VDLive.xml', { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'ncu-campus-twin/0.3' } });
  if (!r.ok) throw new Error(String(r.status));
  const now = Date.now();
  const incoming = readRoadRows(parseVDLive(await r.text()), now)
    .filter(row => elapsed(row.at, now) < LOCAL_LIVE_MAX_AGE_MS);
  if (!incoming.length) throw new Error('No fresh detector readings');
  const existing = decodeKV(await env.LIVE.get('road'));
  const data = readRoadRows([...incoming, ...(Array.isArray(existing) ? existing : [])], now);
  await env.LIVE.put('road', JSON.stringify(data));
}

/** Operational loop health check: reports live freshness & counts for KV-backed loops without leaking secrets. */
async function health(env: Env): Promise<Response> {
  const nowMs = Date.now();
  const [roadRaw, roadErr, newsRaw, newsAttempt, aqi] = await Promise.all([
    readLiveValue(env.LIVE, 'road', 30),
    readLiveValue(env.LIVE, 'road_err', 30),
    readLiveValue(env.LIVE, 'news_db', 30),
    readLiveValue(env.LIVE, 'news_attempt', 30),
    readStationAqi(env.LIVE),
  ]);
  const roadAll = readRoadRows(decodeKV(roadRaw), nowMs);
  const roadAsOf = latestObservation(roadAll);
  const roadAgeMin = roadAsOf ? Math.round((nowMs - Date.parse(roadAsOf)) / 60000) : null;
  const freshDetectors = roadAll.filter(row => elapsed(row.at, nowMs) < LOCAL_LIVE_MAX_AGE_MS).length;
  const roadFresh = freshDetectors > 0;

  const newsStore = newsSnapshot(newsRaw);
  const newsAsOf = newsStore?.updatedAt ?? null;
  const newsAge = elapsed(newsAsOf, nowMs);
  const newsAgeMin = Number.isFinite(newsAge) ? Math.round(newsAge / 60000) : null;
  const newsState = newsTier(newsStore, nowMs);
  const newsFresh = newsState === 'live';

  const aqiMeta = stationFeed(aqi?.observation ?? null, nowMs).meta;
  const status = roadFresh && newsFresh && aqiMeta.tier === 'live' ? 'ok' : 'degraded';
  const edgeFailureAt = roadErr?.split(' ')[0] ?? null;
  return new Response(
    JSON.stringify({
      status,
      version: pkg.version,
      checkedAt: new Date(nowMs).toISOString(),
      build: String(BUILD_SHA) === 'unknown' ? env.BUILD ?? BUILD_SHA : BUILD_SHA,
      loops: {
        aqi: { tier: aqiMeta.tier, asOf: aqiMeta.asOf, lastAttemptAt: aqi?.lastAttemptAt ?? null,
          lastSuccessAt: aqi?.lastSuccessAt ?? null, outcome: aqi?.outcome ?? null, httpStatus: aqi?.httpStatus ?? null },
        road: {
          tier: roadFresh ? 'live' : roadAll.length ? 'stale' : 'unavailable',
          asOf: roadAsOf, ageMin: roadAgeMin, detectors: roadAll.length,
          knownDetectors: roadAll.length, freshDetectors,
          lastEdgeFailureAt: Number.isFinite(elapsed(edgeFailureAt, nowMs)) ? edgeFailureAt : null,
        },
        news: { tier: newsState, asOf: newsAsOf, lastAttemptAt: Number.isFinite(elapsed(newsAttempt, nowMs)) ? newsAttempt : null, ageMin: newsAgeMin, articles: newsStore?.items?.length ?? 0 },
      },
      edgeCronNote: roadErr ? 'An edge pull failed. Detector freshness is independent of the edge attempt.' : null,
    }),
    { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
  );
}

/** Last good detector reading. Its own collection time travels with it, so the page shows its real age. */
async function live(env: Env): Promise<Response> {
  const now = Date.now();
  const [road, aqi] = await Promise.all([readLiveValue(env.LIVE, 'road', 60), readStationAqi(env.LIVE)]);
  const all = readRoadRows(decodeKV(road), now);
  // After expiry, suppress stale speeds and retain the time of the last observation.
  const data = all.filter(f => elapsed(f.at, now) < LOCAL_LIVE_MAX_AGE_MS);
  const body: Pick<Live, 'road' | 'stationAqi'> = {
    stationAqi: stationFeed(aqi?.observation ?? null, now),
    road: { data, meta: { source: ROAD_SRC, tier: data.length ? 'live' : all.length ? 'stale' : 'unavailable', asOf: latestObservation(data.length ? data : all) } },
  };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
}

async function today(url: URL, ctx: ExecutionContext): Promise<Response> {
  {
    const cache = (caches as unknown as { default: Cache }).default;
    // 5-minute bucket in the key: a cached payload can never outlive its slot, whatever the cache does with max-age.
    // Each five-minute slot has a private cache key independent of the public URL.
    const now = new Date();
    const key = new Request(`${url.origin}/__cache/today/v8/${Math.floor(now.getTime() / 300000)}`);
    const cached = await cache.match(key);
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
    if (cached?.body) return new Response(cached.body, { headers });
    const [fc, aq] = await Promise.all([forecast(now), air()]);
    const snapshot = JSON.stringify(buildToday(now, fc, aq));
    ctx.waitUntil(cache.put(key, new Response(snapshot, { headers: { ...headers, 'cache-control': 'public, max-age=300' } })));
    return new Response(snapshot, { headers });
  }
}
