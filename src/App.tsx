import { initialAppearance, saveAppearance } from './shared/appearance';
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { Today, Meta, Tier } from './shared/today';
import { CHECK_OPERATOR, SERVICE_LABELS, routes, scheduledRows, serviceDay, taipei, upcoming } from './shared/transit';
import {
  MICROGRID_LOI,
  annualCo2Tonnes,
  simulateIslanding,
  todayPvKwh,
} from './shared/microgrid';
import {
  BUILDING_IDENTITIES,
  CAMPUS_ANCHORS,
  CAMPUS_MAP_SOURCE,
  LAB_PRESET_IDS,
  ON_CAMPUS_STOPS,
  SUBSTATION_ID,
  haversineMeters,
  minutesUntil,
  nearestOnCampusStop,
  polygonCentroid,
  type BuildingFeature,
  type CampusData,
  type ContextFeature,
} from './shared/campus';
import timetable from '../data/timetable.json';
import serviceCalendar from '../data/service-calendar.json';
import { TwinLens, type Eco, type Ndvi, type Layer, type VegetationView } from './TwinLens';
import { GroundLens, type Chm, type Lst } from './GroundLens';
import { FindLens, type Directory } from './FindLens';
import type { Lens } from './CampusMap';
import { MapBoundary } from './MapBoundary';
import { DOCK_EN, SLOW_KMH, parseYouBike, type Live, type YouBikeRow } from './shared/live';
import type { NewsPayload } from './shared/news';
import { HeadwayStrip, HourlyStrip, IslandChart, SolarSeasons, type SolarSeason, type MetricKey } from './Charts';
import { NewsCorpusPanel, NewsTicker } from './NewsWire';
import { NbsInspector, type NbsDataset } from './NbsInspector';

const CampusMap = lazy(() => import('./CampusMap').then(m => ({ default: m.CampusMap })));

type L = 'en' | 'zh';

const T = {
  today: ['Today', '今日'],
  twin: ['Twin', '孿生'],
  ground: ['Ground', '地表'],
  find: ['Find', '查詢'],
  power: ['Microgrid', '微電網'],
  move: ['Move', '交通'],
  needs: ['need a decision today', '項需今日決策'],
  none: ['No exceptions in available feeds.', '現有資料未顯示異常。'],
  steady: ['Campus pulse', '校園即時脈動'],
  off: ['internal feeds not connected yet', '項校內系統尚未串接'],
  by: ['by', '於'],
  owner: ['Owner', '負責'],
  rule: ['Rule', '規則'],
  loading: ['Loading open feeds…', '讀取開放資料中…'],
  err: ['Feeds unreachable. Nothing shown is guessed.', '資料源無法連線，不顯示任何推估值。'],
} as const;

const tr = (k: keyof typeof T, l: L) => T[k][l === 'en' ? 0 : 1];
const pick = (p: readonly [string, string] | string, l: L) => (typeof p === 'string' ? p : l === 'en' ? p[0] : p[1]);
const n0 = (v: number) => v.toLocaleString('en-US');
const TIER: Record<string, string> = { live: '即時', forecast: '預報', modeled: '模式', schedule: '班表', unavailable: '無資料' };

function age(iso: string | null, l: L) {
  if (!iso) return '—';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (Number.isNaN(m)) return iso;
  if (m < 1) return l === 'en' ? 'now' : '剛剛';
  if (m < 120) return l === 'en' ? `${m}m ago` : `${m} 分前`;
  if (m < 2880) return l === 'en' ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 60)} 時前`;
  return iso.slice(0, 10);
}

const MetaLine = ({ m, l }: { m: Meta; l: L }) => (
  <span className="nb">{m.source} · {l === 'en' ? m.tier : TIER[m.tier] ?? m.tier} · {age(m.asOf, l)}</span>
);

const OPERATOR_TIMETABLES = {
  taipei: 'https://www.tpebus.com.tw/image/9025.pdf',
  hsr: 'https://ebus.tycg.gov.tw/ebus/',
  inbound: 'https://ebus.tycg.gov.tw/ebus/',
};

function revealInspector() {
  if (window.innerWidth >= 900) return;
  requestAnimationFrame(() => document.querySelector('.inspector')?.scrollIntoView({
    block: 'start',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  }));
}

function fmtCountdown(mins: number, l: L) {
  if (mins <= 0) return l === 'en' ? 'now' : '即將到站';
  if (mins < 60) return l === 'en' ? `in ${mins}m` : `${mins} 分後`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return l === 'en' ? `in ${h}h ${m}m` : `${h} 時 ${m} 分後`;
}

function BuildingInspector({
  building,
  campus,
  today,
  dir,
  inPortfolio,
  onTogglePortfolio,
  onClose,
  l,
}: {
  building: BuildingFeature;
  campus: CampusData;
  today: Today | null;
  dir: Directory | null;
  inPortfolio: boolean;
  onTogglePortfolio: (id: string) => void;
  onClose: () => void;
  l: L;
}) {
  const p = building.properties;
  const anchor = CAMPUS_ANCHORS[p.id];
  const identity = BUILDING_IDENTITIES.get(p.id);
  const zh = identity?.zh ?? p.name;
  const en = identity?.en ?? p.name_en;
  const center = polygonCentroid(building.geometry.coordinates[0]);
  const subFeat = campus.buildings.features.find(f => f.properties.id === SUBSTATION_ID);
  const subDist = subFeat && p.id !== SUBSTATION_ID
    ? haversineMeters(center, polygonCentroid(subFeat.geometry.coordinates[0]))
    : null;
  const nearStop = nearestOnCampusStop(center, campus.stops.features);
  const todayKwh = today && p.kwp > 0 ? todayPvKwh(p.kwp, today.hourly) : null;
  const lowKwp = +(p.kwp * 0.5).toFixed(1);
  const co2 = p.kwh_yr > 0 ? annualCo2Tonnes(p.kwh_yr) : 0;
  const UNIT_ZH: Record<string, string> = { seats: '席', beds: '床', spaces: '格' };
  const fmtUnit = (u: string) => (l === 'en' ? u : UNIT_ZH[u] ?? u);
  const units = useMemo(
    () => (dir ? dir.categories.flatMap(c => c.entries).filter(e => e.osm === p.id && e.url !== CAMPUS_MAP_SOURCE.sourceUrl) : []),
    [dir, p.id],
  );

  return (
    <aside className="inspector" aria-label={l === 'en' ? 'Building dossier' : '建物資訊'}>
      <div className="insp-head">
        <div>
          <strong>{(l === 'en' ? en ?? zh : zh) ?? (l === 'en' ? 'Unnamed building' : '未命名建物')}</strong>
          {zh && en && l === 'en' && <span className="subname"> {zh}</span>}
          {anchor && <span className="tag">{pick(anchor.tag, l)}</span>}
        </div>
        <button className="xbtn" onClick={onClose} aria-label={l === 'en' ? 'Close inspector' : '關閉'}>×</button>
      </div>
      {anchor && <p className="insp-note">{pick(anchor.note, l)}</p>}
      <dl className="kv">
        <div>
          <dt>{l === 'en' ? 'Footprint / height' : '投影面積／高度'}</dt>
          <dd>
            {p.area_m2.toLocaleString()} m² ·{' '}
            {p.height_m !== null
              ? <>
                  {p.height_m} m{p.levels ? ` (${p.levels}F)` : ''}
                  <small>
                    {p.height_tier === 'observed'
                      ? (l === 'en' ? 'NLSC LiDAR' : '國土測繪光達')
                        + (p.height_mdate ? ` · ${p.height_mdate.slice(0, 4)}-${p.height_mdate.slice(4)}` : '')
                        + ((p.nlsc_n ?? 0) > 0
                          ? (l === 'en' ? ` · ${p.nlsc_n} roof ${p.nlsc_n === 1 ? 'section' : 'sections'}` : `・${p.nlsc_n} 個屋頂分區`)
                            + ((p.nlsc_n ?? 0) > 1 ? ` · ${p.nlsc_min}–${p.height_m} m` : '')
                          : '')
                      : (l === 'en' ? 'OSM floors × 3.5 m (modeled)' : 'OSM 樓層 × 3.5 m（模式）')}
                  </small>
                </>
              : (l === 'en' ? 'height unknown (drawn flat)' : '無實測高度（維持平面）')}
            {identity && <small>
              <a href={CAMPUS_MAP_SOURCE.sourceUrl} target="_blank" rel="noopener noreferrer">
                {l === 'en' ? 'NCU campus map' : '中大校園圖'} · {identity.grid} #{identity.number}{identity.code && ` · ${identity.code}`}
              </a> · {CAMPUS_MAP_SOURCE.asOf}
            </small>}
          </dd>
        </div>
        {p.kwp > 0 && (
          <div>
            <dt>{l === 'en' ? 'Rooftop PV (screen)' : '屋頂光電（篩選）'}</dt>
            <dd>
              {Math.round(lowKwp)}–{Math.round(p.kwp)} kWp · {Math.round(p.kwh_yr / 1000)} MWh/yr · {co2} t CO₂e/yr
              {todayKwh !== null && (
                <small>
                  {l === 'en'
                    ? `~${todayKwh.toLocaleString()} kWh today (high case · Open-Meteo GHI)`
                    : `今日預估 ~${todayKwh.toLocaleString()} kWh（高情境・Open-Meteo 日照）`}
                </small>
              )}
            </dd>
          </div>
        )}
        {subDist !== null && (
          <div>
            <dt>{l === 'en' ? 'To HV Substation' : '距高壓變電站'}</dt>
            <dd>{subDist} m {l === 'en' ? '(straight-line, not cable)' : '（直線距離，非電纜路徑）'}</dd>
          </div>
        )}
        {nearStop && (
          <div>
            <dt>{l === 'en' ? 'Nearest bus stop' : '最近校內公車站'}</dt>
            <dd>{nearStop.name} · {nearStop.distanceM} m {l === 'en' ? 'straight-line' : '直線距離'}</dd>
          </div>
        )}
        {units.length > 0 && (
          <div>
            <dt>{l === 'en' ? `Official units (${units.length})` : `校內單位（${units.length}）`}</dt>
            <dd className="insp-units">
              {units.slice(0, 4).map((u, i) => (
                <div key={i}>
                  <a href={u.url} target="_blank" rel="noopener noreferrer">{l === 'en' ? (u.en ?? u.zh) : (u.zh ?? u.en)}</a>
                  {u.capacity && !u.capacity.stale && <> · {u.capacity.value.toLocaleString('en-US')} {fmtUnit(u.capacity.unit)}</>}
                  {u.tels?.[0] && <> · <a href={u.tels[0].href}>{u.tels[0].label}</a></>}
                </div>
              ))}
              {units.length > 4 && <small>+{units.length - 4} {l === 'en' ? 'more in Find' : '項詳見「查詢」'}</small>}
            </dd>
          </div>
        )}
      </dl>
      <div className="insp-foot">
        <span className="meta">OSM {p.id} · {p.kind}</span>
        {p.kwp > 0 && (
          <button
            className={`actbtn ${inPortfolio ? 'on' : ''}`}
            onClick={() => onTogglePortfolio(p.id)}
          >
            {inPortfolio
              ? (l === 'en' ? '✓ In microgrid' : '✓ 已納入微電網')
              : (l === 'en' ? '+ Add to microgrid' : '+ 納入微電網')}
          </button>
        )}
      </div>
    </aside>
  );
}

function TodayLens({
  t,
  err,
  campus,
  live,
  news,
  onSelectBuilding,
  l,
}: {
  t: Today | null;
  err: boolean;
  campus: CampusData | null;
  live: Live | null;
  news: NewsPayload | null;
  onSelectBuilding: (id: string) => void;
  l: L;
}) {
  const [metric, setMetric] = useState<MetricKey>('ghi');
  if (err && !t) return <p className="note">{tr('err', l)}</p>;
  if (!t) return <p className="note">{tr('loading', l)}</p>;

  // Live operational alerts from Freeway 1 & YouBike (only when live feeds report an actual threshold breach)
  const liveItems = [...t.items];
  const mainRoad = live?.road.data.filter(f => f.kind === 'main') ?? [];
  const slowRoad = mainRoad.filter(f => f.speed !== null && f.speed < SLOW_KMH);
  if (slowRoad.length > 0 && live) {
    liveItems.push({
      id: 'road-slow',
      level: 'watch',
      owner: '總務處 General Affairs',
      by: null,
      rule: `House rule: N1 Zhongli IC < ${SLOW_KMH} km/h`,
      meta: live.road.meta,
      title: ['Freeway 1 slow at Zhongli exit', '國道 1 號中壢交流道壅塞'],
      detail: [
        slowRoad.map(f => `${f.dir === 'S' ? 'S' : 'N'} ${f.speed} km/h`).join(' · ') + ' — expect 9025A delays',
        slowRoad.map(f => `${f.dir === 'S' ? '南向' : '北向'} ${f.speed} km/h`).join('・') + '，9025A 往臺北恐延誤',
      ],
    });
  }
  const emptyDocks = live?.docks.data.filter(d => d.bikes === 0 || d.free === 0) ?? [];
  if (emptyDocks.length > 0 && live) {
    liveItems.push({
      id: 'youbike-balance',
      level: 'watch',
      owner: 'YouBike / 總務處',
      by: null,
      rule: 'House rule: 0 bikes or 0 empty docks on campus',
      meta: live.docks.meta,
      title: ['YouBike dock needs rebalancing', '校內 YouBike 場站需調度'],
      detail: [
        emptyDocks.map(d => `${DOCK_EN[d.id] ?? d.en} ${d.bikes}/${d.capacity}`).join(' · '),
        emptyDocks.map(d => `${d.zh.replace('中央大學', '')} ${d.bikes}/${d.capacity}`).join('・'),
      ],
    });
  }

  // Live bus alerts: buses near campus with delays or off-route
  const busAlerts = live?.bus.data.filter(b => b.speed !== null && b.speed < 10) ?? [];
  if (busAlerts.length > 0 && live) {
    liveItems.push({
      id: 'bus-delay',
      level: 'watch',
      owner: '公路總局/公車業者',
      by: null,
      rule: 'House rule: bus speed < 10 km/h near campus',
      meta: live.bus.meta,
      title: ['Bus moving slowly near campus', '校園附近公車行駛緩慢'],
      detail: [
        busAlerts.slice(0, 3).map(b => `${b.route}: ${b.speed} km/h`).join(' · ') + (busAlerts.length > 3 ? ' …' : ''),
        busAlerts.slice(0, 3).map(b => `${b.route}: ${b.speed} km/h`).join('・') + (busAlerts.length > 3 ? ' …' : ''),
      ],
    });
  }

  // CWA warnings & earthquakes
  const cwaWarnings = live?.warnings.data ?? [];
  if (cwaWarnings.length > 0 && live) {
    cwaWarnings.forEach((w, i) => {
      liveItems.push({
        id: `cwa-warning-${w.id ?? i}`,
        level: 'act',
        owner: '氣象署 CWB',
        by: w.issuedAt ? w.issuedAt.slice(0, 16).replace('T', ' ') : null,
        rule: `CWA ${w.type ?? 'warning'}: ${w.level ?? ''}`,
        meta: live.warnings.meta,
        title: [w.description ?? `CWA ${w.type ?? 'warning'}`, w.description ?? `氣象署 ${w.type ?? '警特報'}`],
        detail: [
          `${w.area ?? '未知區域'} · ${w.level ?? '未知等級'}`,
          `${w.area ?? '未知區域'} · ${w.level ?? '未知等級'}`,
        ],
      });
    });
  }

// Haversine distance in km
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

// Campus center coordinates
const CAMPUS_LAT = 24.9684;
const CAMPUS_LON = 121.1916;

// Known MOENV station coordinates (approximate)
const STATION_COORDS: Record<string, [number, number]> = {
  '中壢': [24.955, 121.225],
  '平鎮': [24.945, 121.218],
  '龍潭': [24.875, 121.218],
};

// MOENV AQI alerts (PM2.5 > 35.5 μg/m³ = orange band)
const aqiAlerts = live?.aqi.data.filter(a => a.pm25 > 35.5) ?? [];
if (aqiAlerts.length > 0 && live) {
  aqiAlerts.forEach((a, i) => {
    const coords = STATION_COORDS[a.site] ?? [0, 0];
    const distKm = coords[0] !== 0 ? haversineKm(CAMPUS_LAT, CAMPUS_LON, coords[0], coords[1]) : null;
    liveItems.push({
      id: `aqi-alert-${a.site ?? i}`,
      level: 'act',
      owner: '環境部 MOENV',
      by: a.publishedAt ? a.publishedAt.slice(0, 16).replace('T', ' ') : null,
      rule: 'MOENV AQI orange: PM2.5 > 35.5 μg/m³',
      meta: live.aqi.meta,
      title: ['Poor air quality: PM2.5 elevated', '空氣品質不良：PM2.5 過高'],
      detail: [
        `${a.site} PM2.5 ${a.pm25} μg/m³ · AQI ${a.aqi}${distKm !== null ? ` · ~${distKm} km from campus` : ''}`,
        `${a.site} PM2.5 ${a.pm25} μg/m³ · AQI ${a.aqi}${distKm !== null ? ` · 距校園約 ${distKm} km` : ''}`,
      ],
    });
  });
}

  const act = liveItems.filter(i => i.level === 'act').length;
  const pv250Today = todayPvKwh(MICROGRID_LOI.plannedPvKwp, t.hourly);
  const anchorKeys = ['way/268824891', 'way/268841454', 'way/202690841', 'way/217833430', 'way/202805788', 'way/270806669'];

  return (
    <>
      <div className="hero">
        <b className={act ? 'act' : ''}>{liveItems.length}</b>
        <p>
          {liveItems.length
            ? (l === 'en' ? (liveItems.length === 1 ? 'needs a decision today' : 'need a decision today') : tr('needs', l))
            : tr('none', l)}
        </p>
      </div>

      {liveItems.length > 0 && (
        <ul className="items">
          {liveItems.map(i => (
            <li key={i.id} className={`item ${i.level}`}>
              <h3>{pick(i.title, l)}</h3>
              <p>{pick(i.detail, l)}</p>
              <p className="meta">
                {tr('owner', l)}: {i.owner}{i.by && <> · {tr('by', l)} {i.by}</>} · {tr('rule', l)}: {i.rule}<br />
                <MetaLine m={i.meta} l={l} />
              </p>
            </li>
          ))}
        </ul>
      )}

      {t.hourly.length > 0 && (
        <div className="strip-box">
          <div className="strip-head">
            <h2 className="h">{l === 'en' ? 'Next 24 h' : '未來 24 小時'}</h2>
            <div className="seg" role="group" aria-label="Metric">
              {([
                ['ghi', l === 'en' ? 'Solar' : '日照'],
                ['precip', l === 'en' ? 'Rain' : '雨量'],
                ['temp', l === 'en' ? 'Temp' : '氣溫'],
                ['gust', l === 'en' ? 'Wind' : '陣風'],
              ] as [MetricKey, string][]).map(([k, lbl]) => (
                <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)}>{lbl}</button>
              ))}
            </div>
          </div>
          <HourlyStrip hourly={t.hourly} metric={metric} l={l} />
          {pv250Today !== null && (
            <>
              <p className="meta">
                {l === 'en'
                  ? `250 kWp planned array: ~${pv250Today.toLocaleString()} kWh next 24 h · `
                  : `250 kWp 規劃案場未來 24 時預估 ~${pv250Today.toLocaleString()} kWh · `}
                <MetaLine m={t.forecastMeta} l={l} />
              </p>
              <p className="meta">
                {l === 'en'
                  ? `≈${(pv250Today * 0.474 / 1000).toFixed(2)} t CO₂e avoided (MOEA 0.474 kg/kWh)`
                  : `≈${(pv250Today * 0.474 / 1000).toFixed(2)} 公噸 CO₂e 減排 (經部 0.474 kg/kWh)`}
                <MetaLine m={{ source: 'MOEA 2024 grid emission factor', tier: 'modeled', asOf: '2024' }} l={l} />
              </p>
            </>
          )}
        </div>
      )}

      <h2 className="h">{tr('steady', l)}</h2>
      <ul className="steady">
        {t.steady.map(s => (
          <li key={s.id}>
            <span>{pick(s.label, l)}</span> <b>{pick(s.value, l)}</b>
            <small><MetaLine m={s.meta} l={l} />
              {Object.hasOwn(OPERATOR_TIMETABLES, s.id) && <> · <a href={s.meta.tier === 'unavailable' ? OPERATOR_TIMETABLES[s.id as keyof typeof OPERATOR_TIMETABLES] : timetable.sourceUrl} target="_blank" rel="noopener noreferrer">{l === 'en' ? 'Timetable' : '班表'}</a></>}
            </small>
          </li>
        ))}
        {mainRoad.length > 0 && live && (
          <li>
            <span>{l === 'en' ? 'Freeway 1 · Zhongli IC' : '國道 1 號・中壢交流道'}</span>
            <b>{mainRoad.map(f => `${f.dir === 'S' ? (l === 'en' ? 'S ' : '南 ') : (l === 'en' ? 'N ' : '北 ')}${f.speed ?? '—'}`).join(' · ')} km/h</b>
            <small><MetaLine m={live.road.meta} l={l} /></small>
          </li>
        )}
        {live && live.docks.data.length > 0 && (
          <li>
            <span>{l === 'en' ? 'YouBike on campus' : '校內 YouBike'}</span>
            <b>{live.docks.data.reduce((s, d) => s + d.bikes, 0)} / {live.docks.data.reduce((s, d) => s + d.capacity, 0)} {l === 'en' ? 'bikes' : '輛可借'}</b>
            <small><MetaLine m={live.docks.meta} l={l} /></small>
          </li>
        )}
      </ul>

      {campus && (
        <>
          <h2 className="h">{l === 'en' ? 'Key campus nodes' : '關鍵校園節點'}</h2>
          <div className="anchors">
            {anchorKeys.map(id => {
              const a = CAMPUS_ANCHORS[id];
              const f = campus.buildings.features.find(b => b.properties.id === id);
              if (!a || !f) return null;
              return (
                <button key={id} className="anchor-btn" onClick={() => onSelectBuilding(id)}>
                  <span>{f.properties.name}</span>
                  <small>{pick(a.tag, l)}</small>
                </button>
              );
            })}
          </div>
        </>
      )}

      <NewsCorpusPanel news={news} l={l} />

      <details className="off">
        <summary>{t.slots.length} {tr('off', l)} ›</summary>
        <ul>
          {t.slots.map(s => (
            <li key={s.id}>
              {pick(s.label, l)}
              <small>{l === 'en' ? 'needs' : '需'} {s.needs} · {s.owner}</small>
            </li>
          ))}
        </ul>
      </details>
      <a className="tomap" href="#map">{l === 'en' ? 'Campus map ↓' : '校園地圖 ↓'}</a>
    </>
  );
}

interface SolarB { id: string; name: string | null; name_en: string | null; kwp: number; kwh_yr: number; area_m2: number }

interface SolarMeta {
  source: string; tier: Tier; fetchedAt: string;
  assumptions: {
    usableRoof: number; usableRoofLow: number; kwpPerM2: number; pr: number;
    minAreaM2: number; storeyM: number; ghi_kwh_m2_yr: number; note: string;
  };
}
interface SolarData {
  meta: SolarMeta;
  total_kwp: number; total_kwp_low: number; total_kwh_yr: number;
  planned_kwp: number; planned_source: string;
  buildings: SolarB[];
}

function PowerLens({
  today,
  solar,
  portfolioIds,
  onTogglePortfolio,
  onSetPortfolio,
  onFocusBuilding,
  l,
}: {
  today: Today | null;
  solar: SolarData | null;
  portfolioIds: Set<string>;
  onTogglePortfolio: (id: string) => void;
  onSetPortfolio: (ids: string[]) => void;
  onFocusBuilding: (id: string) => void;
  l: L;
}) {
  const [loadKw, setLoadKw] = useState(600);
  const [useSelected, setUseSelected] = useState(false);
  const [season, setSeason] = useState<SolarSeason | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/data/solar-season.json', { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error('Solar history unavailable'); return r.json() as Promise<SolarSeason>; })
      .then(setSeason).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!solar) return <p className="note">{tr('loading', l)}</p>;

  const allB: SolarB[] = solar.buildings;
  const selectedB = allB.filter(b => portfolioIds.has(b.id));
  const selectedKwp = +selectedB.reduce((s, b) => s + b.kwp, 0).toFixed(1);
  const selectedKwhYr = selectedB.reduce((s, b) => s + b.kwh_yr, 0);

  const activeKwp = useSelected && selectedKwp > 0 ? selectedKwp : MICROGRID_LOI.plannedPvKwp;
  const sim = simulateIslanding({
    installedKwp: activeKwp,
    criticalLoadKw: loadKw,
    hourly: today?.hourly ?? [],
    horizonHours: 8,
  });

  const named: SolarB[] = allB.filter(b => b.name).slice(0, 10);
  const max = named[0]?.kwp ?? 1;
  const a = solar.meta.assumptions;
  const co2Selected = annualCo2Tonnes(selectedKwhYr);
  const pctOfPlan = Math.round((selectedKwp / MICROGRID_LOI.plannedPvKwp) * 100);

  return (
    <>
      <div className="hero">
        <b className={sim.passes4h ? '' : 'act'}>
          {sim.capped ? `${sim.enduranceHours}+ h` : `${sim.enduranceHours} h`}
        </b>
        <p>
          {sim.inverterOverload
            ? (l === 'en' ? 'OVERLOAD · exceeds 1 MW PCS limit' : '超載・超過 1 MW 變流器上限')
            : sim.passes4h
              ? (l === 'en' ? 'PASS ≥4 h islanding · 1 MW / 3 MWh BESS' : '通過 ≥4 小時孤島・1 MW / 3 MWh 儲能')
              : (l === 'en' ? 'FAIL <4 h LOI target · shed load or add PV' : '未達 4 小時目標・需卸載或擴充光電')}
        </p>
      </div>

      <IslandChart sim={sim} l={l} />

      <div className="ctrl-block">
        <div className="ctrl-row">
          <label htmlFor="load-slider">
            {l === 'en' ? 'Critical lab load' : '精密實驗室關鍵負荷'}: <b>{loadKw} kW</b>
          </label>
          <span className="meta">{l === 'en' ? 'scenario · modeled' : '情境輸入・模式'}</span>
        </div>
        <input
          id="load-slider"
          type="range"
          min={250}
          max={1000}
          step={50}
          value={loadKw}
          onChange={e => setLoadKw(Number(e.target.value))}
          className="slider"
        />
        <div className="ctrl-row">
          <div className="seg" role="group" aria-label={l === 'en' ? 'PV array source' : '光電陣列來源'}>
            <button aria-pressed={!useSelected} onClick={() => setUseSelected(false)}>
              {l === 'en' ? 'LOI 250 kWp' : '規劃 250 kWp'}
            </button>
            <button
              aria-pressed={useSelected}
              onClick={() => {
                if (!selectedB.length) onSetPortfolio(LAB_PRESET_IDS);
                setUseSelected(true);
              }}
            >
              {l === 'en'
                ? `Selected (${selectedB.length} · ${Math.round(selectedKwp)} kWp)`
                : `自選屋頂（${selectedB.length} 棟・${Math.round(selectedKwp)} kWp）`}
            </button>
          </div>
        </div>
        <p className="meta">
          {l === 'en'
            ? `PV assist next 4 h: ${sim.pvAssistKwh4h} kWh · Peak battery draw: ${sim.peakNetDrawKw} / 1,000 kW`
            : `未來 4 時光電輔助 ${sim.pvAssistKwh4h} kWh · 電池尖峰放電 ${sim.peakNetDrawKw} / 1,000 kW`}
        </p>
      </div>

      <div className="strip-head">
        <h2 className="h">
          {l === 'en'
            ? <>Siting portfolio ({selectedB.length} roofs · {Math.round(selectedKwp)} <span className="unit-case">kWp</span>)</>
            : <>選址組合（{selectedB.length} 棟・{Math.round(selectedKwp)} <span className="unit-case">kWp</span>）</>}
        </h2>
        <div className="seg">
          <button onClick={() => { onSetPortfolio(LAB_PRESET_IDS); setUseSelected(true); }}>
            {l === 'en' ? 'EE + Labs' : '電機+精密'}
          </button>
          <button onClick={() => { onSetPortfolio([]); setUseSelected(false); }}>
            {l === 'en' ? 'Clear' : '清除'}
          </button>
        </div>
      </div>

      {selectedB.length > 0 ? (
        <p className="meta">
          {l === 'en'
            ? <>{pctOfPlan}% of 250 kWp Phase 1 · {Math.round(selectedKwhYr / 1000).toLocaleString()} MWh/yr · {co2Selected.toLocaleString()} t <span className="nb">CO₂e/yr</span> avoided (MOEA 0.474 kg/kWh)</>
            : <>達第一期 250 kWp 之 {pctOfPlan}% · 年發電 {Math.round(selectedKwhYr / 1000).toLocaleString()} MWh · 減碳 {co2Selected.toLocaleString()} 公噸 <span className="nb">CO₂e/年</span></>}
        </p>
      ) : (
        <p className="meta">
          {l === 'en'
            ? `Campus ceiling: ${(solar.total_kwp_low / 1000).toFixed(1)}–${(solar.total_kwp / 1000).toFixed(1)} MWp across ${solar.buildings.length} roofs. Click roofs on the map or below to site.`
            : `全校屋頂潛力 ${(solar.total_kwp_low / 1000).toFixed(1)}–${(solar.total_kwp / 1000).toFixed(1)} MWp（${solar.buildings.length} 棟）。點選地圖或下方屋頂加入微電網。`}
        </p>
      )}

      <h2 className="h">{l === 'en' ? 'Largest named roofs (click name to focus, + to site)' : '最大屋頂（點名稱定位，+ 納入）'}</h2>
      <ul className="bars">
        {named.map(b => {
          const picked = portfolioIds.has(b.id);
          return (
            <li key={b.id} className={picked ? 'picked' : ''}>
              <button className="row-link" onClick={() => onFocusBuilding(b.id)}>
                {l === 'en' ? (b.name_en ?? b.name) : b.name}
              </button>
              <span className="row-val">{Math.round(b.kwp)}</span>
              <button
                className={`row-add ${picked ? 'on' : ''}`}
                onClick={() => onTogglePortfolio(b.id)}
                aria-label={picked ? 'Remove from microgrid' : 'Add to microgrid'}
              >
                {picked ? '✓' : '+'}
              </button>
              <i style={{ width: `${(b.kwp / max) * 100}%` }} />
            </li>
          );
        })}
      </ul>

      {season && <SolarSeasons season={season} installedKwp={activeKwp} pr={a.pr} l={l} />}

      <h2 className="h">{l === 'en' ? 'Campus energy projects' : '校園能源計畫'}</h2>
      <dl className="rows energy-reference">
        <div>
          <dt><a href="https://ncusec.ncu.edu.tw/news/press_content.php?P_ID=45733" target="_blank" rel="noopener noreferrer">{l === 'en' ? 'NCU × Taipower' : '中大 × 台電'}</a></dt>
          <dd>{l === 'en' ? 'Planned · 1 MW / 3 MWh battery · 250 kWp PV' : '規劃中・1 MW / 3 MWh 儲能・250 kWp 光電'}
            <small className="meta">2026-03-13</small>
          </dd>
        </div>
        <div>
          <dt><a href="https://herc.ncu.edu.tw/zh/microgrid/" target="_blank" rel="noopener noreferrer">{l === 'en' ? 'HERC demonstration' : '氫能中心示範'}</a></dt>
          <dd>{l === 'en' ? 'Approx. 82 kW PV · 20 kW fuel cell · 110 kWh battery' : '約 82 kW 光電・20 kW 燃料電池・110 kWh 儲能'}
            <small className="meta">{l === 'en' ? 'Source checked 2026-11-24' : '來源查核 2026-11-24'}</small>
          </dd>
        </div>
        <div>
          <dt><a href="https://ncusec.ncu.edu.tw/news/headlines_content.php?H_ID=3556" target="_blank" rel="noopener noreferrer">{l === 'en' ? 'White Energy House' : '白色能源屋'}</a></dt>
          <dd>{l === 'en' ? 'Demonstration home · rooftop PV, storage and energy management' : '示範住宅・整合屋頂光電、儲能與能源管理'}</dd>
        </div>
      </dl>

      <details className="off">
        <summary>{l === 'en' ? 'Model assumptions & sources ›' : '模型假設與資料來源 ›'}</summary>
        <dl className="rows">
          <div><dt>{l === 'en' ? 'Microgrid LOI' : '微電網意向書'}</dt><dd>{solar.planned_source}</dd></div>
          <div><dt>{l === 'en' ? 'Usable roof' : '可用屋頂'}</dt><dd>{a.usableRoofLow * 100}–{a.usableRoof * 100}% · {a.kwpPerM2 * 1000} W/m² · PR {a.pr}</dd></div>
          <div><dt>{l === 'en' ? '2025 GHI / CO₂' : '2025 日照／排碳'}</dt><dd>{a.ghi_kwh_m2_yr} kWh/m² · 0.474 kg CO₂e/kWh (MOEA 2024)</dd></div>
          <div><dt>{l === 'en' ? 'Campus load' : '校園用電'}</dt><dd>{l === 'en' ? 'Not public — slider is scenario input only, needs 總務處 AMI' : '未公開，拉桿僅為情境輸入，需總務處電表'}</dd></div>
        </dl>
        <p className="note">{a.note} <MetaLine m={{ source: solar.meta.source, tier: solar.meta.tier, asOf: '2025' }} l={l} /></p>
      </details>
    </>
  );
}

function MoveLens({
  clock,
  selectedStopName,
  onSelectStop,
  live,
  onFocusCoord,
  eco,
  l,
}: {
  clock: ReturnType<typeof taipei>;
  selectedStopName: string | null;
  onSelectStop: (name: string) => void;
  live: Live | null;
  onFocusCoord: (coord: [number, number]) => void;
  eco: Eco | null;
  l: L;
}) {
  const { hm } = clock;
  const day = serviceDay(clock);
  const verified = day !== 'unverified';
  const taipeiUp = upcoming(routes.toTaipei.rows, routes.toTaipei.col, hm, day);
  const nextTaipei = taipeiUp[0];
  const nextTaipeiMin = nextTaipei ? minutesUntil(hm, nextTaipei[2]) : null;
  const mainRoad = live?.road.data.filter(f => f.kind === 'main') ?? [];

  // Parking inventory from OSM (eco.json)
  const parkingLots = eco?.parking.features.filter(f => f.properties.k === 'parking' && f.properties.capacity !== null) ?? [];
  const motoLots = eco?.parking.features.filter(f => f.properties.k === 'motorcycle_parking' && f.properties.capacity !== null) ?? [];
  const bikeLots = eco?.parking.features.filter(f => f.properties.k === 'bicycle_parking' && f.properties.capacity !== null) ?? [];
  const carKnown = parkingLots.length;
  const motoKnown = motoLots.length;
  const bikeCap = bikeLots.reduce((s, f) => s + (f.properties.capacity ?? 0), 0);

  const block = (k: keyof typeof routes, label: [string, string]) => {
    const { rows: schedule, col } = routes[k];
    const rows = upcoming(schedule, col, hm, day).slice(0, 5);
    const multi = new Set(rows.map(r => r[0])).size > 1;
    const firstMin = rows[0] ? minutesUntil(hm, rows[0][col]) : null;
    return (
      <li>
        <span>
          {pick(label, l)}
          {firstMin !== null && <em className="cd"> · {fmtCountdown(firstMin, l)}</em>}
        </span>
        <b className="times">
          {rows.length
            ? rows.map((r, i) => <span key={i} className="t">{r[col]}{multi && <sub>{r[0]}</sub>}</span>)
            : (verified ? (l === 'en' ? 'none left in timetable' : '班表今日已無班次') : <a href={k === 'toTaipei' ? OPERATOR_TIMETABLES.taipei : OPERATOR_TIMETABLES.inbound} target="_blank" rel="noopener noreferrer">{pick(CHECK_OPERATOR, l)}</a>)}
        </b>
      </li>
    );
  };

  const todayTimes = ({ rows, col }: typeof routes[keyof typeof routes]) =>
    scheduledRows(rows, day).map(r => r[col]);

  const tracks = [
    { label: '9025A', times: todayTimes(routes.toTaipei), highlight: true },
    { label: '172/173', times: todayTimes(routes.toHSR) },
    { label: '132/133', times: todayTimes(routes.toCampus) },
  ];

  const inboundUp = upcoming(routes.toCampus.rows, routes.toCampus.col, hm, day);
  const hasScheduledTrips = inboundUp.length > 0 || upcoming(routes.toHSR.rows, routes.toHSR.col, hm, day).length > 0;
  const needTransfer = verified && (!nextTaipei || (nextTaipeiMin !== null && nextTaipeiMin > 90));

  return (
    <>
      <div className="hero">
        <b className={verified && !taipeiUp.length ? 'act' : ''}>{verified ? taipeiUp.length : '—'}</b>
        <p>
          {!verified ? <a className="operator-link" href={OPERATOR_TIMETABLES.taipei} target="_blank" rel="noopener noreferrer">{pick(CHECK_OPERATOR, l)}</a> : nextTaipei && nextTaipeiMin !== null
            ? (l === 'en'
              ? `9025A to Taipei scheduled · next ${nextTaipei[2]} (${fmtCountdown(nextTaipeiMin, l)})`
              : `班 9025A 往臺北（班表）・下班 ${nextTaipei[2]}（${fmtCountdown(nextTaipeiMin, l)}）`)
            : (l === 'en'
              ? 'No more campus stops in the 9025A timetable'
              : '9025A 班表今日已無繞駛中大班次')}
        </p>
      </div>

      {needTransfer && (
        <div className="advice">
          <strong>
            {hasScheduledTrips
              ? (l === 'en' ? 'NCU transfer advice' : '中大轉乘建議')
              : (l === 'en' ? 'After scheduled bus hours' : '今日公車班次已結束')}
          </strong>
          <p>
            {hasScheduledTrips
              ? (l === 'en'
                ? 'For the 佑民醫院 (Youmin Hospital) transfer, confirm a campus departure and the main-line 9025 connection with the operators.'
                : '如需在佑民醫院轉乘，請先向業者確認中大出發班次及 9025 主線銜接。')
              : (l === 'en'
                ? 'The published 9025A, 172/173, and inbound 132/133 schedules show no remaining trips. Check the operator for other services.'
                : '9025A、172/173 與 132/133 進校班表今日已無後續班次。其他班次請向業者查詢。')}
          </p>
        </div>
      )}

      {verified && <div className="strip-box">
        <div className="strip-head">
          <h2 className="h">{l === 'en' ? 'Daily headway' : '全日班距分布'} · {pick(SERVICE_LABELS[day], l)}</h2>
          <span className="meta">{hm} TPE</span>
        </div>
        <HeadwayStrip nowHm={hm} tracks={tracks} l={l} />
      </div>}

      <h2 className="h">{l === 'en' ? 'On-campus stops (300 m radius)' : '校內公車站（顯示 300 m 半徑）'}</h2>
      <div className="stops-grid">
        {ON_CAMPUS_STOPS.map(name => (
          <button
            key={name}
            className="stop-btn"
            aria-pressed={selectedStopName === name}
            onClick={() => onSelectStop(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <ul className="steady">
        {block('toTaipei', ['9025A → Taipei, at NCU stop', '9025A 往臺北，中大站約'])}
        {block('toHSR', ['172 / 173 → HSR Taoyuan', '172 / 173 往高鐵桃園站'])}
        {block('toCampus', ['132 / 133 Zhongli → NCU', '132 / 133 中壢 → 中大'])}
        {(mainRoad.length > 0 || (live && live.docks.data.length > 0)) && live && (
          <li>
            <span>{l === 'en' ? 'Live corridor (Freeway 1 / YouBike)' : '即時走廊（國道 1 號 / YouBike）'}</span>
            <b>
              {mainRoad.length > 0 && mainRoad.map((f, i) => (
                <Fragment key={f.id}>
                  {i > 0 && ' · '}
                  <button className={`inline-jump ${f.speed !== null && f.speed < SLOW_KMH ? 'act' : ''}`}
                    onClick={() => onFocusCoord([f.lon, f.lat])}>
                    {f.dir === 'S' ? (l === 'en' ? 'S ' : '南 ') : (l === 'en' ? 'N ' : '北 ')}{f.speed ?? '—'}
                  </button>
                </Fragment>
              ))}
              {mainRoad.length > 0 && live.docks.data.length > 0 && ' · '}
              {live.docks.data.length > 0 && live.docks.data.map((d, i) => (
                <Fragment key={d.id}>
                  {i > 0 && ' · '}
                  <button className={`inline-jump ${d.bikes <= 2 ? 'act' : ''}`} onClick={() => onFocusCoord([d.lon, d.lat])}>
                    {l === 'en' ? DOCK_EN[d.id] ?? d.en : d.zh.replace('中央大學', '')} {d.bikes}/{d.capacity}
                  </button>
                </Fragment>
              ))}
            </b>
            <small>
              {mainRoad.length > 0 && <><MetaLine m={live.road.meta} l={l} /></>}
              {mainRoad.length > 0 && live.docks.data.length > 0 && ' · '}
              {live.docks.data.length > 0 && <><MetaLine m={live.docks.meta} l={l} /></>}
            </small>
          </li>
        )}
        {live && live.bus.data.length > 0 && (
          <li>
            <span>{l === 'en' ? 'Live buses near campus' : '校園附近即時公車'}</span>
            <b>
              {live.bus.data.slice(0, 5).map((b, i) => (
                <Fragment key={b.id ?? i}>
                  {i > 0 && ' · '}
                  <button className="inline-jump" onClick={() => onFocusCoord([b.lon, b.lat])}>
                    {b.route} {b.speed !== null ? `${b.speed} km/h` : '—'}
                  </button>
                </Fragment>
              ))}
            </b>
            <small><MetaLine m={live.bus.meta} l={l} /></small>
          </li>
        )}
        {eco && (
          <li>
            <span>{l === 'en' ? 'Parking (mapped in OSM)' : '停車區（OSM 已標註）'}</span>
            <b>
              {n0(parkingLots.length)} {l === 'en' ? 'car' : '汽車'} · {n0(motoLots.length)} {l === 'en' ? 'scooter' : '機車'} ·{' '}
              {bikeCap !== null ? `${n0(bikeCap)} ${l === 'en' ? 'bike' : '自行車'}` : (l === 'en' ? 'bike spaces unpublished' : '自行車位數未標註')}
            </b>
            <small>
              <MetaLine m={{ source: 'OpenStreetMap', tier: 'modeled', asOf: eco.meta.fetchedAt ?? null }} l={l} />
              {(carKnown === 0 || motoKnown === 0) && (l === 'en'
                ? ` · lot sizes not tagged for ${carKnown === 0 ? 'cars' : ''}${carKnown === 0 && motoKnown === 0 ? ' / ' : ''}${motoKnown === 0 ? 'scooters' : ''}`
                : ` · ${carKnown === 0 ? '汽車' : ''}${carKnown === 0 && motoKnown === 0 ? '、' : ''}${motoKnown === 0 ? '機車' : ''}格數未由 OSM 標註`)}
            </small>
          </li>
        )}
      </ul>

      <p className="note">
        {l === 'en' ? 'Campus stop times are scheduled estimates.' : '中大站時間為班表預估。'}{' '}
        <a href={timetable.sourceUrl} target="_blank" rel="noopener noreferrer">{l === 'en' ? 'NCU timetable' : '中大班表'} · {timetable.asOf}</a>
        {' · '}<a href={serviceCalendar.sourceUrl} target="_blank" rel="noopener noreferrer">{l === 'en' ? 'Academic calendar' : '校曆'}</a>
      </p>
    </>
  );
}

export function App() {
  const [l, setL] = useState<L>(() => (navigator.language.startsWith('zh') ? 'zh' : 'en'));
  const [lens, setLens] = useState<Lens>('today');
  const [appearance, setAppearance] = useState(initialAppearance);
  const dark = appearance === 'dark';
  const [clock, setClock] = useState(() => taipei(new Date()));

  const [today, setToday] = useState<Today | null>(null);
  const [todayErr, setTodayErr] = useState(false);
  const [campus, setCampus] = useState<CampusData | null>(null);
  const [solar, setSolar] = useState<SolarData | null>(null);

  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedStopName, setSelectedStopName] = useState<string | null>(null);
  const [portfolioIds, setPortfolioIds] = useState<Set<string>>(() => new Set(LAB_PRESET_IDS));
  const [focusCoord, setFocusCoord] = useState<{ coord: [number, number]; seq: number } | null>(null);
  const [query, setQuery] = useState('');
  const [eco, setEco] = useState<Eco | null>(null);
  const [ndvi, setNdvi] = useState<Ndvi | null>(null);
  const [chm, setChm] = useState<Chm | null>(null);
  const [lst, setLst] = useState<Lst | null>(null);
  const [vegetationView, setVegetationView] = useState<VegetationView>('latest');
  const [nbs, setNbs] = useState<NbsDataset | null>(null);
  const [selectedNbsId, setSelectedNbsId] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(() => ({
  docks: { data: [], meta: { source: 'YouBike 2.0', tier: 'unavailable' as const, asOf: null } },
  road: { data: [], meta: { source: 'Freeway Bureau VD', tier: 'unavailable' as const, asOf: null } },
  bus: { data: [], meta: { source: 'TDX PTX', tier: 'unavailable' as const, asOf: null } },
  warnings: { data: [], meta: { source: 'CWA', tier: 'unavailable' as const, asOf: null } },
  aqi: { data: [], meta: { source: 'MOENV', tier: 'unavailable' as const, asOf: null } },
}));
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [dir, setDir] = useState<Directory | null>(null);
  const [layers, setLayers] = useState<Set<Layer>>(() => new Set<Layer>(['b3d', 'nbs', 'green', 'water', 'flow']));
  const toggleLayer = (k: Layer) => setLayers(prev => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });

  // Student simulation: walkers on OSM paths inside campus
  const [studentsPlaying, setStudentsPlaying] = useState(false);
  const [studentWalkers, setStudentWalkers] = useState<{ id: string; path: [number, number][]; progress: number; speed: number; role: 'student' | 'staff'; at: string }[]>([]);

  // Load live feeds (Freeway 1, YouBike, TDX bus, CWA warnings, MOENV AQI) + news on mount, refresh every 5 min while visible.
  useEffect(() => {
    const load = async () => {
      if (document.hidden) return;
      const [liveRes, yb, nw] = await Promise.allSettled([
        fetch('/api/live').then(async r => {
          if (!r.ok) throw new Error('Live feed unavailable');
          const body = await r.json() as Live;
          if (!body.road?.data || !body.docks?.data || !body.bus?.data || !body.warnings?.data || !body.aqi?.data) {
            throw new Error('Invalid live feed');
          }
          return body;
        }),
        fetch('https://apis.youbike.com.tw/json/station-yb2.json').then(r => r.json() as Promise<YouBikeRow[]>),
        fetch('/api/news').then(r => r.json() as Promise<NewsPayload>),
      ]);
      const docks = yb.status === 'fulfilled' && Array.isArray(yb.value) ? parseYouBike(yb.value) : [];
      const liveData = liveRes.status === 'fulfilled' ? liveRes.value : {
        road: { data: [], meta: { source: 'Freeway Bureau VD (MOTC)', tier: 'unavailable' as const, asOf: null } },
        docks: { data: [], meta: { source: 'YouBike 2.0', tier: 'unavailable' as const, asOf: null } },
        bus: { data: [], meta: { source: 'TDX PTX', tier: 'unavailable' as const, asOf: null } },
        warnings: { data: [], meta: { source: 'CWA', tier: 'unavailable' as const, asOf: null } },
        aqi: { data: [], meta: { source: 'MOENV', tier: 'unavailable' as const, asOf: null } },
      };
      setLive({
        road: liveData.road,
        docks: { data: docks, meta: { source: 'YouBike 2.0 station feed', tier: docks.length ? 'live' : 'unavailable', asOf: docks.map(d => d.at).sort().at(-1) ?? null } },
        bus: liveData.bus,
        warnings: liveData.warnings,
        aqi: liveData.aqi,
      });
      if (nw.status === 'fulfilled' && nw.value?.items) setNews(nw.value);
    };
    load();
    const id = setInterval(load, 300000);
    document.addEventListener('visibilitychange', load);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, []);

  // Heavy Twin layers (eco + Sentinel-2 NDVI grid + NbS field survey) load on first visit to Twin
  // eco also loads for Move (parking inventory) — same file, no second copy
  useEffect(() => {
    if (lens !== 'twin' && lens !== 'move') return;
    if (!eco) fetch('/data/eco.json').then(r => r.json() as Promise<Eco>).then(setEco).catch(() => {});
    if (lens !== 'twin') return;
    if (!ndvi) fetch('/data/ndvi.json').then(r => { if (!r.ok) throw new Error('Satellite layer unavailable'); return r.json() as Promise<Ndvi>; }).then(setNdvi).catch(() => {});
    if (!nbs) fetch('/data/nbs.json').then(r => r.json() as Promise<NbsDataset>).then(setNbs).catch(() => {});
  }, [lens, eco, ndvi, nbs]);
  const selectNbs = (id: string) => {
    setSelectedBuildingId(null);
    setSelectedNbsId(id);
    const it = nbs?.items.find(x => x.id === id);
    if (it?.coord) setFocusCoord(prev => ({ coord: it.coord!, seq: (prev?.seq ?? 0) + 1 }));
    revealInspector();
  };
  const twin = useMemo(
    () => ({ eco, ndvi, vegetationView, live, nbs, selectedNbsId, onSelectNbs: selectNbs, layers, studentWalkers, studentsPlaying, setStudentsPlaying }),
    [eco, ndvi, vegetationView, live, nbs, selectedNbsId, layers, studentWalkers, studentsPlaying],
  );

  useEffect(() => {
    const id = setInterval(() => setClock(taipei(new Date())), 30000);
    return () => clearInterval(id);
  }, []);

  // Numeric lens shortcuts are scoped to the tablist, with Alt as the global modifier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return;
      const inTabs = e.target instanceof HTMLElement && !!e.target.closest('[role="tablist"]');
      if ((inTabs || e.altKey) && /^Digit[1-5]$/.test(e.code)) {
        const tab = document.querySelectorAll<HTMLButtonElement>('.tabs [role="tab"]')[Number(e.code.at(-1)) - 1];
        e.preventDefault();
        tab?.click();
        tab?.focus();
      } else if ((inTabs || e.altKey) && e.code === 'Slash') {
        const searchInput = [...document.querySelectorAll<HTMLInputElement>('input[type="search"]')]
          .find(input => input.getClientRects().length);
        e.preventDefault();
        if (searchInput) searchInput.focus();
        else {
          setLens('find');
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input.search.find')?.focus());
        }
      } else if (e.key === 'Escape' && !e.altKey) {
        setSelectedBuildingId(null);
        setSelectedNbsId(null);
        setSelectedStopName(null);
        setQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Student simulation: generate walkers on OSM paths inside campus, animate along paths
  useEffect(() => {
    if (!campus) return;
    const footpaths = campus.context.features.filter(
      (f): f is ContextFeature & { geometry: { type: 'LineString'; coordinates: [number, number][] } } =>
        f.geometry.type === 'LineString' && !!f.properties.k && ['footway', 'path', 'steps', 'cycleway'].includes(f.properties.k),
    );
    if (!footpaths.length) return;

    // Pick a few paths for walkers
    const paths = footpaths.slice(0, 8).map(f => f.geometry.coordinates);
    const roles: ('student' | 'staff')[] = ['student', 'student', 'student', 'student', 'staff'];
    const initialWalkers = paths.map((path: [number, number][], i: number) => ({
      id: `walker-${i}`,
      path,
      progress: Math.random(),
      speed: 0.0008 + Math.random() * 0.0006, // ~0.08-0.14% per frame
      role: roles[i % roles.length],
      at: new Date().toISOString(),
    }));
    setStudentWalkers(initialWalkers);
  }, [campus]);

  // Animation loop for student walkers
  useEffect(() => {
    if (!studentsPlaying || !studentWalkers.length) return;
    let rafId: number;
    const animate = () => {
      setStudentWalkers(prev => prev.map(w => {
        const nextProgress = w.progress + w.speed;
        if (nextProgress >= 1) {
          // Loop back to start
          return { ...w, progress: 0, at: new Date().toISOString() };
        }
        return { ...w, progress: nextProgress, at: new Date().toISOString() };
      }));
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [studentsPlaying, studentWalkers.length]);

  useEffect(() => {
    const loadToday = () =>
      fetch('/api/today', { cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error('Today feed unavailable'); return r.json() as Promise<Today>; })
        .then(j => { setToday({ ...j, hourly: j.hourly ?? [], slots: j.slots ?? [], steady: j.steady ?? [], items: j.items ?? [] }); setTodayErr(false); }) // a browser-cached older payload may lack newer fields
        .catch(() => setTodayErr(true));
    loadToday();
    const id = setInterval(loadToday, 300000);
    fetch('/data/campus.json').then(r => r.json() as Promise<CampusData>).then(setCampus).catch(() => {});
    fetch('/data/solar.json').then(r => r.json() as Promise<SolarData>).then(setSolar).catch(() => {});
    fetch('/data/directory.json').then(r => r.json() as Promise<Directory>).then(setDir).catch(() => {});
    fetch('/data/chm.json').then(r => r.json() as Promise<Chm>).then(setChm).catch(() => {});
    fetch('/data/lst.json').then(r => r.json() as Promise<Lst>).then(setLst).catch(() => {});
    return () => clearInterval(id);
  }, []);

  // On phone the map sits under the panel: bring it into view so the action has visible feedback.
  // A tap on the phone map opens the inspector far up the panel: bring it into view so the tap visibly does something.
  const inspectFromMap = useRef(false);
  useEffect(() => {
    if (!selectedBuildingId || !inspectFromMap.current) return;
    inspectFromMap.current = false;
    revealInspector();
  }, [selectedBuildingId]);
  const shownForLayers = useRef(false); // first layer toggle on phone reveals the map once, later ones don't yank the page
  const showMap = () => { if (window.innerWidth < 900) document.getElementById('map')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const focusBuilding = (id: string) => {
    setSelectedBuildingId(id);
    setQuery('');
    const f = campus?.buildings.features.find(b => b.properties.id === id);
    if (f) {
      setFocusCoord(prev => ({ coord: polygonCentroid(f.geometry.coordinates[0]), seq: (prev?.seq ?? 0) + 1 }));
    }
  };

  const focusStop = (name: string | null) => {
    setSelectedStopName(prev => (prev === name ? null : name));
    if (!name || !campus) return;
    const s = campus.stops.features.find(f => f.properties.name === name);
    if (s) {
      setFocusCoord(prev => ({ coord: s.geometry.coordinates, seq: (prev?.seq ?? 0) + 1 }));
    }
  };

  const togglePortfolio = (id: string) => {
    setPortfolioIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedBuilding = useMemo(
    () => (campus && selectedBuildingId ? campus.buildings.features.find(f => f.properties.id === selectedBuildingId) ?? null : null),
    [campus, selectedBuildingId],
  );

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !campus) return [];
    return campus.buildings.features
      .filter(f => {
        const n = (f.properties.name ?? '').toLowerCase();
        const en = (f.properties.name_en ?? '').toLowerCase();
        const identity = BUILDING_IDENTITIES.get(f.properties.id);
        return n.includes(q) || en.includes(q) || !!identity && (identity.zh.includes(q) || identity.en.toLowerCase().includes(q));
      })
      .slice(0, 6);
  }, [query, campus]);

  const tabs = useMemo(() => (['today', 'twin', 'ground', 'power', 'move', 'find'] as Lens[]), []);

  return (
    <div className="app">
      <section className="panel">
        <header className="bar">
          <div className="brand">中央大學 <span>NCU Twin</span></div>
          <div>
            <span className="clock">{clock.date} {clock.hm} TPE</span>
            <button className="lang" onClick={() => setL(l === 'en' ? 'zh' : 'en')} aria-label={l === 'en' ? 'Switch language: EN / 中' : '切換語言：EN / 中'}>
              {l === 'en' ? <><b>EN</b> / 中</> : <>EN / <b>中</b></>}
            </button>
            <button
              className="appearance"
              aria-label={dark ? (l === 'en' ? 'Switch to light mode' : '切換淺色模式') : (l === 'en' ? 'Switch to dark mode' : '切換深色模式')}
              title={dark ? (l === 'en' ? 'Light mode' : '淺色模式') : (l === 'en' ? 'Dark mode' : '深色模式')}
              onClick={() => {
                const next = dark ? 'light' : 'dark';
                saveAppearance(next);
                setAppearance(next);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" /></>
                  : <path d="M21 14a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z" />}
              </svg>
            </button>
          </div>
        </header>

        <div className="nav-row">
          <nav className="tabs" role="tablist">
            {tabs.map((k, i) => (
              <button
                key={k}
                role="tab"
                aria-keyshortcuts={`Alt+${i + 1}`}
                aria-selected={lens === k}
                onClick={() => setLens(k)}
                onKeyDown={e => {
                  const tabCount = tabs.length;
                  const currentIndex = tabs.indexOf(lens);
                  let nextIndex = currentIndex;
                  if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabCount;
                  else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabCount) % tabCount;
                  else if (e.key === 'Home') nextIndex = 0;
                  else if (e.key === 'End') nextIndex = tabCount - 1;
                  else return;
                  e.preventDefault();
                  setLens(tabs[nextIndex]);
                  // Roving focus: the arrow must carry focus with the selection, or the key looks dead.
                  const next = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex];
                  next?.focus();
                }}
              >
                {tr(k, l)}
              </button>
            ))}
          </nav>
          <div className="search-wrap">
            <input
              type="search"
              role="searchbox"
              className="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }}
              placeholder={l === 'en' ? 'Jump to building…' : '快速跳至建物…'}
              aria-label={l === 'en' ? 'Find campus building' : '搜尋校內建物'}
            />
          </div>
        </div>

        {searchHits.length > 0 && (
          <ul className="search-hits">
            {searchHits.map(f => (
              <li key={f.properties.id}>
                <button onClick={() => focusBuilding(f.properties.id)}>
                  <span>{f.properties.name}{(BUILDING_IDENTITIES.get(f.properties.id)?.en ?? f.properties.name_en) && ` · ${BUILDING_IDENTITIES.get(f.properties.id)?.en ?? f.properties.name_en}`}</span>
                  <small>{f.properties.area_m2} m²{f.properties.kwp ? ` · ${Math.round(f.properties.kwp)} kWp` : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selectedNbsId && nbs && (
          <NbsInspector
            dataset={nbs}
            selectedId={selectedNbsId}
            onSelect={selectNbs}
            onClose={() => setSelectedNbsId(null)}
            l={l}
          />
        )}

        {selectedBuilding && campus && (
          <BuildingInspector
            building={selectedBuilding}
            campus={campus}
            today={today}
            dir={dir}
            inPortfolio={portfolioIds.has(selectedBuilding.properties.id)}
            onTogglePortfolio={togglePortfolio}
            onClose={() => setSelectedBuildingId(null)}
            l={l}
          />
        )}

        {lens === 'today' && (
          <TodayLens t={today} err={todayErr} campus={campus} live={live} news={news} onSelectBuilding={focusBuilding} l={l} />
        )}
        {lens === 'twin' && (
          <TwinLens
            eco={eco}
            ndvi={ndvi}
            vegetationView={vegetationView}
            onVegetationView={setVegetationView}
            live={live}
            campus={campus}
            dir={dir}
            nbs={nbs}
            selectedNbsId={selectedNbsId}
            onSelectNbs={selectNbs}
            layers={layers}
            onToggle={k => { toggleLayer(k); if (!shownForLayers.current) { shownForLayers.current = true; showMap(); } }}
            onFocusCoord={coord => { setFocusCoord(prev => ({ coord, seq: (prev?.seq ?? 0) + 1 })); showMap(); }}
            studentsPlaying={studentsPlaying}
            setStudentsPlaying={setStudentsPlaying}
            l={l}
          />
        )}
        {lens === 'ground' && (
          <GroundLens
            ndvi={ndvi}
            chm={chm}
            lst={lst}
            campus={campus}
            l={l}
          />
        )}
        {lens === 'find' && <FindLens dir={dir} onFocusBuilding={id => { focusBuilding(id); showMap(); }} l={l} />}
        {lens === 'power' && (
          <PowerLens
            today={today}
            solar={solar}
            portfolioIds={portfolioIds}
            onTogglePortfolio={togglePortfolio}
            onSetPortfolio={ids => setPortfolioIds(new Set(ids))}
            onFocusBuilding={focusBuilding}
            l={l}
          />
        )}
        {lens === 'move' && (
          <MoveLens
            clock={clock}
            selectedStopName={selectedStopName}
            onSelectStop={focusStop}
            live={live}
            onFocusCoord={coord => { setFocusCoord(prev => ({ coord, seq: (prev?.seq ?? 0) + 1 })); showMap(); }}
            eco={eco}
            l={l}
          />
        )}

        <p className="note">
          {l === 'en'
            ? 'Independent open-data prototype; not an official NCU system.'
            : '以開放資料建置之獨立原型，非中央大學官方系統。'}{' '}
          © OpenStreetMap contributors.
        </p>
      </section>

      <div className="map-col">
        <MapBoundary l={l}>
          <Suspense fallback={<div id="map" className="map map-loading" role="status">{l === 'en' ? 'Loading map…' : '載入地圖中…'}</div>}>
            <CampusMap
              appearance={appearance}
              lens={lens}
              l={l}
              campus={campus}
              selectedBuildingId={selectedBuildingId}
              onSelectBuilding={id => {
                setSelectedNbsId(null);
                if (id === selectedBuildingId) revealInspector();
                else inspectFromMap.current = true;
                focusBuilding(id);
              }}
              portfolioIds={portfolioIds}
              selectedStopName={selectedStopName}
              onSelectStop={focusStop}
              focusCoord={focusCoord}
              twin={twin}
            />
          </Suspense>
        </MapBoundary>
        <NewsTicker news={news} l={l} />
      </div>
    </div>
  );
}
