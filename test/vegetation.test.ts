import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { vegetationPilot, type Ndvi } from '../src/TwinLens';
import { fieldEditions, archivedFieldReference } from '../src/shared/field-editions';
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


describe('published field editions', () => {
  const snapshot: Ndvi = JSON.parse(readFileSync(new URL('../public/data/ndvi.json', import.meta.url), 'utf8'));
  const [published] = fieldEditions;
  // Preserve the archived source rings even when the active satellite snapshot changes.
  // The scores are fixture values at the recorded threshold.
  const frozen: Ndvi = {
    ...snapshot,
    meta: {
      ...snapshot.meta, threshold: published.threshold, resolutionM: published.resolutionM,
      scenes: [0, 2].map(i => ({ id: published.sceneIds[i], date: published.dates[i] })),
      repeatScene: { id: published.sceneIds[1], date: published.dates[1] },
    },
    grid: {
      type: 'FeatureCollection',
      features: published.cells.map(ring => ({
        type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { v: 0, p: published.threshold, d: -published.threshold, r: -published.threshold, repeated: 'lower' },
      })),
    },
  };

  it('keeps the published locator stable when the source cells are reordered', () => {
    const area = vegetationPilot(frozen)!;
    const reordered = vegetationPilot({ ...frozen, grid: { ...frozen.grid, features: [...frozen.grid.features].reverse() } })!;
    expect(area.id).toBe('ndvi-1fg0ttv');
    expect(area.coord.map(value => value.toFixed(5))).toEqual(['121.18982', '24.96896']);
    expect(reordered.id).toBe(area.id);
    expect(reordered.coord).toEqual(area.coord);
  });

  it('refuses any changed cells or a reference outside the edition', () => {
    const area = vegetationPilot(frozen)!;
    const edition = area.edition!;
    expect(archivedFieldReference(edition, area.scenes, area.threshold, [...area.cells.slice(1), area.cells[1]])).toBeNull();
    const invalid = { ...edition, referenceCell: [[0, 0], [1, 0], [1, 1], [0, 0]] };
    expect(archivedFieldReference(invalid, area.scenes, area.threshold, area.cells)).toBeNull();
  });

  it('checks unique edition IDs and published PDF checksums', () => {
    expect(new Set(fieldEditions.map(edition => edition.id)).size).toBe(fieldEditions.length);
    for (const edition of fieldEditions) {
      expect(Object.keys(edition.pdf).sort()).toEqual(['en', 'zh-Hant']);
      for (const [locale, sha256] of Object.entries(edition.pdf)) {
        const pdf = readFileSync(new URL(`../public/field/${edition.id}/${locale}.pdf`, import.meta.url));
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        expect([...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)]).toHaveLength(1);
        expect(createHash('sha256').update(pdf).digest('hex')).toBe(sha256);
      }
    }
  });
});
