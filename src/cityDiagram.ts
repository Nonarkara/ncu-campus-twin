import { haversineMeters } from './shared/campus';
import { WALK_SPEED } from './shared/campus-layers';
import type { FeatureCollection, LineString, Position } from 'geojson';

type Point = [number, number];
type Edge = { a: string; b: string; length: number };
const point = (p: Position): Point => [p[0], p[1]];

// Use recorded shared vertices only. A crossing on the screen may be a bridge.
export function diagram(paths: Position[][], origin: Point, walk: boolean) {
  const nodes = new Map<string, Point>();
  const edges = new Map<string, Edge>();
  const neighbors = new Map<string, Edge[]>();
  const key = (p: Position) => point(p).map(n => n.toFixed(7)).join(',');
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = key(path[i - 1]), b = key(path[i]);
      const id = a < b ? a + '/' + b : b + '/' + a;
      if (a === b || edges.has(id)) continue;
      const from = point(path[i - 1]), to = point(path[i]);
      const edge = { a, b, length: haversineMeters(from, to) };
      edges.set(id, edge);
      nodes.set(a, from);
      nodes.set(b, to);
      for (const vertex of [a, b]) {
        if (!neighbors.has(vertex)) neighbors.set(vertex, []);
        neighbors.get(vertex)!.push(edge);
      }
    }
  }
  let start = '', gap = Infinity;
  for (const [id, coord] of nodes) {
    const distance = haversineMeters(coord, origin);
    if (distance < gap) { start = id; gap = distance; }
  }
  const lines: FeatureCollection<LineString> = { type: 'FeatureCollection', features: [] };
  if (!start || gap > 120) return { lines, start: null, gap };
  const costs = new Map([[start, 0]]);
  const pending = new Set([start]);
  const limit = walk ? 900 * WALK_SPEED : 12;
  while (pending.size) {
    let current = '', best = Infinity;
    for (const id of pending) {
      const value = costs.get(id)!;
      if (value < best) { current = id; best = value; }
    }
    pending.delete(current);
    for (const edge of neighbors.get(current)!) {
      const next = current === edge.a ? edge.b : edge.a;
      const cost = best + (walk ? edge.length : 1);
      if (cost < limit && cost < (costs.get(next) ?? Infinity)) {
        costs.set(next, cost);
        pending.add(next);
      }
    }
  }
  for (const edge of edges.values()) {
    const a = costs.get(edge.a) ?? Infinity, b = costs.get(edge.b) ?? Infinity;
    if (!walk && Math.min(a, b) < limit) {
      lines.features.push({ type: 'Feature', properties: { band: Math.min(a, b) < 3 ? 1 : Math.min(a,b) < 6 ? 2 : 3 },
        geometry: { type: 'LineString', coordinates: [nodes.get(edge.a)!, nodes.get(edge.b)!] } });
      continue;
    }
    if (!walk) continue;
    // Clip each edge from both ends, including dead ends beyond the time budget.
    const split = Math.max(0, Math.min(1, (b - a + edge.length) / (2 * edge.length)));
    for (const [from, to, cost, fraction] of [[edge.a, edge.b, a, split], [edge.b, edge.a, b, 1 - split]] as const) {
      if (cost >= limit || !fraction) continue;
      const p = nodes.get(from)!, q = nodes.get(to)!;
      const at = (d: number) => p.map((v, i) => v + (q[i] - v) * d / edge.length);
      const end = Math.min(fraction * edge.length, limit - cost);
      for (let band = 1; band <= 3; band++) {
        const lo = Math.max(0, (band - 1) * limit / 3 - cost);
        const hi = Math.min(end, band * limit / 3 - cost);
        if (hi > lo) lines.features.push({ type: 'Feature', properties: { band },
          geometry: { type: 'LineString', coordinates: [at(lo), at(hi)] } });
      }
    }
  }
  return { lines, start: nodes.get(start)!, gap };
}
