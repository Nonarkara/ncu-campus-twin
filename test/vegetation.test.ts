import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fieldAreaId, repeatedVegetationAreas } from '../src/shared/vegetation';

function cell(x: number, y: number, repeated: 'lower' | 'higher' = 'lower') {
  return { type: 'Feature' as const, properties: { repeated }, geometry: {
    type: 'Polygon' as const, coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]],
  } };
}

describe('repeated vegetation field checks', () => {
  it('groups shared edges and keeps a real member cell as its location', () => {
    const areas = repeatedVegetationAreas([cell(0, 0), cell(1, 0), cell(2, 1), cell(2, 0, 'higher')]);
    expect(areas).toEqual([{ cellCount: 2, coord: [0.5, 0.5], cells: [cell(0, 0), cell(1, 0)] }]);
  });

  it('keeps links deterministic and changes them when the scenes or source cells change', () => {
    const cells = [cell(0, 0), cell(1, 0)];
    const id = fieldAreaId(['before', 'after'], 0.15, cells);
    expect(fieldAreaId(['before', 'after'], 0.15, [...cells].reverse())).toBe(id);
    expect(fieldAreaId(['before', 'different'], 0.15, cells)).not.toBe(id);
    expect(fieldAreaId(['before', 'after'], 0.15, [cell(1, 0), cell(2, 0)])).not.toBe(id);
  });

  it('ranks real repeated decline areas and never counts more than the source reports', () => {
    const dataset = JSON.parse(readFileSync(new URL('../public/data/ndvi.json', import.meta.url), 'utf8'));
    const areas = repeatedVegetationAreas(dataset.grid.features);
    expect(areas.length).toBeGreaterThan(2);
    expect(areas[0].cellCount).toBeGreaterThanOrEqual(areas[1].cellCount);
    expect(areas.reduce((sum, area) => sum + area.cellCount, 0)).toBeLessThanOrEqual(dataset.repeat.lower);
  });
});
