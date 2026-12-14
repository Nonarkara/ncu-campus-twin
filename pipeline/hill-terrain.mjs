// Hill topography around campus: published elevation field over the downstream-verified
// analysis bounds, plus how much of that land drains through the campus box.
// Same pinned Copernicus tile and checksum as pipeline/terrain-wetness.mjs.
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { fromArrayBuffer } from 'geotiff';
import { terrainWetness } from './terrain-wetness.mjs';

const TILE = 'Copernicus_DSM_COG_10_N24_00_E121_00_DEM';
const SOURCE_URL = 'https://copernicus-dem-30m.s3.amazonaws.com/' + TILE + '/' + TILE + '.tif';
const SOURCE_SHA = 'cdd4e1dc60a0da87a556e07e20f7c20b5dad21eca69e80aadff498743ea3f82f';
const ANALYSIS = [121.15, 24.93, 121.24, 25];
const CAMPUS = [121.184, 24.9645, 121.1977, 24.9723]; // same display box as terrain-wetness
const STEP = 3; // publish every 3rd sample (~90 m) so the wide field stays small
const round = (v, d) => +v.toFixed(d);
const neighbors = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [dx, dy])).filter(([dx, dy]) => dx || dy);

/** D8 receivers with the same steepest-drop rule as terrainWetness. -1 = sink/edge/no-data. */
function receivers(elevation, width, height, dx, dy) {
  const next = new Int32Array(elevation.length).fill(-1);
  for (let i = 0; i < elevation.length; i++) {
    const z = elevation[i];
    if (!Number.isFinite(z)) continue;
    const x = i % width, y = Math.floor(i / width);
    let grade = 0;
    for (const [ox, oy] of neighbors) {
      const nx = x + ox, ny = y + oy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const j = i + ox + oy * width;
      if (!Number.isFinite(elevation[j])) continue;
      const drop = (z - elevation[j]) / Math.hypot(ox * dx, oy * dy);
      if (drop > grade) { grade = drop; next[i] = j; }
    }
  }
  return next;
}

async function cook(input, asOf) {
  const bytes = await readFile(input);
  const checksum = createHash('sha256').update(bytes).digest('hex');
  if (checksum !== SOURCE_SHA) throw new Error('Copernicus tile checksum differs from the reviewed source.');
  const tiff = await fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const image = await tiff.getImage();
  const keys = image.getGeoKeys();
  if (keys.GeographicTypeGeoKey !== 4326 || keys.GTRasterTypeGeoKey !== 2) throw new Error('Expected a WGS84 sample-point raster.');
  const [lon0, lat0] = image.getOrigin();
  const [lonStep, down] = image.getResolution();
  const latStep = -down;
  const win = [
    Math.floor((ANALYSIS[0] - lon0) / lonStep), Math.floor((lat0 - ANALYSIS[3]) / latStep),
    Math.ceil((ANALYSIS[2] - lon0) / lonStep) + 1, Math.ceil((lat0 - ANALYSIS[1]) / latStep) + 1,
  ];
  const width = win[2] - win[0], height = win[3] - win[1];
  const [samples] = await image.readRasters({ window: win });
  const missing = image.getGDALNoData();
  const elevation = Float64Array.from(samples, z => (z === missing ? NaN : z));
  const midLat = (ANALYSIS[1] + ANALYSIS[3]) / 2;
  const dx = lonStep * 111320 * Math.cos((midLat * Math.PI) / 180);
  const dy = latStep * 110790;
  const { slope } = terrainWetness(elevation, width, height, dx, dy);
  const next = receivers(elevation, width, height, dx, dy);

  const lonAt = i => lon0 + (win[0] + (i % width)) * lonStep;
  const latAt = i => lat0 - (win[1] + Math.floor(i / width)) * latStep;
  const inCampus = i => { const lo = lonAt(i), la = latAt(i); return lo >= CAMPUS[0] && lo <= CAMPUS[2] && la >= CAMPUS[1] && la <= CAMPUS[3]; };

  // Which cells eventually drain through the campus box? Memoised walk to sink/box.
  const drainsToCampus = new Uint8Array(elevation.length).fill(2); // 2 unknown, 1 yes, 0 no
  const reachesCampus = start => {
    const path = [];
    let i = start;
    while (i !== -1 && drainsToCampus[i] === 2) {
      if (inCampus(i)) { drainsToCampus[i] = 1; break; }
      path.push(i);
      i = next[i];
    }
    const yes = i !== -1 && (drainsToCampus[i] === 1 || inCampus(i));
    for (const p of path) drainsToCampus[p] = yes ? 1 : 0;
    return yes;
  };
  let upstreamCells = 0, upstreamExternalCells = 0, validCells = 0;
  for (let i = 0; i < elevation.length; i++) {
    if (!Number.isFinite(elevation[i])) continue;
    validCells++;
    if (reachesCampus(i)) {
      upstreamCells++;
      if (!inCampus(i)) upstreamExternalCells++;
    }
  }

  const features = [];
  const campusElev = [];
  let highest = null;
  let sum = 0, min = Infinity, max = -Infinity;
  // Mean downslope vector over campus cells with a real slope: where campus ground falls toward.
  let vx = 0, vy = 0, aspectN = 0;
  for (let i = 0; i < elevation.length; i++) {
    const e = elevation[i];
    if (!Number.isFinite(e)) continue;
    if (e < min) min = e;
    if (e > max) { max = e; highest = { e: round(e, 1), at: [round(lonAt(i), 5), round(latAt(i), 5)] }; }
    sum += e;
    if (inCampus(i)) {
      campusElev.push(e);
      const j = next[i];
      if (j !== -1 && Number.isFinite(slope[i]) && slope[i] > 2) {
        vx += (j % width) - (i % width);
        vy += Math.floor(i / width) - Math.floor(j / width); // north positive
        aspectN++;
      }
    }
    const x = i % width, y = Math.floor(i / width);
    if (x % STEP || y % STEP) continue;
    features.push({
      type: 'Feature',
      properties: { e: round(e, 1), s: Number.isFinite(slope[i]) ? round(slope[i], 2) : 0 },
      geometry: { type: 'Point', coordinates: [round(lonAt(i), 6), round(latAt(i), 6)] },
    });
  }
  if (!features.length || !campusElev.length) throw new Error('No hill cells published.');
  const cellAreaKm2 = (dx * dy) / 1e6;
  const campusMean = campusElev.reduce((a, b) => a + b, 0) / campusElev.length;
  // Downslope bearing, degrees clockwise from north.
  const bearing = aspectN ? round((Math.atan2(vx, vy) * 180) / Math.PI + 360, 0) % 360 : null;
  const output = {
    meta: {
      source: 'Copernicus GLO-30 surface model', sourceUrl: SOURCE_URL, checksum, tier: 'modeled', asOf,
      resolutionM: 30, publishedStepM: STEP * 30, bounds: ANALYSIS, campusBox: CAMPUS,
    },
    summary: {
      cells: features.length,
      elevationMinM: round(min, 1), elevationMaxM: round(max, 1), elevationMeanM: round(sum / validCells, 1),
      reliefM: round(max - min, 1),
      campusElevationMinM: round(Math.min(...campusElev), 1),
      campusElevationMaxM: round(Math.max(...campusElev), 1),
      campusElevationMeanM: round(campusMean, 1),
      ridgeAboveCampusM: round(max - campusMean, 1),
      highest,
      upstreamCells, upstreamSharePct: round((upstreamCells / validCells) * 100, 1),
      upstreamExternalCells, upstreamExternalAreaKm2: round(upstreamExternalCells * cellAreaKm2, 2),
      upstreamAreaKm2: round(upstreamCells * cellAreaKm2, 2),
      campusDownslopeBearingDeg: bearing,
    },
    grid: { type: 'FeatureCollection', features },
  };
  const target = new URL('../public/data/hill-terrain.json', import.meta.url);
  const tmp = new URL(target.href + '.tmp');
  await writeFile(tmp, JSON.stringify(output) + '\n');
  await rename(tmp, target);
  console.log(output.summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, asOf] = process.argv.slice(2);
  if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(asOf ?? '') || new Date(asOf).toJSON()?.slice(0, 10) !== asOf) {
    throw new Error('Usage: node pipeline/hill-terrain.mjs <reviewed tile.tif> <processing date YYYY-MM-DD>');
  }
  await cook(input, asOf);
}
