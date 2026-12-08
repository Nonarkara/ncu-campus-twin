import type { SolarSeason } from '../Charts';
import type { NbsDataset } from '../NbsInspector';
import type { Eco, Ndvi } from '../TwinLens';
import type { CampusLayers } from './campus-layers';
import type { CampusData } from './campus';
import type { FeatureCollection, Point } from 'geojson';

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
  zhongli?: FeatureCollection;
}

export function isSurroundingsSnapshot(data: unknown): data is SurroundingsSnapshot {
  return record(data) &&
    [data.buildings, data.roads, data.waters, data.labels].every(collection => features(collection)) &&
    (data.zhongli === undefined || features(data.zhongli));
}

export interface FloodRiskSnapshot {
  meta: {
    source: string;
    tier: 'modeled';
    asOf: string;
    fetchedAt: string;
    resolutionM: number;
    caveat: string;
  };
  summary: { cells: number; mean: number; max: number; high: number; medium: number; low: number };
  grid: FeatureCollection<Point, { e: number; s: number; twi: number; r: number }>;
}

export function isFloodRiskSnapshot(data: unknown): data is FloodRiskSnapshot {
  if (!record(data) || !record(data.meta) || data.meta.tier !== 'modeled' || !source(data.meta) ||
    !text(data.meta.asOf) || !text(data.meta.fetchedAt) || !finite(data.meta.resolutionM) || !text(data.meta.caveat)) return false;
  if (!record(data.summary) || ![data.summary.cells, data.summary.mean, data.summary.max, data.summary.high, data.summary.medium, data.summary.low].every(finite)) return false;
  return features(data.grid, f => record(f.properties) && [f.properties.e, f.properties.s, f.properties.twi, f.properties.r].every(finite) &&
    record(f.geometry) && f.geometry.type === 'Point' && position(f.geometry.coordinates));
}


export function isNdviSnapshot(data: unknown): data is Ndvi {
  if (!record(data) || !source(data.meta) || !text(data.meta.asOf) || !Array.isArray(data.meta.scenes) ||
    data.meta.scenes.length < 2 || !data.meta.scenes.every(scene => record(scene) && text(scene.id) && text(scene.date))) return false;
  const counts = (value: unknown) => record(value) && [value.comparable, value.higher, value.lower, value.other].every(finite);
  return [data.green_share_now, data.green_share_prev, data.cells_in_campus, data.cells_compared].every(finite) &&
    counts(data.latest) && (data.repeat === undefined || counts(data.repeat)) &&
    features(data.grid, f => record(f.properties) && [f.properties.v, f.properties.p, f.properties.d].every(finite));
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
