import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { isCampusLayersSnapshot, isCampusSnapshot, isEcoSnapshot, isNbsSnapshot, isNdviSnapshot,
  isSolarSeason, isSolarSnapshot, isSurroundingsSnapshot } from '../src/shared/snapshots';

const fixture = (id: string) => JSON.parse(readFileSync(new URL(`../public/data/${id}.json`, import.meta.url), 'utf8'));

it.each([
  ['campus', isCampusSnapshot],
  ['campus-layers', isCampusLayersSnapshot],
  ['eco', isEcoSnapshot],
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
