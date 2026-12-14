import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { isCampusLayersSnapshot, isCampusSnapshot, isChmSnapshot, isEcoSnapshot, isFloodRiskSnapshot, isHillTerrainSnapshot, isLstSnapshot, isTerrainWetnessSnapshot, isNbsSnapshot, isNdviSnapshot,
  isSolarSeason, isSolarSnapshot, isSurroundingsSnapshot, isZhongliBoundary } from '../src/shared/snapshots';

const fixture = (id: string) => JSON.parse(readFileSync(new URL(`../public/data/${id}.json`, import.meta.url), 'utf8'));

it.each([
  ['campus', isCampusSnapshot],
  ['campus-layers', isCampusLayersSnapshot],
  ['eco', isEcoSnapshot],
  ['terrain-wetness', isTerrainWetnessSnapshot],
  ['hill-terrain', isHillTerrainSnapshot],
  ['chm', isChmSnapshot],
  ['lst', isLstSnapshot],
  ['flood-risk', isFloodRiskSnapshot],
  ['nbs', isNbsSnapshot],
  ['ndvi', isNdviSnapshot],
  ['solar', isSolarSnapshot],
  ['solar-season', isSolarSeason],
  ['surroundings', isSurroundingsSnapshot],
] as const)('accepts the cooked %s dataset', (id, valid) => {
  expect(valid(fixture(id))).toBe(true);
});

it('rejects malformed ecology dates and impossible month lengths before rendering', () => {
  const eco = fixture('eco');
  eco.meta.fetchedAt = 123;
  expect(isEcoSnapshot(eco)).toBe(false);
  const season = fixture('solar-season');
  season.months[0].days = 0;
  expect(isSolarSeason(season)).toBe(false);
});

it('validates wetness bounds, uniqueness, dates and summaries against the actual grid', () => {
  const wrongTotal = fixture('terrain-wetness');
  wrongTotal.summary.cells++;
  expect(isTerrainWetnessSnapshot(wrongTotal)).toBe(false);
  const wrongTier = fixture('terrain-wetness');
  wrongTier.meta.tier = 'live';
  expect(isTerrainWetnessSnapshot(wrongTier)).toBe(false);
  const wrongDate = fixture('terrain-wetness');
  wrongDate.meta.asOf = '2026-02-30';
  expect(isTerrainWetnessSnapshot(wrongDate)).toBe(false);
  const duplicate = fixture('terrain-wetness');
  duplicate.grid.features[1].geometry = duplicate.grid.features[0].geometry;
  expect(isTerrainWetnessSnapshot(duplicate)).toBe(false);
  const badLocation = fixture('terrain-wetness');
  badLocation.grid.features[0].geometry.coordinates = [0, 0];
  expect(isTerrainWetnessSnapshot(badLocation)).toBe(false);
});

it('validates hill summary arithmetic and rejects inconsistent campus stats', () => {
  const hills = fixture('hill-terrain');
  expect(hills.summary.highest.e).toBe(hills.summary.elevationMaxM);
  expect(Math.abs(hills.summary.reliefM - (hills.summary.elevationMaxM - hills.summary.elevationMinM))).toBeLessThanOrEqual(0.15);
  expect(hills.summary.campusElevationMaxM - hills.summary.campusElevationMinM).toBeGreaterThan(30); // real within-campus relief
  const wrongMean = fixture('hill-terrain');
  wrongMean.summary.campusElevationMeanM = wrongMean.summary.campusElevationMaxM + 50;
  expect(isHillTerrainSnapshot(wrongMean)).toBe(false);
  const wrongRelief = fixture('hill-terrain');
  wrongRelief.summary.reliefM += 5;
  expect(isHillTerrainSnapshot(wrongRelief)).toBe(false);
  const badTier = fixture('hill-terrain');
  badTier.meta.tier = 'observed';
  expect(isHillTerrainSnapshot(badTier)).toBe(false);
});

it('isolates a bad district snapshot from usable roads and waterways', () => {
  const surroundings = fixture('surroundings');
  expect(isZhongliBoundary(surroundings.zhongli)).toBe(true);
  const ring = surroundings.zhongli.features[0].geometry.coordinates[0];
  ring.pop();
  expect(isZhongliBoundary(surroundings.zhongli)).toBe(false);
  expect(isSurroundingsSnapshot(surroundings)).toBe(true);
});
