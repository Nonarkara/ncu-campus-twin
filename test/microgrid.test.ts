import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { hourlyPvKw, todayPvKwh, islandForecastWindow, simulateIslanding, annualCo2Tonnes, MICROGRID_LOI } from '../src/shared/microgrid';
import { CAMPUS_ANCHORS, SUBSTATION_ID, haversineMeters, polygonCentroid, nearestOnCampusStop, minutesUntil, type CampusData } from '../src/shared/campus';
import type { HourlyPoint, Today } from '../src/shared/today';

const makeHourly = (ghi: number | null, n = 12): HourlyPoint[] =>
  Array.from({ length: n }, (_, i) => ({
    time: `2026-11-23T${String(8 + i).padStart(2, '0')}:00`,
    hm: `${String(8 + i).padStart(2, '0')}:00`,
    temp: 24, precip: 0, prob: 0, gust: 4, uv: 4, ghi,
  }));

describe('microgrid islanding physics', () => {
  it('computes PV kW using GHI and performance ratio, never negative', () => {
    expect(hourlyPvKw(250, 1000)).toBe(200); // 250 * 1.0 * 0.8
    expect(hourlyPvKw(250, 0)).toBe(0);
    expect(hourlyPvKw(250, null)).toBe(0);
    expect(hourlyPvKw(250, -20)).toBe(0);
  });

  it('returns null todayPvKwh when GHI is missing (never invents zero)', () => {
    expect(todayPvKwh(250, makeHourly(null, 8))).toBeNull();
    expect(todayPvKwh(250, [...makeHourly(500, 4), ...makeHourly(null, 1)])).toBeNull();
    expect(todayPvKwh(250, makeHourly(500, 4))).toBe(400); // 100 kW * 4 h
  });

  it('nighttime 600 kW critical load on 3 MWh (90% usable = 2700 kWh) lasts 4.5 h and passes 4 h LOI', () => {
    const sim = simulateIslanding({ installedKwp: 250, criticalLoadKw: 600, hourly: makeHourly(0, 8) });
    expect(sim.enduranceHours).toBe(4.5);
    expect(sim.passes4h).toBe(true);
    expect(sim.inverterOverload).toBe(false);
  });

  it('nighttime 800 kW critical load lasts 3.4 h and fails 4 h LOI', () => {
    const sim = simulateIslanding({ installedKwp: 250, criticalLoadKw: 800, hourly: makeHourly(0, 8) });
    expect(sim.enduranceHours).toBe(3.4);
    expect(sim.passes4h).toBe(false);
  });

  it('daytime solar extends 800 kW critical load endurance past 4 h', () => {
    // 250 kWp at 800 W/m² → 160 kW PV → net battery draw 640 kW → 2700 / 640 = 4.2 h
    const sim = simulateIslanding({ installedKwp: 250, criticalLoadKw: 800, hourly: makeHourly(800, 8) });
    expect(sim.enduranceHours).toBeCloseTo(4.2, 1);
    expect(sim.passes4h).toBe(true);
  });

  it('flags inverter overload when net battery draw exceeds 1000 kW', () => {
    const sim = simulateIslanding({ installedKwp: 0, criticalLoadKw: 1100, hourly: makeHourly(0, 8) });
    expect(sim.inverterOverload).toBe(true);
    expect(sim.passes4h).toBe(false);
  });

  it('annual CO2e uses Taiwan MOEA 0.474 kg/kWh factor', () => {
    expect(annualCo2Tonnes(1_000_000)).toBeCloseTo(MICROGRID_LOI.co2KgPerKwh * 1000, 1);
  });
});

describe('Microgrid forecast window', () => {
  const time = new Date('2026-11-23T23:56:00+08:00');
  const hour = Date.parse('2026-11-23T23:00:00+08:00');
  const hourly = makeHourly(0, 8).map((point, i) => {
    const local = new Date(hour + (8 + i) * 3600e3).toISOString().slice(0, 16);
    return { ...point, time: local, hm: local.slice(11) };
  });
  const bulletin: Today = {
    now: time.toISOString(), hourly, items: [], slots: [], steady: [],
    forecastMeta: { tier: 'forecast', source: 'fixture', asOf: new Date(hour).toISOString() },
  };

  it('accepts a complete eight-hour window across Taiwan midnight, including forecast zero sun', () => {
    expect(islandForecastWindow(bulletin, time.getTime(), 8)).toEqual(hourly);
    expect(hourly[1].time).toBe('2026-11-24T00:00');
  });

  it('withholds the previous hour, stale and future bulletins', () => {
    expect(islandForecastWindow(bulletin, hour + 3600e3, 8)).toEqual([]);
    expect(islandForecastWindow(bulletin, time.getTime() - 1, 8)).toEqual([]);
    const expired = { ...bulletin, now: new Date(time.getTime() - 15 * 60e3).toISOString() };
    expect(islandForecastWindow(expired, time.getTime(), 8)).toEqual([]);
  });

  it('rejects missing, nonfinite and negative GHI and noncontiguous hours', () => {
    for (const ghi of [null, Infinity, -1]) {
      expect(islandForecastWindow({ ...bulletin, hourly: [{ ...hourly[0], ghi }, ...hourly.slice(1)] }, time.getTime(), 8)).toEqual([]);
    }
    expect(islandForecastWindow({ ...bulletin, hourly: hourly.slice(0, 7) }, time.getTime(), 8)).toEqual([]);
    expect(islandForecastWindow({ ...bulletin, hourly: [hourly[1], ...hourly.slice(1)] }, time.getTime(), 8)).toEqual([]);
  });
});

describe('campus spatial anchors', () => {
  const campus: CampusData = JSON.parse(readFileSync(new URL('../public/data/campus.json', import.meta.url), 'utf8'));

  it('every named CAMPUS_ANCHOR exists as a real OSM building in campus.json', () => {
    const ids = new Set(campus.buildings.features.map(f => f.properties.id));
    for (const id of Object.keys(CAMPUS_ANCHORS)) {
      expect(ids.has(id)).toBe(true);
    }
    expect(ids.has(SUBSTATION_ID)).toBe(true);
  });

  it('finds a real on-campus nearest bus stop within campus scale (<1000 m)', () => {
    const ee = campus.buildings.features.find(f => f.properties.id === 'way/268841454')!;
    const c = polygonCentroid(ee.geometry.coordinates[0]);
    const stop = nearestOnCampusStop(c, campus.stops.features);
    expect(stop).not.toBeNull();
    expect(stop!.distanceM).toBeGreaterThan(0);
    expect(stop!.distanceM).toBeLessThan(1000);
  });

  it('haversine and minutesUntil compute expected values', () => {
    expect(haversineMeters([121.19, 24.968], [121.19, 24.968])).toBe(0);
    expect(minutesUntil('11:45', '12:13')).toBe(28);
  });

  it('keeps footprints flat when only the OSM floor count is available', () => {
    const byId = new Map(campus.buildings.features.map(f => [f.properties.id, f.properties]));
    expect(byId.get('way/264560214')).toMatchObject({ levels: 8, height_m: null, height_tier: null });
    expect(byId.get('way/268841451')).toMatchObject({ levels: 3, height_m: null, height_tier: null });
    expect(campus.buildings.features.filter(f => f.properties.height_m !== null)
      .every(f => f.properties.height_tier === 'observed')).toBe(true);
  });

  it('NLSC heights come only from blocks inside the footprint, never from a nearby outside block', () => {
    const observed = campus.buildings.features.filter(f => f.properties.height_tier === 'observed');
    expect(observed.length).toBeGreaterThan(0);
    for (const f of observed) {
      expect(f.properties.height_m).toBeGreaterThan(0);
      expect(f.properties.height_source).toContain('NLSC');
      expect(f.properties.nlsc_n).toBeGreaterThanOrEqual(1); // counted blocks inside
      expect(f.properties.nlsc_min).toBeLessThanOrEqual(f.properties.height_m!);
    }
    // Regression: the ≤6 m outside fallback once gave this 3-storey dorm a neighbouring shed's 2.4 m.
    const dorm6 = campus.buildings.features.find(f => f.properties.name === '男六舍');
    expect(dorm6?.properties.height_m === null || dorm6!.properties.height_m! > 5).toBe(true);
    const flat = campus.buildings.features.filter(f => f.properties.height_m === null);
    for (const f of flat) expect(f.properties.height_tier).toBeNull();
  });
});
