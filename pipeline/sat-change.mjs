#!/usr/bin/env node
// Satellite Change Watch — Monthly Sentinel-2 composites over NCU campus.
// Computes NDVI (vegetation), NDBI (built-up), NDWI (water), BSI (bare soil) indices per month.
// Tracks month-over-month changes. Output: public/data/sat-change.json
// Data source: Sentinel-2 L2A COGs on AWS (tile 51RUH).

import { fromUrl } from 'geotiff';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { toUtm, fromUtm } from './utm.mjs';

const ROOT = new URL('..', import.meta.url).pathname.slice(0, -1);
const ZONE = 51;
const BASE = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/51/R/UH';

// Campus bounds in UTM (from ndvi.mjs)
const [x0, y0] = toUtm(121.1840, 24.9645, ZONE);
const [x1, y1] = toUtm(121.1977, 24.9723, ZONE);
const gx0 = Math.floor(x0 / 20) * 20, gx1 = Math.ceil(x1 / 20) * 20;
const gy0 = Math.floor(y0 / 20) * 20, gy1 = Math.ceil(y1 / 20) * 20;
const W = Math.round((gx1 - gx0) / 20);
const H = Math.round((gy1 - gy0) / 20);

// Campus polygon for filtering
const campusJson = JSON.parse(await readFile(ROOT + '/public/data/campus.json', 'utf8'));
const rings = campusJson.campus.geometry.coordinates;
function inRing(pt, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inCampus = pt => rings.some(([outer, ...holes]) => inRing(pt, outer) && !holes.some(hole => inRing(pt, hole)));

const VALID_SCL = new Set([4, 5, 6]); // vegetation, other land, water

// Sentinel-2 band asset keys in STAC items (Earth Search catalog)
const BANDS = {
  red: { key: 'red', res: 10 },
  green: { key: 'green', res: 10 },
  blue: { key: 'blue', res: 10 },
  nir: { key: 'nir', res: 10 },
  swir1: { key: 'swir16', res: 20 },
  swir2: { key: 'swir22', res: 20 },
  scl: { key: 'scl', res: 20 },
};

function sceneUrl(id) {
  return `${BASE}/${id.slice(10, 14)}/${Number(id.slice(14, 16))}/${id}`;
}

async function fetchSceneList() {
  // Query STAC API for available scenes in tile 51RUH
  // Using Earth Search STAC catalog
  const url = 'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items';
  const params = new URLSearchParams({
    bbox: '121.18,24.96,121.20,24.97',
    datetime: '2024-01-01T00:00:00Z/2026-12-31T23:59:59Z',
    limit: '500',
  });
  const res = await fetch(`${url}?${params}`, { headers: { Accept: 'application/geo+json' } });
  if (!res.ok) throw new Error(`STAC query failed: ${res.status}`);
  const data = await res.json();
  return data.features || [];
}

async function findBestScenePerMonth(items) {
  // Group by year-month, pick scene with lowest cloud cover
  const byMonth = new Map();
  for (const item of items) {
    const props = item.properties;
    const date = props.datetime?.slice(0, 7); // YYYY-MM
    const cloud = props['eo:cloud_cover'] ?? 100;
    if (!date) continue;
    if (!byMonth.has(date) || cloud < byMonth.get(date).cloud) {
      // Verify it's tile 51RUH
      const mgrs = props['s2:mgrs_tile'] || item.id?.slice(4, 9);
      if (mgrs === '51RUH') {
        byMonth.set(date, { id: item.id, date: props.datetime?.slice(0, 10), cloud, item });
      }
    }
  }
  // Return sorted by date
  return Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([m, v]) => ({ month: m, ...v }));
}

async function band(url, res, signal) {
  const img = await (await fromUrl(url, {}, signal)).getImage();
  const [ox, oy] = img.getOrigin();
  const [rx, ry] = img.getResolution();
  const win = [(gx0 - ox) / res, (oy - gy1) / res, (gx1 - ox) / res, (oy - gy0) / res];
  if (img.getGeoKeys().ProjectedCSTypeGeoKey !== 32651 || rx !== res || ry !== -res || !win.every(Number.isInteger) || win[0] < 0 || win[1] < 0
      || win[2] > img.getWidth() || win[3] > img.getHeight()) {
    throw new Error(`Misaligned Sentinel-2 grid: ${url}`);
  }
  const [data] = await img.readRasters({ window: win, signal });
  return { data, w: win[2] - win[0] };
}

async function processScene(sceneInfo) {
  const url = sceneUrl(sceneInfo.id);
  const signal = AbortSignal.timeout(120000);
  
  // Fetch STAC item to get asset URLs
  const response = await fetch(`${url}/${sceneInfo.id}.json`, { signal });
  if (!response.ok) throw new Error(`STAC HTTP ${response.status}: ${sceneInfo.id}`);
  const item = await response.json();
  const assets = item.assets ?? {};
  
  // Verify required assets exist
  const required = ['red', 'nir', 'swir1', 'swir2', 'green', 'blue', 'scl'];
  for (const b of required) {
    if (!assets[BANDS[b].key]) {
      throw new Error(`Missing asset ${b} (key: ${BANDS[b].key}): ${sceneInfo.id}`);
    }
  }
  
  // Load bands: 10m for red, nir, green, blue; 20m for swir1, swir2, scl
  const [red10, nir10, green10, blue10, swir1, swir2, scl] = await Promise.all([
    band(assets[BANDS.red.key].href, 10, signal),
    band(assets[BANDS.nir.key].href, 10, signal),
    band(assets[BANDS.green.key].href, 10, signal),
    band(assets[BANDS.blue.key].href, 10, signal),
    band(assets[BANDS.swir1.key].href, 20, signal),
    band(assets[BANDS.swir2.key].href, 20, signal),
    band(assets[BANDS.scl.key].href, 20, signal),
  ]);
  
  if (scl.data.length !== W * H) throw new Error(`SCL dim mismatch: ${sceneInfo.id}`);
  if (red10.w !== 2 * W || nir10.w !== 2 * W || green10.w !== 2 * W) throw new Error(`10m dim mismatch: ${sceneInfo.id}`);
  if (swir1.w !== W || swir2.w !== W) throw new Error(`20m SWIR dim mismatch: ${sceneInfo.id}`);
  
  // Compute indices at 20m grid (matching SCL resolution)
  // Red/NIR/Green at 10m -> average 2x2 to 20m
  const ndvi = new Float32Array(W * H).fill(NaN);
  const ndbi = new Float32Array(W * H).fill(NaN);
  const ndwi = new Float32Array(W * H).fill(NaN);
  const bsi = new Float32Array(W * H).fill(NaN);
  const validMask = new Uint8Array(W * H).fill(0);
  
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const sclVal = scl.data[j * W + i];
    if (!VALID_SCL.has(sclVal)) continue; // masked (cloud/shadow/unclassified)
    validMask[j * W + i] = 1;
    
    // Average 2x2 10m pixels to 20m
    let rSum = 0, nSum = 0, gSum = 0, valid = true;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const k = (2 * j + dj) * red10.w + 2 * i + di;
      if (red10.data[k] === 0 || nir10.data[k] === 0 || green10.data[k] === 0) { valid = false; break; }
      rSum += red10.data[k]; nSum += nir10.data[k]; gSum += green10.data[k];
    }
    if (!valid) continue;
    
    const r = rSum / 4, nAvg = nSum / 4, g = gSum / 4;
    const s1 = swir1.data[j * W + i];
    const s2 = swir2.data[j * W + i];
    
    if (s1 === 0 || s2 === 0) continue; // no data
    
    // NDVI = (NIR - Red) / (NIR + Red)
    ndvi[j * W + i] = (nAvg - r) / (nAvg + r);
    
    // NDBI = (SWIR1 - NIR) / (SWIR1 + NIR) — built-up index
    ndbi[j * W + i] = (s1 - nAvg) / (s1 + nAvg);
    
    // NDWI = (Green - NIR) / (Green + NIR) — water index (McFeeters)
    ndwi[j * W + i] = (g - nAvg) / (g + nAvg);
    
    // BSI = (SWIR1 + Red) - (NIR + Blue) / (SWIR1 + Red) + (NIR + Blue) — bare soil
    // Blue at 10m -> average to 20m
    let bSum = 0, bValid = true;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const k = (2 * j + dj) * blue10.w + 2 * i + di;
      if (blue10.data[k] === 0) { bValid = false; break; }
      bSum += blue10.data[k];
    }
    if (!bValid) { bsi[j * W + i] = NaN; continue; }
    const b = bSum / 4;
    const n10 = nir10.data[(2 * j) * red10.w + 2 * i]; // use top-left 10m pixel as proxy
    const r10 = red10.data[(2 * j) * red10.w + 2 * i];
    bsi[j * W + i] = ((s1 + r10) - (n10 + b)) / ((s1 + r10) + (n10 + b));
  }
  
  return { ndvi, ndbi, ndwi, bsi, validMask, date: sceneInfo.date, month: sceneInfo.month, cloud: sceneInfo.cloud };
}

function r3(v) { return Math.round(v * 1000) / 1000; }

async function main() {
  console.log('Fetching monthly Sentinel-2 scenes from STAC...');
  const items = await fetchSceneList();
  console.log(`Found ${items.length} STAC items`);
  
  const monthly = await findBestScenePerMonth(items);
  console.log(`Best scene per month: ${monthly.length} months`);
  for (const m of monthly) console.log(`  ${m.month}: ${m.id} (cloud ${m.cloud}%)`);
  
  // Limit to last 12 months for manageable output
  const recent = monthly.slice(-12);
  console.log(`Processing ${recent.length} recent months...`);
  
  const results = [];
  for (const m of recent) {
    try {
      const r = await processScene(m);
      results.push(r);
      console.log(`  ✓ ${m.month}: ${r.date}, cloud ${m.cloud}%`);
    } catch (e) {
      console.error(`  ✗ ${m.month}: ${e.message}`);
    }
  }
  
  if (results.length < 2) throw new Error('Need at least 2 months for change detection');
  
  // Compute campus-level statistics per month
  const monthlyStats = [];
  for (const r of results) {
    let n = 0, ndviSum = 0, ndbiSum = 0, ndwiSum = 0, bsiSum = 0;
    let ndviMin = Infinity, ndviMax = -Infinity;
    let ndbiMin = Infinity, ndbiMax = -Infinity;
    let ndwiMin = Infinity, ndwiMax = -Infinity;
    let bsiMin = Infinity, bsiMax = -Infinity;
    let validCount = 0;
    
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!r.validMask[j * W + i]) continue;
      const cx = gx0 + i * 20 + 10, cy = gy1 - j * 20 - 10;
      const [lon, lat] = fromUtm(cx, cy, ZONE);
      if (!inCampus([lon, lat])) continue;
      
      validCount++;
      
      if (Number.isFinite(r.ndvi[j * W + i])) {
        const v = r.ndvi[j * W + i];
        ndviSum += v; n++;
        if (v < ndviMin) ndviMin = v;
        if (v > ndviMax) ndviMax = v;
      }
      if (Number.isFinite(r.ndbi[j * W + i])) {
        const v = r.ndbi[j * W + i];
        ndbiSum += v;
        if (v < ndbiMin) ndbiMin = v;
        if (v > ndbiMax) ndbiMax = v;
      }
      if (Number.isFinite(r.ndwi[j * W + i])) {
        const v = r.ndwi[j * W + i];
        ndwiSum += v;
        if (v < ndwiMin) ndwiMin = v;
        if (v > ndwiMax) ndwiMax = v;
      }
      if (Number.isFinite(r.bsi[j * W + i])) {
        const v = r.bsi[j * W + i];
        bsiSum += v;
        if (v < bsiMin) bsiMin = v;
        if (v > bsiMax) bsiMax = v;
      }
    }
    
    monthlyStats.push({
      month: r.month,
      date: r.date,
      cloud_pct: r.cloud,
      valid_cells: validCount,
      ndvi: validCount > 0 ? { mean: r3(ndviSum / validCount), min: r3(ndviMin), max: r3(ndviMax) } : null,
      ndbi: validCount > 0 ? { mean: r3(ndbiSum / validCount), min: r3(ndbiMin), max: r3(ndbiMax) } : null,
      ndwi: validCount > 0 ? { mean: r3(ndwiSum / validCount), min: r3(ndwiMin), max: r3(ndwiMax) } : null,
      bsi: validCount > 0 ? { mean: r3(bsiSum / validCount), min: r3(bsiMin), max: r3(bsiMax) } : null,
    });
  }
  
  // Month-over-month changes
  const changes = [];
  for (let i = 1; i < monthlyStats.length; i++) {
    const prev = monthlyStats[i - 1];
    const curr = monthlyStats[i];
    if (!prev.ndvi || !curr.ndvi) continue;
    changes.push({
      from_month: prev.month,
      to_month: curr.month,
      ndvi_delta: r3(curr.ndvi.mean - prev.ndvi.mean),
      ndbi_delta: r3(curr.ndbi.mean - prev.ndbi.mean),
      ndwi_delta: r3(curr.ndwi.mean - prev.ndwi.mean),
      bsi_delta: r3(curr.bsi.mean - prev.bsi.mean),
      interpretation: {
        vegetation: curr.ndvi.mean > prev.ndvi.mean + 0.05 ? 'greening' : curr.ndvi.mean < prev.ndvi.mean - 0.05 ? 'browning' : 'stable',
        builtup: curr.ndbi.mean > prev.ndbi.mean + 0.03 ? 'expanding' : curr.ndbi.mean < prev.ndbi.mean - 0.03 ? 'receding' : 'stable',
        water: curr.ndwi.mean > prev.ndwi.mean + 0.05 ? 'increasing' : curr.ndwi.mean < prev.ndwi.mean - 0.05 ? 'decreasing' : 'stable',
        bare_soil: curr.bsi.mean > prev.bsi.mean + 0.05 ? 'exposing' : curr.bsi.mean < prev.bsi.mean - 0.05 ? 'covering' : 'stable',
      }
    });
  }
  
  // Output
  const out = {
    meta: {
      source: 'Sentinel-2 L2A COGs (AWS) tile 51RUH',
      tier: 'observed',
      fetchedAt: new Date().toISOString(),
      method: 'Monthly best-scene (lowest cloud) → 20m indices (NDVI, NDBI, NDWI, BSI) → campus mean + month-over-month deltas',
      indices: {
        ndvi: '(NIR-Red)/(NIR+Red) vegetation health',
        ndbi: '(SWIR1-NIR)/(SWIR1+NIR) built-up density',
        ndwi: '(Green-NIR)/(Green+NIR) surface water (McFeeters)',
        bsi: '((SWIR1+Red)-(NIR+Blue))/((SWIR1+Red)+(NIR+Blue)) bare soil',
      },
      resolution_m: 20,
      campus_grid: [W, H],
      months_analyzed: results.length,
      caveat: 'Cloud masking uses SCL classes 4-6 only. Single best scene per month; gaps possible. Interpretation thresholds are heuristic. Verify on ground before attributing cause.',
    },
    monthly: monthlyStats,
    changes,
  };
  
  await mkdir(ROOT + '/public/data', { recursive: true });
  await writeFile(ROOT + '/public/data/sat-change.json', JSON.stringify(out, null, 2));
  console.log('Satellite change watch written to public/data/sat-change.json');
  console.log(`Months: ${monthlyStats.length}, Changes: ${changes.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });