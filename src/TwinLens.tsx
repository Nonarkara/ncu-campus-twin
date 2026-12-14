// Twin lens: what the campus holds and what flows through it — green cover, water, wildlife, docks, roads, built volume.
// Every row carries its source, tier and age; a feed that fails renders no row.
import { STUDENT_HEIGHT, STUDENT_LIMIT, WALK_SPEED, type CampusLayers } from './shared/campus-layers';
import { Fragment, useMemo } from 'react';
import { repeatedVegetationAreas, fieldAreaId } from './shared/vegetation';
import { archivedFieldReference, findFieldEdition } from './shared/field-editions';
import type { Meta } from './shared/today';
import type { Live } from './shared/live';
import { SLOW_KMH, DOCK_EN } from './shared/live';
import type { CampusData } from './shared/campus';
import type { Directory } from './shared/directory';
import type { TerrainWetnessSnapshot, HillTerrainSnapshot, ChmSnapshot, LstSnapshot, FloodRiskSnapshot } from './shared/snapshots';
import { NbsGallery, type NbsDataset } from './NbsInspector';

import type { FeatureCollection, Polygon } from 'geojson';

type L = 'en' | 'zh';
export type Layer = 'green' | 'water' | 'drainage' | 'hills' | 'district' | 'bio' | 'flow' | 'b3d' | 'nbs' | 'students' | 'parking';
export const LAYERS: { k: Layer; t: [string, string] }[] = [
  { k: 'b3d', t: ['3D', '立體'] },
  { k: 'nbs', t: ['NbS', '自然解方'] },
  { k: 'green', t: ['Green', '綠覆'] },
  { k: 'water', t: ['Water', '水系'] },
  { k: 'drainage', t: ['Drainage proxy', '排水代理'] },
  { k: 'hills', t: ['Hills', '山丘地形'] },
  { k: 'district', t: ['District', '行政區界'] },
  { k: 'flow', t: ['Flow', '交通'] },
  { k: 'bio', t: ['Wildlife', '物種'] },
  { k: 'students', t: ['Students · sim', '學生・模擬'] },
  { k: 'parking', t: ['Parking', '停車'] },
];

const pick = (p: readonly [string, string], l: L) => (l === 'en' ? p[0] : p[1]);
const TIER: Record<string, string> = { live: '即時', observed: '觀測', fetched: '擷取', snapshot: '快照', checked: '查核', modeled: '模式', unavailable: '無資料', 'live-snapshot': '快照' };
const age = (iso: string | null, l: L) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (Number.isNaN(m)) return iso;
  if (m < 1) return l === 'en' ? 'now' : '剛剛';
  if (m < 120) return l === 'en' ? `${m}m ago` : `${m} 分前`;
  if (m < 2880) return l === 'en' ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 60)} 時前`;
  return iso.slice(0, 10);
};
// Relative age ('5m ago') only for values meant to be current. Snapshots, records and surveys show their own date.
const REL = new Set(['live', 'forecast', 'modeled']);
const M = ({ m, l }: { m: { source: string; tier: string; asOf: string | null }; l: L }) => (
  <span>{m.source} · {l === 'en' ? m.tier : TIER[m.tier] ?? m.tier} ·{' '}
    <span className="nb">{REL.has(m.tier) ? age(m.asOf, l) : (m.asOf ?? '—').slice(0, 10)}</span>
  </span>
);
/** Newest NLSC survey month (MDATE YYYYMM) among measured footprints, as an ISO date: the age of the heights, not of our download. */
const surveyMonth = (blds: CampusData['buildings']['features']) => {
  const m = blds.map(b => b.properties.height_mdate).filter((x): x is string => !!x && /^\d{6}$/.test(x)).sort().at(-1);
  return m ? `${m.slice(0, 4)}-${m.slice(4)}-01` : null;
};
const n0 = (v: number) => v.toLocaleString('en-US');
/** 16-point compass from a downslope bearing in degrees (clockwise from north). */
const COMPASS16: [string, string][] = [
  ['N', '北'], ['NNE', '北東北'], ['NE', '東北'], ['ENE', '東北東'], ['E', '東'], ['ESE', '東南東'], ['SE', '東南'], ['SSE', '南南東'],
  ['S', '南'], ['SSW', '南南西'], ['SW', '西南'], ['WSW', '西南西'], ['W', '西'], ['WNW', '西北西'], ['NW', '西北'], ['NNW', '北西北'],
];
const compass = (deg: number | null, l: L) =>
  deg === null ? '—' : COMPASS16[Math.round(deg / 22.5) % 16][l === 'en' ? 0 : 1];

const CLASS: Record<string, [string, string]> = {
  Insecta: ['insects', '昆蟲'], Aves: ['birds', '鳥類'], Magnoliopsida: ['flowering plants', '雙子葉植物'], Liliopsida: ['monocots', '單子葉植物'],
  Polypodiopsida: ['ferns', '蕨類'], Arachnida: ['spiders', '蛛形'], Gastropoda: ['snails', '螺貝'], Amphibia: ['amphibians', '兩生類'], Testudines: ['turtles', '龜鱉'],
};

export interface Eco {
  meta: Meta & { fetchedAt?: string };
  water?: FeatureCollection;
  onCampusWater: { name: string; k: string }[];
  parking: { features: { properties: { k: string; capacity: number | null } }[] };
  bio: { records: number; species: number; byClass: Record<string, number>; datasets: Record<string, number>; years: [number, number]; pinned: number; pinRule: string;
    pins?: FeatureCollection;
    top: { sci: string; vn: string | null; n: number }[] };
}
type Variation = 'higher' | 'lower' | 'other';
type CellCounts = { comparable: number; higher: number; lower: number; other: number };
export type VegetationView = 'latest' | 'repeat' | 'earlier';
export interface Ndvi {
  meta: Meta & { scenes: { id: string; date: string; sourceUrl?: string }[]; repeatScene?: { id: string; date: string; sourceUrl?: string }; threshold?: number; resolutionM?: number };
  green_share_now: number;
  green_share_prev: number;
  cells_in_campus: number;
  cells_compared: number;
  latest?: CellCounts;
  repeat?: CellCounts;
  grid: FeatureCollection<Polygon, { v: number; p: number; d: number; r?: number | null; shift?: Variation; repeated?: Variation | null }>;
}

export function vegetationPilot(ndvi: Ndvi | null) {
  const meta = ndvi?.meta;
  if (!ndvi || !meta?.repeatScene || meta.resolutionM !== 20 || meta.threshold == null || meta.scenes.length !== 2) return null;
  const threshold = meta.threshold;
  const [area] = repeatedVegetationAreas(ndvi.grid.features);
  if (!area || !area.cells.every(cell => {
    const { r, d } = cell.properties;
    return r != null && r <= -threshold && d <= -threshold;
  })) return null;
  const scenes = [meta.scenes[0], meta.repeatScene, meta.scenes[1]];
  const id = fieldAreaId(scenes.map(scene => scene.id), threshold, area.cells);
  const edition = findFieldEdition(id);
  const coord = edition ? archivedFieldReference(edition, scenes, threshold, area.cells) : area.coord;
  if (!coord) return null;
  return { ...area, coord, scenes, threshold, id, edition };
}

export function TwinLens({ fieldPilot, onOpenField, eco, campusLayers, layerError, onRetryLayers, ndvi, terrain, hills, chm, lst, flood, vegetationView, onVegetationView, live, campus, dir, nbs, selectedNbsId, onSelectNbs, layers, onFocusCoord, onShowMap, l }: {
  fieldPilot: ReturnType<typeof vegetationPilot>; onOpenField: (id: string) => void;
  campusLayers: CampusLayers | null; layerError: boolean; onRetryLayers: () => void;
  eco: Eco | null; ndvi: Ndvi | null; terrain: TerrainWetnessSnapshot | null;
  hills: HillTerrainSnapshot | null; chm: ChmSnapshot | null; lst: LstSnapshot | null; flood: FloodRiskSnapshot | null;
  vegetationView: VegetationView; onVegetationView: (view: VegetationView) => void;
  live: Live | null; campus: CampusData | null; dir: Directory | null;
  nbs: NbsDataset | null; selectedNbsId: string | null; onSelectNbs: (id: string) => void;
  layers: Set<Layer>; onFocusCoord?: (coord: [number, number], trigger?: HTMLButtonElement) => void; onShowMap: (trigger: HTMLButtonElement) => void; l: L;
}) {
  const delta = ndvi ? Math.round((ndvi.green_share_now - ndvi.green_share_prev) * 10) / 10 : null;
  const ndviShift = vegetationView === 'earlier' ? null : ndvi?.[vegetationView];
  const repeatScene = ndvi?.meta.repeatScene;
  const inspectionAreas = useMemo(() => repeatScene && ndvi?.meta.resolutionM === 20
    ? repeatedVegetationAreas(ndvi.grid.features).slice(0, 3) : [], [ndvi, repeatScene]);
  const blds = campus?.buildings.features ?? [];
  const measured = blds.filter(b => b.properties.height_tier === 'observed' && (b.properties.height_m ?? 0) > 0);
  const flatBlds = blds.length - measured.length;
  const maxH = Math.max(0, ...measured.map(b => b.properties.height_m ?? 0));
  const hMeta = campus?.meta.heights
    ? { source: campus.meta.heights.source, tier: 'observed', asOf: surveyMonth(blds) ?? campus.meta.heights.fetchedAt }
    : campus ? { source: 'OpenStreetMap', tier: campus.meta.tier, asOf: campus.meta.fetchedAt } : null;
  const ecoMeta = eco ? { source: 'OpenStreetMap', tier: 'snapshot', asOf: eco.meta.fetchedAt ?? null } : null;
  const main = live?.road.data.filter(f => f.kind === 'main') ?? [];
  const exits = live?.road.data.filter(f => f.kind === 'exit') ?? [];
  const seats = (dir?.categories.flatMap(c => c.entries) ?? [])
    .filter(e => e.capacity?.unit === 'seats' && !(e.note ?? '').startsWith('STALE')).sort((a, b) => b.capacity!.value - a.capacity!.value);
  const bioMeta = eco ? { source: 'GBIF', tier: 'observed', asOf: `${eco.bio.years[0]}–${eco.bio.years[1]}` } : null;
  const dirMeta = dir ? { source: 'ncu.edu.tw', tier: 'checked', asOf: dir.meta.asOf } : null;
  const classes = eco ? Object.entries(eco.bio.byClass).filter(([k]) => CLASS[k]).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];

  return (
    <>
      {ndvi && (
        <div className="hero" lang={l === 'zh' ? 'zh-Hant' : 'en'}>
          <b>{ndvi.green_share_now}<small>%</small></b>
          <p>
            {l === 'en' ? 'of compared cells meet the vegetation threshold, ' : <span lang="zh-Hant">有效網格達植被門檻，</span>}
            <span className={delta !== null && delta <= -2 ? 'observed-loss' : ''}>
              {delta !== null && (delta > 0 ? '+' : '')}{delta}{' '}
              {l === 'en'
                ? <>pts vs <span className="nb">{ndvi.meta.scenes[1].date}</span></>
                : <>個百分點（對比 <span className="nb">{ndvi.meta.scenes[1].date}</span>）</>}
            </span>
            <br /><small className="meta">{ndvi.meta.source} · {l === 'en' ? 'observed' : '觀測'} · {ndvi.meta.asOf}</small>
          </p>
        </div>
      )}

      {layerError && (
        <div className="feed-notice">
          <p role="status">{l === 'en' ? 'Student paths and parking unavailable.' : '學生路徑與停車圖層暫時無法載入。'}</p>
          <button onClick={onRetryLayers}>{l === 'en' ? 'Retry' : '重試'}</button>
        </div>
      )}
      {campusLayers && layers.has('students') && (
        <p className="meta">
          {l === 'en'
            ? `${Math.min(STUDENT_LIMIT, campusLayers.paths.features.length)} simulated walkers · ${STUDENT_HEIGHT} m tall · ${WALK_SPEED} m/s · mapped paths, no observed headcount`
            : `${Math.min(STUDENT_LIMIT, campusLayers.paths.features.length)} 位模擬行人・高 ${STUDENT_HEIGHT} 公尺・每秒 ${WALK_SPEED} 公尺・依圖資路徑，無實測人數`}
        </p>
      )}
      {ndvi && ndviShift && (
        <div className="ndvi-bar">
          {repeatScene && layers.has('green') && (
            <div className="seg" role="group" aria-label={l === 'en' ? 'Vegetation comparison' : '植被比較'}>
              <button aria-pressed={vegetationView === 'latest'} onClick={() => onVegetationView('latest')}>{l === 'en' ? 'Latest pass' : '最新影像'}</button>
              <button aria-pressed={vegetationView === 'repeat'} onClick={() => onVegetationView('repeat')}>{l === 'en' ? 'Repeat change' : '重複變化'}</button>
            </div>
          )}
          <div className="ndvi-track" aria-hidden="true">
            <span className={`ndvi-g w-${Math.round(ndviShift.higher / ndviShift.comparable / 0.1) * 10}`} />
            <span className={`ndvi-s w-${Math.round(ndviShift.other / ndviShift.comparable / 0.1) * 10}`} />
            <span className={`ndvi-l w-${Math.round(ndviShift.lower / ndviShift.comparable / 0.1) * 10}`} />
          </div>
          <p className="meta">
            {l === 'en'
              ? `↑ ${ndviShift.higher} higher · ${ndviShift.other} other · ↓ ${ndviShift.lower} lower`
              : `↑ ${ndviShift.higher} 上升・${ndviShift.other} 其他・↓ ${ndviShift.lower} 下降`}
            {' · '}{l === 'en' ? `${n0(ndviShift.comparable)}/${n0(ndvi.cells_in_campus)} cells` : `${n0(ndviShift.comparable)}/${n0(ndvi.cells_in_campus)} 格`}
            <br />
            {l === 'en' ? '20 m cells · NDVI change ≥ ' : '20 公尺網格・NDVI 變化量 ≥ '}{ndvi.meta.threshold}
            {vegetationView === 'repeat' && repeatScene && <>
              {' · '}{l === 'en' ? 'both 2026 passes' : '兩次 2026 年影像'}{' '}
              <span className="nb">{repeatScene.date}</span> / <span className="nb">{ndvi.meta.asOf}</span>
            </>}
          </p>
        </div>
      )}
      {vegetationView === 'repeat' && layers.has('green') && inspectionAreas.length > 0 && (
        <section aria-label={l === 'en' ? 'Vegetation field checks' : '植被現勘清單'}>
          <h2 className="h">{l === 'en' ? 'Field checks · repeated decline' : '現勘重點・重複下降'}</h2>
          <ul className="steady inspection-areas">
            {inspectionAreas.map(area => (
              <li key={area.coord.join(',')}>
                <span>{l === 'en'
                  ? `${area.cellCount} adjacent cells · ~${n0(area.cellCount * 400)} m² of grid`
                  : `${area.cellCount} 個相鄰網格・約 ${n0(area.cellCount * 400)} 平方公尺`}</span>
                <button className="inline-jump" onClick={event => onFocusCoord?.(area.coord, event.currentTarget)}>
                  {l === 'en' ? 'Locate' : '定位'} ›
                </button>
              </li>
            ))}
          </ul>
          {fieldPilot && <button className="inline-jump" onClick={() => onOpenField(fieldPilot.id)}>
            {l === 'en' ? 'Open field card for largest area' : '查看最大區域的現勘卡'} ›
          </button>}
          <p className="meta">{l === 'en' ? 'Vegetation signal declined in both passes. Check the cause on site.' : '兩次影像皆顯示植被訊號下降，成因需現地查證。'}</p>
        </section>
      )}
      <button className="tomap" onClick={e => onShowMap(e.currentTarget)}>{l === 'en' ? '↑ Back to map' : '↑ 返回地圖'}</button>

      {(main.length > 0 || exits.length > 0 || (live && live.docks.data.length > 0)) && live && (
        <>
          <h2 className="h">{l === 'en' ? 'Live sensors' : '即時感測'}</h2>
          <div className="kpi-grid">
            {main.length > 0 && (
              <div className="kpi">
                <span className="kpi-lbl">{l === 'en' ? 'Freeway 1 · Zhongli IC' : '國道 1 號・中壢'}</span>
                <div className="kpi-val">
                  {main.map((f, i) => (
                    <Fragment key={f.id}>
                      {i > 0 && ' · '}
                      <button className={`inline-jump ${f.speed !== null && f.speed < SLOW_KMH ? 'act' : ''}`}
                        onClick={e => onFocusCoord?.([f.lon, f.lat], e.currentTarget)}>
                        {f.dir === 'S' ? (l === 'en' ? 'S ' : '南 ') : (l === 'en' ? 'N ' : '北 ')}{f.speed ?? '—'}
                      </button>
                    </Fragment>
                  ))} <small className="kpi-meta">km/h</small>
                </div>
                <span className="kpi-meta"><M m={live.road.meta} l={l} /></span>
              </div>
            )}
            {exits.length > 0 && (
              <div className="kpi">
                <span className="kpi-lbl">{l === 'en' ? 'Zhongli exit ramps' : '中壢出口匝道'}</span>
                <div className="kpi-val">
                  {exits.map((f, i) => (
                    <Fragment key={f.id}>
                      {i > 0 && ' + '}
                      <button className="inline-jump" onClick={e => onFocusCoord?.([f.lon, f.lat], e.currentTarget)}>
                        {n0(Math.round(f.vph / 60))}
                      </button>
                    </Fragment>
                  ))} <small className="kpi-meta">{l === 'en' ? 'veh/min' : '輛/分'}</small>
                </div>
                <span className="kpi-meta">{l === 'en' ? 'Last 1 min · Zhongli area' : '近 1 分鐘・中壢區'}</span>
              </div>
            )}
            {live.docks.data.length > 0 && (
              <div className="kpi wide">
                <span className="kpi-lbl">{l === 'en' ? 'YouBike bikes / docks' : '校內 YouBike 車輛／車柱'}</span>
                <div className="kpi-val sm">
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
                </div>
                <span className="kpi-meta"><M m={live.docks.meta} l={l} /></span>
              </div>
            )}
          </div>
        </>
      )}

      <h2 className="h">{l === 'en' ? 'Campus inventory' : '校園基線盤點'}</h2>
      <dl className="rows">
        {campus && hMeta && (
          <div>
            <dt>{l === 'en' ? '3D volume' : '建物量體'}</dt>
            <dd>
              <b>{blds.length}</b> {l === 'en' ? 'buildings' : '棟'} · {measured.length} {l === 'en' ? 'NLSC LiDAR' : '棟光達實測'}{maxH > 0 && ` · ${l === 'en' ? 'max' : '最高'} ${maxH.toFixed(1)} m`} ({flatBlds} {l === 'en' ? 'flat' : '平面'})
              <small><M m={hMeta} l={l} /></small>
            </dd>
          </div>
        )}
        {eco && ecoMeta && (
          <div>
            <dt>{l === 'en' ? 'Waterways' : '校內水系'}</dt>
            <dd>
              {eco.onCampusWater.map(w => w.name).join(' · ')}
              <small><M m={ecoMeta} l={l} /></small>
            </dd>
          </div>
        )}
        {layers.has('drainage') && terrain && (
          <div>
            <dt>{l === 'en' ? 'Drainage proxy (TWI)' : '排水代理指標（TWI）'}</dt>
            <dd>
              <b>{n0(terrain.summary.cells)}</b> {l === 'en' ? 'modeled cells near campus' : '格校園周邊模式網格'}
              <small>
                {terrain.meta.source} · {l === 'en' ? 'modeled on' : '模式處理'} {terrain.meta.asOf} ·{' '}
                {l === 'en' ? '30 m nominal spacing · higher index indicates stronger terrain convergence' : '標稱網格 30 公尺・指數越高代表地形匯流傾向越強'}
              </small>
            </dd>
          </div>
        )}
        {layers.has('hills') && hills && (
          <div>
            <dt>{l === 'en' ? 'Hills & catchment' : '山丘與集水區'}</dt>
            <dd>
              <b>{hills.summary.campusElevationMinM}–{hills.summary.campusElevationMaxM} m</b>{' '}
              {l === 'en' ? 'across campus · mean' : '校園高度範圍・平均'}{' '}
              <b>{hills.summary.campusElevationMeanM} m</b>
              <small>
                {l === 'en'
                  ? `${hills.summary.elevationMinM}–${hills.summary.elevationMaxM} m in the surveyed area (${hills.summary.reliefM} m relief, highest cell at the south edge) · campus ground falls mainly ${compass(hills.summary.campusDownslopeBearingDeg, l)} · only ${hills.summary.upstreamExternalAreaKm2} km² outside campus drains through it — campus sheds water outward`
                  : `調查區 ${hills.summary.elevationMinM}–${hills.summary.elevationMaxM} 公尺（高差 ${hills.summary.reliefM} 公尺，最高格位於南緣）・校園地面主要向${compass(hills.summary.campusDownslopeBearingDeg, l)}傾斜・校園外僅 ${hills.summary.upstreamExternalAreaKm2} 平方公里逕流流經校園——校園向外排水`}
                <br />{hills.meta.source} · {l === 'en' ? 'modeled on' : '模式處理'} {hills.meta.asOf} ·{' '}
                {l === 'en' ? 'Copernicus 30 m surface, published ~90 m · D8 flow routing' : 'Copernicus 30 公尺地表，約 90 公尺發布・D8 逕流路由'}
              </small>
            </dd>
          </div>
        )}
        {chm && (
          <div>
            <dt>{l === 'en' ? 'Canopy height (CHM)' : '樹冠高度（CHM）'}</dt>
            <dd>
              <b>{n0(chm.meta.combined.cells)}</b> {l === 'en' ? 'cells (10 m) · tallest' : '格（10 公尺）・最高'} <b>{chm.meta.combined.max_m.toFixed(1)} m</b>
              <small>
                {l === 'en'
                  ? `trees to ${chm.meta.vegetation.max_m.toFixed(1)} m · structures to ${chm.meta.structure.max_m.toFixed(1)} m`
                  : `樹木最高 ${chm.meta.vegetation.max_m.toFixed(1)} 公尺・建築最高 ${chm.meta.structure.max_m.toFixed(1)} 公尺`}
                <br />{chm.meta.source} · {l === 'en' ? 'modeled on' : '模式處理'} {chm.meta.fetchedAt.slice(0, 10)}
              </small>
            </dd>
          </div>
        )}
        {lst && lst.meta.lst_mean_c !== null && (
          <div>
            <dt>{l === 'en' ? 'Surface temperature (LST)' : '地表溫度（LST）'}</dt>
            <dd>
              <b>{lst.meta.lst_mean_c.toFixed(1)} °C</b> {l === 'en' ? 'mean' : '平均'} · {lst.meta.lst_min_c?.toFixed(1)}–{lst.meta.lst_max_c?.toFixed(1)} °C
              <small>{lst.meta.source} · {l === 'en' ? 'modeled on' : '模式處理'} {lst.meta.fetchedAt.slice(0, 10)} · {n0(lst.meta.cells_valid)} cells (30 m)</small>
            </dd>
          </div>
        )}
        {flood && (
          <div>
            <dt>{l === 'en' ? 'Flood-risk proxy' : '洪水風險代理指標'}</dt>
            <dd>
              <b>{n0(flood.campus_summary.risk_distribution.high)}</b> {l === 'en' ? 'high cells of' : '高風險格（共'} {n0(flood.campus_summary.cells)} {l === 'en' ? '' : '格）'} · {l === 'en' ? 'mean risk' : '平均風險'} <b>{flood.campus_summary.risk_mean.toFixed(2)}</b>
              <small>
                {l === 'en' ? 'TWI + 72 h rain weighting — relative susceptibility proxy, not a hydraulic model. ' : 'TWI 加 72 小時雨量加權——相對易淹代理指標，非水力模型。'}
                {flood.meta.source} · {l === 'en' ? 'modeled on' : '模式處理'} {flood.meta.fetchedAt.slice(0, 10)}
              </small>
            </dd>
          </div>
        )}
        {eco && bioMeta && (
          <div>
            <dt>{l === 'en' ? 'Wildlife' : '生態物種'}</dt>
            <dd>
              <b>{n0(eco.bio.species)}</b> {l === 'en' ? 'species' : '種'} · {classes.slice(0, 3).map(([k, v]) => `${v} ${pick(CLASS[k], l)}`).join(' · ')}
              <small><M m={bioMeta} l={l} /> · {n0(eco.bio.records)} {l === 'en' ? 'records' : '筆'} ({eco.bio.pinned} {l === 'en' ? 'pinned' : '標點'})</small>
            </dd>
          </div>
        )}
        {seats.length > 0 && dirMeta && (
          <div>
            <dt>{l === 'en' ? 'Seating' : '公開座位'}</dt>
            <dd>
              {seats.slice(0, 3).map(e => `${(e.zh ?? '').replace(/\s*\(.*\)$/, '')} ${n0(e.capacity!.value)}`).join(' · ')}
              <small><M m={dirMeta} l={l} /></small>
            </dd>
          </div>
        )}
        {campusLayers && (
          <div>
            <dt>{l === 'en' ? 'Parking' : '停車區'}</dt>
            <dd>
              {campusLayers.parking.features.length} {l === 'en' ? 'mapped places' : '處圖資紀錄'}
              <small>
                OpenStreetMap · {campusLayers.meta.asOf} · {l === 'en' ? 'mapped capacity:' : '登錄容量：'}{' '}
                {n0(campusLayers.parking.features.reduce((sum, feature) => sum +
                  (feature.properties.kind === 'bicycle_parking' ? feature.properties.capacity ?? 0 : 0), 0))}
                {' '}{l === 'en' ? 'bicycle spaces at tagged sites' : '個自行車位（有標註者）'}
              </small>
            </dd>
          </div>
        )}
      </dl>

      {nbs && <NbsGallery dataset={nbs} selectedId={selectedNbsId} onSelect={onSelectNbs} l={l} />}

      {eco && (
        <details className="off">
          <summary>{l === 'en' ? 'Most-recorded species ›' : '紀錄最多的物種 ›'}</summary>
          <ul className="steady">
            {eco.bio.top.slice(0, 8).map(s => (
              <li key={s.sci}><span>{s.vn ?? s.sci} <i>{s.sci}</i></span><b>{s.n}</b></li>
            ))}
          </ul>
        </details>
      )}
      {ndvi && (
        <p className="note">
          {l === 'en'
            ? 'NDVI measures a vegetation signal. The cover threshold is 0.4. Repeat change uses two 2026 passes against the same 2025 reference. Check the site before assigning a cause.'
            : 'NDVI 反映植被訊號，植被門檻為 0.4。重複變化為兩次 2026 年影像對比同一張 2025 年影像。成因須現地查證。'}{' '}
          <a href="https://sentiwiki.copernicus.eu/web/s2-processing" target="_blank" rel="noopener noreferrer">{l === 'en' ? 'Sentinel-2 method' : 'Sentinel-2 處理方法'}</a>
          {[...ndvi.meta.scenes, ...(repeatScene ? [repeatScene] : [])]
            .filter(scene => scene.sourceUrl).sort((a, b) => a.date.localeCompare(b.date)).map(scene => (
              <Fragment key={scene.id}>{' · '}<a href={scene.sourceUrl} target="_blank" rel="noopener noreferrer">{scene.date}</a></Fragment>
            ))}
        </p>
      )}
    </>
  );
}
