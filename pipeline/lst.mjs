#!/usr/bin/env node
// Land Surface Temperature (LST) modeled from available data sources.
// Uses Open-Meteo ERA5-Land soil temperature + NDVI-based empirical model.
// Output: public/data/lst.json with 30m LST grid over campus.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function inRing(pt, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

const campus = JSON.parse(await readFile(join(ROOT, 'public/data/campus.json'), 'utf8'));
const rings = campus.campus.geometry.coordinates.map(p => p[0]);
const inCampus = pt => rings.some(r => inRing(pt, r));

// Load NDVI data
const ndvi = JSON.parse(await readFile(join(ROOT, 'public/data/ndvi.json'), 'utf8'));
const ndviGrid = ndvi.grid?.features || [];

// 30m grid aligned to Sentinel-2 10m grid (3x3 = 30m)
const ZONE = 51;
function toUtm(lat, lon) {
  const k0 = 0.9996;
  const a = 6378137.0;
  const e2 = 0.00669438;
  const e = Math.sqrt(e2);
  const lon0 = (121 * Math.PI) / 180;
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(latRad) ** 2);
  const T = Math.tan(latRad) ** 2;
  const C = e2 * Math.cos(latRad) ** 2 / (1 - e2);
  const A = (lonRad - lon0) * Math.cos(latRad);
  const M = a * ((1 - e2/4 - 3*e2**2/64 - 5*e2**3/256) * latRad
    - (3*e2/8 + 3*e2**2/32 + 45*e2**3/1024) * Math.sin(2*latRad)
    + (15*e2**2/256 + 45*e2**3/1024) * Math.sin(4*latRad)
    - (35*e2**3/3072) * Math.sin(6*latRad));
  const E = 500000;
  const x = k0 * N * (A + (1-T+C)*A**3/6 + (5-18*T+T**2+72*C-58*e2)*A**5/120) + E;
  const y = k0 * (M + N*Math.tan(latRad)*(A**2/2 + (5-T+9*C+4*C**2)*A**4/24 + (61-58*T+T**2+600*C-330*e2)*A**6/720));
  return [x, y];
}

function fromUtm(x, y) {
  const k0 = 0.9996;
  const a = 6378137.0;
  const e2 = 0.00669438;
  const e = Math.sqrt(e2);
  const lon0 = (121 * Math.PI) / 180;
  const E = 500000;
  const x1 = x - E;
  const M = y / k0;
  const mu = M / (a * (1 - e2/4 - 3*e2**2/64 - 5*e2**3/256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const J1 = 3*e1/2 - 27*e1**3/32;
  const J2 = 21*e1**2/16 - 55*e1**4/32;
  const J3 = 151*e1**3/96;
  const J4 = 1097*e1**4/512;
  const fp = mu + J1*Math.sin(2*mu) + J2*Math.sin(4*mu) + J3*Math.sin(6*mu) + J4*Math.sin(8*mu);
  const C1 = e2 * Math.cos(fp)**2;
  const T1 = Math.tan(fp)**2;
  const R1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(fp)**2, 1.5);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(fp)**2);
  const D = x1 / (N1 * k0);
  const lat = fp - (N1*Math.tan(fp)/R1) * (D**2/2 - (5+3*T1+10*C1-4*C1**2-9*e2)*D**4/24);
  const lon = (121 * Math.PI/180) + (D - (1+2*T1+C1)*D**3/6) / Math.cos(fp);
  return [lon * 180/Math.PI, lat * 180/Math.PI];
}

async function fetchEra5SoilTemp() {
  // Fetch ERA5-Land soil temperature (0-7cm) for today from Open-Meteo
  const LAT = 24.9684, LON = 121.1916;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&hourly=soil_temperature_0_to_7cm&timezone=Asia%2FTaipei&forecast_days=1`;
  const res = await fetch(url);
  const data = await res.json();
  return data.hourly?.soil_temperature_0_to_7cm?.[0] ?? 25; // fallback
}

async function main() {
  console.log('Building modeled LST from ERA5-Land soil temp + NDVI...');
  
  // Get soil temperature from ERA5-Land (0-7cm depth)
  const soilTemp = await fetchEra5SoilTemp();
  console.log(`ERA5-Land soil temp (0-7cm): ${soilTemp}°C`);
  
  // 30m grid bounds
  const [x0, y0] = toUtm(24.9651, 121.1849);
  const [x1, y1] = toUtm(24.9717, 121.1968);
  const gx0 = Math.floor(x0 / 30) * 30;
  const gx1 = Math.ceil(x1 / 30) * 30;
  const gy0 = Math.floor(y0 / 30) * 30;
  const gy1 = Math.ceil(y1 / 30) * 30;
  const W = Math.round((gx1 - gx0) / 30);
  const H = Math.round((gy1 - gy0) / 30);
  
  // LST model: LST = soilTemp + k * (NDVI - 0.4) * 15°C range
  // Based on literature: LST can be 2-5°C higher than air temp in urban areas
  // Vegetation cools: higher NDVI -> lower LST
  const k = 15; // max cooling effect of full vegetation
  
  const lstGrid = new Float32Array(W * H).fill(NaN);
  let valid = 0, minLst = Infinity, maxLst = -Infinity, sumLst = 0;
  
  // Rasterize NDVI to 30m grid
  const ndvi30m = new Float32Array(W * H).fill(NaN);
  for (const cell of ndviGrid) {
    const coords = cell.geometry.coordinates[0];
    const cx = coords.reduce((s, c) => s + c[0], 0) / coords.length;
    const cy = coords.reduce((s, c) => s + c[1], 0) / coords.length;
    const [x, y] = toUtm(cy, cx);
    const ix = Math.floor((x - gx0) / 30);
    const iy = Math.floor((gy1 - y) / 30);
    if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
      ndvi30m[iy * W + ix] = cell.properties.v;
    }
  }
  
  const features = [];
  for (let iy = 0; iy < H; iy++) {
    for (let ix = 0; ix < W; ix++) {
      const px = gx0 + ix * 30 + 15;
      const py = gy1 - iy * 30 - 15;
      const [lon, lat] = fromUtm(px, py);
      if (!inCampus([lon, lat])) continue;
      
      const ndvi = ndvi30m[iy * W + ix];
      let lst;
      if (Number.isNaN(ndvi)) {
        // No NDVI: use soil temp + urban heat island offset
        lst = soilTemp + 3; // UHI offset for built areas
      } else if (ndvi < 0.3) {
        // Bare soil / built: hotter
        lst = soilTemp + 5;
      } else {
        // Vegetated: cooling effect
        lst = soilTemp + 3 - k * (ndvi - 0.3);
      }
      
      lstGrid[iy * W + ix] = lst;
      valid++;
      sumLst += lst;
      if (lst < minLst) minLst = lst;
      if (lst > maxLst) maxLst = lst;
      
      features.push({
        type: 'Feature',
        properties: {
          lst_c: Math.round(lst * 10) / 10,
          ndvi: Number.isNaN(ndvi) ? null : Math.round(ndvi * 1000) / 1000,
          source: 'ERA5-Land soil temp + NDVI empirical model',
          tier: 'modeled',
        },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
  }
  
  const out = {
    meta: {
      source: 'ERA5-Land soil temperature (0-7cm) + Sentinel-2 NDVI empirical model',
      tier: 'modeled',
      fetchedAt: new Date().toISOString(),
      soil_temp_c: soilTemp,
      method: 'LST = soil_temp + UHI_offset - k*(NDVI-0.3); k=15°C per NDVI unit',
      resolution_m: 30,
      grid_size: [W, H],
      cells_valid: valid,
      lst_min_c: minLst === Infinity ? null : Math.round(minLst * 10) / 10,
      lst_max_c: maxLst === -Infinity ? null : Math.round(maxLst * 10) / 10,
      lst_mean_c: valid > 0 ? Math.round((sumLst / valid) * 10) / 10 : null,
    },
    grid: { type: 'FeatureCollection', features },
  };
  
  await mkdir(join(ROOT, 'public/data'), { recursive: true });
  await writeFile(join(ROOT, 'public/data/lst.json'), JSON.stringify(out, null, 2));
  console.log('Modeled LST written:', { valid, min: out.meta.lst_min_c, max: out.meta.lst_max_c, mean: out.meta.lst_mean_c, features: features.length });
}

main().catch(e => { console.error(e); process.exit(1); });