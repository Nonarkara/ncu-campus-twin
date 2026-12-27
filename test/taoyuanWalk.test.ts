import assert from 'node:assert/strict';
import { test } from 'vitest';
import { solveWalk, type Point, type WalkGraph, type WalkDestination } from '../src/taoyuanWalk';

const m = 6371008.8 * Math.PI / 180;
const at = (x: number, y = 0): Point => [121.19 + x / (m * Math.cos(25 * Math.PI / 180)), 25 + y / m];
const graph: WalkGraph = { nodes: [at(0), at(4000), at(5000)], edges: [[0, 1, 4000], [1, 2, 1000]], destinations: [] };
const place = (id: string, x: number, y = 0): WalkDestination => ({ id, name: id, kind: 'school', coord: at(x, y) });
const near = (x: number | null, y: number) => assert.ok(x !== null && Math.abs(x - y) < 0.0001, String(x));

test('origin on a long segment can reach points even when both vertices lie beyond the budget', () => {
  const result = solveWalk(graph, at(2000, 10), 15, at(2500, 20));
  near(result.origin!.gap, 10);
  near(result.distance, 530);
  assert.equal(result.route.length, 2);
  assert.equal(result.segments.length, 2);
  assert.ok(result.segments.every(segment => segment.band === 0));
  const xs = result.segments.map(s => (s.to[0] - at(0)[0]) * m * Math.cos(25 * Math.PI / 180));
  near(Math.min(...xs), 885);
  near(Math.max(...xs), 3115);
});

test('projects only onto mapped segments, rejects gaps above 30 m and rejects disconnected crossings', () => {
  assert.equal(solveWalk(graph, at(10, 31), 15).status, 'origin-gap');
  assert.equal(solveWalk(graph, at(10), 15, at(200, 31)).status, 'destination-gap');
  const crossing: WalkGraph = {
    nodes: [at(0), at(200), at(100, -100), at(100, 100)], edges: [[0, 1, 200], [2, 3, 200]], destinations: [],
  };
  const result = solveWalk(crossing, at(1), 15, at(100, 80));
  assert.equal(result.status, 'unreachable');
  assert.deepEqual(result.route, []);
});

test('keeps direct network attachments, omits unconnected centroids and counts distinct destinations', () => {
  const g: WalkGraph = {
    ...graph, destinations: [
      place('a', 500, 10), place('a', 500, 10), place('b', 1120, 10), place('c', 500, 31),
      { ...place('d', 300, 10), centroid: true }, { ...place('e', 400, 10), node: 99 },
      { ...place('f', 700, 200), entrance: 0, centroid: true, kind: 'shop' },
    ],
  };
  const result = solveWalk(g, at(0), 15, g.destinations[6]);
  assert.deepEqual(result.reachable.map(p => p.id), ['f', 'a']);
  assert.equal(result.counts.school, 1);
  assert.equal(result.counts.shop, 1);
  near(result.reachable[1].distance, 510);
  near(result.reachable[1].minutes, 6.8);
  near(result.distance, 0);
  assert.deepEqual(result.route, [at(0)]);
});

test('clips bands at each threshold and includes points exactly at the route budget', () => {
  for (const minutes of [15, 30, 60] as const) {
    const length = minutes * 75;
    const g = { ...graph, destinations: [{ ...place('edge', length), node: 1 }] };
    g.nodes = [at(0), at(length)];
    g.edges = [[0, 1, length]];
    const result = solveWalk(g, at(0), minutes, g.destinations[0]);
    near(result.distance, length);
    assert.deepEqual(result.segments.map(s => s.band), [0, 1, 2].slice(0, minutes === 15 ? 1 : minutes === 30 ? 2 : 3));
    assert.equal(result.reachable.length, 1);
  }
});

test('reconstructs the shortest route via the actual shared vertices', () => {
  const g: WalkGraph = {
    nodes: [at(0), at(100), at(200), at(100, 100)],
    edges: [[0, 3, 200], [3, 2, 200], [0, 1, 100], [1, 2, 100]],
    destinations: [],
  };
  const result = solveWalk(g, at(0), 15, at(200));
  near(result.distance, 200);
  assert.deepEqual(result.route, [at(0), at(100), at(200)]);
});

test('does not count an unreachable component or duplicate opposing coverage', () => {
  const g: WalkGraph = {
    nodes: [at(0), at(100), at(100, 100), at(300, 100)], edges: [[0, 1, 100], [1, 2, 100], [2, 0, 150], [3, 2, 200]],
    destinations: [],
  };
  const result = solveWalk(g, at(0), 15);
  const lengths = result.segments.map(({ from, to }) => Math.hypot(
    (to[0] - from[0]) * m * Math.cos(25 * Math.PI / 180), (to[1] - from[1]) * m));
  near(lengths.reduce((a, b) => a + b, 0), 400 + Math.sqrt(20000));
});

test('rejects malformed vertex references, empty data and invalid budgets', () => {
  const empty: WalkGraph = { nodes: [at(0)], edges: [[0, 99, 40]], destinations: [] };
  assert.equal(solveWalk(empty, at(0), 15).status, 'origin-gap');
  assert.throws(() => solveWalk(graph, at(0), 1 as 15), RangeError);
});
