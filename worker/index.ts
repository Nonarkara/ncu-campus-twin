// Edge: static assets + /api/today. Fetches open feeds, wraps each in {source, tier, asOf}, runs the Today engine.
import { buildToday, type Feed, type Forecast, type Air, type Tier } from '../src/shared/today';
import { parseVDLive, type Live, type Bus, type Warning, type Aqi } from '../src/shared/live';
import {
  NEWS_FEEDS,
  mergeNewsCorpus,
  parseGoogleNewsRss,
  summarizeNews,
  toCsv,
  toJsonl,
  type NewsItem,
  type NewsPayload,
} from '../src/shared/news';

interface Env { ASSETS: Fetcher; LIVE: KVNamespace; DEV?: string; TDX_CLIENT_ID?: string; TDX_CLIENT_SECRET?: string; CWA_API_KEY?: string; MOENV_API_KEY?: string }
const LAT = 24.9684, LON = 121.1916; // OSM relation/18727079 centre

async function getJson<T = unknown>(url: string, ms = 12000): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'ncu-campus-twin/0.1' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json() as Promise<T>;
}

interface OpenMeteoForecast {
  hourly: {
    time: string[]; precipitation: number[]; precipitation_probability: number[];
    temperature_2m: number[]; wind_gusts_10m: number[]; uv_index: number[]; shortwave_radiation?: number[];
  };
}

async function forecast(now: Date): Promise<Feed<Forecast>> {
  const source = 'Open-Meteo forecast';
  try {
    const j = await getJson<OpenMeteoForecast>(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&timezone=Asia%2FTaipei&forecast_days=2` +
      '&hourly=precipitation,precipitation_probability,temperature_2m,wind_gusts_10m,uv_index,shortwave_radiation&wind_speed_unit=ms');
    const h = j.hourly;
    if (![h.time, h.precipitation, h.precipitation_probability, h.temperature_2m, h.wind_gusts_10m, h.uv_index].every(Array.isArray)) {
      throw new Error('Incomplete hourly forecast');
    }
    // asOf = the forecast hour the 'now' values come from (Asia/Taipei slot), not the request time
    const slot = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 13) + ':00';
    const asOf = h.time.includes(slot) ? `${slot}:00+08:00` : null;
    return { meta: { source, tier: 'forecast', asOf },
      data: { time: h.time, precip: h.precipitation, prob: h.precipitation_probability, temp: h.temperature_2m, gust: h.wind_gusts_10m, uv: h.uv_index, ghi: h.shortwave_radiation } };
  } catch { return { data: null, meta: { source, tier: 'unavailable', asOf: null } }; }
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Civil IoT micro-sensors within ~3 km (service ends 2026-12-01), else CAMS model. Never zero-fills. */
interface StaObservation { result?: unknown; phenomenonTime?: string }
interface StaDatastream { Observations?: StaObservation[] }
interface StaThing { Datastreams?: StaDatastream[] }
interface StaResponse { value?: StaThing[] }

async function air(): Promise<Feed<Air>> {
  try {
    const f = encodeURIComponent(`geo.distance(Locations/location,geography'POINT(${LON} ${LAT})') lt 0.03`);
    const e = encodeURIComponent("Datastreams($filter=name eq 'PM2.5';$expand=Observations($top=1;$orderby=phenomenonTime desc))");
    const j = await getJson<StaResponse>(`https://sta.colife.org.tw/STA_AirQuality_EPAIoT/v1.0/Things?$filter=${f}&$expand=${e}&$top=100`);
    const cutoff = Date.now() - 2 * 3600e3;
    const obs = (j.value ?? []).flatMap(t => t.Datastreams ?? []).flatMap(d => d.Observations ?? [])
      .filter(o => typeof o.result === 'number' && o.result > 0 && !!o.phenomenonTime && Date.parse(o.phenomenonTime) > cutoff);
    if (obs.length >= 3) {
      const latest = obs.map(o => o.phenomenonTime as string).sort().at(-1)!;
      return { data: { pm25: median(obs.map(o => o.result as number)), n: obs.length, observedAt: latest },
        meta: { source: 'Civil IoT micro-sensors ≤3 km', tier: 'live', asOf: latest } };
    }
  } catch { /* fall through to model */ }
  const source = 'Open-Meteo CAMS model';
  try {
    const j = await getJson<{ current: { time: string; pm2_5: number } }>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=pm2_5&timezone=Asia%2FTaipei`);
    const t = `${j.current.time}:00+08:00`; // Open-Meteo returns local time (timezone=Asia/Taipei) without an offset
    return { data: { pm25: j.current.pm2_5, n: 0, observedAt: t }, meta: { source, tier: 'modeled', asOf: t } };
  } catch { return { data: null, meta: { source, tier: 'unavailable', asOf: null } }; }
}

/** TDX (PTX) live bus positions — requires client credentials. */
/** Raw PTX real-time vehicle row; both PTX camelCase and our relay's snake_case spellings appear. */
export interface TdxBusRaw {
  PlateNumb?: string; plateNumb?: string; vehicleId?: string;
  RouteName?: { Zh_tw?: string; En?: string }; routeName?: string;
  Direction?: number;
  BusPosition?: { PositionLon?: number | string; PositionLat?: number | string };
  busPosition?: { positionLon?: number | string; positionLat?: number | string };
  Speed?: number | null; speed?: number | null;
  StopId?: string | null; stopId?: string | null;
  UpdateTime?: string; updateTime?: string; at?: string;
}
/** CWA warning record (W-C0033-001) as stored by the Mac relay. */
export interface CwaWarningRaw {
  id?: string; warningId?: string;
  datasetDescription?: string; type?: string;
  phenomena?: string; level?: string;
  affectedArea?: string; area?: string;
  issuedTime?: string; issuedAt?: string;
  description?: string; text?: string;
}
/** MOENV AQI station row (aqx_p_432), English and Chinese key spellings both served. */
export interface MoenvAqiRaw {
  siteName?: string; SiteName?: string;
  county?: string; County?: string;
  AQI?: number | string; aqi?: number | string;
  'PM2.5'?: number | string; pm25?: number | string;
  SO2?: number | string; so2?: number | string;
  CO?: number | string; co?: number | string;
  O3?: number | string; o3?: number | string;
  PM10?: number | string; pm10?: number | string;
  NO2?: number | string; no2?: number | string;
  NO?: number | string; no?: number | string;
  NOx?: number | string; nox?: number | string;
  WindSpeed?: number | string; windSpeed?: number | string;
  WindDir?: number | string; windDir?: number | string;
  PublishTime?: string; publishTime?: string;
}
/** CWA earthquake record (E-A0015-001). */
export interface CwaEarthquakeRaw {
  ReportContent?: string; reportContent?: string;
  EarthquakeNo?: string; earthquakeNo?: string;
  OriginTime?: string; originTime?: string;
}

async function pullTdxBus(env: Env): Promise<void> {
  if (!env.TDX_CLIENT_ID || !env.TDX_CLIENT_SECRET) return;
  try {
    // Get access token
    const tokenRes = await fetch('https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.TDX_CLIENT_ID, client_secret: env.TDX_CLIENT_SECRET }),
    });
    if (!tokenRes.ok) throw new Error(`TDX token ${tokenRes.status}`);
    const { access_token } = await tokenRes.json() as { access_token: string };

    // Fetch live buses near NCU (Taoyuan city buses)
    const busRes = await fetch('https://tdx.transportdata.tw/api/basic/v2/Bus/RealTimeNearStop/City/Taoyuan?%24format=JSON', {
      headers: { authorization: `Bearer ${access_token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!busRes.ok) throw new Error(`TDX bus ${busRes.status}`);
    const buses = await busRes.json() as TdxBusRaw[];
    if (buses.length) await env.LIVE.put('tdx_bus', JSON.stringify(buses));
  } catch (e) {
    await env.LIVE.put('tdx_bus_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
}

/** CWA weather warnings & earthquakes — requires API key. */
async function pullCwaWarnings(env: Env): Promise<void> {
  if (!env.CWA_API_KEY) return;
  try {
    const j = await getJson<{ records?: { record?: CwaWarningRaw[] } }>(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/W-C0033-001?Authorization=${env.CWA_API_KEY}&format=JSON`);
    const records = j.records?.record ?? [];
    if (records.length) await env.LIVE.put('cwa_warnings', JSON.stringify(records));
  } catch (e) {
    await env.LIVE.put('cwa_warnings_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
}

async function pullCwaEarthquakes(env: Env): Promise<void> {
  if (!env.CWA_API_KEY) return;
  try {
    const j = await getJson<{ records?: { Earthquake?: CwaEarthquakeRaw[] } }>(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/E-A0015-001?Authorization=${env.CWA_API_KEY}&format=JSON&limit=10`);
    const eqs = j.records?.Earthquake ?? [];
    if (eqs.length) await env.LIVE.put('cwa_earthquakes', JSON.stringify(eqs));
  } catch (e) {
    await env.LIVE.put('cwa_earthquakes_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
}

/** MOENV official AQI — requires API key. */
async function pullMoenvAqi(env: Env): Promise<void> {
  if (!env.MOENV_API_KEY) return;
  try {
    // MOENV AQI API - get all stations, filter for Taoyuan
    const j = await getJson<{ records?: MoenvAqiRaw[] }>(`https://data.moenv.gov.tw/api/v2/aqx_p_432?api_key=${env.MOENV_API_KEY}&format=JSON`);
    const records = j.records ?? [];
    const taoyuan = records.filter(r => r.county === '桃園市' || r.county === 'Taoyuan');
    if (taoyuan.length) await env.LIVE.put('moenv_aqi', JSON.stringify(taoyuan));
  } catch (e) {
    await env.LIVE.put('moenv_aqi_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
}

const SECURITY: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com", "img-src 'self' data: blob: https://wmts.nlsc.gov.tw",
    "connect-src 'self' https://wmts.nlsc.gov.tw https://apis.youbike.com.tw https://tiles.openfreemap.org", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; '),
};
function secure(res: Response) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) r.headers.set(k, v);
  return r;
}

export default {
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Record why a pull failed so /api/live can say so; the last good reading stays in place.
    ctx.waitUntil(pullRoad(env).catch(e => env.LIVE.put('road_err', `${new Date().toISOString()} ${String((e as Error)?.message ?? e).slice(0, 160)}`)));
    // TDX live bus (every 2 min)
    if (new Date().getMinutes() % 2 === 0) ctx.waitUntil(pullTdxBus(env).catch(() => {}));
    // CWA warnings & earthquakes (every 5 min)
    if (new Date().getMinutes() % 5 === 0) { ctx.waitUntil(pullCwaWarnings(env).catch(() => {})); ctx.waitUntil(pullCwaEarthquakes(env).catch(() => {})); }
    // MOENV AQI (every 30 min)
    if (new Date().getMinutes() % 30 === 0) ctx.waitUntil(pullMoenvAqi(env).catch(() => {}));
    // Refresh NCU & Taoyuan news corpus every 15 min (on 00, 15, 30, 45)
    if (new Date().getMinutes() % 15 < 5) {
      ctx.waitUntil(pullNews(env).catch(() => {}));
    }
  },
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.protocol === 'http:' && url.hostname !== 'localhost' && !env.DEV) { url.protocol = 'https:'; return Response.redirect(url.toString(), 301); }
    if (url.pathname === '/api/health') return secure(await health(env));
    if (url.pathname === '/api/live') return secure(await live(env));
    if (url.pathname === '/api/news') return secure(await news(env, url, ctx));
    if (url.pathname !== '/api/today') return secure(await env.ASSETS.fetch(req));
    return secure(await today(url, ctx));
  },
};

const NEWS_SRC = 'Google News RSS (NCU + Taoyuan)';

interface NewsStore { updatedAt: string; items: NewsItem[] }

async function pullNews(env: Env): Promise<NewsStore> {
  const nowIso = new Date().toISOString();
  const prevRaw = await env.LIVE.get('news_db');
  const prev: NewsItem[] = prevRaw ? (JSON.parse(prevRaw) as NewsStore).items ?? [] : [];
  const fetched = await Promise.allSettled(
    NEWS_FEEDS.map(async f => {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'ncu-campus-twin/0.6' } });
      if (!r.ok) throw new Error(`${r.status}`);
      return parseGoogleNewsRss(await r.text(), f.defaultScope, f.lang, nowIso, 25);
    }),
  );
  const incoming = fetched.flatMap(res => (res.status === 'fulfilled' ? res.value : []));
  const merged = mergeNewsCorpus(prev, incoming, 300);
  const store: NewsStore = { updatedAt: nowIso, items: merged };
  if (merged.length) await env.LIVE.put('news_db', JSON.stringify(store));
  return store;
}

async function news(env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const raw = await env.LIVE.get('news_db', { cacheTtl: 120 });
  let store: NewsStore | null = raw ? (JSON.parse(raw) as NewsStore) : null;
  const stale = !store || !store.items.length || Date.now() - Date.parse(store.updatedAt) > 15 * 60e3;
  if (!store || !store.items.length) {
    try { store = await pullNews(env); } catch { store = { updatedAt: new Date().toISOString(), items: [] }; }
  } else if (stale) {
    ctx.waitUntil(pullNews(env).catch(() => {}));
  }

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
    meta: { source: NEWS_SRC, tier: store.items.length ? 'live' : 'unavailable', asOf: store.items.length ? store.updatedAt : null },
    items: store.items,
    stats: summarizeNews(store.items),
  };
  return new Response(JSON.stringify(payload), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120' },
  });
}

const ROAD_SRC = 'Freeway Bureau VD (MOTC)';

/** Cron, every 5 min: fetch the ~5 MB detector file once, keep the last good reading in KV (global).
 *  Some edge locations cannot reach the source, so requests never fetch it themselves.
 *  NOTE: Cloudflare edge IPs cannot reach tisvcloud.freeway.gov.tw (HTTP 522).
 *  The Mac relay (launchd job `com.drnon.ncu-road-relay`) runs `pipeline/relay-road.mjs` every 300s
 *  and writes KV `road`. This is the permanent data path; the edge cron here only records errors. */
async function pullRoad(env: Env) {
  const r = await fetch('https://tisvcloud.freeway.gov.tw/history/motc20/VDLive.xml', { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'ncu-campus-twin/0.3' } });
  if (!r.ok) throw new Error(String(r.status));
  const data = parseVDLive(await r.text());
  if (data.length) await env.LIVE.put('road', JSON.stringify(data));
}

/** Operational loop health check: reports live freshness & counts for KV-backed loops without leaking secrets. */
async function health(env: Env): Promise<Response> {
  const nowMs = Date.now();
  const [roadRaw, roadErr, newsRaw, busRaw, busErr, warningsRaw, aqiRaw] = await Promise.all([
    env.LIVE.get('road', { cacheTtl: 30 }),
    env.LIVE.get('road_err', { cacheTtl: 30 }),
    env.LIVE.get('news_db', { cacheTtl: 30 }),
    env.LIVE.get('tdx_bus', { cacheTtl: 30 }),
    env.LIVE.get('tdx_bus_err', { cacheTtl: 30 }),
    env.LIVE.get('cwa_warnings', { cacheTtl: 30 }),
    env.LIVE.get('moenv_aqi', { cacheTtl: 30 }),
  ]);

  const roadAll: Live['road']['data'] = JSON.parse(roadRaw || '[]');
  const roadAsOf = roadAll.map(f => f.at).sort().at(-1) || null;
  const roadAgeMin = roadAsOf ? Math.round((nowMs - Date.parse(roadAsOf)) / 60000) : null;
  const roadFresh = roadAgeMin !== null && roadAgeMin < 30;

  const busAll = JSON.parse(busRaw || '[]') as TdxBusRaw[];
  const busAsOf = busAll.map(b => b.UpdateTime ?? b.updateTime ?? b.at).filter((x): x is string => !!x).sort().at(-1) || null;
  const busAgeMin = busAsOf ? Math.round((nowMs - Date.parse(busAsOf)) / 60000) : null;
  const busFresh = busAgeMin !== null && busAgeMin < 5 && busAll.length > 0;

  const warningsAll = JSON.parse(warningsRaw || '[]') as CwaWarningRaw[];
  const warningsAsOf = warningsAll.map(w => w.issuedTime ?? w.issuedAt).filter((x): x is string => !!x).sort().at(-1) || null;
  const warningsAgeMin = warningsAsOf ? Math.round((nowMs - Date.parse(warningsAsOf)) / 60000) : null;
  const warningsFresh = warningsAgeMin !== null && warningsAgeMin < 60;

  const aqiAll = JSON.parse(aqiRaw || '[]') as MoenvAqiRaw[];
  const aqiAsOf = aqiAll.map(a => a.PublishTime ?? a.publishTime).filter((x): x is string => !!x).sort().at(-1) || null;
  const aqiAgeMin = aqiAsOf ? Math.round((nowMs - Date.parse(aqiAsOf)) / 60000) : null;
  const aqiFresh = aqiAgeMin !== null && aqiAgeMin < 60 && aqiAll.length > 0;

  const newsStore: NewsStore | null = newsRaw ? (JSON.parse(newsRaw) as NewsStore) : null;
  const newsAsOf = newsStore?.updatedAt ?? null;
  const newsAgeMin = newsAsOf ? Math.round((nowMs - Date.parse(newsAsOf)) / 60000) : null;
  const newsFresh = newsAgeMin !== null && newsAgeMin < 60 && (newsStore?.items?.length ?? 0) > 0;

  const status = roadFresh && newsFresh ? 'ok' : 'degraded';
  return new Response(
    JSON.stringify({
      status,
      checkedAt: new Date(nowMs).toISOString(),
      loops: {
        road: { tier: roadFresh ? 'live' : 'stale', asOf: roadAsOf, ageMin: roadAgeMin, detectors: roadAll.length },
        bus: { tier: busFresh ? 'live' : 'stale', asOf: busAsOf, ageMin: busAgeMin, vehicles: busAll.length },
        warnings: { tier: warningsFresh ? 'live' : 'stale', asOf: warningsAsOf, ageMin: warningsAgeMin, alerts: warningsAll.length },
        aqi: { tier: aqiFresh ? 'live' : 'stale', asOf: aqiAsOf, ageMin: aqiAgeMin, stations: aqiAll.length },
        news: { tier: newsFresh ? 'live' : 'stale', asOf: newsAsOf, ageMin: newsAgeMin, articles: newsStore?.items?.length ?? 0 },
      },
      edgeCronNote: roadErr ? 'Edge cron cannot reach tisvcloud (expected 522); Mac relay owns KV updates.' : null,
      tdxNote: busErr ? 'TDX auth or fetch failed' : null,
    }),
    { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
  );
}

/** Last good detector reading. Its own collection time travels with it, so the page shows its real age. */
async function live(env: Env): Promise<Response> {
  const [roadRaw, busRaw, warningsRaw, aqiRaw] = await Promise.all([
    env.LIVE.get('road', { cacheTtl: 60 }),
    env.LIVE.get('tdx_bus', { cacheTtl: 60 }),
    env.LIVE.get('cwa_warnings', { cacheTtl: 60 }),
    env.LIVE.get('moenv_aqi', { cacheTtl: 60 }),
  ]);

  const roadAll: Live['road']['data'] = JSON.parse(roadRaw || '[]');
  const roadData = roadAll.filter(f => Date.now() - Date.parse(f.at) < 30 * 60e3);
  const roadMeta: { source: string; tier: Tier; asOf: string | null } = { source: ROAD_SRC, tier: roadData.length ? 'live' : 'unavailable', asOf: roadData.map(f => f.at).sort().at(-1) || null };

  const busAll = JSON.parse(busRaw || '[]') as TdxBusRaw[];
  const busData: Live['bus']['data'] = busAll.map(b => ({
    id: b.PlateNumb || b.plateNumb || b.vehicleId || 'unknown',
    route: b.RouteName?.Zh_tw || b.RouteName?.En || b.routeName || 'unknown',
    dir: b.Direction === 0 ? 'outbound' : 'inbound',
    lon: +String(b.BusPosition?.PositionLon ?? b.busPosition?.positionLon ?? 0) || 0,
    lat: +String(b.BusPosition?.PositionLat ?? b.busPosition?.positionLat ?? 0) || 0,
    speed: b.Speed || b.speed || null,
    stopId: b.StopId || b.stopId || null,
    at: b.UpdateTime || b.updateTime || new Date().toISOString(),
  }));
  const busMeta: { source: string; tier: Tier; asOf: string | null } = { source: 'TDX PTX Live Bus', tier: busData.length ? 'live' : 'unavailable', asOf: busData.map(b => b.at).sort().at(-1) || null };

  const warningsAll = JSON.parse(warningsRaw || '[]') as CwaWarningRaw[];
  const warningsData: Live['warnings']['data'] = warningsAll.map(w => ({
    id: w.id || w.warningId || 'unknown',
    type: w.datasetDescription || w.type || 'warning',
    level: w.phenomena || w.level || 'unknown',
    area: w.affectedArea || w.area || 'unknown',
    issuedAt: w.issuedTime || w.issuedAt || new Date().toISOString(),
    description: w.description || w.text || '',
  }));
  const warningsMeta: { source: string; tier: Tier; asOf: string | null } = { source: 'CWA Weather Warnings', tier: warningsData.length ? 'live' : 'unavailable', asOf: warningsData.map(w => w.issuedAt).sort().at(-1) || null };

  const aqiAll = JSON.parse(aqiRaw || '[]') as MoenvAqiRaw[];
  const aqiData: Live['aqi']['data'] = aqiAll.map(a => ({
    site: a.siteName || a.SiteName || 'unknown',
    county: a.county || a.County || '桃園市',
    aqi: +String(a.AQI ?? '') || +String(a.aqi ?? '') || 0,
    pm25: +String(a['PM2.5'] ?? '') || +String(a.pm25 ?? '') || 0,
    so2: +String(a.SO2 ?? '') || +String(a.so2 ?? '') || 0,
    co: +String(a.CO ?? '') || +String(a.co ?? '') || 0,
    o3: +String(a.O3 ?? '') || +String(a.o3 ?? '') || 0,
    pm10: +String(a.PM10 ?? '') || +String(a.pm10 ?? '') || 0,
    no2: +String(a.NO2 ?? '') || +String(a.no2 ?? '') || 0,
    no: +String(a.NO ?? '') || +String(a.no ?? '') || 0,
    nox: +String(a.NOx ?? '') || +String(a.nox ?? '') || 0,
    windSpeed: +String(a.WindSpeed ?? '') || +String(a.windSpeed ?? '') || 0,
    windDir: +String(a.WindDir ?? '') || +String(a.windDir ?? '') || 0,
    publishedAt: a.PublishTime || a.publishTime || new Date().toISOString(),
  }));
  const aqiMeta: { source: string; tier: Tier; asOf: string | null } = { source: 'MOENV Official AQI', tier: aqiData.length ? 'live' : 'unavailable', asOf: aqiData.map(a => a.publishedAt).sort().at(-1) || null };

  const body: Live = {
    docks: { data: [], meta: { source: 'YouBike 2.0', tier: 'unavailable' as Tier, asOf: null } },
    road: { data: roadData, meta: roadMeta },
    bus: { data: busData, meta: busMeta },
    warnings: { data: warningsData, meta: warningsMeta },
    aqi: { data: aqiData, meta: aqiMeta },
  };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
}

async function today(url: URL, ctx: ExecutionContext): Promise<Response> {
  {
    const cache = (caches as unknown as { default: Cache }).default;
    // 5-minute bucket in the key: a cached payload can never outlive its slot, whatever the cache does with max-age.
    // (Seen 2026-11-22: an edge served a 3.5 h old payload.) Bump v when the payload shape changes.
    const now = new Date();
    const key = new Request(`${url.origin}/api/today?v=6&t=${Math.floor(now.getTime() / 300000)}`);
    const hit = await cache.match(key);
    if (hit) return hit;
    const [fc, aq] = await Promise.all([forecast(now), air()]);
    const body = JSON.stringify(buildToday(now, fc, aq));
    const res = new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
}
