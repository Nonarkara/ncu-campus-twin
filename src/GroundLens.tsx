// Ground lens: what the campus ground tells us — NDVI time series, canopy, thermal, surface change.
// Every row carries its source, tier and age; a feed that fails renders no row.
import { Fragment } from 'react';
import type { Meta } from './shared/today';
import type { Ndvi } from './TwinLens';
import type { CampusData } from './shared/campus';

type L = 'en' | 'zh';

const pick = (p: readonly [string, string], l: L) => (l === 'en' ? p[0] : p[1]);
const TIER: Record<string, string> = { live: '即時', observed: '觀測', fetched: '擷取', snapshot: '快照', checked: '查核', modeled: '模式', unavailable: '無資料' };
const age = (iso: string | null, l: L) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (Number.isNaN(m)) return iso;
  if (m < 1) return l === 'en' ? 'now' : '剛剛';
  if (m < 120) return l === 'en' ? `${m}m ago` : `${m} 分前`;
  if (m < 2880) return l === 'en' ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 60)} 時前`;
  return iso.slice(0, 10);
};
const REL = new Set(['live', 'forecast', 'modeled']);
const M = ({ m, l }: { m: { source: string; tier: string; asOf: string | null }; l: L }) =>
  <span className="nb">{m.source} · {l === 'en' ? m.tier : TIER[m.tier] ?? m.tier} · {REL.has(m.tier) ? age(m.asOf, l) : (m.asOf ?? '—').slice(0, 10)}</span>;
const n0 = (v: number) => v.toLocaleString('en-US');

export interface ChmMeta {
  source: string;
  tier: string;
  fetchedAt: string;
  resolution_m: number;
  grid_size: [number, number];
  structure: { cells: number; max_m: number; buildings: number };
  vegetation: { cells: number; max_m: number; ndvi_cells: number };
  combined: { cells: number; max_m: number };
}
export interface Chm { meta: ChmMeta }

export interface LstMeta {
  source: string;
  tier: string;
  fetchedAt: string;
  soil_temp_c: number | null;
  method: string;
  resolution_m: number;
  grid_size: [number, number];
  cells_valid: number;
  lst_min_c: number | null;
  lst_max_c: number | null;
  lst_mean_c: number | null;
}
export interface Lst { meta: LstMeta }

interface GroundLensProps {
  ndvi: Ndvi | null;
  chm: Chm | null;
  lst: Lst | null;
  campus: CampusData | null;
  l: L;
}

export function GroundLens({ ndvi, chm, lst, campus, l }: GroundLensProps) {
  const blds = campus?.buildings.features ?? [];
  const totalArea = blds.reduce((s, b) => s + b.properties.area_m2, 0);
  const greenArea = blds.reduce((s, b) => s + (b.properties.kwp > 0 ? b.properties.area_m2 : 0), 0); // proxy: buildings with solar potential

  return (
    <>
      {ndvi && (
        <div className="hero">
          <b>{ndvi.green_share_now}<small>%</small></b>
          <p>
            {l === 'en' ? 'of campus is vegetated (latest Sentinel-2)' : '校園植被覆蓋率（最新 Sentinel-2）'}
            <br /><small className="meta">{ndvi.meta.source} · {l === 'en' ? 'observed' : '觀測'} · {ndvi.meta.asOf}</small>
          </p>
        </div>
      )}

      <div className="chips" role="group" aria-label={l === 'en' ? 'Time series' : '時間序列'}>
        <button className="act" aria-pressed={true}>{l === 'en' ? 'NDVI 2025→2026' : 'NDVI 2025→2026'}</button>
        <button aria-pressed={false} disabled={!chm?.meta}>{l === 'en' ? 'Canopy height (LiDAR+NDVI)' : '樹冠高度 (光達+NDVI)'}</button>
        <button aria-pressed={false} disabled={!lst?.meta}>{l === 'en' ? 'Surface temp (ERA5+NDVI)' : '地表溫度 (ERA5+NDVI)'}</button>
        <button aria-pressed={false} disabled>{l === 'en' ? 'Change detection' : '變化偵測'}</button>
      </div>
      <a className="tomap" href="#map">{l === 'en' ? '3D campus map ↓' : '立體校園地圖 ↓'}</a>

      {ndvi && (
        <ul className="steady">
          <li>
            <span>{l === 'en' ? 'NDVI now (2026-11-17)' : 'NDVI 當期 (2026-11-17)'}</span>
            <b>{ndvi.green_share_now}%</b>
            <small><M m={ndvi.meta} l={l} /></small>
          </li>
          <li>
            <span>{l === 'en' ? 'NDVI previous (2025-11-15)' : 'NDVI 對照期 (2025-11-15)'}</span>
            <b>{ndvi.green_share_prev}%</b>
            <small><M m={{ ...ndvi.meta, asOf: '2025-11-15' }} l={l} /></small>
          </li>
          <li>
            <span>{l === 'en' ? 'Year-on-year change' : '同比變化'}</span>
            <b className={ndvi.green_share_now < ndvi.green_share_prev ? 'act' : ''}>
              {ndvi.green_share_now >= ndvi.green_share_prev ? '+' : ''}{(ndvi.green_share_now - ndvi.green_share_prev).toFixed(1)}%
            </b>
            <small>
              {l === 'en'
                ? `${n0(ndvi.cells_compared)} cells compared · ${n0(ndvi.cells_compared * 400)} m²`
                : `比較 ${n0(ndvi.cells_compared)} 格・${n0(ndvi.cells_compared * 400)} m²`}
              <br /><M m={{ ...ndvi.meta, asOf: ndvi.meta.scenes[1].date }} l={l} />
            </small>
          </li>
          <li>
            <span>{l === 'en' ? 'Cells greener (≥+0.05)' : '變綠格數 (≥+0.05)'}</span>
            <b>{(ndvi.grid?.features?.filter(f => f.properties.d >= 0.05).length ?? 0)}</b>
            <small><M m={{ ...ndvi.meta, asOf: ndvi.meta.asOf }} l={l} /></small>
          </li>
          <li>
            <span>{l === 'en' ? 'Cells drier (≤−0.05)' : '轉弱格數 (≤−0.05)'}</span>
            <b className="act">{(ndvi.grid?.features?.filter(f => f.properties.d <= -0.05).length ?? 0)}</b>
            <small><M m={{ ...ndvi.meta, asOf: ndvi.meta.asOf }} l={l} /></small>
          </li>
        </ul>
      )}
      {chm?.meta && (
        <details className="off" open>
          <summary>{l === 'en' ? 'Canopy Height Model (CHM) ›' : '樹冠高度模型 (CHM) ›'}</summary>
          <ul className="steady">
            <li>
              <span>{l === 'en' ? 'CHM grid cells (10 m)' : 'CHM 網格 (10 m)'}</span>
              <b>{n0(chm.meta.combined.cells)}</b>
              <small><M m={{ source: chm.meta.source, tier: chm.meta.tier, asOf: chm.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'Structure cells / max height' : '建築物格數 / 最高高度'}</span>
              <b>{n0(chm.meta.structure.cells)} / {chm.meta.structure.max_m.toFixed(1)} m</b>
              <small><M m={{ source: 'NLSC LiDAR BUILD_H', tier: 'observed', asOf: chm.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'Vegetation cells / max height' : '植被格數 / 最高高度'}</span>
              <b>{n0(chm.meta.vegetation.cells)} / {chm.meta.vegetation.max_m.toFixed(1)} m</b>
              <small><M m={{ source: 'Sentinel-2 NDVI empirical', tier: 'modeled', asOf: chm.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'Combined max height' : '綜合最高高度'}</span>
              <b>{chm.meta.combined.max_m.toFixed(1)} m</b>
              <small><M m={{ source: chm.meta.source, tier: chm.meta.tier, asOf: chm.meta.fetchedAt }} l={l} /></small>
            </li>
          </ul>
        </details>
      )}
      {lst?.meta && (
        <details className="off" open>
          <summary>{l === 'en' ? 'Land Surface Temperature (LST) ›' : '地表溫度 (LST) ›'}</summary>
          <ul className="steady">
            <li>
              <span>{l === 'en' ? 'LST grid cells (30 m)' : 'LST 網格 (30 m)'}</span>
              <b>{n0(lst.meta.cells_valid)}</b>
              <small><M m={{ source: lst.meta.source, tier: lst.meta.tier, asOf: lst.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'LST range' : 'LST 範圍'}</span>
              <b>{lst.meta.lst_min_c?.toFixed(1)}–{lst.meta.lst_max_c?.toFixed(1)} °C</b>
              <small><M m={{ source: lst.meta.source, tier: lst.meta.tier, asOf: lst.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'LST mean' : 'LST 平均'}</span>
              <b>{lst.meta.lst_mean_c?.toFixed(1)} °C</b>
              <small><M m={{ source: lst.meta.source, tier: lst.meta.tier, asOf: lst.meta.fetchedAt }} l={l} /></small>
            </li>
            <li>
              <span>{l === 'en' ? 'Soil temp (ERA5-Land 0-7cm)' : '土壤溫度 (ERA5-Land 0-7cm)'}</span>
              <b>{lst.meta.soil_temp_c?.toFixed(1)} °C</b>
              <small><M m={{ source: 'Open-Meteo ERA5-Land', tier: 'modeled', asOf: lst.meta.fetchedAt }} l={l} /></small>
            </li>
          </ul>
        </details>
      )}

      <details className="off">
        <summary>{l === 'en' ? 'Method & caveats ›' : '方法與注意事項 ›'}</summary>
        <p className="note">
          {l === 'en'
            ? 'NDVI = (B08−B04)/(B08+B04) at 20 m from Sentinel-2 L2A. Only SCL classes 4–7 (clear) kept. Vegetated = NDVI ≥ 0.4. Scenes: 2025-11-15 vs 2026-11-17 (2 days apart in calendar). Mowing, crops or works can still show as change.'
            : 'NDVI = (B08−B04)/(B08+B04)，20 m 解析度 Sentinel-2 L2A。僅保留 SCL 4–7 (無雲)。植被門檻 NDVI ≥ 0.4。兩期：2025-11-15 vs 2026-11-17，僅相差 2 天。除草、耕作或工程仍可能顯示為變化。'}
        </p>
      </details>

      <h2 className="h">{l === 'en' ? 'Active ground layers' : '啟用中的地表圖層'}</h2>
      <ul className="steady">
        <li>
          <span>{l === 'en' ? 'Canopy height model (NLSC LiDAR + NDVI)' : '樹冠高度模型 (國土測繪光達 + NDVI)'}</span>
          <b className={chm?.meta ? '' : 'act'}>{chm?.meta ? 'LIVE' : '—'}</b>
          <small>{chm?.meta
            ? l === 'en'
              ? `10 m grid · structure max ${chm.meta.structure.max_m.toFixed(1)} m · vegetation max ${chm.meta.vegetation.max_m.toFixed(1)} m`
              : `10 m 網格・建築最高 ${chm.meta.structure.max_m.toFixed(1)} m・植被最高 ${chm.meta.vegetation.max_m.toFixed(1)} m`
            : l === 'en'
              ? 'From 3D Tiles BUILD_H + Sentinel-2 NDVI empirical'
              : '由 3D Tiles BUILD_H + Sentinel-2 NDVI 經驗模型'}</small>
        </li>
        <li>
          <span>{l === 'en' ? 'Land surface temperature (ERA5-Land + NDVI)' : '地表溫度 (ERA5-Land + NDVI)'}</span>
          <b className={lst?.meta ? '' : 'act'}>{lst?.meta ? 'LIVE' : '—'}</b>
          <small>{lst?.meta
            ? l === 'en'
              ? `30 m grid · ${lst.meta.lst_min_c?.toFixed(1)}–${lst.meta.lst_max_c?.toFixed(1)} °C · mean ${lst.meta.lst_mean_c?.toFixed(1)} °C`
              : `30 m 網格・${lst.meta.lst_min_c?.toFixed(1)}–${lst.meta.lst_max_c?.toFixed(1)} °C・平均 ${lst.meta.lst_mean_c?.toFixed(1)} °C`
            : l === 'en'
              ? 'ERA5-Land soil temp + NDVI empirical model'
              : 'ERA5-Land 土壤溫度 + NDVI 經驗模型'}</small>
        </li>
        <li>
          <span>{l === 'en' ? 'Land surface temperature (Landsat 8/9)' : '地表溫度 (Landsat 8/9)'}</span>
          <b>—</b>
          <small>{l === 'en' ? 'Band 10/11 split-window; 30 m, 16-day revisit' : 'Band 10/11 分窗演算法；30 m、16 天回訪'}</small>
        </li>
        <li>
          <span>{l === 'en' ? 'Impervious surface (ESA WorldCover)' : '不透水面 (ESA WorldCover)'}</span>
          <b>—</b>
          <small>{l === 'en' ? '10 m, 2021/2024; runoff proxy' : '10 m、2021/2024；逕流代理指標'}</small>
        </li>
        <li>
          <span>{l === 'en' ? 'Soil moisture proxy (Sentinel-1)' : '土壤濕度代理 (Sentinel-1)'}</span>
          <b>—</b>
          <small>{l === 'en' ? 'VV/VH ratio; 10 m, 6-day revisit' : 'VV/VH 比率；10 m、6 天回訪'}</small>
        </li>
      </ul>
    </>
  );
}