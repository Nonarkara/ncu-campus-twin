// Join OSM relation outer member ways by their node IDs. Missing ways cannot form a boundary.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ID = 1526714;
export function buildZhongliBoundary({ elements }) {
  const relation = elements.find(e => e.type === 'relation' && e.id === ID);
  if (relation?.tags.boundary !== 'administrative' || relation.tags.name !== '中壢區' ||
      relation.members.some(m => m.role === 'inner')) throw new Error('Unexpected Zhongli relation topology.');
  const nodes = new Map(elements.filter(e => e.type === 'node').map(n => [n.id, [n.lon, n.lat]]));
  const ways = new Map(elements.filter(e => e.type === 'way').map(w => [w.id, w.nodes]));
  const segments = relation.members.filter(m => m.role === 'outer').map(m => {
    const way = m.type === 'way' && ways.get(m.ref);
    if (!way || way.length < 2) throw new Error('Zhongli outer way unavailable: ' + m.ref);
    return way;
  });
  if (!segments.length) throw new Error('No Zhongli outer ways.');
  const polygons = [];
  while (segments.length) {
    const ring = [...segments.shift()];
    while (ring[0] !== ring.at(-1)) {
      const end = ring.at(-1);
      const i = segments.findIndex(w => w[0] === end || w.at(-1) === end);
      if (i < 0) throw new Error('Zhongli outer ring does not close.');
      const [way] = segments.splice(i, 1);
      ring.push(...(way[0] === end ? way : [...way].reverse()).slice(1));
    }
    const coordinates = ring.map(id => {
      const node = nodes.get(id);
      if (!node?.every(Number.isFinite)) throw new Error('Missing Zhongli node: ' + id);
      return node;
    });
    if (coordinates.length < 4) throw new Error('Degenerate Zhongli ring.');
    const areaSign = coordinates.slice(1).reduce((area, [x, y], i) => {
      const [u, v] = coordinates[i];
      return area + u * y - x * v;
    }, 0);
    if (!areaSign) throw new Error('Zhongli outer ring has zero area.');
    polygons.push([areaSign < 0 ? coordinates.reverse() : coordinates]);
  }
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [ring] of polygons) for (const [lon, lat] of ring) {
    bounds[0] = Math.min(bounds[0], lon); bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lon); bounds[3] = Math.max(bounds[3], lat);
  }
  return {
    type: 'FeatureCollection', bbox: bounds,
    meta: { source: 'OpenStreetMap', sourceUrl: 'https://www.openstreetmap.org/relation/' + ID,
      version: relation.version, asOf: relation.timestamp },
    features: [{ type: 'Feature', properties: { name: relation.tags.name, name_en: relation.tags['name:en'],
      admin_level: Number(relation.tags.admin_level), osm_id: ID },
    geometry: polygons.length === 1
      ? { type: 'Polygon', coordinates: polygons[0] } : { type: 'MultiPolygon', coordinates: polygons } }],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = process.argv[2];
  if (!input) throw new Error('Usage: node pipeline/zhongli-boundary.mjs <OSM relation full JSON>');
  const boundary = buildZhongliBoundary(JSON.parse(await readFile(input, 'utf8')));
  await writeFile(new URL('../data/zhongli-boundary.json', import.meta.url), JSON.stringify(boundary) + '\n');
}
