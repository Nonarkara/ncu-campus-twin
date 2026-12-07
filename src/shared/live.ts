// Live open feeds that need no key: YouBike 2.0 docks and Freeway Bureau vehicle detectors near NCU.
// Pure parsers so they can be tested on captured payloads. A station or detector missing from the feed is omitted, never zeroed.
import type { StationAqi } from './station-aqi';
import type { Feed, Meta } from './today';
import { isRecent } from './today';
import { instantMillis } from './instant';

export interface Dock { id: string; zh: string; en: string; capacity: number; bikes: number; free: number; coord: [number, number] | null; at: string }
export interface Flow { id: string; label: [string, string]; dir: 'S' | 'N'; kind: 'main' | 'exit'; lon: number; lat: number; speed: number | null; vph: number; at: string }
export interface Live { stationAqi?: Feed<StationAqi>; docks: { meta: Meta; data: Dock[] }; road: { meta: Meta; data: Flow[] } }

/** YouBike stations on or at the edge of campus (station_no from the YouBike feed, positions checked against OSM amenity=bicycle_rental). */
export const DOCKS = ['500304001', '500304032', '500305053'];
// Compatibility margin for stations whose surveyed feed capacities are 35–62.
const MAX_CAMPUS_DOCKS = 300;
/** Short English names; the feed's own English for 依仁堂 is an office name, not the place. */
export const DOCK_EN: Record<string, string> = { '500304001': 'Library', '500304032': 'Yi-Reng Hall', '500305053': 'Sports Center' };

/** National Freeway 1 at the Zhongli interchange (62K), the motorway exit that serves NCU. */
/** Positions are the detectors' own PositionLon/Lat from the Freeway Bureau VD.xml static list. */
export const VDS: { id: string; label: [string, string]; dir: 'S' | 'N'; kind: 'main' | 'exit'; lon: number; lat: number }[] = [
  { id: 'VD-N1-S-61.800-M-LOOP', label: ['N1 southbound, Zhongli IC', '國1南向・中壢交流道'], dir: 'S', kind: 'main', lon: 121.2038621, lat: 24.961097 },
  { id: 'VD-N1-N-61.580-M-LOOP', label: ['N1 northbound, Zhongli IC', '國1北向・中壢交流道'], dir: 'N', kind: 'main', lon: 121.2056189, lat: 24.9621239 },
  { id: 'VD-N1-S-62-O-NW-1-中壢', label: ['Zhongli exit, from north', '南向中壢出口匝道'], dir: 'S', kind: 'exit', lon: 121.2007372, lat: 24.9586613 },
  { id: 'VD-N1-N-62-O-SE-1-中壢', label: ['Zhongli exit, from south', '北向中壢出口匝道'], dir: 'N', kind: 'exit', lon: 121.199427, lat: 24.9561729 },
];

/** Below this mainline speed the road is shown as slow (house rule; free flow here is ~100 km/h). */
export const SLOW_KMH = 40;

function coordinate(value: unknown): number {
  return typeof value === 'number' || (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()))
    ? Number(value) : NaN;
}

/** Validate availability and location separately. A bad pin cannot erase a valid reading. */
export function parseYouBike(rows: unknown[], ids = DOCKS, now = Date.now()): Dock[] {
  return ids.flatMap(id => {
    const observations: Dock[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !('station_no' in row) || row.station_no !== id) continue;
      const s = row as Record<string, unknown>;
      const { parking_spaces: capacity, available_spaces: bikes, empty_spaces: free } = s;
      if (typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity <= 0 || capacity > MAX_CAMPUS_DOCKS ||
          typeof bikes !== 'number' || !Number.isSafeInteger(bikes) || bikes < 0 ||
          typeof free !== 'number' || !Number.isSafeInteger(free) || free < 0 ||
          bikes > capacity || free > capacity - bikes) continue;
      if (typeof s.updated_at !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s.updated_at)) continue;
      const local = s.updated_at.replace(' ', 'T');
      const at = local + '+08:00';
      if (!Number.isFinite(instantMillis(at)) || !isRecent(at, now, LOCAL_LIVE_MAX_AGE_MS)) continue;
      const lon = coordinate(s.lng);
      const lat = coordinate(s.lat);
      // The known stations are on campus; retain their source coordinates only inside its OSM bounds.
      const coord: Dock['coord'] = lon >= 121.1849 && lon <= 121.1968 && lat >= 24.9651 && lat <= 24.9717
        ? [lon, lat] : null;
      observations.push({
        id, coord, capacity, bikes, free, at,
        zh: typeof s.name_tw === 'string' && s.name_tw.trim() ? s.name_tw : id,
        en: typeof s.name_en === 'string' && s.name_en.trim() ? s.name_en : id,
      });
    }
    return observations.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 1);
  });
}

export function readRoadRows(rows: unknown, now: number): Flow[] {
  if (!Array.isArray(rows)) return [];
  return VDS.flatMap(detector => {
    let latest: Flow | undefined;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !('id' in row) || row.id !== detector.id) continue;
      const { at, vph, speed } = row as Record<string, unknown>;
      if (typeof at !== 'string' || !(instantMillis(at) <= now) ||
          (latest && instantMillis(latest.at) >= instantMillis(at)) ||
          typeof vph !== 'number' || !Number.isSafeInteger(vph) || vph < 0 ||
          (speed !== null && (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0 || speed > 200))) continue;
      latest = { ...detector, at, vph, speed };
    }
    return latest ? [latest] : [];
  });
}

const tag = (b: string, t: string) => [...b.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, 'g'))].map(m => m[1]);

/** Slices each wanted <VDLive> block out by indexOf (the full file is ~5 MB), then volume-weights lane speeds. */
export function parseVDLive(xml: string, vds = VDS): Flow[] {
  return vds.flatMap(v => {
    const i = xml.indexOf(`<VDID>${v.id}</VDID>`);
    if (i < 0) return [];
    const end = xml.indexOf('</VDLive>', i);
    if (end < 0) return [];
    const b = xml.slice(i, end);
    if (tag(b, 'Status')[0] !== '0') return [];
    const lanes = [...b.matchAll(/<Lane>([\s\S]*?)<\/Lane>/g)].map(m => m[1]);
    let vol = 0, sv = 0, measuredLanes = 0;
    for (const l of lanes) {
      const rawSpeed = tag(l, 'Speed')[0]?.trim();
      const volumes = tag(l, 'Volume').map(value => value.trim());
      if (!rawSpeed || !volumes.length || volumes.some(value => !/^\d+$/.test(value))) continue;
      const speed = Number(rawSpeed);
      const n = volumes.reduce((sum, value) => sum + Number(value), 0);
      if (!Number.isFinite(speed) || speed < 0 || speed > 200 || !Number.isSafeInteger(n) || (speed === 0 && n > 0)) continue;
      measuredLanes++;
      vol += n;
      sv += speed * n;
    }
    const at = tag(b, 'DataCollectTime')[0];
    if (!measuredLanes || !Number.isFinite(instantMillis(at))) return [];
    // Volumes are per one-minute collection; ×60 gives an hourly rate.
    return [{ ...v, speed: vol ? Math.round(sv / vol) : null, vph: vol * 60, at }];
  });
}

/** Maximum source age for roadside detector and YouBike observations. */
export const LOCAL_LIVE_MAX_AGE_MS = 30 * 60e3;

export function latestObservation(rows: readonly { at: string }[]): string | null {
  return rows.reduce<string | null>((latest, row) =>
    !latest || Date.parse(row.at) > Date.parse(latest) ? row.at : latest, null);
}

export function currentLocalReadings<T extends { at: string }>(feed: { data: T[]; meta: Meta }, now: number) {
  if (feed.meta.tier !== 'live') return { ...feed, data: [] };
  const data = feed.data.filter(row => row && isRecent(row.at, now, LOCAL_LIVE_MAX_AGE_MS));
  const latest = latestObservation(data);
  return { data, meta: { ...feed.meta, tier: latest ? 'live' as const : 'stale' as const, asOf: latest ?? feed.meta.asOf } };
}
