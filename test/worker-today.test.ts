import { afterEach, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import worker from '../worker/index';
import { VDS } from '../src/shared/live';
import type { Today } from '../src/shared/today';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('serves schedules when upstream weather and air responses are malformed', async () => {
  vi.stubGlobal('caches', { default: { match: vi.fn(), put: vi.fn() } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.startsWith('https://api.open-meteo.com/')) {
      return Response.json({ hourly: { time: [] } });
    }
    if (url.startsWith('https://air-quality-api.open-meteo.com/')) {
      return Response.json({ current: { time: '2026-11-23T12:00', pm2_5: null } });
    }
    return new Response(null, { status: 503 });
  }));

  const env = {} as Parameters<typeof worker.fetch>[1];
  const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;
  const response = await worker.fetch(new Request('https://ncu.example/api/today'), env, ctx);
  const today = await response.json() as Today;

  expect(response.status).toBe(200);
  expect(today.forecastMeta).toMatchObject({ tier: 'unavailable', asOf: null });
  expect(today.hourly).toEqual([]);
  expect(today.steady.map(row => row.id)).toEqual(['taipei', 'hsr', 'inbound']);
});

it('reports live vs degraded operational loops on /api/health', async () => {
  const freshIso = new Date().toISOString();
  const kvStore: Record<string, unknown> = {
    road: JSON.stringify([{ id: VDS[0].id, at: freshIso, speed: 92, vph: 2000 }]),
    zhongli_aqi_v1: { observation: { aqi: 45, publishedAt: freshIso }, lastAttemptAt: freshIso, lastSuccessAt: freshIso, outcome: 'ok' },
    road_err: '2026-11-23T00:00:00.000Z 522',
    news_db: JSON.stringify({ updatedAt: freshIso, items: [{ id: 'a' }, { id: 'b' }] }),
  };
  const env = {
    LIVE: { get: vi.fn(async (k: string) => kvStore[k] ?? null) },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;
  const res = await worker.fetch(new Request('https://ncu.example/api/health'), env, ctx);
  const body = await res.json() as any;

  expect(res.status).toBe(200);
  expect(body.status).toBe('ok');
  expect(body.version).toBe(pkg.version);
  expect(typeof body.build).toBe('string');
  expect(body.build.length).toBeGreaterThan(0);
  expect(body.loops.road).toMatchObject({ tier: 'live', detectors: 1, lastEdgeFailureAt: '2026-11-23T00:00:00.000Z' });
  expect(body.loops.news).toMatchObject({ tier: 'live', articles: 2 });
  expect(res.headers.get('cache-control')).toBe('no-store');
  delete kvStore.zhongli_aqi_v1;
  const degraded = await worker.fetch(new Request('https://ncu.example/api/health'), env, ctx);
  await expect(degraded.json()).resolves.toMatchObject({
    status: 'degraded', loops: { road: { tier: 'live' }, news: { tier: 'live' }, aqi: { tier: 'unavailable' } },
  });
});

it('keeps the last successful news snapshot through an upstream outage', async () => {
  const success = new Date(Date.now() - 120 * 60e3).toISOString();
  const article = {
    id: 'ncu-library', title: 'Library hours', url: 'https://www.ncu.edu.tw/',
    source: 'NCU', publishedAt: success, firstSeenAt: success,
    scope: 'ncu', topic: 'campus', lang: 'en',
  };
  const values: Record<string, string> = {
    news_db: JSON.stringify({ updatedAt: success, items: [article] }),
  };
  const env = {
    BUILD: 'fixture-build',
    LIVE: {
      get: vi.fn(async (key: string) => values[key] ?? null),
      put: vi.fn(async (key: string, value: string) => { values[key] = value; }),
    },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const wait = vi.fn();
  const ctx = { waitUntil: wait } as unknown as ExecutionContext;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));

  const news = await worker.fetch(new Request('https://ncu.example/api/news'), env, ctx);
  await Promise.all(wait.mock.calls.map(([promise]) => promise));
  expect(JSON.parse(values.news_db)).toMatchObject({ updatedAt: success, items: [article] });
  expect(values.news_attempt).toEqual(expect.any(String));
  expect(env.LIVE.put).not.toHaveBeenCalledWith('news_db', expect.anything());
  await expect(news.json()).resolves.toMatchObject({ meta: { tier: 'stale', asOf: success }, items: [article] });
  const health = await worker.fetch(new Request('https://ncu.example/api/health'), env, ctx);
  await expect(health.json()).resolves.toMatchObject({
    status: 'degraded', build: 'fixture-build', loops: { news: { tier: 'stale', asOf: success } },
  });
});

it('keeps corrupt KV and future detector timestamps out of live readings', async () => {
  const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;
  const previous = new Date(Date.now() - 60 * 60e3).toISOString();
  const future = new Date(Date.now() + 60 * 60e3).toISOString();
  const results = [
    ['{bad snapshot', 'unavailable', null],
    [JSON.stringify([{ id: VDS[0].id, at: future, speed: 90, vph: 300 }, { id: VDS[0].id, at: previous, speed: 85, vph: 550 }]), 'stale', previous],
  ] as const;
  for (const [road, tier, asOf] of results) {
    const env = { LIVE: { get: vi.fn(async (key: string) => key === 'road' ? road : '{broken') } } as unknown as Parameters<typeof worker.fetch>[1];
    const live = await worker.fetch(new Request('https://ncu.example/api/live'), env, ctx);
    await expect(live.json()).resolves.toMatchObject({ road: { data: [], meta: { tier, asOf } } });
    const health = await worker.fetch(new Request('https://ncu.example/api/health'), env, ctx);
    await expect(health.json()).resolves.toMatchObject({
      status: 'degraded', loops: { road: { asOf }, news: { tier: 'unavailable', asOf: null } },
    });
  }
});


it('keeps the internal cache and browser cache policies distinct across a bucket rollover', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T08:19:59Z'));
  const stored = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: Request) => {
      const hit = stored.get(key.url)?.clone();
      hit?.headers.set('cache-control', 'public, max-age=14400');
      return hit;
    }),
    put: vi.fn(async (key: Request, response: Response) => { stored.set(key.url, response.clone()); }),
  };
  vi.stubGlobal('caches', { default: cache });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
  const env = {} as Parameters<typeof worker.fetch>[1];
  const wait = vi.fn();
  const ctx = { waitUntil: wait } as unknown as ExecutionContext;
  const req = new Request('https://ncu.example/api/today');

  const miss = await worker.fetch(req, env, ctx);
  await Promise.all(wait.mock.calls.map(([promise]) => promise));
  const hit = await worker.fetch(req, env, ctx);
  const first = await miss.json() as Today;
  await expect(hit.json()).resolves.toMatchObject({ now: first.now });
  expect(miss.headers.get('cache-control')).toBe('no-store');
  expect(hit.headers.get('cache-control')).toBe('no-store');
  expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('public, max-age=300');

  vi.setSystemTime(new Date('2026-12-01T08:20:01Z'));
  const next = await worker.fetch(req, env, ctx);
  expect(cache.put.mock.calls[1][0].url).not.toBe(cache.put.mock.calls[0][0].url);
  await expect(next.json()).resolves.toMatchObject({ now: '2026-12-01T08:20:01.000Z' });
});


it('keeps sourced detector coordinates and omits unknown or malformed detector data', async () => {
  const now = new Date().toISOString();
  const rows = [
    { id: VDS[0].id, at: now, speed: 89, vph: 300, lon: 0, lat: 0 },
    { id: VDS[1].id, at: now, speed: '?', vph: 400 },
    { id: 'new-unverified-location', at: now, speed: 30, vph: 150 },
  ];
  const env = {
    LIVE: { get: vi.fn(async (key: string) => key === 'road' ? JSON.stringify(rows) : null) },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;
  const live = await worker.fetch(new Request('https://ncu.example/api/live'), env, ctx);
  await expect(live.json()).resolves.toMatchObject({
    road: { data: [{ ...VDS[0], at: now, speed: 89, vph: 300 }] },
  });
});

it('returns explicit 404 for unknown API and non-asset paths while serving /', async () => {
  const env = {
    ASSETS: {
      fetch: vi.fn(async (req: Request) => {
        const path = new URL(req.url).pathname;
        if (path === '/') return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
        return new Response('missing', { status: 404 });
      }),
    },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;

  const rootRes = await worker.fetch(new Request('https://ncu.example/'), env, ctx);
  expect(rootRes.status).toBe(200);
  expect(rootRes.headers.get('x-content-type-options')).toBe('nosniff');

  const nopeRes = await worker.fetch(new Request('https://ncu.example/nope'), env, ctx);
  expect(nopeRes.status).toBe(404);
  expect(await nopeRes.text()).toBe('Not found');
  expect(nopeRes.headers.get('cache-control')).toBe('no-store');
  expect(nopeRes.headers.get('x-frame-options')).toBe('DENY');

  const apiNopeRes = await worker.fetch(new Request('https://ncu.example/api/nope'), env, ctx);
  expect(apiNopeRes.status).toBe(404);
  expect(await apiNopeRes.json()).toEqual({ error: 'Not found' });
  expect(apiNopeRes.headers.get('cache-control')).toBe('no-store');
});
