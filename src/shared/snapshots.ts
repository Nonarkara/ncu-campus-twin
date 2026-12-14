import type { SolarSeason } from '../Charts';
import type { NbsDataset } from '../NbsInspector';
import type { Eco, Ndvi } from '../TwinLens';
import type { CampusLayers } from './campus-layers';
import type { CampusData } from './campus';
import type { FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson';

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nullableText = (value: unknown) => value === null || text(value);
const pair = (value: unknown, valid: (item: unknown) => boolean) =>
  Array.isArray(value) && value.length === 2 && value.every(valid);
const source = (value: unknown): value is Record<string, unknown> => record(value) && text(value.source) && text(value.tier);
const position = (value: unknown) =>
  Array.isArray(value) && value.length >= 2 && finite(value[0]) && finite(value[1]) &&
  Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;

function features(value: unknown, valid: (feature: Record<string, unknown>) => boolean = () => true): boolean {
  return record(value) && value.type === 'FeatureCollection' && Array.isArray(value.features) &&
    value.features.every(feature => record(feature) && feature.type === 'Feature' && record(feature.geometry) && valid(feature));
}

interface SolarRoof {
  id: string; name: string | null; name_en: string | null; kwp: number; kwh_yr: number; area_m2: number;
}

export interface SolarSnapshot {
  buildings: SolarRoof[];
  total_kwp: number;
  total_kwp_low: number;
  planned_source: string;
  meta: {
    source: string; tier: 'modeled';
    assumptions: { usableRoofLow: number; usableRoof: number; kwpPerM2: number; pr: number; ghi_kwh_m2_yr: number; note: string };
  };
}

export function isCampusSnapshot(data: unknown): data is CampusData {
  if (!record(data) || !source(data.meta) || !text(data.meta.fetchedAt) || !record(data.campus) || data.campus.type !== 'Feature' ||
    !record(data.campus.geometry) || !features(data.context)) return false;
  const heights = data.meta.heights;
  if (heights !== undefined && (!source(heights) || !text(heights.fetchedAt))) return false;
  return features(data.buildings, b => {
    const p = b.properties;
    const g = b.geometry;
    return record(p) && text(p.id) && nullableText(p.name) && nullableText(p.name_en) &&
      (p.height_mdate === undefined || nullableText(p.height_mdate)) &&
      (p.height_m === null || finite(p.height_m)) && (p.levels === null || finite(p.levels)) &&
      [p.area_m2, p.kwp, p.kwh_yr].every(finite) && record(g) && g.type === 'Polygon' &&
      Array.isArray(g.coordinates) && g.coordinates.length > 0 &&
      g.coordinates.every(ring => Array.isArray(ring) && ring.length >= 4 && ring.every(position));
  }) && features(data.stops, s => record(s.properties) && nullableText(s.properties.name) &&
    record(s.geometry) && s.geometry.type === 'Point' && position(s.geometry.coordinates));
}

export function isSolarSnapshot(data: unknown): data is SolarSnapshot {
  if (!record(data) || !record(data.meta) || data.meta.tier !== 'modeled' || !source(data.meta)) return false;
  const a = data.meta.assumptions;
  return record(a) && [a.usableRoofLow, a.usableRoof, a.kwpPerM2, a.pr, a.ghi_kwh_m2_yr].every(finite) &&
    text(a.note) && finite(data.total_kwp) && finite(data.total_kwp_low) && text(data.planned_source) &&
    Array.isArray(data.buildings) && data.buildings.every(roof => record(roof) && text(roof.id) &&
      nullableText(roof.name) && nullableText(roof.name_en) && [roof.kwp, roof.kwh_yr, roof.area_m2].every(finite));
}

export function isSolarSeason(data: unknown): data is SolarSeason {
  return record(data) && record(data.meta) && source(data.meta) && text(data.meta.asOf) && text(data.meta.sourceUrl) &&
    finite(data.meta.latitude) && finite(data.meta.longitude) && Array.isArray(data.months) &&
    data.months.length === 12 && data.months.every((m, index) => record(m) && m.month === index + 1 &&
      finite(m.days) && Number.isInteger(m.days) && m.days >= 28 && m.days <= 31 && finite(m.kwhM2) && m.kwhM2 >= 0);
}

export function isEcoSnapshot(data: unknown): data is Eco {
  if (!record(data) || !source(data.meta) || !text(data.meta.fetchedAt) || !record(data.bio)) return false;
  const b = data.bio;
  return features(data.water) && features(data.parking, f => record(f.properties) && text(f.properties.k) &&
    (f.properties.capacity === null || finite(f.properties.capacity))) && features(b.pins) &&
    Array.isArray(data.onCampusWater) && data.onCampusWater.every(w => record(w) && text(w.name) && text(w.k)) &&
    [b.records, b.species, b.pinned].every(finite) && pair(b.years, finite) && record(b.byClass) &&
    Object.values(b.byClass).every(finite) && Array.isArray(b.top) &&
    b.top.every(t => record(t) && text(t.sci) && nullableText(t.vn) && finite(t.n));
}

const nbsCategories = ['water', 'shade', 'windbreak', 'ecology'];
export function isNbsSnapshot(data: unknown): data is NbsDataset {
  return record(data) && record(data.meta) && source(data.meta) && text(data.meta.asOf) && text(data.meta.note) &&
    Array.isArray(data.items) && data.items.every(n => record(n) && text(n.id) && text(n.takenAt) &&
      text(n.src) && n.src.startsWith('/data/nbs/') && text(n.category) && nbsCategories.includes(n.category) &&
      Array.isArray(n.functions) && n.functions.every(text) && pair(n.title, text) && pair(n.summary, text) &&
      pair(n.locationNote, text) && (n.coord === null || position(n.coord)));
}

export interface SurroundingsSnapshot {
  buildings: FeatureCollection;
  roads: FeatureCollection;
  waters: FeatureCollection;
  labels: FeatureCollection;
  zhongli?: unknown;
}

export function isSurroundingsSnapshot(data: unknown): data is SurroundingsSnapshot {
  return record(data) && [data.buildings, data.roads, data.waters, data.labels].every(collection => features(collection));
}

export interface ZhongliBoundary extends FeatureCollection<Polygon | MultiPolygon> {
  bbox: [number, number, number, number];
  meta: { source: 'OpenStreetMap'; sourceUrl: string; asOf: string; version: number };
}

const extent = (value: unknown): value is [number, number, number, number] =>
  Array.isArray(value) && value.length === 4 && value.every(finite) &&
  value[0] < value[2] && value[1] < value[3] && position(value.slice(0, 2)) && position(value.slice(2));

const inExtent = (coord: number[], box: [number, number, number, number]) =>
  coord[0] >= box[0] && coord[0] <= box[2] && coord[1] >= box[1] && coord[1] <= box[3];

const closedRing = (ring: unknown, box: [number, number, number, number]) =>
  Array.isArray(ring) && ring.length >= 4 && ring.every(pt => position(pt) && inExtent(pt, box)) &&
  ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];

export function isZhongliBoundary(data: unknown): data is ZhongliBoundary {
  if (!record(data) || !extent(data.bbox) || !record(data.meta) ||
    data.meta.source !== 'OpenStreetMap' || data.meta.sourceUrl !== 'https://www.openstreetmap.org/relation/1526714' ||
    !Number.isInteger(data.meta.version) || !text(data.meta.asOf) || !Number.isFinite(Date.parse(data.meta.asOf)) ||
    !Array.isArray(data.features) || data.features.length !== 1) return false;
  const box = data.bbox;
  return features(data, f => {
    if (!record(f.geometry) || !record(f.properties) || f.properties.osm_id !== 1526714) return false;
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates]
      : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : null;
    return Array.isArray(polygons) && polygons.length > 0 && polygons.every(poly =>
      Array.isArray(poly) && poly.length > 0 && poly.every(ring => closedRing(ring, box)));
  });
}

export interface TerrainWetnessSnapshot {
  meta: {
    source: string;
    sourceUrl: string;
    checksum: string;
    tier: 'modeled';
    asOf: string;
    resolutionM: 30;
    stepM: [number, number];
    analysisBounds: [number, number, number, number];
    displayBounds: [number, number, number, number];
  };
  summary: { cells: number; omitted: number; min: number; max: number };
  grid: FeatureCollection<Point, { e: number; s: number; twi: number }>;
}

export function isTerrainWetnessSnapshot(data: unknown): data is TerrainWetnessSnapshot {
  if (!record(data) || !record(data.meta) || data.meta.tier !== 'modeled' || !source(data.meta) ||
    !text(data.meta.asOf) || !/^\d{4}-\d{2}-\d{2}$/.test(data.meta.asOf) ||
    new Date(data.meta.asOf).toJSON()?.slice(0, 10) !== data.meta.asOf ||
    !text(data.meta.sourceUrl) || !data.meta.sourceUrl.startsWith('https://copernicus-dem-30m.s3.amazonaws.com/') ||
    !text(data.meta.checksum) || !/^[a-f0-9]{64}$/.test(data.meta.checksum) || data.meta.resolutionM !== 30 ||
    !pair(data.meta.stepM, v => finite(v) && v > 0) || !extent(data.meta.analysisBounds) || !extent(data.meta.displayBounds) ||
    !record(data.summary) || !finite(data.summary.cells) || !Number.isInteger(data.summary.cells) || data.summary.cells <= 0 ||
    !finite(data.summary.omitted) || !Number.isInteger(data.summary.omitted) || data.summary.omitted < 0 ||
    !finite(data.summary.min) || !finite(data.summary.max)) return false;
  const box = data.meta.displayBounds;
  const seen = new Set<string>();
  let min = Infinity, max = -Infinity;
  const valid = features(data.grid, f => {
    if (!record(f.properties) || !finite(f.properties.e) || !finite(f.properties.s) || f.properties.s < 0 || f.properties.s >= 90 ||
      !finite(f.properties.twi) || !record(f.geometry) || f.geometry.type !== 'Point' ||
      !Array.isArray(f.geometry.coordinates) || !position(f.geometry.coordinates) || !inExtent(f.geometry.coordinates, box)) return false;
    const key = f.geometry.coordinates.slice(0, 2).join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    min = Math.min(min, f.properties.twi);
    max = Math.max(max, f.properties.twi);
    return true;
  });
  return valid && seen.size === data.summary.cells && min === data.summary.min && max === data.summary.max && min < max;
}

export interface HillTerrainSnapshot {
  meta: {
    source: string; sourceUrl: string; checksum: string; tier: 'modeled'; asOf: string;
    resolutionM: 30; publishedStepM: number;
    bounds: [number, number, number, number]; campusBox: [number, number, number, number];
  };
  summary: {
    cells: number; elevationMinM: number; elevationMaxM: number; elevationMeanM: number; reliefM: number;
    campusElevationMinM: number; campusElevationMaxM: number; campusElevationMeanM: number; ridgeAboveCampusM: number;
    highest: { e: number; at: [number, number] };
    upstreamCells: number; upstreamSharePct: number; upstreamExternalCells: number; upstreamExternalAreaKm2: number;
    upstreamAreaKm2: number; campusDownslopeBearingDeg: number | null;
  };
  grid: FeatureCollection<Point, { e: number; s: number }>;
}

export function isHillTerrainSnapshot(data: unknown): data is HillTerrainSnapshot {
  if (!record(data) || !record(data.meta) || data.meta.tier !== 'modeled' || !source(data.meta) ||
    !text(data.meta.asOf) || !/^\d{4}-\d{2}-\d{2}$/.test(data.meta.asOf) ||
    new Date(data.meta.asOf).toJSON()?.slice(0, 10) !== data.meta.asOf ||
    !text(data.meta.sourceUrl) || !data.meta.sourceUrl.startsWith('https://copernicus-dem-30m.s3.amazonaws.com/') ||
    !text(data.meta.checksum) || !/^[a-f0-9]{64}$/.test(data.meta.checksum) || data.meta.resolutionM !== 30 ||
    !finite(data.meta.publishedStepM) || data.meta.publishedStepM <= 0 ||
    !extent(data.meta.bounds) || !extent(data.meta.campusBox) ||
    !record(data.summary) || !record(data.summary.highest) ||
    !finite(data.summary.cells) || !Number.isInteger(data.summary.cells) || data.summary.cells <= 0 ||
    !finite(data.summary.elevationMinM) || !finite(data.summary.elevationMaxM) || !finite(data.summary.elevationMeanM) ||
    !finite(data.summary.reliefM) || Math.abs(data.summary.reliefM - (data.summary.elevationMaxM - data.summary.elevationMinM)) > 0.15 ||
    !finite(data.summary.campusElevationMinM) || !finite(data.summary.campusElevationMaxM) || !finite(data.summary.campusElevationMeanM) ||
    !(data.summary.campusElevationMinM <= data.summary.campusElevationMeanM && data.summary.campusElevationMeanM <= data.summary.campusElevationMaxM) ||
    !finite(data.summary.ridgeAboveCampusM) ||
    !finite(data.summary.highest.e) || data.summary.highest.e !== data.summary.elevationMaxM ||
    !Array.isArray(data.summary.highest.at) || !position(data.summary.highest.at) || !inExtent(data.summary.highest.at, data.meta.bounds) ||
    !finite(data.summary.upstreamCells) || !finite(data.summary.upstreamSharePct) ||
    !finite(data.summary.upstreamExternalCells) || data.summary.upstreamExternalCells < 0 ||
    !finite(data.summary.upstreamExternalAreaKm2) || !finite(data.summary.upstreamAreaKm2) ||
    !(data.summary.campusDownslopeBearingDeg === null ||
      (finite(data.summary.campusDownslopeBearingDeg) && data.summary.campusDownslopeBearingDeg >= 0 && data.summary.campusDownslopeBearingDeg < 360))) return false;
  const box = data.meta.bounds;
  const seen = new Set<string>();
  const valid = features(data.grid, f => {
    if (!record(f.properties) || !finite(f.properties.e) || !finite(f.properties.s) || f.properties.s < 0 || f.properties.s >= 90 ||
      !record(f.geometry) || f.geometry.type !== 'Point' ||
      !Array.isArray(f.geometry.coordinates) || !position(f.geometry.coordinates) || !inExtent(f.geometry.coordinates, box)) return false;
    const key = f.geometry.coordinates.slice(0, 2).join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return valid && seen.size === data.summary.cells;
}

/** Salvaged recovery layers (2026-12): stats only, no map layer yet. Guards check the meta numbers the Twin rows print. */
export interface ChmSnapshot {
  meta: {
    source: string; tier: 'modeled'; fetchedAt: string;
    structure: { cells: number; max_m: number }; vegetation: { cells: number; max_m: number };
    combined: { cells: number; max_m: number };
  };
}
export interface LstSnapshot {
  meta: {
    source: string; tier: 'modeled'; fetchedAt: string;
    cells_valid: number; lst_min_c: number | null; lst_max_c: number | null; lst_mean_c: number | null;
  };
}
export interface FloodRiskSnapshot {
  meta: { source: string; tier: 'modeled'; fetchedAt: string; method: string };
  campus_summary: {
    cells: number; risk_mean: number; risk_min: number; risk_max: number;
    risk_distribution: { low: number; medium: number; high: number };
  };
}

const numBlock = (v: unknown, keys: string[]) => record(v) && keys.every(k => finite(v[k]));
export function isChmSnapshot(data: unknown): data is ChmSnapshot {
  return record(data) && record(data.meta) && data.meta.tier === 'modeled' && text(data.meta.source) && text(data.meta.fetchedAt) &&
    numBlock(data.meta.combined, ['cells', 'max_m']) && numBlock(data.meta.structure, ['cells', 'max_m']) && numBlock(data.meta.vegetation, ['cells', 'max_m']);
}
export function isLstSnapshot(data: unknown): data is LstSnapshot {
  return record(data) && record(data.meta) && data.meta.tier === 'modeled' && text(data.meta.source) && text(data.meta.fetchedAt) &&
    finite(data.meta.cells_valid) && data.meta.cells_valid > 0 &&
    (data.meta.lst_min_c === null || finite(data.meta.lst_min_c)) && (data.meta.lst_max_c === null || finite(data.meta.lst_max_c)) &&
    (data.meta.lst_mean_c === null || finite(data.meta.lst_mean_c));
}
export function isFloodRiskSnapshot(data: unknown): data is FloodRiskSnapshot {
  return record(data) && record(data.meta) && data.meta.tier === 'modeled' && text(data.meta.source) && text(data.meta.fetchedAt) && text(data.meta.method) &&
    record(data.campus_summary) && finite(data.campus_summary.cells) && data.campus_summary.cells > 0 &&
    finite(data.campus_summary.risk_mean) && finite(data.campus_summary.risk_min) && finite(data.campus_summary.risk_max) &&
    record(data.campus_summary.risk_distribution) &&
    finite(data.campus_summary.risk_distribution.low) && finite(data.campus_summary.risk_distribution.medium) && finite(data.campus_summary.risk_distribution.high);
}

export function isNdviSnapshot(data: unknown): data is Ndvi {
  const scene = (value: unknown) => record(value) && text(value.id) && text(value.date) &&
    (value.sourceUrl === undefined || text(value.sourceUrl) && /^https:\/\/sentinel-cogs\.s3\.us-west-2\.amazonaws\.com\//.test(value.sourceUrl));
  if (!record(data) || !source(data.meta) || !text(data.meta.asOf) || !Array.isArray(data.meta.scenes) ||
    data.meta.scenes.length < 2 || !data.meta.scenes.every(scene) ||
    (data.meta.repeatScene !== undefined && !scene(data.meta.repeatScene))) return false;
  if (data.meta.threshold !== undefined && (!finite(data.meta.threshold) || data.meta.threshold <= 0)) return false;
  const counts = (value: unknown) => record(value) && [value.comparable, value.higher, value.lower, value.other].every(finite);
  const variation = (value: unknown) => value === 'higher' || value === 'lower' || value === 'other';
  return [data.green_share_now, data.green_share_prev, data.cells_in_campus, data.cells_compared].every(finite) &&
    counts(data.latest) && (data.repeat === undefined || counts(data.repeat)) &&
    features(data.grid, f => {
      const g = f.geometry;
      const p = f.properties;
      return record(g) && g.type === 'Polygon' && Array.isArray(g.coordinates) && g.coordinates.length === 1 &&
        g.coordinates.every(ring => Array.isArray(ring) && ring.length === 5 && ring.every(position) &&
          ring[0][0] === ring[4][0] && ring[0][1] === ring[4][1]) &&
        record(p) && [p.v, p.p, p.d].every(finite) && (p.r == null || finite(p.r)) &&
        (p.shift === undefined || variation(p.shift)) && (p.repeated == null || variation(p.repeated));
    });
}

export function isCampusLayersSnapshot(data: unknown): data is CampusLayers {
  if (!record(data) || !record(data.meta) || !text(data.meta.asOf) || !text(data.meta.source) ||
    !text(data.meta.sourceUrl) || data.meta.crs !== 'EPSG:4326') return false;
  return features(data.paths, feature => record(feature.properties) && text(feature.properties.id) &&
    record(feature.geometry) && feature.geometry.type === 'LineString' && Array.isArray(feature.geometry.coordinates) &&
    feature.geometry.coordinates.length >= 2 && feature.geometry.coordinates.every(position)) &&
    features(data.parking, feature => {
      const p = feature.properties;
      const g = feature.geometry;
      return record(p) && text(p.osm) && ['parking', 'parking_space', 'bicycle_parking', 'motorcycle_parking'].includes(String(p.kind)) &&
        nullableText(p.name) && nullableText(p.access) && (p.capacity === null || finite(p.capacity)) &&
        record(g) && (g.type === 'Point' ? position(g.coordinates) : g.type === 'Polygon' && Array.isArray(g.coordinates) &&
        g.coordinates.length > 0 && g.coordinates.every(ring => Array.isArray(ring) && ring.length >= 4 && ring.every(position)));
    });
}
