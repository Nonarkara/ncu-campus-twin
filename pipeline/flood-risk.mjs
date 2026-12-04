#!/usr/bin/env node
// Flood Risk Proxy — Topographic wetness + precipitation accumulation over NCU campus.
// DEM: Copernicus GLO-30 (30m) from AWS S3. Precip: Open-Meteo historical + forecast.
// Output: public/data/flood-risk.json with 30m risk grid + campus summary.
// Honest envelope: tier "modeled" — proxy only, not a hydraulic model.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { gunzip } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ZONE = 51;

// Campus bounds (from ndvi.mjs, expanded slightly for catchment)
const CAMPUS_BBOX = { minLon: 121.1840, minLat: 24.9645, maxLon: 121.1977, maxLat: 24.9723 };
// Expanded catchment area for upstream contribution
const CATCHMENT_BBOX = { minLon: 121.1800, minLat: 24.9600, maxLon: 121.2050, maxLat: 24.9780 };

// Copernicus DEM GLO-30 AWS S3 (public, no auth needed)
// Tiles are named like Copernicus_DSM_COG_10_N24_00_E121_00_DEM.tif
// But easier: use the STAC catalog or direct S3 path
// S3 structure: s3://copernicus-dem-30m/Copernicus_DSM_COG_10_N24_00_E121_00_DEM.tif
// We'll use the COG directly via HTTP from AWS

function toUtm(lon, lat, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const r = Math.PI / 180;
  const l0 = ((zone - 1) * 6 - 180 + 3) * r, p = lat * r, l = lon * r;
  const N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const T = Math.tan(p) ** 2, C = ep2 * Math.cos(p) ** 2, A = Math.cos(p) * (l - l0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  const y = k0 * (M + N * Math.tan(p) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24
    + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
  return [x, y];
}

function fromUtm(x, y, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const r = Math.PI / 180;
  const l0 = ((zone - 1) * 6 - 180 + 3) * r;
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const T1 = Math.tan(p1) ** 2, C1 = ep2 * Math.cos(p1) ** 2;
  const R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const D = (x - 500000) / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720);
  const lon = l0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
    + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / Math.cos(p1);
  return [lon / r, lat / r];
}

// Fetch Copernicus DEM COG for the tile covering our area
// Tile N24E121 covers 24-25N, 121-122E (our campus is at 24.97N, 121.19E)
async function fetchDemCog() {
  // COG URL pattern for Copernicus GLO-30 on AWS
  // Tiles are in subdirectories: Copernicus_DSM_COG_10_N{lat}_00_E{lon}_00_DEM/
  // Our area: ~24.97N, 121.19E -> tile N24E121
  const url = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N24_00_E121_00_DEM/Copernicus_DSM_COG_10_N24_00_E121_00_DEM.tif';
  console.log('Fetching DEM COG from:', url);
  
  // Use geotiff.js to read window from COG
  const { fromUrl } = await import('geotiff');
  const img = await (await fromUrl(url)).getImage();
  
  // DEM is in geographic coordinates (WGS84), not UTM!
  // Origin: [121, 25] = 121°E, 25°N (degrees)
  // Resolution: ~0.0002778° ≈ 30m at equator
  const [ox, oy] = img.getOrigin(); // [minLon, maxLat]
  const [rx, ry] = img.getResolution(); // [degPerPixel, -degPerPixel]
  
  const win = [
    Math.max(0, Math.floor((CATCHMENT_BBOX.minLon - ox) / rx)),
    Math.max(0, Math.floor((oy - CATCHMENT_BBOX.maxLat) / -ry)),
    Math.min(img.getWidth(), Math.ceil((CATCHMENT_BBOX.maxLon - ox) / rx)),
    Math.min(img.getHeight(), Math.ceil((oy - CATCHMENT_BBOX.minLat) / -ry))
  ];
  
  // Expand by 1 pixel for slope calculation
  win[0] = Math.max(0, win[0] - 1);
  win[1] = Math.max(0, win[1] - 1);
  win[2] = Math.min(img.getWidth(), win[2] + 1);
  win[3] = Math.min(img.getHeight(), win[3] + 1);
  
  console.log(`DEM image: ${img.getWidth()}x${img.getHeight()}, origin=[${ox},${oy}], res=[${rx},${ry}]`);
  console.log(`Window: [${win[0]},${win[1]},${win[2]},${win[3]}] => ${win[2]-win[0]}x${win[3]-win[1]}`);
  
  const [data] = await img.readRasters({ window: win });
  const W = win[2] - win[0];
  const H = win[3] - win[1];
  
  return { data, W, H, win, ox: ox + win[0] * rx, oy: oy + win[1] * ry, rx, ry };
}

async function fetchPrecipitation() {
  // Open-Meteo: forecast (next 7 days) + historical via archive API
  const lat = 24.9684, lon = 121.1916;
  
  // Forecast for next 7 days
  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=precipitation&timezone=Asia%2FTaipei&forecast_days=7`;
  
  const forecastRes = await fetch(forecastUrl);
  if (!forecastRes.ok) throw new Error(`Open-Meteo forecast HTTP ${forecastRes.status}`);
  const forecastData = await forecastRes.json();
  const forecastPrecip = forecastData.hourly?.precipitation || [];
  
  // Historical: past 30 days via archive API
  const end = new Date(Date.now() - 86400000).toISOString().slice(0, 10); // yesterday
  const start = new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
  const archiveUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${start}&end_date=${end}&hourly=precipitation&timezone=Asia%2FTaipei`;
  
  let archivePrecip = [];
  try {
    const archiveRes = await fetch(archiveUrl);
    if (archiveRes.ok) {
      const archiveData = await archiveRes.json();
      archivePrecip = archiveData.hourly?.precipitation || [];
    }
  } catch (e) {
    console.warn('Archive API failed, using forecast only:', e.message);
  }
  
  return [...archivePrecip, ...forecastPrecip];
}

function computeSlopeAspect(elev, W, H, res) {
  // Horn's method (3x3 kernel)
  const slope = new Float32Array(W * H).fill(NaN);
  const aspect = new Float32Array(W * H).fill(NaN);
  const dz = 1 / (8 * res); // 1/(8*cell_size)
  
  for (let j = 1; j < H - 1; j++) {
    for (let i = 1; i < W - 1; i++) {
      const idx = j * W + i;
      const z = elev[idx];
      if (!Number.isFinite(z)) continue;
      
      // 3x3 neighbors
      const z1 = elev[(j-1)*W + (i-1)];
      const z2 = elev[(j-1)*W + i];
      const z3 = elev[(j-1)*W + (i+1)];
      const z4 = elev[j*W + (i-1)];
      const z6 = elev[j*W + (i+1)];
      const z7 = elev[(j+1)*W + (i-1)];
      const z8 = elev[(j+1)*W + i];
      const z9 = elev[(j+1)*W + (i+1)];
      
      if (!Number.isFinite(z1) || !Number.isFinite(z2) || !Number.isFinite(z3) ||
          !Number.isFinite(z4) || !Number.isFinite(z6) ||
          !Number.isFinite(z7) || !Number.isFinite(z8) || !Number.isFinite(z9)) continue;
      
      // dZ/dx = ((z3 + 2*z6 + z9) - (z1 + 2*z4 + z7)) / (8*res)
      const dzdx = ((z3 + 2*z6 + z9) - (z1 + 2*z4 + z7)) * dz;
      // dZ/dy = ((z1 + 2*z2 + z3) - (z7 + 2*z8 + z9)) / (8*res)
      const dzdy = ((z1 + 2*z2 + z3) - (z7 + 2*z8 + z9)) * dz;
      
      const s = Math.sqrt(dzdx**2 + dzdy**2);
      slope[idx] = Math.atan(s); // radians
      aspect[idx] = Math.atan2(dzdy, -dzdx); // radians, 0 = north, clockwise
    }
  }
  return { slope, aspect };
}

function computeTWI(elev, W, H, res) {
  // Topographic Wetness Index: TWI = ln(a / tan(β))
  // a = specific catchment area (approximated by D8 flow accumulation)
  // β = slope angle
  
  const { slope } = computeSlopeAspect(elev, W, H, res);
  
  // D8 flow direction
  const dirs = [
    [-1, -1], [0, -1], [1, -1],
    [-1,  0],         [1,  0],
    [-1,  1], [0,  1], [1,  1]
  ];
  
  const flowDir = new Int32Array(W * H).fill(-1);
  
  for (let j = 1; j < H - 1; j++) {
    for (let i = 1; i < W - 1; i++) {
      const idx = j * W + i;
      const z = elev[idx];
      if (!Number.isFinite(z)) continue;
      
      let maxDrop = 0, bestDir = -1;
      for (let d = 0; d < 8; d++) {
        const ni = i + dirs[d][0];
        const nj = j + dirs[d][1];
        const nidx = nj * W + ni;
        const nz = elev[nidx];
        if (!Number.isFinite(nz)) continue;
        const drop = z - nz;
        if (drop > maxDrop) {
          maxDrop = drop;
          bestDir = d;
        }
      }
      if (bestDir >= 0) flowDir[idx] = bestDir;
    }
  }
  
  // Flow accumulation (simple recursive with memoization)
  const acc = new Float32Array(W * H).fill(1); // each cell contributes 1 unit
  const visited = new Uint8Array(W * H).fill(0);
  const visiting = new Uint8Array(W * H).fill(0);
  
  function accumulate(idx) {
    if (visited[idx]) return acc[idx];
    if (visiting[idx]) return acc[idx]; // cycle protection
    visiting[idx] = 1;
    
    const d = flowDir[idx];
    if (d >= 0) {
      const i = idx % W, j = Math.floor(idx / W);
      const ni = i + dirs[d][0];
      const nj = j + dirs[d][1];
      const nidx = nj * W + ni;
      if (nidx >= 0 && nidx < W * H) {
        acc[nidx] += accumulate(idx);
      }
    }
    visiting[idx] = 0;
    visited[idx] = 1;
    return acc[idx];
  }
  
  for (let idx = 0; idx < W * H; idx++) {
    if (Number.isFinite(elev[idx])) accumulate(idx);
  }
  
  // Specific catchment area = accumulation * cell_area / cell_width
  // For TWI we use a = acc * res (approximation)
  const twi = new Float32Array(W * H).fill(NaN);
  for (let idx = 0; idx < W * H; idx++) {
    if (!Number.isFinite(elev[idx]) || !Number.isFinite(slope[idx]) || slope[idx] <= 0) continue;
    const a = acc[idx] * res; // specific catchment area (m)
    const tanB = Math.tan(slope[idx]);
    if (tanB > 0) twi[idx] = Math.log(a / tanB);
  }
  return { twi, slope, acc };
}

function r3(v) { return Math.round(v * 1000) / 1000; }

async function main() {
  console.log('Building flood risk proxy (DEM + precip)...');
  
  // 1. Fetch DEM
  const dem = await fetchDemCog();
  console.log(`DEM window: ${dem.W}x${dem.H}, res=${dem.rx}°`);
  
  // Convert resolution to meters at campus latitude (~24.97°N)
  const latMid = 24.9684;
  const deg2mLat = 111132; // meters per degree latitude
  const deg2mLon = 111132 * Math.cos(latMid * Math.PI / 180); // meters per degree longitude
  const resLat = dem.ry * deg2mLat; // ry is negative, take abs
  const resLon = dem.rx * deg2mLon;
  const res = (Math.abs(resLat) + Math.abs(resLon)) / 2; // average ~30m
  
  console.log(`Resolution: ${resLat.toFixed(1)}m (N-S), ${resLon.toFixed(1)}m (E-W), avg=${res.toFixed(1)}m`);
  
  // 2. Fetch precipitation
  const precip = await fetchPrecipitation();
  console.log(`Precipitation hours: ${precip.length}`);
  
  // 3. Compute TWI (topographic wetness index)
  const { twi, slope, acc } = computeTWI(dem.data, dem.W, dem.H, res);
  
  // 4. Precipitation accumulation (last 24h, 72h, 7d)
  let p24 = 0, p72 = 0, p168 = 0;
  for (let i = precip.length - 1; i >= 0; i--) {
    const hrsAgo = precip.length - 1 - i;
    if (hrsAgo < 24) p24 += precip[i] || 0;
    if (hrsAgo < 72) p72 += precip[i] || 0;
    if (hrsAgo < 168) p168 += precip[i] || 0;
  }
  
  console.log(`Precip: 24h=${p24.toFixed(1)}mm, 72h=${p72.toFixed(1)}mm, 7d=${p168.toFixed(1)}mm`);
  
  // 5. Flood risk score: combine TWI + recent precip
  let twiMin = Infinity, twiMax = -Infinity, twiValid = 0;
  for (const v of twi) if (Number.isFinite(v)) { if (v < twiMin) twiMin = v; if (v > twiMax) twiMax = v; twiValid++; }
  
  const precipFactor = Math.min(1, p72 / 100); // saturate at 100mm/3days
  
  const features = [];
  let campusValid = 0, campusRiskSum = 0, campusRiskMin = Infinity, campusRiskMax = -Infinity;
  
  for (let j = 0; j < dem.H; j++) {
    for (let i = 0; i < dem.W; i++) {
      const idx = j * dem.W + i;
      const t = twi[idx];
      if (!Number.isFinite(t)) continue;
      
      // Cell center in geographic coordinates
      const lon = dem.ox + (i + 0.5) * dem.rx;
      const lat = dem.oy - (j + 0.5) * -dem.ry; // ry is negative
      
      // Check if in campus
      const inCampus = lon >= CAMPUS_BBOX.minLon && lon <= CAMPUS_BBOX.maxLon &&
                       lat >= CAMPUS_BBOX.minLat && lat <= CAMPUS_BBOX.maxLat;
      
      // Normalize TWI to 0-1
      const twiNorm = (twiMax > twiMin) ? (t - twiMin) / (twiMax - twiMin) : 0.5;
      
      // Risk score
      const risk = twiNorm * (1 + precipFactor);
      
      features.push({
        type: 'Feature',
        properties: {
          elevation_m: r3(dem.data[idx]),
          slope_deg: r3(slope[idx] * 180 / Math.PI),
          twi: r3(t),
          twi_norm: r3(twiNorm),
          risk_score: r3(risk),
          in_campus: inCampus,
        },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
      
      if (inCampus) {
        campusValid++;
        campusRiskSum += risk;
        if (risk < campusRiskMin) campusRiskMin = risk;
        if (risk > campusRiskMax) campusRiskMax = risk;
      }
    }
  }
  
  // Campus summary by risk category
  let low = 0, med = 0, high = 0;
  for (const f of features) {
    if (!f.properties.in_campus) continue;
    const r = f.properties.risk_score;
    if (r < 0.33) low++;
    else if (r < 0.66) med++;
    else high++;
  }
  
  const out = {
    meta: {
      source: 'Copernicus GLO-30 DEM (30m) + Open-Meteo precipitation',
      tier: 'modeled',
      fetchedAt: new Date().toISOString(),
      method: 'Topographic Wetness Index (ln(a/tanβ)) from D8 flow accumulation on Copernicus DEM, weighted by 72h precipitation accumulation. NOT a hydraulic model — proxy for relative susceptibility only.',
      dem: { source: 'Copernicus GLO-30 (AWS)', resolution_m: 30, tile: 'N24E121' },
      precip: { source: 'Open-Meteo ERA5 + forecast', period: { p24_mm: r3(p24), p72_mm: r3(p72), p168_mm: r3(p168) } },
      resolution_m: 30,
      grid_size: [dem.W, dem.H],
      campus_cells: campusValid,
      caveat: 'Proxy only. No drainage network, soil infiltration, or hydraulic modeling. TWI indicates topographic convergence; precip weighting is heuristic. Verify with official flood maps (WRA) before any decision.',
    },
    campus_summary: {
      cells: campusValid,
      risk_mean: campusValid > 0 ? r3(campusRiskSum / campusValid) : null,
      risk_min: campusRiskMin === Infinity ? null : r3(campusRiskMin),
      risk_max: campusRiskMax === -Infinity ? null : r3(campusRiskMax),
      risk_distribution: { low, medium: med, high },
    },
    grid: { type: 'FeatureCollection', features },
  };
  
  await mkdir(join(ROOT, 'public/data'), { recursive: true });
  await writeFile(join(ROOT, 'public/data/flood-risk.json'), JSON.stringify(out, null, 2));
  console.log('Flood risk proxy written to public/data/flood-risk.json');
  console.log(`Campus: ${campusValid} cells, risk ${out.campus_summary.risk_min}–${out.campus_summary.risk_max}, mean ${out.campus_summary.risk_mean}`);
  console.log(`Distribution: low=${low}, med=${med}, high=${high}`);
}

main().catch(e => { console.error(e); process.exit(1); });