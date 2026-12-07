// The Today engine: turns cooked feeds into a short list of decisions.
// Pure function, no I/O — the worker fetches, this decides. Every threshold is named with its source.
import { instantMillis } from './instant';
import timetable from '../../data/timetable.json';
import { CHECK_OPERATOR, routes, serviceDay, taipei, upcoming } from './transit';

export type Tier = 'live' | 'forecast' | 'modeled' | 'schedule' | 'stale' | 'unavailable';
export interface Meta { source: string; tier: Tier; asOf: string | null }
export interface Feed<T> { data: T | null; meta: Meta }

export interface Forecast {
  // Temperature is instantaneous. Open-Meteo timestamps interval values at the end of the preceding hour.
  time: string[]; precip: (number | null)[]; prob: (number | null)[]; temp: (number | null)[]; gust: (number | null)[]; uv: (number | null)[];
  ghi?: (number | null)[]; // shortwave_radiation W/m²
}
export interface HourlyPoint {
  time: string; hm: string; temp: number; precip: number; prob: number; gust: number; uv: number; ghi: number | null;
}
export interface Air { pm25: number; n: number; observedAt: string }

export type Level = 'act' | 'watch';
export interface Item {
  id: string; level: Level; title: [string, string]; detail: [string, string];
  owner: string; by: string | null; validUntil?: string; rule: string; meta: Meta;
}
export interface Steady { id: string; label: [string, string]; value: [string, string]; meta: Meta }
export interface Today { now: string; items: Item[]; steady: Steady[]; slots: Slot[]; hourly: HourlyPoint[]; forecastMeta: Meta }
export interface Slot { id: string; label: [string, string]; owner: string; needs: string }

export function isMeta(value: unknown): value is Meta {
  if (!value || typeof value !== 'object') return false;
  const { source, tier, asOf } = value as Partial<Meta>;
  return typeof source === 'string' && source.trim().length > 0 &&
    typeof tier === 'string' && ['live', 'forecast', 'modeled', 'schedule', 'stale', 'unavailable'].includes(tier) &&
    (asOf === null || typeof asOf === 'string');
}

const pair = (value: unknown): value is [string, string] =>
  Array.isArray(value) && value.length === 2 && value.every(text => typeof text === 'string');

function validRows<T extends { id: string }>(rows: unknown[], check: (row: Partial<T>) => boolean): T[] {
  const seen = new Set<string>();
  return rows.filter((row): row is T => {
    if (!row || typeof row !== 'object') return false;
    const record = row as Partial<T>;
    if (typeof record.id !== 'string' || !record.id || seen.has(record.id) || !check(record)) return false;
    seen.add(record.id);
    return true;
  });
}

export function readTodayBulletin(value: unknown, now: number): Today | null {
  if (!value || typeof value !== 'object') return null;
  const { now: at, items, steady, slots, hourly: inputHours, forecastMeta: inputMeta } = value as Partial<Today>;
  if (typeof at !== 'string' || !(instantMillis(at) <= now) || !Array.isArray(items) || !Array.isArray(steady)) return null;
  const hourly = hasHourlyPoints(inputHours) ? inputHours : [];
  const forecastMeta = isMeta(inputMeta) && hourly.length ? inputMeta :
    { source: isMeta(inputMeta) ? inputMeta.source : 'Open-Meteo', tier: 'unavailable' as const, asOf: null };
  return {
    now: at,
    hourly,
    forecastMeta,
    items: validRows<Item>(items, row => pair(row.title) && pair(row.detail) &&
      typeof row.owner === 'string' && typeof row.rule === 'string' && (row.level === 'act' || row.level === 'watch') &&
      (row.by === null || typeof row.by === 'string') && isMeta(row.meta) &&
      (row.validUntil === undefined || (typeof row.validUntil === 'string' && Number.isFinite(Date.parse(row.validUntil))))),
    steady: validRows<Steady>(steady, row => pair(row.label) && pair(row.value) && isMeta(row.meta)),
    slots: validRows<Slot>(Array.isArray(slots) ? slots : [], row => pair(row.label) &&
      typeof row.owner === 'string' && typeof row.needs === 'string'),
  };
}

export const RULES = {
  heavyRainHour: { mm: 40, src: 'CWA 大雨: ≥40 mm in 1 h' },
  heavyRainDay: { mm: 80, src: 'CWA 大雨: ≥80 mm in 24 h' },
  outdoorRain: { mm: 2, prob: 60, src: 'House rule (adjustable): ≥2 mm/h at ≥60% chance, 07–22 h' },
  heat: { c: 36, src: 'CWA 高溫資訊 yellow: ≥36 °C' },
  gust: { ms: 17.2, src: 'Beaufort 8 (CWA 強風): gust ≥17.2 m/s' },
  uv: { idx: 8, src: 'CWA UV 過量級: index ≥8' },
};

// The browser polls every five minutes. A saved bulletin can cover two missed refreshes.
export const TODAY_MAX_AGE_MS = 15 * 60e3;
const FORECAST_MAX_AGE_MS = 75 * 60e3; // hourly forecast slot, plus a bulletin refresh allowance
export const PM25_MAX_AGE_MS = 2 * 3600e3;

export function isRecent(asOf: string | null, nowMs: number, limit: number): boolean {
  const age = typeof asOf === 'string' ? nowMs - Date.parse(asOf) : NaN;
  return age >= 0 && age < limit;
}

export function hasCurrentForecast(bulletin: Today | null, nowMs: number): boolean {
  return !!bulletin && isRecent(bulletin.now, nowMs, TODAY_MAX_AGE_MS) &&
    bulletin.forecastMeta.tier === 'forecast' && nowMs >= Date.parse(bulletin.forecastMeta.asOf ?? '') &&
    nowMs < forecastExpiry(bulletin);
}

export function forecastExpiry(bulletin: Today): number {
  return Math.min(Date.parse(bulletin.now) + TODAY_MAX_AGE_MS, Date.parse(bulletin.forecastMeta.asOf ?? '') + 3600e3);
}

function isCurrentForecast(meta: Meta, nowMs: number): boolean {
  return meta.tier === 'forecast' && isRecent(meta.asOf, nowMs, FORECAST_MAX_AGE_MS);
}

export function currentBulletinItems(bulletin: Today | null, nowMs: number): Item[] {
  if (!bulletin || !isRecent(bulletin.now, nowMs, TODAY_MAX_AGE_MS)) return [];
  return bulletin.items.filter(item => item && item.id !== 'pm25' && item.meta &&
    isCurrentForecast(item.meta, nowMs) && (item.validUntil === undefined || Date.parse(item.validUntil) > nowMs));
}

const forecastHourEnd = (time: string) => new Date(Date.parse(`${time}:00+08:00`) + 3600e3).toISOString();

const fmtH = (iso: string) => iso.slice(11, 16);
const isReading = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function hasHourlyPoints(points: unknown): points is HourlyPoint[] {
  return Array.isArray(points) && points.every(point =>
    typeof point?.time === 'string' && typeof point.hm === 'string' &&
    [point.temp, point.precip, point.prob, point.gust, point.uv].every(isReading) &&
    (point.ghi === null || (isReading(point.ghi) && point.ghi >= 0))
  );
}

export function buildToday(now: Date, fc: Feed<Forecast>, air: Feed<Air>): Today {
  const clock = taipei(now);
  const { date, hm } = clock;
  const items: Item[] = [];
  const steady: Steady[] = [];
  const hourly: HourlyPoint[] = [];
  let forecastMeta: Meta = { ...fc.meta, tier: 'unavailable', asOf: null };
  const ownerOps = '總務處 General Affairs';
  const ownerSafety = '環安中心 Env. & Safety';

  if (fc.data) {
    const f = fc.data;
    const start = Date.parse(`${date}T${hm.slice(0, 2)}:00:00Z`);
    const outdoorEnd = new Date(start + 12 * 3600e3).toISOString().slice(0, 16);
    const byTime = new Map(f.time.map((t, i) => [t, i]));
    const points = Array.from({ length: 24 }, (_, offset) => {
      const slot = start + offset * 3600e3;
      const time = new Date(slot).toISOString().slice(0, 16);
      const end = new Date(slot + 3600e3).toISOString().slice(0, 16);
      const i = byTime.get(time) ?? -1;
      const e = byTime.get(end) ?? -1;
      return { time, hm: fmtH(time), temp: f.temp[i], precip: f.precip[e], prob: f.prob[e], gust: f.gust[e], uv: f.uv[e], ghi: f.ghi?.[e] };
    });
    for (const { time, hm, temp, precip, prob, gust, uv, ghi } of points) {
      if (!isReading(temp) || !isReading(precip) || !isReading(prob) || !isReading(gust) || !isReading(uv)) continue;
      hourly.push({
        time, hm, temp, precip, prob, gust, uv, ghi: isReading(ghi) && ghi >= 0 ? ghi : null,
      });
    }
    // The console and solar estimate expect a contiguous 24-hour strip.
    const complete = hourly.length === 24;
    if (complete) forecastMeta = fc.meta;
    const rain = points.flatMap(({ time, hm, precip }) => isReading(precip) ? [{ time, hm, precip }] : []);
    const day = rain.length === 24 ? rain.reduce((sum, point) => sum + point.precip, 0) : null;
    const peakRain = rain.reduce((peak, point) => point.precip > peak.precip ? point : peak, rain[0]);
    const heavyDay = day !== null && day >= RULES.heavyRainDay.mm;
    if (peakRain && (peakRain.precip >= RULES.heavyRainHour.mm || heavyDay)) {
      items.push({ id: 'rain-heavy', level: 'act', owner: ownerSafety, by: heavyDay ? null : peakRain.hm,
        validUntil: heavyDay ? undefined : forecastHourEnd(peakRain.time),
        rule: heavyDay ? RULES.heavyRainDay.src : RULES.heavyRainHour.src, meta: fc.meta,
        title: ['Heavy rain: check drains and low ground', '大雨：巡查排水與低窪處'],
        detail: [
          `${peakRain.precip.toFixed(0)} mm/h at ${peakRain.hm}${day === null ? '' : `; ${day.toFixed(0)} mm in 24 h`}`,
          `${peakRain.hm} 時雨量 ${peakRain.precip.toFixed(0)} mm${day === null ? '' : `；24 小時 ${day.toFixed(0)} mm`}`,
        ] });
    } else {
      const wet = points.find(p => p.time < outdoorEnd && isReading(p.precip) && p.precip >= RULES.outdoorRain.mm && isReading(p.prob) && p.prob >= RULES.outdoorRain.prob && p.hm >= '07:00' && p.hm <= '22:00');
      if (wet && isReading(wet.precip)) items.push({ id: 'rain-outdoor', level: 'watch', owner: ownerOps, by: wet.hm, validUntil: forecastHourEnd(wet.time), rule: RULES.outdoorRain.src, meta: fc.meta,
        title: ['Rain for outdoor activities', '戶外活動將遇雨'],
        detail: [`${wet.precip.toFixed(1)} mm/h at ${wet.hm}, ${wet.prob}% chance`, `${wet.hm} 雨量 ${wet.precip.toFixed(1)} mm，機率 ${wet.prob}%`] });
    }
    const hot = points.find(p => isReading(p.temp) && p.temp >= RULES.heat.c);
    if (hot && isReading(hot.temp)) items.push({ id: 'heat', level: 'act', owner: ownerSafety, by: hot.hm, validUntil: forecastHourEnd(hot.time), rule: RULES.heat.src, meta: fc.meta,
      title: ['Heat: move PE and outdoor work indoors', '高溫：體育課與戶外作業移至室內'], detail: [`${hot.temp.toFixed(0)} °C at ${hot.hm}`, `${hot.hm} 氣溫 ${hot.temp.toFixed(0)} °C`] });
    const windy = points.find(p => isReading(p.gust) && p.gust >= RULES.gust.ms);
    if (windy && isReading(windy.gust)) items.push({ id: 'gust', level: 'act', owner: ownerOps, by: windy.hm, validUntil: forecastHourEnd(windy.time), rule: RULES.gust.src, meta: fc.meta,
      title: ['Strong wind: secure banners, tents, scaffolds', '強風：固定布條、帳篷與鷹架'], detail: [`Gusts ${windy.gust.toFixed(0)} m/s at ${windy.hm}`, `${windy.hm} 陣風 ${windy.gust.toFixed(0)} m/s`] });
    const sunny = points.find(p => isReading(p.uv) && p.uv >= RULES.uv.idx);
    if (sunny && isReading(sunny.uv)) items.push({ id: 'uv', level: 'watch', owner: ownerSafety, by: sunny.hm, validUntil: forecastHourEnd(sunny.time), rule: RULES.uv.src, meta: fc.meta,
      title: ['High UV: shade for outdoor classes', '紫外線過量：戶外課程需遮蔭'], detail: [`UV ${sunny.uv.toFixed(0)} at ${sunny.hm}`, `${sunny.hm} 紫外線指數 ${sunny.uv.toFixed(0)}`] });
    const first = hourly[0];
    if (complete && first && day !== null) steady.push({ id: 'weather', label: ['Weather now', '目前天氣'], meta: fc.meta,
      value: [`${first.temp.toFixed(0)} °C · ${day.toFixed(0)} mm next 24 h · gust ${first.gust.toFixed(0)} m/s`, `${first.temp.toFixed(0)} °C · 未來 24 小時 ${day.toFixed(0)} mm · 陣風 ${first.gust.toFixed(0)} m/s`] });
    if (!complete) hourly.length = 0;
  }

  if (air.data && isReading(air.data.pm25) && air.data.pm25 >= 0) {
    steady.push({ id: 'air', label: ['Campus PM2.5', '校園 PM2.5'], meta: air.meta, value: [`${air.data.pm25.toFixed(0)} µg/m³ · ${air.data.n ? `median of ${air.data.n} sensors` : 'model estimate'}`, `${air.data.pm25.toFixed(0)} µg/m³ · ${air.data.n ? `${air.data.n} 個感測器中位數` : '模式推估'}`] });
  }

  const day = serviceDay(clock);
  const sched: Meta = { source: 'NCU 總務處 timetable', tier: day === 'unverified' ? 'unavailable' : 'schedule', asOf: timetable.asOf };
  const taipeiLeft = upcoming(routes.toTaipei.rows, routes.toTaipei.col, hm, day);
  const hsr = upcoming(routes.toHSR.rows, routes.toHSR.col, hm, day);
  const inbound = upcoming(routes.toCampus.rows, routes.toCampus.col, hm, day);
  const noTrips: [string, string] = day === 'unverified' ? [...CHECK_OPERATOR] : ['none left in timetable', '班表今日已無班次'];
  steady.push({ id: 'taipei', label: ['9025A to Taipei', '9025A 往臺北'], meta: sched,
    value: taipeiLeft.length ? [`~${taipeiLeft[0][2]} at stop · ${taipeiLeft.length} scheduled`, `約 ${taipeiLeft[0][2]} 到站 · 班表剩 ${taipeiLeft.length} 班`] : noTrips });
  steady.push({ id: 'hsr', label: ['To HSR Taoyuan', '往高鐵桃園站'], meta: sched,
    value: hsr.length ? [`${hsr[0][0]} ${hsr[0][1]} · last scheduled ${hsr.at(-1)![1]}`, `${hsr[0][0]} ${hsr[0][1]} · 班表末班 ${hsr.at(-1)![1]}`] : noTrips });
  steady.push({ id: 'inbound', label: ['Last scheduled bus in from Zhongli', '班表中壢末班進校'], meta: sched,
    value: inbound.length ? [`${inbound.at(-1)![0]} ~${inbound.at(-1)![2]}`, `${inbound.at(-1)![0]} 約 ${inbound.at(-1)![2]}`] : noTrips });

  const order = { act: 0, watch: 1 } as const;
  items.sort((a, b) => order[a.level] - order[b.level] || (a.by ?? '99').localeCompare(b.by ?? '99'));

  const slots: Slot[] = [
    { id: 'demand', label: ['Peak demand vs contract capacity', '最高需量 vs 契約容量'], owner: '總務處 / Taipower', needs: '15-min revenue meter (AMI) feed' },
    { id: 'microgrid', label: ['Microgrid: battery charge, island hours', '微電網：儲能電量、孤島時數'], owner: 'EE Dept. microgrid team', needs: 'BMS / EMS read-only API' },
    { id: 'rooms', label: ['Classrooms free now', '目前空教室'], owner: '教務處 Academic Affairs', needs: 'course timetable + bookings export' },
    { id: 'parking', label: ['Parking occupancy', '停車位使用'], owner: '總務處 事務組', needs: 'gate counts' },
    { id: 'warnings', label: ['CWA warnings & earthquakes', '氣象署警特報與地震'], owner: '—', needs: 'free CWA API key' },
    { id: 'livebus', label: ['Live bus positions', '公車即時動態'], owner: '—', needs: 'free TDX API key' },
  ];
  return { now: now.toISOString(), items, steady, slots, hourly, forecastMeta };
}
