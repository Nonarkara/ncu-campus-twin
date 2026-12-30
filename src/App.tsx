import { version } from '../package.json';
import { AQI_MONITOR, readStationObservation, stationFeed, ZHONGLI_STATION } from './shared/station-aqi';
import { initialAppearance, saveAppearance } from './shared/appearance';
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { currentBulletinItems, forecastExpiry, hasCurrentForecast, isMeta, isRecent, readTodayBulletin, PM25_MAX_AGE_MS, TODAY_MAX_AGE_MS, type Today, type Meta } from './shared/today';
import { CHECK_OPERATOR, SERVICE_LABELS, routes, scheduledRows, serviceDay, taipei, upcoming } from './shared/transit';
import {
  MICROGRID_LOI,
  islandForecastWindow,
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
} from './shared/campus';
import timetable from '../data/timetable.json';
import serviceCalendar from '../data/service-calendar.json';
import { LAYERS, TwinLens, vegetationPilot, type Layer, type VegetationView } from './TwinLens';
import { ArchivedFieldDetails, DestinationDetails, FieldDetails } from './CampusLinkDetails';
import { findFieldEdition } from './shared/field-editions';
import { campusLinkUrl, readCampusLink, DESTINATIONS, destinationFor, type CampusLink } from './shared/campus-links';
import { FindLens } from './FindLens';
import { directoryEntries, isDirectory, type Directory } from './shared/directory';
import type { Lens } from './CampusMap';
import { MapBoundary } from './MapBoundary';
import { DOCK_EN, currentLocalReadings, latestObservation, SLOW_KMH, parseYouBike, readRoadRows, type Live } from './shared/live';
import { readNewsItems, summarizeNews, type NewsPayload } from './shared/news';
import { instantMillis } from './shared/instant';
import { HeadwayStrip, HourlyStrip, IslandChart, SolarSeasons, type MetricKey } from './Charts';
import { NewsCorpusPanel, NewsTicker } from './NewsWire';
import { NbsInspector } from './NbsInspector';
import { fetchFeed } from './shared/fetch-feed';
import { isCampusSnapshot, isEcoSnapshot, isTerrainWetnessSnapshot, isHillTerrainSnapshot, isChmSnapshot, isLstSnapshot, isFloodRiskSnapshot, isNbsSnapshot, isSolarSnapshot, isSolarSeason, isNdviSnapshot, isCampusLayersSnapshot, type SolarSnapshot } from './shared/snapshots';
import { useSnapshot } from './useSnapshot';

const POLL_INTERVAL = 5 * 60 * 1000;

function pollFeed<T>(load: (signal: AbortSignal) => Promise<T>, apply: (data: T) => void, fail: () => void, onDemand?: { active: () => boolean }) {
  const lifetime = new AbortController();
  let pending = false;
  let refreshAfter = 0;
  const refresh = () => {
    if (document.hidden || pending || Date.now() < refreshAfter || onDemand && !onDemand.active()) return;
    pending = true;
    void load(lifetime.signal)
      .then(data => {
        if (onDemand) refreshAfter = Date.now() + POLL_INTERVAL - 20000;
        if (!lifetime.signal.aborted) apply(data);
      })
      .catch(() => {
        if (onDemand) refreshAfter = Date.now() + 30000;
        if (!lifetime.signal.aborted) fail();
      })
      .finally(() => { pending = false; });
  };
  refresh();
  const timer = setInterval(refresh, POLL_INTERVAL);
  document.addEventListener('visibilitychange', refresh);
  return {
    refresh,
    stop: () => {
      lifetime.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    },
  };
}

const CampusMap = lazy(() => import('./CampusMap').then(m => ({ default: m.CampusMap })));

type L = 'en' | 'zh';

const T = {
  today: ['Today', '今日'],
  twin: ['Twin', '孿生'],
  find: ['Find', '查詢'],
  power: ['Microgrid', '微電網'],
  move: ['Move', '交通'],
  none: ['No exceptions in connected feeds · CWA warnings not connected.', '已連線資料未顯示異常・氣象署警特報尚未串接。'],
  steady: ['Campus pulse', '校園即時脈動'],
  off: ['internal feeds not connected yet', '項校內系統尚未串接'],
  by: ['by', '於'],
  owner: ['Owner', '負責'],
  rule: ['Rule', '規則'],
  loading: ['Loading open feeds…', '讀取開放資料中…'],
} as const;

const tr = (k: keyof typeof T, l: L) => T[k][l === 'en' ? 0 : 1];
const pick = (p: readonly [string, string] | string, l: L) => (typeof p === 'string' ? p : l === 'en' ? p[0] : p[1]);
const TIER: Record<string, string> = { live: '即時', forecast: '預報', modeled: '模式', schedule: '班表', unavailable: '無資料', stale: '已過時' };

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
  <span>{m.source} · {l === 'en' ? m.tier : TIER[m.tier] ?? m.tier} · {age(m.asOf, l)}</span>
);

const OPERATOR_TIMETABLES = {
  taipei: 'https://www.tpebus.com.tw/image/9025.pdf',
  hsr: 'https://ebus.tycg.gov.tw/ebus/',
  inbound: 'https://ebus.tycg.gov.tw/ebus/',
};

function revealInspector() {
  if (window.innerWidth >= 900) return;
  requestAnimationFrame(() => (document.querySelector('.inspector') as HTMLElement | null)?.focus({ preventScroll: true }));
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
  const todayKwh = today && hasCurrentForecast(today, Date.now()) && p.kwp > 0 ? todayPvKwh(p.kwp, today.hourly) : null;
  const lowKwp = +(p.kwp * 0.5).toFixed(1);
  const co2 = p.kwh_yr > 0 ? annualCo2Tonnes(p.kwh_yr) : 0;
  const UNIT_ZH: Record<string, string> = { seats: '席', beds: '床', spaces: '格' };
  const fmtUnit = (u: string) => (l === 'en' ? u : UNIT_ZH[u] ?? u);
  const units = useMemo(
    () => (dir ? dir.categories.flatMap(directoryEntries).filter(({ entry }) => entry.osm === p.id && entry.url !== CAMPUS_MAP_SOURCE.sourceUrl) : []),
    [dir, p.id],
  );

  return (
    <aside className="inspector" tabIndex={-1} aria-label={l === 'en' ? 'Building dossier' : '建物資訊'}>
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
            {p.height_tier === 'observed' && p.height_m !== null
              ? <>
                  {p.height_m} m{p.levels ? ` (${p.levels}F)` : ''}
                  <small>
                    {l === 'en' ? 'NLSC LiDAR' : '國土測繪光達'}
                    {p.height_mdate && ` · ${p.height_mdate.slice(0, 4)}-${p.height_mdate.slice(4)}`}
                    {!!p.nlsc_n && <>
                      {l === 'en' ? ` · ${p.nlsc_n} roof ${p.nlsc_n === 1 ? 'section' : 'sections'}` : `・${p.nlsc_n} 個屋頂分區`}
                      {p.nlsc_n > 1 && ` · ${p.nlsc_min}–${p.height_m} m`}
                    </>}
                  </small>
                </>
              : <>
                {l === 'en' ? 'height unknown (drawn flat)' : '無實測高度（維持平面）'}
                {p.levels && <small>{l === 'en' ? `${p.levels} floors · OSM` : `${p.levels} 層・OSM`}</small>}
              </>}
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
              {Math.round(lowKwp)}–{Math.round(p.kwp)} kWp · {Math.round(p.kwh_yr / 2000)}–{Math.round(p.kwh_yr / 1000)} MWh/yr · {+(co2 / 2).toFixed(1)}–{co2} t CO₂e/yr
              {todayKwh !== null && (
                <small>
                  {l === 'en'
                    ? `~${todayKwh.toLocaleString()} kWh in forecast window (high case · Open-Meteo GHI)`
                    : `預報時段推估 ~${todayKwh.toLocaleString()} kWh（高情境・Open-Meteo 日照）`}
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
              {units.slice(0, 4).map(({ key, entry: u }) => (
                <div key={key}>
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
  const nowMs = Date.now();
  const freshBulletin = !!t && isRecent(t.now, nowMs, TODAY_MAX_AGE_MS);
  const freshForecast = hasCurrentForecast(t, nowMs);
  const sameCampusDay = !!t && taipei(new Date(t.now)).date === taipei(new Date(nowMs)).date;
  const liveItems = currentBulletinItems(t, nowMs);
  const archivedItems = t?.items.filter(item => item && item.id !== 'pm25' && !liveItems.includes(item)) ?? [];
  const station = live?.stationAqi;
  const aqiMeta = station && stationFeed(station.data, nowMs).meta;
  const aqiKm = (haversineMeters([121.1916, 24.9684], ZHONGLI_STATION) / 1000).toFixed(1);
  const currentRoad = live?.road.data.filter(f => f.kind === 'main') ?? [];
  const currentDocks = live?.docks.data ?? [];
  const roadAsOf = latestObservation(currentRoad);
  const docksAsOf = latestObservation(currentDocks);
  const slowRoad = currentRoad.filter(f => f.speed !== null && f.speed < SLOW_KMH);
  if (slowRoad.length > 0 && live) {
    liveItems.push({
      id: 'road-slow',
      level: 'watch',
      owner: '總務處 General Affairs',
      by: null,
      rule: `House rule: N1 Zhongli IC < ${SLOW_KMH} km/h`,
      meta: { ...live.road.meta, asOf: latestObservation(slowRoad) },
      title: ['Freeway 1 slow at Zhongli exit', '國道 1 號中壢交流道壅塞'],
      detail: [
        slowRoad.map(f => `${f.dir === 'S' ? 'S' : 'N'} ${f.speed} km/h`).join(' · ') + ' — expect 9025A delays',
        slowRoad.map(f => `${f.dir === 'S' ? '南向' : '北向'} ${f.speed} km/h`).join('・') + '，9025A 往臺北恐延誤',
      ],
    });
  }
  const emptyDocks = currentDocks.filter(d => d.bikes === 0 || d.free === 0);
  if (emptyDocks.length > 0 && live) {
    liveItems.push({
      id: 'youbike-balance',
      level: 'watch',
      owner: 'YouBike / 總務處',
      by: null,
      rule: 'House rule: 0 bikes or 0 empty docks on campus',
      meta: { ...live.docks.meta, asOf: latestObservation(emptyDocks) },
      title: ['YouBike dock needs rebalancing', '校內 YouBike 場站需調度'],
      detail: [
        emptyDocks.map(d => `${DOCK_EN[d.id] ?? d.en} ${d.bikes}/${d.capacity}`).join(' · '),
        emptyDocks.map(d => `${d.zh.replace('中央大學', '')} ${d.bikes}/${d.capacity}`).join('・'),
      ],
    });
  }

  const act = liveItems.filter(i => i.level === 'act').length;
  const pv250Today = todayPvKwh(MICROGRID_LOI.plannedPvKwp, t?.hourly ?? []);
  const anchorKeys = ['way/268824891', 'way/268841454', 'way/202690841', 'way/217833430', 'way/202805788', 'way/270806669'];

  return (
    <>
      {!t && <p className="note" role="status">{err
        ? (l === 'en' ? 'Today bulletin unavailable.' : '今日公告暫時無法取得。')
        : (l === 'en' ? 'Loading Today bulletin…' : '正在讀取今日公告…')}</p>}
      {t && freshBulletin && !freshForecast && liveItems.length > 0 && (
        <p className="note" role="status">{l === 'en' ? 'Weather forecast incomplete.' : '天氣預報不完整。'}</p>
      )}
      {t && (err || !freshBulletin) && (
        <p className="note" role="status">
          {err
            ? (l === 'en' ? 'Refresh failed. Saved bulletin from' : '更新失敗。已存公告：')
            : (l === 'en' ? 'Saved bulletin from' : '已存公告：')}{' '}
          <time dateTime={t.now}>{new Date(t.now).toLocaleString(l === 'en' ? 'en-GB' : 'zh-TW', {
            timeZone: 'Asia/Taipei', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
          })} TPE</time>
        </p>
      )}
      {(t || liveItems.length > 0) && <div className="hero">
        <b className={act ? 'act' : ''}>{liveItems.length || (freshForecast ? 0 : '—')}</b>
        <p>
          {liveItems.length
            ? (l === 'en' ? (liveItems.length === 1 ? 'current decision' : 'current decisions') : '項目前需關注')
            : freshForecast ? tr('none', l)
              : (l === 'en' ? 'No current weather bulletin.' : '目前無有效的天氣公告。')}
        </p>
      </div>}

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

      {archivedItems.length > 0 && (
        <details className="off">
          <summary>{l === 'en' ? 'Previous bulletin items ›' : '先前公告項目 ›'}</summary>
          <ul>
            {archivedItems.map(i => (
              <li key={i.id}>{pick(i.title, l)}<small>{pick(i.detail, l)}</small></li>
            ))}
          </ul>
        </details>
      )}

      {t && t.hourly.length > 0 && (
        <div className="strip-box">
          <div className="strip-head">
            <h2 className="h">{freshForecast
              ? (l === 'en' ? 'Next 24 h' : '未來 24 小時')
              : (l === 'en' ? 'Saved 24 h forecast' : '已存 24 小時預報')}</h2>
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
            <p className="meta">
              {l === 'en'
                ? `250 kWp planned array: ~${pv250Today.toLocaleString()} kWh in forecast window · `
                : `250 kWp 規劃案場於預報時段推估 ~${pv250Today.toLocaleString()} kWh · `}
              <MetaLine m={freshForecast ? t.forecastMeta : { ...t.forecastMeta, tier: 'stale' }} l={l} />
            </p>
          )}
        </div>
      )}

      <h2 className="h">{tr('steady', l)}</h2>
      <ul className="steady">
        {aqiMeta && (
          <li>
            <span>{l === 'en' ? 'Zhongli station AQI' : '中壢測站 AQI'}</span>
            <b>{aqiMeta.tier === 'live' ? station?.data?.aqi
              : aqiMeta.tier === 'stale' ? (l === 'en' ? 'Out of date' : '資料已過時')
                : (l === 'en' ? 'Unavailable' : '暫無資料')}</b>
            <small>
              <a href={AQI_MONITOR} target="_blank" rel="noopener noreferrer">{l === 'en' ? 'MOENV' : '環境部'}</a>
              {' · '}{l === 'en' ? `${aqiKm} km from campus centre` : `距校園中心 ${aqiKm} 公里`}
              {' · '}<a href={l === 'en'
                ? 'https://airtw.moenv.gov.tw/ENG/Information/Standard/AirQualityIndicator.aspx'
                : 'https://airtw.moenv.gov.tw/CHT/Information/Standard/AirQualityIndicator.aspx'}
              target="_blank" rel="noopener noreferrer">{l === 'en' ? 'AQI guidance' : 'AQI 指引'}</a>
              {aqiMeta.asOf && <> · <time dateTime={aqiMeta.asOf}>
                {new Date(aqiMeta.asOf).toLocaleString(l === 'en' ? 'en-GB' : 'zh-TW', {
                  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
                  hourCycle: 'h23',
                })} TPE
              </time></>}
            </small>
          </li>
        )}
        {t?.steady.filter(s => {
          if (s.id === 'weather') return freshForecast;
          if (s.id === 'air') return (s.meta.tier === 'live' || s.meta.tier === 'modeled') &&
            isRecent(s.meta.asOf, nowMs, PM25_MAX_AGE_MS);
          return freshBulletin && sameCampusDay;
        }).map(s => (
          <li key={s.id}>
            <span>{pick(s.label, l)}</span> <b>{pick(s.value, l)}</b>
            <small><MetaLine m={s.meta} l={l} />
              {Object.hasOwn(OPERATOR_TIMETABLES, s.id) && <> · <a href={s.meta.tier === 'unavailable' ? OPERATOR_TIMETABLES[s.id as keyof typeof OPERATOR_TIMETABLES] : timetable.sourceUrl} target="_blank" rel="noopener noreferrer">{l === 'en' ? 'Timetable' : '班表'}</a></>}
            </small>
          </li>
        ))}
        {currentRoad.length > 0 && live && (
          <li>
            <span>{l === 'en' ? 'Freeway 1 · Zhongli IC' : '國道 1 號・中壢交流道'}</span>
            <b>{currentRoad.map(f => `${f.dir === 'S' ? (l === 'en' ? 'S ' : '南 ') : (l === 'en' ? 'N ' : '北 ')}${f.speed ?? '—'}`).join(' · ')} km/h</b>
            <small><MetaLine m={{ ...live.road.meta, asOf: roadAsOf }} l={l} /></small>
          </li>
        )}
        {live && currentDocks.length > 0 && (
          <li>
            <span>{l === 'en' ? 'YouBike on campus' : '校內 YouBike'}</span>
            <b>{currentDocks.reduce((s, d) => s + d.bikes, 0)} / {currentDocks.reduce((s, d) => s + d.capacity, 0)} {l === 'en' ? 'bikes' : '輛可借'}</b>
            <small><MetaLine m={{ ...live.docks.meta, asOf: docksAsOf }} l={l} /></small>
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

      {t && <details className="off">
        <summary>{t.slots.length} {tr('off', l)} ›</summary>
        <ul>
          {t.slots.map(s => (
            <li key={s.id}>
              {pick(s.label, l)}
              <small>{l === 'en' ? 'needs' : '需'} {s.needs} · {s.owner}</small>
            </li>
          ))}
        </ul>
      </details>}
    </>
  );
}

function SnapshotNotice({ message, retry, l }: { message: [string, string]; retry: () => void; l: L }) {
  return (
    <div className="feed-notice">
      <p role="status">{pick(message, l)}</p>
      <button onClick={retry}>{l === 'en' ? 'Retry' : '重試'}</button>
    </div>
  );
}

function PowerLens({
  today,
  solar,
  solarError,
  retrySolar,
  portfolioIds,
  onTogglePortfolio,
  onSetPortfolio,
  onFocusBuilding,
  l,
}: {
  today: Today | null;
  solar: SolarSnapshot | null;
  solarError: boolean;
  retrySolar: () => void;
  portfolioIds: Set<string>;
  onTogglePortfolio: (id: string) => void;
  onSetPortfolio: (ids: string[]) => void;
  onFocusBuilding: (id: string) => void;
  l: L;
}) {
  const [loadKw, setLoadKw] = useState(600);
  const [useSelected, setUseSelected] = useState(false);
  const season = useSnapshot('/data/solar-season.json', isSolarSeason);
  const allB = solar?.buildings ?? [];
  const selectedB = allB.filter(b => portfolioIds.has(b.id));
  const selectedKwp = +selectedB.reduce((s, b) => s + b.kwp, 0).toFixed(1);
  const selectedKwhYr = selectedB.reduce((s, b) => s + b.kwh_yr, 0);

  const activeKwp = useSelected && selectedKwp > 0 ? selectedKwp : MICROGRID_LOI.plannedPvKwp;
  const horizonHours = 8;
  const initialSocPct = 100;
  const hourly = islandForecastWindow(today, Date.now(), horizonHours);
  const forecast = hourly[0];
  const sim = simulateIslanding({
    installedKwp: activeKwp,
    criticalLoadKw: loadKw,
    hourly,
    initialSocPct,
    horizonHours,
  });

  const named = allB.filter(b => b.name).slice(0, 10);
  const max = Math.max(named[0]?.kwp ?? 0, 1);
  const a = solar?.meta.assumptions;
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

      <p className="meta">
        {forecast && today ? <>
          {l === 'en' ? 'Forecast-assisted scenario' : '預報輔助情境'} · <MetaLine m={today.forecastMeta} l={l} /> ·{' '}
          <time dateTime={`${forecast.time}:00+08:00`}>{forecast.time.replace('T', ' ')} TPE</time>
        </> : (l === 'en'
          ? 'Battery-only scenario · current solar forecast unavailable'
          : '純電池情境・目前無有效日照預報')}
        {' · '}{l === 'en' ? `${initialSocPct}% starting charge · ${loadKw} kW load` : `起始電量 ${initialSocPct}%・負載 ${loadKw} kW`}
      </p>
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
        <div className="ctrl-row power-array">
          <div className="seg" role="group" aria-label={l === 'en' ? 'PV array source' : '光電陣列來源'}>
            <button aria-pressed={!useSelected} onClick={() => setUseSelected(false)}>
              {l === 'en' ? 'LOI 250 kWp' : '規劃 250 kWp'}
            </button>
            <button
              aria-pressed={useSelected}
              disabled={!solar}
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
          {forecast && (l === 'en' ? `PV assist, first 4 h: ${sim.pvAssistKwh4h} kWh · ` : `首 4 小時光電輔助 ${sim.pvAssistKwh4h} kWh・`)}
          {l === 'en' ? `Peak battery draw: ${sim.peakNetDrawKw} / 1,000 kW` : `電池尖峰放電 ${sim.peakNetDrawKw} / 1,000 kW`}
        </p>
      </div>

      {solarError && <SnapshotNotice message={['Rooftop portfolio unavailable.', '屋頂選址組合暫時無法載入。']} retry={retrySolar} l={l} />}
      {!solar && !solarError && <p className="meta" role="status">{l === 'en' ? 'Loading rooftop portfolio…' : '正在讀取屋頂選址組合…'}</p>}
      {solar && <>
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
                <i className={`w-${Math.round(b.kwp / max / 0.1) * 10}`} />
              </li>
            );
          })}
        </ul>
      </>}
      {season.data && <SolarSeasons season={season.data} installedKwp={activeKwp} pr={a?.pr ?? MICROGRID_LOI.pr} l={l} />}
      {season.error && <SnapshotNotice message={['Seasonal sunshine unavailable.', '季節日照暫時無法載入。']} retry={season.retry} l={l} />}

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

      {solar && a && <details className="off">
        <summary>{l === 'en' ? 'Model assumptions & sources ›' : '模型假設與資料來源 ›'}</summary>
        <dl className="rows">
          <div><dt>{l === 'en' ? 'Microgrid LOI' : '微電網意向書'}</dt><dd>{solar.planned_source}</dd></div>
          <div><dt>{l === 'en' ? 'Usable roof' : '可用屋頂'}</dt><dd>{a.usableRoofLow * 100}–{a.usableRoof * 100}% · {a.kwpPerM2 * 1000} W/m² · PR {a.pr}</dd></div>
          <div><dt>{l === 'en' ? '2025 GHI / CO₂' : '2025 日照／排碳'}</dt><dd>{a.ghi_kwh_m2_yr} kWh/m² · 0.474 kg CO₂e/kWh (MOEA 2024)</dd></div>
          <div><dt>{l === 'en' ? 'Campus load' : '校園用電'}</dt><dd>{l === 'en' ? 'Not public — slider is scenario input only, needs 總務處 AMI' : '未公開，拉桿僅為情境輸入，需總務處電表'}</dd></div>
        </dl>
        <p className="note">{a.note} <MetaLine m={{ source: solar.meta.source, tier: solar.meta.tier, asOf: '2025' }} l={l} /></p>
      </details>}
    </>
  );
}

function MoveLens({
  clock,
  selectedStopName,
  onSelectStop,
  live,
  onFocusCoord,
  l,
}: {
  clock: ReturnType<typeof taipei>;
  selectedStopName: string | null;
  onSelectStop: (name: string, trigger: HTMLButtonElement) => void;
  live: Live | null;
  onFocusCoord: (coord: [number, number], trigger?: HTMLButtonElement) => void;
  l: L;
}) {
  const { hm } = clock;
  const day = serviceDay(clock);
  const verified = day !== 'unverified';
  const taipeiUp = upcoming(routes.toTaipei.rows, routes.toTaipei.col, hm, day);
  const nextTaipei = taipeiUp[0];
  const nextTaipeiMin = nextTaipei ? minutesUntil(hm, nextTaipei[2]) : null;
  const mainRoad = live?.road.data.filter(f => f.kind === 'main') ?? [];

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
            ? rows.map(r => <span key={`${r[0]}-${r[col]}`} className="t">{r[col]}{multi && <sub>{r[0]}</sub>}</span>)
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
              ? `left today · 9025A to Taipei · next ${nextTaipei[2]} (${fmtCountdown(nextTaipeiMin, l)})`
              : `班今日剩餘・9025A 往臺北（班表）・下班 ${nextTaipei[2]}（${fmtCountdown(nextTaipeiMin, l)}）`)
            : (l === 'en'
              ? 'No more campus stops in the 9025A timetable'
              : '9025A 班表今日已無繞駛中大班次')}
        </p>
      </div>

      <h2 className="h">{l === 'en' ? 'On-campus stops (300 m radius)' : '校內公車站（顯示 300 m 半徑）'}</h2>
      <div className="stops-grid">
        {ON_CAMPUS_STOPS.map(name => (
          <button
            key={name}
            className="stop-btn"
            aria-pressed={selectedStopName === name}
            onClick={e => onSelectStop(name, e.currentTarget)}
          >
            {name}
          </button>
        ))}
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
                ? <>For the <span lang="zh-Hant">佑民醫院</span> (Youmin Hospital) transfer, confirm a campus departure and the main-line 9025 connection with the operators.</>
                : <span lang="zh-Hant">如需在佑民醫院轉乘，請先向業者確認中大出發班次及 9025 主線銜接。</span>)
              : (l === 'en'
                ? 'The published 9025A, 172/173, and inbound 132/133 schedules show no remaining trips. Check the operator for other services.'
                : <span lang="zh-Hant">9025A、172/173 與 132/133 進校班表今日已無後續班次。其他班次請向業者查詢。</span>)}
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

      <ul className="steady">
        {block('toTaipei', ['9025A → Taipei, at NCU stop', '9025A 往臺北，中大站約'])}
        {block('toHSR', ['172 / 173 → HSR Taoyuan', '172 / 173 往高鐵桃園站'])}
        {block('toCampus', ['132 / 133 Zhongli → NCU', '132 / 133 中壢 → 中大'])}
        {mainRoad.length > 0 && live && (
          <li>
            <span>{l === 'en' ? 'Freeway 1 (9025A corridor)' : '國道 1 號（9025A 路廊）'}</span>
            <b>
              {mainRoad.map((f, i) => (
                <Fragment key={f.id}>
                  {i > 0 && ' · '}
                  <button className={`inline-jump ${f.speed !== null && f.speed < SLOW_KMH ? 'act' : ''}`}
                    onClick={e => onFocusCoord([f.lon, f.lat], e.currentTarget)}>
                    {f.dir === 'S' ? (l === 'en' ? 'S ' : '南 ') : (l === 'en' ? 'N ' : '北 ')}{f.speed ?? '—'}
                  </button>
                </Fragment>
              ))} km/h
            </b>
            <small><MetaLine m={live.road.meta} l={l} /></small>
          </li>
        )}
        {live && live.docks.data.length > 0 && (
          <li>
            <span>{l === 'en' ? 'YouBike docks' : 'YouBike 場站'}</span>
            <b>
              {live.docks.data.map((d, i) => (
                <Fragment key={d.id}>
                  {i > 0 && ' · '}
                  {d.coord ? (
                    <button className={`inline-jump ${d.bikes <= 2 ? 'act' : ''}`} onClick={e => { if (d.coord) onFocusCoord?.(d.coord, e.currentTarget); }}>
                      {l === 'en' ? DOCK_EN[d.id] ?? d.en : d.zh.replace('中央大學', '')} {d.bikes}/{d.capacity}
                    </button>
                  ) : <span>{l === 'en' ? DOCK_EN[d.id] ?? d.en : d.zh.replace('中央大學', '')} {d.bikes}/{d.capacity}</span>}
                </Fragment>
              ))}
            </b>
            <small><MetaLine m={live.docks.meta} l={l} /></small>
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

const Taoyuan = lazy(() => import('./Taoyuan'));

export function App() {
  const query = new URLSearchParams(location.search);
  if (query.get('city') === 'taoyuan') {
    return <Suspense fallback={<p role="status">桃園 · Taoyuan · v{version}</p>}>
      <Taoyuan en={query.get('lang') === 'en'} />
    </Suspense>;
  }
  return <CampusApp />;
}

function CampusApp() {
  const [link, setLink] = useState(() => readCampusLink(location.search));
  const [l, setL] = useState<L>(() => {
    const language = new URLSearchParams(location.search).get('lang') ?? navigator.language;
    return language.startsWith('zh') ? 'zh' : 'en';
  });
  const [lens, setLens] = useState<Lens>(() => link?.kind === 'destination' ? 'find' : link?.kind === 'field' || new URLSearchParams(location.search).get('lens') === 'twin' ? 'twin' : 'today');
  const exitLink = (next: Lens) => {
    if (link) {
      history.pushState({ campusLens: next }, '', campusLinkUrl(null, l));
      setLink(null);
      setFocusCoord(null);
      setVegetationView(next === 'twin' && link.kind === 'field' ? 'repeat' : 'latest');
    }
    setLens(next);
  };
  const openLink = (next: CampusLink) => {
    history.replaceState({ campusLens: lens, vegetationView }, '', location.href);
    history.pushState(null, '', campusLinkUrl(next, l));
    setLink(next);
    setFocusCoord(null);
    setSelectedBuildingId(null);
    setSelectedNbsId(null);
    if (next.kind === 'field') {
      setLens('twin');
      setVegetationView('repeat');
      setLayers(previous => new Set([...previous, 'green']));
    } else {
      setLens('find');
    }
    requestAnimationFrame(() => {
      const detail = document.querySelector<HTMLElement>('.shared-detail');
      detail?.focus({ preventScroll: true });
      detail?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  };
  useEffect(() => {
    const restore = () => {
      const next = readCampusLink(location.search);
      setLink(next);
      setSelectedBuildingId(null);
      setSelectedNbsId(null);
      setFocusCoord(null);
      const language = new URLSearchParams(location.search).get('lang');
      if (language === 'zh-Hant' || language === 'en') setL(language === 'zh-Hant' ? 'zh' : 'en');
      const previous = history.state?.campusLens;
      setLens(next?.kind === 'destination' ? 'find' : next?.kind === 'field' ? 'twin'
        : previous === 'find' || previous === 'twin' || previous === 'power' || previous === 'move' ? previous : 'today');
      setVegetationView(next?.kind === 'field' || previous === 'twin' && history.state?.vegetationView === 'repeat' ? 'repeat' : 'latest');
      if (next?.kind === 'field') setLayers(layers => new Set([...layers, 'green']));
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const [appearance, setAppearance] = useState(initialAppearance);
  const dark = appearance === 'dark';
  const [clock, setClock] = useState(() => taipei(new Date()));

  const [today, setToday] = useState<Today | null>(null);
  const [todayErr, setTodayErr] = useState(false);
  const campusSnapshot = useSnapshot('/data/campus.json', isCampusSnapshot);
  const campus = campusSnapshot.data;
  const solarSnapshot = useSnapshot('/data/solar.json', isSolarSnapshot, lens === 'power');
  const ecoSnapshot = useSnapshot('/data/eco.json', isEcoSnapshot, lens === 'twin');
  const nbsSnapshot = useSnapshot('/data/nbs.json', isNbsSnapshot, lens === 'twin');
  const eco = ecoSnapshot.data;
  const nbs = nbsSnapshot.data;

  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedStopName, setSelectedStopName] = useState<string | null>(null);
  const [portfolioIds, setPortfolioIds] = useState<Set<string>>(() => new Set(LAB_PRESET_IDS));
  const [focusCoord, setFocusCoord] = useState<{ coord: [number, number]; seq: number; stopRadius?: true; cells?: NonNullable<ReturnType<typeof vegetationPilot>>['cells'] } | null>(null);
  const [query, setQuery] = useState('');
  const campusLayerSnapshot = useSnapshot('/data/campus-layers.json', isCampusLayersSnapshot, lens === 'twin');
  const ndviSnapshot = useSnapshot('/data/ndvi.json', isNdviSnapshot, lens === 'twin');
  const campusLayers = campusLayerSnapshot.data;
  const ndvi = ndviSnapshot.data;
  const [vegetationView, setVegetationView] = useState<VegetationView>(() => link?.kind === 'field' ? 'repeat' : 'latest');
  const [selectedNbsId, setSelectedNbsId] = useState<string | null>(null);
  const [liveSnapshot, setLive] = useState<Live | null>(null);
  const live = useMemo(() => {
    if (!liveSnapshot) return null;
    const time = Date.now();
    return { ...liveSnapshot, docks: currentLocalReadings(liveSnapshot.docks, time), road: currentLocalReadings(liveSnapshot.road, time) };
  }, [liveSnapshot, clock]);
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [dir, setDir] = useState<Directory | null>(null);
  const [dirStatus, setDirStatus] = useState<'loading' | 'error' | 'retrying'>('loading');
  const [dirAttempt, setDirAttempt] = useState(0);
  const [layers, setLayers] = useState<Set<Layer>>(() => new Set<Layer>(['b3d', 'nbs', 'green', 'water', 'flow']));
  const terrain = useSnapshot('/data/terrain-wetness.json', isTerrainWetnessSnapshot, lens === 'twin' && layers.has('drainage'));
  const hills = useSnapshot('/data/hill-terrain.json', isHillTerrainSnapshot, lens === 'twin' && layers.has('hills'));
  const chm = useSnapshot('/data/chm.json', isChmSnapshot, lens === 'twin');
  const lst = useSnapshot('/data/lst.json', isLstSnapshot, lens === 'twin');
  const flood = useSnapshot('/data/flood-risk.json', isFloodRiskSnapshot, lens === 'twin');
  const fieldPilot = useMemo(() => vegetationPilot(ndvi), [ndvi]);
  const field = link?.kind === 'field' && link.id === fieldPilot?.id ? fieldPilot : null;
  const archivedField = link?.kind === 'field' && !field && (ndvi || ndviSnapshot.error) ? findFieldEdition(link.id) : undefined;
  const destination = link?.kind === 'destination' ? DESTINATIONS.find(item => item.id === link.id) : undefined;
  const destinationEntry = destination && dir?.categories.flatMap(category => category.entries)
    .find(entry => destinationFor(entry)?.id === destination.id);
  const destinationFootprint = destinationEntry && campus?.buildings.features.find(f => f.properties.id === destination.footprint);
  useEffect(() => {
    const coord = field?.coord ?? (destinationFootprint && polygonCentroid(destinationFootprint.geometry.coordinates[0]));
    if (coord) setFocusCoord(prev => ({ coord, seq: (prev?.seq ?? 0) + 1, cells: field?.cells }));
  }, [field, destinationFootprint]);
  const showPlaceOrFieldMissing = link?.kind === 'destination'
    ? !destination || !!dir && !destinationEntry
    : link?.kind === 'field' && !!ndvi && !field && !archivedField;
  const libraryDock = live?.docks.data.find(dock => dock.id === '500304001');
  const toggleLayer = (k: Layer) => setLayers(prev => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });

  useEffect(() => {
    document.documentElement.lang = l === 'en' ? 'en' : 'zh-Hant';
  }, [l]);

  const needsDocks = lens === 'today' || lens === 'twin' || lens === 'move' || destination?.id === 'library';
  const dockConsumer = useRef(needsDocks);
  const refreshDocks = useRef<(() => void) | null>(null);
  useEffect(() => {
    dockConsumer.current = needsDocks;
    if (needsDocks) refreshDocks.current?.();
  }, [needsDocks]);

  // Each feed can render as soon as it arrives and has its own request deadline.
  useEffect(() => {
    const emptyRoad: Live['road'] = { data: [], meta: { source: 'Freeway Bureau VD (MOTC)', tier: 'unavailable', asOf: null } };
    const emptyDocks: Live['docks'] = { data: [], meta: { source: 'YouBike 2.0 station feed', tier: 'unavailable', asOf: null } };
    const applyDocks = (docks: Live['docks']) => setLive(prev => ({ ...prev, road: prev?.road ?? emptyRoad, docks }));
    const stopRoad = pollFeed(async signal => {
      const data = await fetchFeed<Pick<Live, 'road' | 'stationAqi'>>('/api/live', signal);
      if (!data || typeof data !== 'object') throw new Error('Invalid live feed');
      const now = Date.now();
      const road = isMeta(data.road?.meta) ? {
        data: readRoadRows(data.road.data, now),
        meta: {
          ...data.road.meta,
          asOf: instantMillis(data.road.meta.asOf) <= now ? data.road.meta.asOf : null,
        },
      } : emptyRoad;
      return { road, stationAqi: stationFeed(readStationObservation(data.stationAqi?.data), now) };
    }, data => setLive(prev => ({ docks: prev?.docks ?? emptyDocks, ...data })),
    () => setLive(prev => ({ docks: prev?.docks ?? emptyDocks, road: emptyRoad,
      stationAqi: prev?.stationAqi && { data: null, meta: { ...prev.stationAqi.meta, tier: 'unavailable' } },
    })));
    const stopDocks = pollFeed(async signal => {
      const rows = await fetchFeed<unknown[]>('https://apis.youbike.com.tw/json/station-yb2.json', signal, undefined, 15000);
      if (!Array.isArray(rows)) throw new Error('Invalid YouBike feed');
      const data = parseYouBike(rows);
      return data.length
        ? { data, meta: { ...emptyDocks.meta, tier: 'live' as const, asOf: latestObservation(data) } }
        : emptyDocks;
    }, applyDocks, () => applyDocks(emptyDocks), { active: () => dockConsumer.current });
    refreshDocks.current = stopDocks.refresh;
    const stopNews = pollFeed(async signal => {
      const result = await fetchFeed<NewsPayload>('/api/news', signal);
      if (!Array.isArray(result?.items) || !isMeta(result.meta) ||
          !['live', 'stale', 'unavailable'].includes(result.meta.tier)) throw new Error('Invalid news feed');
      const now = Date.now();
      const items = readNewsItems(result.items, now);
      if (result.items.length && !items.length) throw new Error('Invalid news items');
      const tier = !items.length ? 'unavailable' : result.meta.tier === 'live' &&
        isRecent(result.meta.asOf, now, 60 * 60e3) ? 'live' : 'stale';
      return { items, meta: { ...result.meta, tier }, stats: summarizeNews(items, now) } satisfies NewsPayload;
    }, setNews, () => setNews(prev => prev && { ...prev, meta: { ...prev.meta, tier: 'stale' } }));
    return () => {
      refreshDocks.current = null;
      stopRoad.stop();
      stopDocks.stop();
      stopNews.stop();
    };
  }, []);

  const selectNbs = (id: string) => {
    setSelectedBuildingId(null);
    setSelectedNbsId(id);
    const it = nbs?.items.find(x => x.id === id);
    if (it?.coord) setFocusCoord(prev => ({ coord: it.coord!, seq: (prev?.seq ?? 0) + 1 }));
    revealInspector();
  };
  const twin = useMemo(
    () => ({ campusLayers, eco, ndvi, terrain, hills, vegetationView, fieldCells: field?.cells, live, nbs, selectedNbsId, onSelectNbs: selectNbs, layers }),
    [campusLayers, eco, ndvi, terrain, hills, vegetationView, field, live, nbs, selectedNbsId, layers],
  );

  useEffect(() => {
    const id = setInterval(() => setClock(taipei(new Date())), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!today) return;
    const remaining = forecastExpiry(today) - Date.now();
    if (!(remaining > 0 && remaining <= TODAY_MAX_AGE_MS)) return;
    const id = setTimeout(() => setClock(taipei(new Date())), remaining);
    return () => clearTimeout(id);
  }, [today]);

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
          document.getElementById('lens-tab-find')?.click();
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

  useEffect(() => {
    document.documentElement.lang = l === 'en' ? 'en' : 'zh-Hant';
  }, [l]);

  useEffect(() => {
    const stopToday = pollFeed(async signal => {
      const payload = await fetchFeed<unknown>('/api/today', signal, 'no-cache');
      const bulletin = readTodayBulletin(payload, Date.now());
      if (!bulletin) throw new Error('Invalid Today bulletin');
      return bulletin;
    }, j => { setToday(j); setTodayErr(false); }, () => setTodayErr(true));
    return stopToday.stop;
  }, []);

  const needsDirectory = lens === 'find' || lens === 'twin' || selectedBuildingId !== null;
  useEffect(() => {
    if (!needsDirectory || dir) return;
    const controller = new AbortController();
    void fetchFeed<unknown>('/data/directory.json', controller.signal, dirAttempt ? 'no-cache' : undefined)
      .then(data => {
        if (!isDirectory(data)) throw new Error('Invalid directory');
        if (!controller.signal.aborted) setDir(data);
      })
      .catch(() => { if (!controller.signal.aborted) setDirStatus('error'); });
    return () => controller.abort();
  }, [dir, dirAttempt, needsDirectory]);

  // On phone the map sits under the panel: bring it into view so the action has visible feedback.
  // A tap on the phone map opens the inspector far up the panel: bring it into view so the tap visibly does something.
  const inspectFromMap = useRef(false);
  useEffect(() => {
    if (!selectedBuildingId || !inspectFromMap.current) return;
    inspectFromMap.current = false;
    revealInspector();
  }, [selectedBuildingId]);
  const mapReturn = useRef<HTMLElement | null>(null);
  const [hasMapReturn, setHasMapReturn] = useState(false);
  useEffect(() => {
    mapReturn.current = null;
    setHasMapReturn(false);
  }, [lens]);
  const showMap = (trigger?: HTMLElement) => {
    if (window.innerWidth >= 900) return;
    mapReturn.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setHasMapReturn(true);
    requestAnimationFrame(() => {
      const region = document.getElementById('map-region');
      region?.focus({ preventScroll: true });
      region?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  };
  const returnFromMap = () => {
    const previous = mapReturn.current;
    const target = previous?.isConnected && previous !== document.body
      ? previous
      : document.getElementById(`lens-tab-${lens}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    mapReturn.current = null;
    setHasMapReturn(false);
  };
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
    if (!name || !campus || name === selectedStopName) return;
    const s = campus.stops.features.find(f => f.properties.name === name);
    if (s) {
      setFocusCoord(prev => ({ coord: s.geometry.coordinates, stopRadius: true, seq: (prev?.seq ?? 0) + 1 }));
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

  const openSearchHit = (id: string) => {
    focusBuilding(id);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.inspector .xbtn')?.focus());
  };
  const tabs = useMemo(() => (['today', 'twin', 'power', 'move', 'find'] as Lens[]), []);

  const mapFirst = lens === 'today' || lens === 'twin';
  const fieldControls = field && (
    <div className="chips field-controls" role="group" aria-label={l === 'en' ? 'Compare satellite passes' : '比較衛星影像'}>
      {([['earlier', field.scenes[1].date], ['latest', field.scenes[0].date], ['repeat', l === 'en' ? 'Both passes' : '兩次皆下降']] as const).map(([view, label]) =>
        <button key={view} aria-pressed={vegetationView === view} onClick={() => {
          setVegetationView(view);
          if (!layers.has('green')) setLayers(previous => new Set([...previous, 'green']));
        }}>{label}</button>
      )}
    </div>
  );
  const mapRegion = (
    <div key="map" className="map-col" id="map-region" tabIndex={-1} role="region" aria-label={l === 'en' ? 'Campus map' : '校園地圖'}>
      <MapBoundary l={l}>
        <Suspense fallback={<div id="map" className="map map-loading" role="status">{l === 'en' ? 'Loading map…' : '載入地圖中…'}</div>}>
          <CampusMap
            appearance={appearance}
            lens={lens}
            l={l}
            campus={campus}
            selectedBuildingId={selectedBuildingId ?? destinationFootprint?.properties.id ?? null}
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
      {lens === 'twin' && (
        <div className="chips" role="group" aria-label={l === 'en' ? 'Map layers' : '圖層'}>
          {LAYERS.map(layer => (
            <button key={layer.k} id={`twin-layer-${layer.k}`} aria-pressed={layers.has(layer.k)} onClick={() => toggleLayer(layer.k)}>
              {pick(layer.t, l)}
            </button>
          ))}
        </div>
      )}
      {hasMapReturn && <button className="map-return" onClick={returnFromMap}>
        {l === 'en' ? 'Back to campus details' : '返回校園資訊'}
      </button>}
      <NewsTicker news={news} l={l} />
    </div>
  );

  return (
    <div className="app">
      <div className="app-head">
        <header className="bar">
          <div className="brand">中央大學 <span>NCU Twin</span> <small className="release-version">v{version}</small></div>
          <div>
            <a className="city-link" href={'/?city=taoyuan&lang=' + (l === 'en' ? 'en' : 'zh-Hant')}>
              {l === 'en' ? 'Taoyuan' : '桃園'}
            </a>
            <span className="clock">{clock.date} {clock.hm} TPE</span>
            <button className="lang" onClick={() => {
              const next = l === 'en' ? 'zh' : 'en';
              if (link) history.replaceState(history.state, '', campusLinkUrl(link, next));
              setL(next);
            }} aria-label={l === 'en' ? 'Switch to Traditional Chinese' : '切換英文'}>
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
          <nav className="tabs" role="tablist" aria-label={l === 'en' ? 'Campus views' : '校園檢視'} onKeyDown={e => {
            const current = tabs.indexOf(lens);
            const next = e.key === 'ArrowRight' ? (current + 1) % tabs.length
              : e.key === 'ArrowLeft' ? (current + tabs.length - 1) % tabs.length
              : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
            if (next === null) return;
            e.preventDefault();
            if (tabs[next] !== lens) exitLink(tabs[next]);
            document.getElementById(`lens-tab-${tabs[next]}`)?.focus();
          }}>
            {tabs.map((k, i) => (
              <button key={k} id={`lens-tab-${k}`} role="tab" tabIndex={lens === k ? 0 : -1} aria-controls={`lens-panel-${k}`} aria-keyshortcuts={`Alt+${i + 1}`} aria-selected={lens === k} onClick={() => { if (k !== lens) exitLink(k); }}>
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
              onKeyDown={e => {
                if (e.key === 'Escape') setQuery('');
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && searchHits.length) {
                  e.preventDefault();
                  openSearchHit(searchHits[0].properties.id);
                }
              }}
              placeholder={l === 'en' ? 'Search mapped buildings…' : '搜尋有地圖的建物…'}
              aria-label={l === 'en' ? 'Find campus building' : '搜尋校內建物'}
            />
          </div>
        </div>

        {campusSnapshot.error && <SnapshotNotice message={['Campus map records unavailable.', '校園圖資暫時無法載入。']} retry={campusSnapshot.retry} l={l} />}
        {query.trim() && campus && !searchHits.length && (
          <p className="note" role="status">{l === 'en' ? 'No mapped building matches.' : '找不到符合的地圖建物。'}</p>
        )}
        {searchHits.length > 0 && (
          <ul className="search-hits">
            {searchHits.map(f => (
              <li key={f.properties.id}>
                <button onClick={() => openSearchHit(f.properties.id)}>
                  <span>{f.properties.name}{(BUILDING_IDENTITIES.get(f.properties.id)?.en ?? f.properties.name_en) && ` · ${BUILDING_IDENTITIES.get(f.properties.id)?.en ?? f.properties.name_en}`}</span>
                  <small>{f.properties.area_m2} m²{f.properties.kwp ? ` · ${Math.round(f.properties.kwp)} kWp` : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        )}

      </div>

      {mapFirst && mapRegion}

      <section key="details" className="panel">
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
            onClose={() => {
              setSelectedBuildingId(null);
              document.querySelector<HTMLInputElement>('.search-wrap input')?.focus();
            }}
            l={l}
          />
        )}

        {tabs.filter(k => k !== lens).map(k => (
          <div key={k} id={`lens-panel-${k}`} role="tabpanel" aria-labelledby={`lens-tab-${k}`} hidden />
        ))}
        <div id={`lens-panel-${lens}`} role="tabpanel" aria-labelledby={`lens-tab-${lens}`}>
        {showPlaceOrFieldMissing && <p className="note" role="status">{link?.kind === 'field'
          ? (l === 'en' ? 'This field card belongs to an unavailable satellite edition.' : '此現勘卡使用的衛星影像版本已無法取得。')
          : (l === 'en' ? 'This destination link is unavailable. Search the official directory below.' : '此目的地連結無法使用。請搜尋下方官方名錄。')}</p>}
        {link && destinationEntry && <DestinationDetails link={link} entry={destinationEntry} mapAvailable={!!destinationFootprint}
          l={l} onClose={() => exitLink('find')} onMap={trigger => {
            setSelectedBuildingId(null);
            if (destinationFootprint) setFocusCoord(prev => ({
              coord: polygonCentroid(destinationFootprint.geometry.coordinates[0]), seq: (prev?.seq ?? 0) + 1,
            }));
            showMap(trigger);
          }}
          dock={libraryDock ? { ...libraryDock, time: taipei(new Date(libraryDock.at)).hm } : null} />}
        {archivedField && <ArchivedFieldDetails edition={archivedField} l={l} />}
        {field && <FieldDetails key={field.id} area={field} view={vegetationView} l={l} onClose={() => exitLink('twin')} onMap={trigger => {
          setFocusCoord(previous => ({ coord: field.coord, cells: field.cells, seq: (previous?.seq ?? 0) + 1 }));
          if (!layers.has('green')) setLayers(previous => new Set([...previous, 'green']));
          showMap(trigger);
        }}>{fieldControls}</FieldDetails>}

        {lens === 'today' && (
          <TodayLens t={today} err={todayErr} campus={campus} live={live} news={news} onSelectBuilding={focusBuilding} l={l} />
        )}
        {lens === 'twin' && ndviSnapshot.error && (
          <div className="feed-notice">
            <p role="status">{l === 'en' ? 'Satellite comparison unavailable.' : '衛星影像比較暫時無法載入。'}</p>
            <button onClick={ndviSnapshot.retry}>{l === 'en' ? 'Retry' : '重試'}</button>
          </div>
        )}
        {lens === 'twin' && ecoSnapshot.error && <SnapshotNotice message={['Water and wildlife records unavailable.', '水系與物種紀錄暫時無法載入。']} retry={ecoSnapshot.retry} l={l} />}
        {lens === 'twin' && nbsSnapshot.error && <SnapshotNotice message={['Nature-based solutions survey unavailable.', '自然解方調查暫時無法載入。']} retry={nbsSnapshot.retry} l={l} />}
        {lens === 'twin' && (
          <TwinLens
            fieldPilot={fieldPilot}
            onOpenField={id => openLink({ kind: 'field', id })}
            eco={eco}
            campusLayers={campusLayers}
            layerError={campusLayerSnapshot.error}
            onRetryLayers={campusLayerSnapshot.retry}
            ndvi={ndvi}
            terrain={terrain.data}
            hills={hills.data}
            chm={chm.data}
            lst={lst.data}
            flood={flood.data}
            vegetationView={vegetationView}
            onVegetationView={setVegetationView}
            live={live}
            campus={campus}
            dir={dir}
            nbs={nbs}
            selectedNbsId={selectedNbsId}
            onSelectNbs={selectNbs}
            layers={layers}
            onFocusCoord={(coord, trigger) => { setFocusCoord(prev => ({ coord, seq: (prev?.seq ?? 0) + 1 })); showMap(trigger); }}
            onShowMap={showMap}
            l={l}
          />
        )}
        {lens === 'find' && (
          <FindLens
            dir={dir} status={dirStatus}
            onOpenDestination={id => openLink({ kind: 'destination', id })}
            hasFootprint={id => campus?.buildings.features.some(f => f.properties.id === id) === true}
            onRetry={() => { setDirStatus('retrying'); setDirAttempt(n => n + 1); }}
            onFocusBuilding={(id, trigger) => { focusBuilding(id); showMap(trigger); }}
            l={l}
          />
        )}
        {lens === 'power' && (
          <PowerLens
            today={today}
            solar={solarSnapshot.data}
            solarError={solarSnapshot.error}
            retrySolar={solarSnapshot.retry}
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
            onSelectStop={(name, trigger) => {
              focusStop(name);
              if (selectedStopName !== name) showMap(trigger);
            }}
            live={live}
            onFocusCoord={(coord, trigger) => { setFocusCoord(prev => ({ coord, seq: (prev?.seq ?? 0) + 1 })); showMap(trigger); }}
            l={l}
          />
        )}
        {lens === 'today' && (
          <button className="tomap" onClick={e => showMap(e.currentTarget)}>{l === 'en' ? '↑ Back to map' : '↑ 返回地圖'}</button>
        )}
        </div>

        <p className="note">
          {l === 'en'
            ? 'Independent open-data prototype; not an official NCU system.'
            : '以開放資料建置之獨立原型，非中央大學官方系統。'}{' '}
          © OpenStreetMap contributors.
        </p>
      </section>

      {!mapFirst && mapRegion}
    </div>
  );
}
