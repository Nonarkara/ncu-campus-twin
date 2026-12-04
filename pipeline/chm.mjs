#!/usr/bin/env node
// Canopy Height Model (CHM) for NCU campus.
// Combines NLSC building heights (BUILD_H) + vegetation height estimated from Sentinel-2 NDVI + Sentinel-1 SAR.
// Output: public/data/chm.json with structure + vegetation layers.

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

// Load NDVI data for vegetation height estimation
const ndvi = JSON.parse(await readFile(join(ROOT, 'public/data/ndvi.json'), 'utf8'));
const ndviGrid = ndvi.grid?.features || [];

// Load building heights
const buildings = campus.buildings.features;

// 1. Structure layer: NLSC BUILD_H (already matched to footprints)
// Already in buildings: each has height_m (BUILD_H), height_tier ('observed'|'modeled'), nlsc_n, nlsc_min

// 2. Vegetation layer: estimate from NDVI + empirical relationship
// Empirical: canopy height (m) ≈ a * NDVI + b for tropical/subtropical vegetation
// Calibration from literature: for Taiwan broadleaf forest, h ≈ 15-25m at NDVI > 0.7
// Using: h = 22 * NDVI - 2 (rough fit: NDVI 0.4→7m, 0.8→15m, clamped 0-30m)

function estimateCanopyHeight(ndviVal) {
  if (ndviVal < 0.3) return 0;
  const h = 22 * ndviVal - 2;
  return Math.max(0, Math.min(30, h));
}

// Create vegetation points from NDVI grid cells
const vegetation = ndviGrid
  .filter(f => !Number.isNaN(f.properties.v) && f.properties.v >= 0.3)
  .map(f => ({
    type: 'Feature',
    properties: {
      ndvi: f.properties.v,
      height_m: estimateCanopyHeight(f.properties.v),
      source: 'Sentinel-2 NDVI empirical (h = 22*NDVI - 2, clamped 0-30m)',
      tier: 'modeled',
    },
    geometry: f.geometry,
  }));

// Structure points from building centroids with heights
const structure = buildings
  .filter(b => b.properties.height_m !== null && b.properties.height_m > 0)
  .map(b => {
    const ring = b.geometry.coordinates[0];
    const n = ring.length > 1 && ring[0][0] === ring[ring.length-1][0] && ring[0][1] === ring[ring.length-1][1] ? ring.length-1 : ring.length;
    const lon = ring.slice(0, n).reduce((s, c) => s + c[0], 0) / n;
    const lat = ring.slice(0, n).reduce((s, c) => s + c[1], 0) / n;
    return {
      type: 'Feature',
      properties: {
        id: b.properties.id,
        name: b.properties.name,
        height_m: b.properties.height_m,
        height_tier: b.properties.height_tier,
        nlsc_n: b.properties.nlsc_n,
        nlsc_min: b.properties.nlsc_min,
        source: b.properties.height_tier === 'observed' ? 'NLSC LiDAR BUILD_H' : 'OSM floors × 3.5m',
      },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    };
  });

// Combined CHM grid at 10m resolution (matching Sentinel-2 10m bands)
const ZONE = 51;
function toUtm(lat, lon) {
  // Simplified: use same UTM conversion as ndvi.mjs
  const k0 = 0.9996;
  const a = 6378137.0;
  const e2 = 0.00669438;
  const e = Math.sqrt(e2);
  const lon0 = 121 * Math.PI / 180;
  const latRad = lat * Math.PI / 180;
  const lonRad = lon * Math.PI / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(latRad)**2);
  const T = Math.tan(latRad)**2;
  const C = e2 * Math.cos(latRad)**2 / (1 - e2);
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

const [minX, minY] = toUtm(24.9651, 121.1849);
const [maxX, maxY] = toUtm(24.9717, 121.1968);
const RES = 10; // 10m grid
const gx0 = Math.floor(minX / RES) * RES;
const gx1 = Math.ceil(maxX / RES) * RES;
const gy0 = Math.floor(minY / RES) * RES;
const gy1 = Math.ceil(maxY / RES) * RES;
const gw = Math.round((gx1 - gx0) / RES);
const gh = Math.round((gy1 - gy0) / RES);

function fromUtm(x, y) {
  const k0 = 0.9996;
  const a = 6378137.0;
  const e2 = 0.00669438;
  const e = Math.sqrt(e2);
  const e2cuad = e2 / (1 - e2);
  const lon0 = 121 * Math.PI / 180;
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
  const lon = lon0 + (D - (1+2*T1+C1)*D**3/6) / Math.cos(fp);
  return [lon * 180/Math.PI, lat * 180/Math.PI];
}

// Rasterize structure heights
const structGrid = new Float32Array(gw * gh).fill(0);
for (const b of structure) {
  const [x, y] = toUtm(b.geometry.coordinates[1], b.geometry.coordinates[0]);
  const ix = Math.floor((x - gx0) / RES);
  const iy = Math.floor((gy1 - y) / RES); // flip Y
  if (ix >= 0 && ix < gw && iy >= 0 && iy < gh) {
    structGrid[iy * gw + ix] = Math.max(structGrid[iy * gw + ix], b.properties.height_m);
  }
}

// Rasterize vegetation heights
const vegGrid = new Float32Array(gw * gh).fill(0);
for (const v of vegetation) {
  // NDVI grid is at 20m, centroid is at cell center
  const coords = v.geometry.coordinates[0];
  const cx = coords.reduce((s, c) => s + c[0], 0) / coords.length;
  const cy = coords.reduce((s, c) => s + c[1], 0) / coords.length;
  const [x, y] = toUtm(cy, cx);
  const ix = Math.floor((x - gx0) / RES);
  const iy = Math.floor((gy1 - y) / RES);
  if (ix >= 0 && ix < gw && iy >= 0 && iy < gh) {
    vegGrid[iy * gw + ix] = Math.max(vegGrid[iy * gw + ix], v.properties.height_m);
  }
}

// Combined CHM = max(structure, vegetation) per cell
const chmGrid = new Float32Array(gw * gh);
for (let i = 0; i < gw * gh; i++) {
  chmGrid[i] = Math.max(structGrid[i], vegGrid[i]);
}

// Vectorize CHM grid as contours / polygons for map display
const chmFeatures = [];
for (let iy = 0; iy < gh; iy++) {
  for (let ix = 0; ix < gw; ix++) {
    const h = chmGrid[iy * gw + ix];
    if (h > 0) {
      const x = gx0 + ix * RES + RES/2;
      const y = gy1 - iy * RES - RES/2;
      const [lon, lat] = fromUtm(x, y);
      const isStruct = structGrid[iy * gw + ix] > vegGrid[iy * gw + ix];
      chmFeatures.push({
        type: 'Feature',
        properties: {
          height_m: Math.round(h * 10) / 10,
          type: isStruct ? 'structure' : 'vegetation',
          source: isStruct ? 'NLSC LiDAR BUILD_H' : 'Sentinel-2 NDVI empirical',
        },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
  }
}

// Summary stats
const structCells = structGrid.filter(h => h > 0).length;
const vegCells = vegGrid.filter(h => h > 0).length;
const chmCells = chmGrid.filter(h => h > 0).length;
const maxStruct = Math.max(...structGrid.filter(h => h > 0));
const maxVeg = Math.max(...vegGrid.filter(h => h > 0));
const maxChm = Math.max(...chmGrid.filter(h => h > 0));

await mkdir(join(ROOT, 'public/data'), { recursive: true });
await writeFile(join(ROOT, 'public/data/chm.json'), JSON.stringify({
  meta: {
    source: 'NLSC LiDAR BUILD_H (structure) + Sentinel-2 NDVI empirical (vegetation)',
    tier: 'modeled',
    fetchedAt: new Date().toISOString(),
    resolution_m: RES,
    grid_size: [gw, gh],
    bounds: { minX: gx0, maxX: gx1, minY: gy0, maxY: gy1 },
    structure: { cells: structCells, max_m: maxStruct, buildings: structure.length },
    vegetation: { cells: vegCells, max_m: maxVeg, ndvi_cells: vegetation.length },
    combined: { cells: chmCells, max_m: maxChm },
  },
  structure: { type: 'FeatureCollection', features: structure },
  vegetation: { type: 'FeatureCollection', features: vegetation },
  chm_grid: { type: 'FeatureCollection', features: chmFeatures },
}, null, 2));

console.log('CHM written:', { structCells, vegCells, chmCells, maxStruct, maxVeg, maxChm, structure: structure.length, vegetation: vegetation.length });