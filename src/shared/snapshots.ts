import type { SolarSeason } from '../Charts';
import type { NbsDataset } from '../NbsInspector';
import type { Eco } from '../TwinLens';
import type { CampusData } from './campus';
import type { FeatureCollection } from 'geojson';

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nullableText = (value: unknown) => value === null || text(value);
const pair = (value: unknown, valid: (item: unknown) => boolean) =>
  Array.isArray(value) && value.length === 2 && value.every(valid);
const source = (value: unknown) => record(value) && text(value.source) && text(value.tier);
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
  if (!record(data) || !source(data.meta) || !record(data.campus) || data.campus.type !== 'Feature' ||
    !record(data.campus.geometry) || !features(data.context)) return false;
  return features(data.buildings, b => {
    const p = b.properties;
    const g = b.geometry;
    return record(p) && text(p.id) && nullableText(p.name) && nullableText(p.name_en) &&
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
    data.months.length === 12 && data.months.every((m, index) => record(m) && m.month === index + 1 && finite(m.days) && finite(m.kwhM2));
}

export function isEcoSnapshot(data: unknown): data is Eco {
  if (!record(data) || !source(data.meta) || !record(data.bio)) return false;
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
  buildings: FeatureCollection; roads: FeatureCollection; waters: FeatureCollection; labels: FeatureCollection;
}

export function isSurroundingsSnapshot(data: unknown): data is SurroundingsSnapshot {
  return record(data) && [data.buildings, data.roads, data.waters, data.labels].every(collection => features(collection));
}
