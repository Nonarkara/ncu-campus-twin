// Rebuild the campus terrain wetness overlay from the pinned Copernicus surface tile.
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { fromArrayBuffer } from 'geotiff';

const TILE = 'Copernicus_DSM_COG_10_N24_00_E121_00_DEM';
const SOURCE_URL = 'https://copernicus-dem-30m.s3.amazonaws.com/' + TILE + '/' + TILE + '.tif';
const SOURCE_SHA = 'cdd4e1dc60a0da87a556e07e20f7c20b5dad21eca69e80aadff498743ea3f82f';
const ANALYSIS = [121.15, 24.93, 121.24, 25];
const DISPLAY = [121.184, 24.9645, 121.1977, 24.9723];
const neighbors = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [dx, dy])).filter(([dx, dy]) => dx || dy);

// Process higher surfaces first so every upstream contribution reaches its receiver.
export function terrainWetness(elevation, width, height, dx, dy) {
  const indices = Array.from(elevation.keys()).filter(i => Number.isFinite(elevation[i]))
    .sort((a, b) => elevation[b] - elevation[a]);
  const contributing = new Float64Array(elevation.length);
  const slope = new Float64Array(elevation.length).fill(NaN);
  const twi = new Float64Array(elevation.length).fill(NaN);
  const uncertain = new Uint8Array(elevation.length);
  for (const i of indices) {
    contributing[i]++;
    const x = i % width, y = Math.floor(i / width), z = elevation[i];
    if (!x || x === width - 1 || !y || y === height - 1) uncertain[i] = 1;
    let receiver = -1, grade = 0;
    for (const [ox, oy] of neighbors) {
      if (x + ox < 0 || x + ox >= width || y + oy < 0 || y + oy >= height) continue;
      const j = i + ox + oy * width;
      if (!Number.isFinite(elevation[j])) { uncertain[i] = 1; continue; }
      const drop = (z - elevation[j]) / Math.hypot(ox * dx, oy * dy);
      if (drop > grade) { grade = drop; receiver = j; }
    }
    if (receiver === -1) continue;
    contributing[receiver] += contributing[i];
    uncertain[receiver] |= uncertain[i];
    slope[i] = Math.atan(grade) * 180 / Math.PI;
    if (!uncertain[i]) twi[i] = Math.log(contributing[i] * Math.sqrt(dx * dy) / grade);
  }
  return { contributing, slope, twi };
}

const round = (value, digits) => +value.toFixed(digits);

async function cook(input, asOf) {
  const bytes = await readFile(input);
  const checksum = createHash('sha256').update(bytes).digest('hex');
  if (checksum !== SOURCE_SHA) throw new Error('Copernicus tile checksum differs from the reviewed source.');
  const tiff = await fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const image = await tiff.getImage();
  const keys = image.getGeoKeys();
  if (keys.GeographicTypeGeoKey !== 4326 || keys.GTRasterTypeGeoKey !== 2) {
    throw new Error('Expected a WGS84 sample-point raster.');
  }
  const [lon0, lat0] = image.getOrigin();
  const [lonStep, down] = image.getResolution();
  const latStep = -down;
  const window = [
    Math.floor((ANALYSIS[0] - lon0) / lonStep), Math.floor((lat0 - ANALYSIS[3]) / latStep),
    Math.ceil((ANALYSIS[2] - lon0) / lonStep) + 1, Math.ceil((lat0 - ANALYSIS[1]) / latStep) + 1,
  ];
  if (window[0] < 0 || window[1] < 0 || window[2] > image.getWidth() || window[3] > image.getHeight()) {
    throw new Error('Analysis window leaves the source tile.');
  }
  const width = window[2] - window[0], height = window[3] - window[1];
  const [samples] = await image.readRasters({ window });
  const missing = image.getGDALNoData();
  const elevation = Float64Array.from(samples, z => z === missing ? NaN : z);
  const latitude = (DISPLAY[1] + DISPLAY[3]) / 2;
  const dx = lonStep * 111320 * Math.cos(latitude * Math.PI / 180);
  const dy = latStep * 110790;
  const { slope, twi } = terrainWetness(elevation, width, height, dx, dy);
  const features = [];
  let omitted = 0;
  for (let i = 0; i < twi.length; i++) {
    // GeoTIFF RasterPixelIsPoint ties index (0, 0) to the sample itself.
    const lon = lon0 + (window[0] + i % width) * lonStep;
    const lat = lat0 - (window[1] + Math.floor(i / width)) * latStep;
    if (lon < DISPLAY[0] || lon > DISPLAY[2] || lat < DISPLAY[1] || lat > DISPLAY[3]) continue;
    if (!Number.isFinite(twi[i])) { omitted++; continue; }
    features.push({ type: 'Feature', properties: { e: round(elevation[i], 1), s: round(slope[i], 2), twi: round(twi[i], 2) },
      geometry: { type: 'Point', coordinates: [round(lon, 8), round(lat, 8)] } });
  }
  if (!features.length) throw new Error('No terrain cells passed quality checks.');
  const values = features.map(f => f.properties.twi).sort((a, b) => a - b);
  const min = values[0], max = values.at(-1);
  const output = {
    meta: { source: 'Copernicus GLO-30 surface model', sourceUrl: SOURCE_URL, checksum, tier: 'modeled', asOf,
      resolutionM: 30, stepM: [round(dx, 1), round(dy, 1)], analysisBounds: ANALYSIS, displayBounds: DISPLAY },
    summary: { cells: features.length, omitted, min, max },
    grid: { type: 'FeatureCollection', features },
  };
  const target = new URL('../public/data/terrain-wetness.json', import.meta.url);
  const temporary = new URL(target.href + '.tmp');
  await writeFile(temporary, JSON.stringify(output) + '\n');
  await rename(temporary, target);
  console.log(output.summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, asOf] = process.argv.slice(2);
  if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(asOf ?? '') || new Date(asOf).toJSON()?.slice(0, 10) !== asOf) {
    throw new Error('Usage: node pipeline/terrain-wetness.mjs <reviewed tile.tif> <processing date YYYY-MM-DD>');
  }
  await cook(input, asOf);
}
