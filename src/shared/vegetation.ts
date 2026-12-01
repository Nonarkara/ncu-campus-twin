import type { Feature, Polygon } from 'geojson';
import { polygonCentroid } from './campus';

type RepeatCell = Feature<Polygon, { repeated?: 'higher' | 'lower' | 'other' | null }>;

export function repeatedVegetationAreas(cells: RepeatCell[]) {
  const losses = cells.filter(cell => cell.properties.repeated === 'lower');
  const edges = new Map<string, number>();
  const adjacent = losses.map(() => new Set<number>());
  for (const [i, cell] of losses.entries()) {
    const ring = cell.geometry.coordinates[0];
    for (let j = 1; j < ring.length; j++) {
      // A shared edge identifies neighboring source cells. A shared corner alone does not.
      const key = [ring[j - 1].join(','), ring[j].join(',')].sort().join('|');
      const other = edges.get(key);
      if (other === undefined) edges.set(key, i);
      else if (other !== i) {
        adjacent[i].add(other);
        adjacent[other].add(i);
      }
    }
  }

  const areas = [];
  const visited = new Set<number>();
  for (let i = 0; i < losses.length; i++) {
    if (visited.has(i)) continue;
    const group = [i];
    visited.add(i);
    for (const index of group) {
      for (const neighbor of adjacent[index]) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        group.push(neighbor);
      }
    }
    if (group.length < 2) continue;
    // Center the camera on a real member cell, including for irregularly shaped areas.
    const representative = group.reduce((best, index) => adjacent[index].size > adjacent[best].size ? index : best, i);
    const coord = polygonCentroid(losses[representative].geometry.coordinates[0]);
    areas.push({ cellCount: group.length, coord });
  }

  return areas.sort((a, b) => b.cellCount - a.cellCount || b.coord[1] - a.coord[1] || a.coord[0] - b.coord[0]);
}
