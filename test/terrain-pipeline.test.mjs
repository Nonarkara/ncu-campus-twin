import { expect, it } from 'vitest';
import { terrainWetness } from '../pipeline/terrain-wetness.mjs';
import { buildZhongliBoundary } from '../pipeline/zhongli-boundary.mjs';

it('passes the whole upstream chain downstream independent of raster iteration order', () => {
  const z = Float64Array.from([
    NaN, NaN, NaN, NaN, NaN, NaN,
    NaN,   1,   2,   3,   4, NaN,
    NaN, NaN, NaN, NaN, NaN, NaN,
  ]);
  const result = terrainWetness(z, 6, 3, 30, 30);
  expect([...result.contributing.slice(7, 11)]).toEqual([4, 3, 2, 1]);
  expect(result.twi[8]).toBeNaN();
});

it('uses the actual diagonal distance and computes an index for a clean interior slope', () => {
  const z = new Float64Array(49).fill(0);
  z[24] = 15;
  z[23] = 4;
  z[17] = 4;
  z[31] = 4;
  z[25] = 4;
  const result = terrainWetness(z, 7, 7, 30, 30);
  expect(result.slope[24]).toBeCloseTo(Math.atan(11 / 30) * 180 / Math.PI);
  expect(result.twi[24]).toBeCloseTo(Math.log(30 / (11 / 30)));
});

it('joins reversed OSM ways and refuses a missing way', () => {
  const relation = { type: 'relation', id: 1526714, version: 63, timestamp: '2026-03-02T16:50:13Z',
    tags: { boundary: 'administrative', name: '中壢區', 'name:en': 'Zhongli District', admin_level: '7' },
    members: [10, 11, 12].map(ref => ({ type: 'way', role: 'outer', ref })) };
  const nodes = [[121, 24], [122, 24], [122, 25]].map(([lon, lat], i) => ({ type: 'node', id: i + 1, lon, lat }));
  const ways = [[1, 2], [3, 2], [3, 1]].map((nodes, i) => ({ type: 'way', nodes, id: i + 10 }));
  const output = buildZhongliBoundary({ elements: [relation, ...nodes, ...ways] });
  expect(output.features[0].geometry.coordinates[0]).toEqual([[121, 24], [122, 24], [122, 25], [121, 24]]);
  expect(output.features[0].properties.admin_level).toBe(7);
  expect(() => buildZhongliBoundary({ elements: [relation, ...nodes, ...ways.slice(0, 2)] })).toThrow('outer way unavailable');
});
