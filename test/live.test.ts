import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseYouBike, parseVDLive, readRoadRows, latestObservation, VDS, DOCKS } from '../src/shared/live';

const xml = readFileSync(new URL('./fixtures/vdlive.xml', import.meta.url), 'utf8');
const yb = JSON.parse(readFileSync(new URL('./fixtures/youbike.json', import.meta.url), 'utf8'));

const bikeNow = Date.parse('2026-11-22T12:45:00+08:00');

describe('YouBike docks', () => {
  it('conserves docks: bikes + free ≤ capacity, and every station keeps its capacity', () => {
    const d = parseYouBike(yb, DOCKS, bikeNow);
    expect(d.length).toBe(DOCKS.length);
    for (const s of d) { expect(s.bikes + s.free).toBeLessThanOrEqual(s.capacity); expect(s.capacity).toBeGreaterThan(0); }
  });
  it('omits a station that is missing from the feed instead of zero-filling it', () => {
    expect(parseYouBike(yb, ['500304001', '999999999'], bikeNow).map(s => s.id)).toEqual(['500304001']);
  });
  it('keeps genuine zero with valid counts while requiring coordinates independently', () => {
    const first = { ...yb[0], available_spaces: 0 };
    expect(parseYouBike([first], DOCKS, bikeNow)[0]).toMatchObject({ bikes: 0, coord: [121.19467, 24.96813] });
    for (const lng of [undefined, null, '', '  ', '0x79', Infinity, -90, '121.01']) {
      expect(parseYouBike([{ ...first, lng }], DOCKS, bikeNow)[0]).toMatchObject({ bikes: 0, coord: null });
    }
  });

  it('rejects unknown or impossible availability and stale or future measurements', () => {
    const first = yb[0];
    for (const patch of [
      { available_spaces: undefined }, { available_spaces: '' }, { available_spaces: '0' },
      { empty_spaces: null }, { empty_spaces: NaN }, { parking_spaces: Infinity },
      { parking_spaces: 61 }, { parking_spaces: 0 }, { parking_spaces: 5000 }, { empty_spaces: -1 },
      { updated_at: '2026-11-22 12:15:00' }, { updated_at: '2026-11-22 12:45:01' },
      { updated_at: '2026-10-32 12:44:00' },
    ]) {
      expect(parseYouBike([{ ...first, ...patch }], DOCKS, bikeNow)).toEqual([]);
    }
  });
});

describe('Freeway detectors', () => {
  it('returns a volume-weighted speed inside the lane-speed range', () => {
    const f = parseVDLive(xml);
    expect(f.length).toBeGreaterThan(0);
    for (const x of f) if (x.speed !== null) { expect(x.speed).toBeGreaterThan(0); expect(x.speed).toBeLessThan(160); }
  });
  it('drops a detector that is absent or not in normal status', () => {
    expect(parseVDLive(xml, [{ ...VDS[0], id: 'VD-NOPE' }])).toEqual([]);
    const bad = xml.replace(/<Status>0<\/Status>/, '<Status>1</Status>');
    expect(parseVDLive(bad).length).toBe(parseVDLive(xml).length - 1);
  });
});

it('orders detector readings by instant across offsets and trusts official geometry', () => {
  const now = Date.parse('2026-11-22T04:40:00Z');
  const current = '2026-11-22T04:33:00Z';
  const other = '2026-11-22T12:28:00+08:00';
  const known = readRoadRows([
    { ...VDS[0], at: current, lon: 0, lat: 0, speed: 0, vph: 0 },
    { ...VDS[0], at: other, speed: 50, vph: 120 },
    { ...VDS[1], at: other, speed: 55, vph: 120 },
    { ...VDS[2], at: '2026-11-22T04:50:00Z', speed: 60, vph: 120 },
    { ...VDS[2], at: current, speed: Infinity, vph: 120 },
    { ...VDS[3], at: current, speed: 60, vph: -1 },
  ], now);
  expect(known).toHaveLength(2);
  expect(known[0]).toMatchObject({ at: current, lon: VDS[0].lon, lat: VDS[0].lat, speed: 0, vph: 0 });
  expect(latestObservation(known)).toBe(current);
});
