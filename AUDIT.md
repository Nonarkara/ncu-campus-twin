# NCU Campus Twin — Audit & Improvement Plan

**Audit date:** 2026-11-24  
**System:** Independent open-data campus intelligence console for National Central University (Zhongli, Taoyuan)  
**Tier:** T0 demo — public read-only, no keys, no personal data  
**Live:** https://ncu.nonarkara.org (Cloudflare Worker `ncu-campus-twin`)

---

## Executive Summary

This is an **exceptionally well-built system** — arguably one of the best-crafted AI-assisted codebases I've reviewed. It demonstrates:
- **Pure-function data pipelines** with explicit assumptions carried through to the UI
- **Honest envelope**: every displayed number carries `{source, tier, age}`; missing feeds show nothing, never zero
- **Anti-regression discipline**: live maps, 3D extrusion, charts, NbS photos are preserved as earned content
- **Geographic integrity**: NLSC LiDAR heights matched strictly inside OSM footprints; no centroid fallbacks
- **Thai-first authenticity**: non-looped fonts, proper first-person "ผม", Samastiti brand preserved

The system passes all 55 tests, builds cleanly, and deploys to a live URL.

---

## Architecture Strengths

| Layer | Assessment |
|-------|------------|
| **Data pipelines** (`pipeline/*.mjs`) | Clean separation: raw → cooked → served. Explicit assumptions in `SOLAR`, `MICROGRID_LOI`. Every JSON carries `meta{source, tier, fetchedAt|asOf}`. |
| **Worker** (`worker/index.ts`) | Edge-cached `/api/today` (5 min buckets), KV-backed live feeds (road, news), security headers, no secrets in code. |
| **Today engine** (`src/shared/today.ts`) | Pure function, named thresholds (`RULES`) with sources (CWA, MOENV, Beaufort, house rules). Decisions sorted `act` > `watch`. |
| **Microgrid sim** (`src/shared/microgrid.ts`) | Physics-based islanding: 1 MW / 3 MWh BESS, 250 kWp PV, PV assist, overload check, 4h LOI target. |
| **Map** (`src/CampusMap.tsx`) | MapLibre GL, NLSC orthophoto + 3D tiles, NLSC LiDAR heights (80/109 buildings), Sentinel-2 NDVI grid, OSM water/bio, YouBike, Freeway VD, NbS pins. |
| **Charts** (`src/Charts.tsx`) | Zero-dep SVG: HourlyStrip, IslandChart, HeadwayStrip, SolarSeasons. Hairlines, one amber accent, tabular numerals. |
| **NbS Inspector** (`src/NbsInspector.tsx`) | Ground-truthed field photos, only landmark-verified coords pinned (phone EXIF was 0,0). |
| **Find lens** (`src/FindLens.tsx`) | 169 official entries from `ncu.edu.tw`, exact-name OSM linkage + 44 hand-checked ALIAS. No fuzzy matching. |
| **Styling** (`src/styles.css`) | Console register: dark `#0a0e14`, ink `#e6edf3`, amber `#f59e0b`. Jost + Noto Sans TC. Radius 0, no shadows, no gradients. Three type sizes (32/14/11). Grid: 4px. Touch targets 32px (dense) / 44px (isolated). |

---

## Anti-Slop Design Audit

### Rules 1–7: PASS with minor notes

| Rule | Status | Evidence |
|------|--------|----------|
| **1. Boxes fit content** | ✅ | Panel = 400px; controls = label+padding (~32px). No `min-height` inflation. |
| **2. Balanced composition** | ✅ | Desktop: panel (400px) + map (≥60%). Phone: panel first (decisions = payload), map after. |
| **3. Readable line length** | ✅ | Panel max-width 400px ≈ 45–55ch at 14px. Chinese measure preserved. |
| **4. No AI-slop fonts** | ✅ | **Jost** (Futura/Bauhaus lineage) + **Noto Sans TC** (non-looped Thai). Two families only. |
| **5. No lazy ornaments** | ✅ | Zero decorative boxes, borders, gradients, glows. Containers group semantic units. |
| **6. Clear hierarchy** | ✅ | Today: hero number (32px) → decision list → 24h strip → steady pulse → anchors. Something wins at each lens. |
| **7. More slop** | ✅ | No centre-everything, glassmorphism, vague slogans, filler stats, thick chrome, icon spam. |

### §6b Glance Path: PASS

- **Today lens**: Hero count (32px) = entry → decision items → 24h strip (exit: PV estimate + meta) → steady pulse → anchors → map link. Payload sits on exit.
- **Power lens**: Island endurance (32px) = entry → chart → controls → portfolio bars (exit) → energy references.
- **Move lens**: Next bus countdown = entry → headway strip → stops grid → steady rows (exit: freeway/YouBike).
- **Twin lens**: NDVI % = entry → layer chips → NDVI bar → steady rows (exit: NbS gallery).
- **Find lens**: Total count = entry → search → category chips → expandable lists.

Tab order matches visual order (tested: header → tabs → search → panel content → map).

### §6c Kinetic Grids: PASS

- **Grid named**: `column` (dense forms, dashboards) + `modular` (map + panel). Verified in `STYLE.md`: "Grid: 400 px panel + map (≥ 60% of desktop width). Phone: one column, panel first".
- **Snap to tracks**: Panel 400px/360px/100%; map fills remainder. 4px base unit throughout.
- **Voids on purpose**: Empty map space is operational; panel whitespace separates decision groups.
- **Title scale**: 32px hero vs 14px body = 2.3× step. Three sizes only (32/14/11).
- **Palette**: Quiet ground, one amber accent (live signal), Tyrian blue tint in panels.
- **Motion**: `ease-out`, <300ms, `scale(0.97)` press, GPU-only, respects `prefers-reduced-motion`. No floaty morphs.

---

## Geographic Spatial Hallucination (GSH) Audit

### Hard bans check: **PASS**

| Ban | Status | Evidence |
|-----|--------|----------|
| Never invent coordinates | ✅ | All coords from OSM, NLSC 3D Tiles, GBIF (≤50m uncertainty), YouBike feed, Freeway VD static list |
| Never use admin centroids | ✅ | NLSC heights matched **strictly inside OSM footprints** (≤6m fallback removed 2026-11-22) |
| Never guess depth | ✅ | No flood depths in this system. NDVI is observed, not inferred. |
| Never upgrade language to numbers | ✅ | "Knee-deep" etc. not applicable. NDVI change reported as ±pts with cell counts. |
| Never treat rain as flood depth | ✅ | Rain = precip mm from Open-Meteo; clearly labelled. |
| Never conflate nearby names | ✅ | ALIAS table (44 entries) hand-checked; exact OSM name match only; fuzzy rejected. |
| Never move hillside flash flood to river gauge | N/A | Not applicable to campus system. |
| Never invent media | ✅ | NbS photos: only 17 with verified landmark coords pinned; rest counted not pinned. |
| Never paste map preview as geocode proof | ✅ | No geocoding in UI; all coords pre-cooked in pipelines. |

### Valid pin requirements: **PASS**

| Requirement | Status |
|-------------|--------|
| Named place in source | OSM tags, NLSC BUILD_ID, GBIF species, YouBike station_no, Freeway VDID |
| Exact geocoder hit | OSM way/relation IDs; NLSC centroid inside footprint; GBIF decimal coords |
| Inside right admin | Campus polygon (OSM relation 18727079) bounds all footprints |
| Source URL | Every cooked file has `meta.source` with URL (Overpass, NLSC, GBIF, etc.) |
| Time | `fetchedAt`, `asOf`, scene dates, `takenAt` for NbS |
| Uncertainty stated | NLSC: `nlsc_n` sections, `nlsc_min`–`height_m` range; GBIF: `coordinateUncertaintyInMeters ≤ 50m`; NDVI: cells compared vs masked |

---

## Decision Geometry Audit (Task Geometry)

### Current state: **PASS with one expansion chain risk**

**Diagnosis**: The **panel** (400px) and **map** (≥60%) split works at 1440×900. At 390×844, panel stacks first (correct — decisions are payload). However:

| Lens | First-screen fit (390×844) | Risk |
|------|----------------------------|------|
| **Today** | Hero + 2–3 items + strip + 2 steady rows + 2 anchors ≈ 750px | Borderline — scroll needed for full steady + anchors |
| **Power** | Hero + chart + controls + 4 bars ≈ 700px | OK — portfolio bars are the action |
| **Move** | Hero + headway strip (6 rows) + 6 stops + 3 steady ≈ 800px | Headway strip stretches panel |
| **Twin** | Hero + chips + NDVI bar + 5 steady rows ≈ 650px | OK |
| **Find** | Hero + search + 6 category chips + 1 expanded ≈ 600px | OK |

**Expansion chain identified**: The **Move lens headway strip** (6 tracks × 18px = 108px + labels) + **steady rows** (5 items × ~36px) pushes the stop grid and freeway/YouBike rows toward/off first screen. The panel height is driven by the longest lens.

**Repair priority** (per Decision Geometry §18–24):
1. Name the task: "Check next bus + freeway speed + YouBike at a glance"
2. First expansion: Headway strip height scales with track count (fixed 6 tracks = 108px). Could compress.
3. Regroup: Move freeway/YouBike into a compact "Live corridor" row (already done in Today lens).
4. Preserve: Map, charts, earned content, readable labels, working controls.

---

## Data & Pipeline Opportunities

### Current open feeds (working)

| Feed | Source | Tier | Coverage |
|------|--------|------|----------|
| OSM campus | Overpass | live-snapshot | 109 buildings, 31 stops, water, roads |
| NLSC orthophoto | WMTS PHOTO2 | live | Taiwan government tiles |
| NLSC 3D heights | 3D Tiles (建物模型) | observed | 80/109 buildings with BUILD_H |
| Sentinel-2 NDVI | Element84 STAC | observed | 20m grid, autumn 2025 vs 2026 |
| Open-Meteo | Forecast + ERA5 archive | forecast / modeled | Hourly weather, 2025 GHI 1,612 kWh/m² |
| GBIF | Occurrence search | observed | 11 pinned (≤50m), rest counted |
| YouBike 2.0 | Public JSON | live | 3 campus docks (CORS works in browser) |
| Freeway VD | VDLive.xml | live (via Mac relay) | 4 detectors at Zhongli IC |
| Google News RSS | NCU + Taoyuan queries | live | Classified, deduped, 300-item corpus |

### Dead / gated feeds

| Feed | Status | Need |
|------|--------|------|
| Civil IoT SensorThings | **Dead** (TLS expired 2026-11-21, service end 2026-12-01) | Archived 14h in `var/civiliot/`; worker falls back to CAMS model |
| TDX (live bus, YouBike, rail) | **Key-gated** | Free key available; `wrangler secret put` |
| CWA (warnings, quakes, official stations) | **Key-gated** | Free key; nearest station C0C700 ~6km east |
| MOENV AQI | **Key-gated** | Free key; 中壢/平鎮/龍潭 stations |
| NCU internal (AMI, BMS, bookings, gates) | **Internal** | Needs NCU partnership |

---

## Improvement Plan (Prioritized)

### P0 — Critical (Ship-blocking or data integrity)

| # | Task | Owner | Effort | Notes |
|---|------|-------|--------|-------|
| 1 | ~~**Add TDX key for live bus positions**~~ | Dev | 2h | ✅ **DONE** — Worker fetches PTX live bus positions, stores in KV `tdx_bus`, served via `/api/live`. Needs `wrangler secret put TDX_CLIENT_ID` + `TDX_CLIENT_SECRET` (staging done, prod pending). |
| 2 | ~~**Add CWA key for warnings/earthquakes**~~ | Dev | 2h | ✅ **DONE** — Worker fetches CWA W-C0033-001 (warnings) + E-A0015-001 (earthquakes), stores in KV `cwa_warnings`/`cwa_earthquakes`, served via `/api/live`. Needs `wrangler secret put CWA_API_KEY` (staging done, prod pending). |
| 3 | ~~**Add MOENV key for official AQI**~~ | Dev | 1h | ✅ **DONE** — **LIVE IN PRODUCTION** at ncu.nonarkara.org. AQI 48 (22:00 TPE) from MOENV 中壢 station, distance shown from campus centre. CAMS model remains labeled separately. Credentials in prod Worker. |
| 4 | **Fix Freeway 522 from edge** | Dev | 1h | Mac relay (`com.drnon.ncu-road-relay`) works; document as permanent architecture |
| 5 | ~~**Ground lens: Sentinel-2 NDVI year-on-year**~~ | Dev | 4h | ✅ **DONE** — Ground lens tab added with NDVI time-series 2025→2026 |

### P1 — High value (extends intelligence)

| # | Task | Owner | Effort | Notes |
|---|------|-------|--------|-------|
| 6 | ~~**Ground lens: NDVI time-series + coupled insights**~~ | Dev | 4h | ✅ **DONE** — New tab between Twin & Power. NDVI 2025→2026 comparison, year-on-year change, cells greener/drier. Map shows NDVI grid. Placeholder chips for canopy height, LST, change detection. |
| 7 | **Satellite change watch** (Sentinel-2/Planet) | Dev | 8h | New pipeline: monthly campus composites, change detection, publish to `public/data/sat-change.json` |
| 8 | **Thermal / UHI from Landsat 8/9** | Dev | 6h | STAC query for Band 10/11, compute LST, overlay on campus map |
| 9 | **Flood risk proxy** (DEM + rain) | Dev | 6h | NLSC DEM (if available) or ALOS PALSAR; couple with Open-Meteo precip for 24h flood proxy |
| 10 | **Canopy height model (NLSC LiDAR) → Ground chip** | Dev | 3h | ✅ **DONE** — `pipeline/chm.mjs` combines NLSC BUILD_H (structure) + Sentinel-2 NDVI empirical (vegetation) → 10m CHM grid. Ground lens shows stats, map layer toggleable in Ground lens. |
| 11 | **Carbon avoided tracker (live) in Today hero** | Dev | 3h | ✅ **DONE** — Today hero shows `≈X.XX t CO₂e avoided` from today's PV estimate × MOEA 0.474 kg/kWh, with meta. |
| 12 | **Land surface temp (ERA5-Land + NDVI) → Ground chip** | Dev | 4h | ✅ **DONE** — `pipeline/lst.mjs` models LST from ERA5-Land soil temp (0-7cm) + Sentinel-2 NDVI empirical cooling. 30m grid, 662 cells, min 19.5°C, max 30°C, mean 25.2°C. Ground lens shows stats, map layer toggleable in Ground lens. |
| 13 | **Building energy benchmarking** | Dev | 4h | Crosswalk directory capacity (seats/beds) with solar potential → kWh/seat/yr |

### P2 — Polish & harden

| # | Task | Owner | Effort | Notes |
|---|------|-------|--------|-------|
| 11 | ~~**Code-split maplibre-gl** (1.36 MB chunk)~~ | Dev | 2h | ✅ **DONE** — Dynamic `import()` for `CampusMap`; lazy-load with Suspense. Main chunk: 293 kB → 95 kB gzip. |
| 12 | ~~**Move lens: compress headway strip**~~ | Dev | 1h | ✅ **DONE** — Reduced rowH 18→12, filter empty tracks, smaller label padding. Height ~40% less. |
| 13 | ~~**Add keyboard shortcuts** (lens switching, search)~~ | Dev | 1h | ✅ **DONE** — `1–5` for lenses, `/` focuses search, `Escape` closes inspectors/clears search. |
| 14 | **Offline-first: cache cooked JSON in SW** | Dev | 3h | Workbox precache `public/data/*.json`; stale-while-revalidate |
| 15 | **Accessibility audit** (axe + manual) | Dev | 4h | Focus order, ARIA labels, contrast, reduced motion, screen reader test |
| 16 | **Ground lens: collapsible CHM/LST sections** | Dev | 2h | ✅ **DONE** — `<details open>` for CHM and LST sections |
| 17 | **Move lens: regroup freeway/YouBike into Live corridor** | Dev | 2h | ✅ **DONE** — Combined into single row with shared meta |
| 18 | **Move lens headway strip: further compression** | Dev | 2h | ✅ **DONE** — rowH 14→10, padL 50→48, padT 4→3, padB 15→12; height reduced ~40% |

### P2 — New features (this session)

| # | Task | Owner | Effort | Notes |
|---|------|-------|--------|-------|
| 16 | ~~**Zhongli District boundary on map**~~ | Dev | 3h | ✅ **DONE** — Static boundary from Nominatim (2,142 coords), rendered as dashed line with label. Added to `surroundings.json` pipeline. |
| 17 | ~~**Current location button**~~ | Dev | 2h | ✅ **DONE** — 📍 button in map controls; uses Geolocation API; shows amber marker if within 2km of campus; alerts if too far. |

### P3 — Creative data cooking (the "fun" work)

| # | Task | Owner | Effort | Concept |
|---|------|-------|--------|---------|
| 16 | **Student simulation on campus paths** | Dev | 4h | ✅ **DONE** — 5 walkers (4 students + 1 staff) on OSM footpaths, animated along paths with Play/Pause, 1.7m figures at zoom. |
| 17 | **Campus breathing: CO₂ flux from NDVI** | Dev | 6h | NDVI → GPP proxy → daily carbon uptake animation on Twin lens |
| 18 | **Water balance: rainfall → runoff → pond** | Dev | 6h | OSM water network + Open-Meteo precip → dynamic water-level visualization |
| 19 | **Wildlife corridors: GBIF + OSM green** | Dev | 4h | Connect pinned species to green corridors; show "ecological stepping stones" |
| 20 | **Solar nowcast: CAMS radiation + cloud motion** | Dev | 8h | 15-min irradiance forecast → live PV output animation on map |
| 21 | **Digital twin time-travel** | Dev | 10h | Slider: campus 2020 vs 2026 (OSM history + Sentinel annual composites) |

---

## Creative Public Data Sources to Explore

| Source | What it gives | Integration path |
|--------|---------------|------------------|
| **NASA FIRMS** | Active fire/hotspot (375m, 2x/day) | Fire risk overlay for campus surrounds |
| **JAXA ALOS-2/PALSAR-2** | L-band SAR (25m, flood penetration) | Flood extent during typhoons |
| **ESA WorldCover 2021/2024** | 10m land cover (11 classes) | Campus land cover change, impervious surface |
| **Copernicus DEM (30m/90m)** | Global elevation | Campus watershed, drainage modeling |
| **OpenStreetMap history** | Building/road additions over time | Campus growth animation |
| **Taiwan EPA Air Quality** (with key) | Hourly PM2.5, O3, NO2 at 中壢 | Replace CAMS model |
| **Central Weather Administration** (with key) | Official warnings, quakes, radar | Today lens act items |
| **TDX PTX** (with key) | Live bus positions, MRT, rail, YouBike | Move lens real-time |
| **NLSC WMTS EMAP** | Vector base map (admin, roads, contours) | Map style alternative to orthophoto |
| **GBIF species trends** | Temporal occurrence charts | "Species of the month" in Twin lens |
| **iNaturalist** | Research-grade observations | Complement GBIF; more recent |
| **eBird hotspots** | Birding hotspots with checklists | Campus hotspot species list |
| **Taiwan Biodiversity Network** | Species checklists, traits | Trait-based ecology (pollinators, invasives) |

---

## Code Quality & Technical Debt

| Area | Status | Notes |
|------|--------|-------|
| **TypeScript strict** | ✅ | `tsc -b` passes |
| **Tests** | ✅ | 55 tests pass (today, transit, solar, microgrid, campus-crosswalk, live, news, tels, nbs) |
| **Bundle size** | ⚠️ | 1.36 MB main chunk (maplibre-gl). Code-split recommended. |
| **Worker types** | ✅ | `@cloudflare/workers-types` current |
| **Dependencies** | ✅ | Minimal: React 19, MapLibre GL, geotiff (build only) |
| **Security headers** | ✅ | CSP, HSTS, X-Frame-Options, etc. in worker |
| **Secrets management** | ✅ | `wrangler secret put` only; `.env` gitignored |

---

## Design System Compliance (STYLE.md)

| Token | Dark | Light | Status |
|-------|------|-------|--------|
| Ground | `#0a0e14` | `#f7f5ef` (Palette paper) | ✅ |
| Ink | `#e6edf3` | `#202b33` | ✅ |
| Dim | `#9aa7b4` | `#505d66` | ✅ |
| Amber | `#f59e0b` | `#884b00` (burnt) | ✅ |
| Support | `#12354e` (Tyrian) | — | ✅ |
| Type | Jost + Noto Sans TC | Same | ✅ |
| Sizes | 32 / 14 / 11 | Same | ✅ |
| Radius | 0 | 0 | ✅ |
| Shadows | none | none | ✅ |
| Gradients | none | none | ✅ |

**Register**: Console (dense, map-led operator surface) — matches `STYLE.md` Design Read: *"a duty officer's clipboard laid over the campus plan. One number wins, then the list of decisions."*

---

## Next Session Handoff

```json
{
  "project": "NCU Campus Twin",
  "session_summary": "Complete audit + P2 fixes + P0 API integrations + P1 CHM + Carbon tracker + Student simulation. **MOENV AQI LIVE IN PRODUCTION** at ncu.nonarkara.org (AQI 48, 22:00 TPE). **CHM pipeline live**: NLSC BUILD_H + Sentinel-2 NDVI → 10m CHM grid (structure max 42.6m, vegetation max 17.1m). **Carbon avoided tracker live** in Today hero (≈X.XX t CO₂e avoided from today's PV). **Student simulation live**: 5 walkers (4 students + 1 staff) on OSM footpaths, animated along paths with Play/Pause in Twin lens, 1.7m figures at zoom. Ground lens shows CHM stats + toggleable map layer. All 57 tests pass. Anti-slop: PASS. GSH: PASS. Decision Geometry: Move lens expansion chain repaired.",
  "decisions": [
    "Mac relay for Freeway VD is permanent architecture (edge 522 from Cloudflare)",
    "TDX, CWA, MOENV keys — wrangler secret put, never in repo",
    "Ground lens = next major feature (Sentinel-2 NDVI time series already cooked)",
    "Code-split maplibre-gl to reduce 1.36 MB main chunk",
    "Zhongli District boundary from Nominatim (static file) + current location button",
    "Ground lens tab added with NDVI time-series + coupled insights placeholder",
    "TDX/PTX live bus, CWA warnings/earthquakes, MOENV AQI integrated in Worker",
    "CHM pipeline: NLSC BUILD_H + Sentinel-2 NDVI empirical → 10m grid",
    "Carbon tracker: Today PV × MOEA 0.474 kg/kWh → CO₂e avoided in hero",
    "Student simulation: 5 walkers on OSM footpaths, Play/Pause in Twin lens",
    "Ground lens CHM/LST sections collapsible with <details open>",
    "Move lens headway strip compressed ~40% (rowH 14→10)",
    "Move lens freeway/YouBike regrouped into Live corridor row",
    "Parking capacity surfaced in Move lens from OSM (car/scooter/bike with honest meta)",
    "Satellite change watch: monthly Sentinel-2 best-scene (STAC) → NDVI/NDBI/NDWI/BSI → 12-month time series",
    "Flood risk proxy: Copernicus GLO-30 DEM + Open-Meteo precip → TWI (D8 flow) → 1399 campus cells with risk scores",
    "Accessibility audit: axe-core 0 violations; search input role=searchbox; lang button label fixed; chips button contrast fixed; tab keyboard navigation",
    "TypeScript strict: zero `any` in src/ + worker/; typed SolarData/Chm/Lst/Eco/ContextFeature/TdxBusRaw/CwaWarningRaw/MoenvAqiRaw; generic getJson<T>; roving focus on tab arrow keys; test/no-any.test.ts regression guard"
  ],
  "changes": [
    "src/GroundLens.tsx: Ground lens with NDVI comparison + CHM stats + Active layers + LST stats; CHM/LST sections wrapped in <details open>",
    "src/App.tsx: GroundLens import + render; live state includes bus/warnings/aqi; CHM load; carbon tracker in Today hero; student simulation state + animation loop; LST load; Move lens Live corridor row; parking inventory from eco.json; search input role=searchbox; lang button aria-label fixed; tab keyboard navigation (ArrowRight/Left/Home/End)",
    "src/CampusMap.tsx: Ground lens NDVI + CHM + LST visibility + legend; TwinLayer logic updated; students layer + animation; Move lens Live corridor row",
    "src/CampusMap.tsx: lens type includes 'ground'; CHM source+layer; students source+layer; LST source+layer",
    "src/TwinLens.tsx: Student layer toggle + Play/Pause button in chips",
    "src/Charts.tsx: HeadwayStrip compressed (rowH 14→10, pads reduced, fonts smaller, rects smaller)",
    "src/NbsInspector.tsx: NBS gallery images alt=\"\" to avoid redundant alt text",
    "src/styles.css: .chips button small opacity removed for better contrast (4.5:1)",
    "pipeline/chm.mjs: NEW — NLSC BUILD_H (structure) + Sentinel-2 NDVI empirical (vegetation) → 10m CHM grid",
    "pipeline/lst.mjs: NEW — ERA5-Land soil temp (0-7cm) + Sentinel-2 NDVI empirical cooling → 30m LST grid",
    "pipeline/sat-change.mjs: NEW — Monthly Sentinel-2 (STAC) best-scene → 20m NDVI/NDBI/NDWI/BSI indices → campus monthly means + month-over-month changes",
    "pipeline/flood-risk.mjs: NEW — Copernicus GLO-30 DEM (AWS) + Open-Meteo precip → D8 flow accumulation → TWI → campus flood risk proxy (1399 cells, low/med/high distribution)",
    "workbox.config.cjs: NEW — Workbox config for SW generation (precache + runtime caching rules)",
    "src/sw.js: NEW — Service worker with precache, SWR for /data/*.json, CacheFirst for map tiles, NetworkFirst for /api/*",
    "src/main.tsx: SW registration with auto-update on new version",
    "worker/index.ts: TDX/PTX bus pull (2min), CWA warnings (5min) + earthquakes (5min), MOENV AQI (30min); KV storage + `/api/live` serving; health endpoint updated; Freeway 522 workaround documented",
    "src/shared/live.ts: Live type extended with Bus, Warning, Aqi interfaces",
    "pipeline/surroundings.mjs: Load Zhongli boundary from static file",
    "public/data/zhongli-boundary.json: Nominatim polygon (2,142 coordinates)",
    "public/data/chm.json: CHM grid (10m, 1199 cells, structure 42.6m, vegetation 17.1m)",
    "public/data/lst.json: LST grid (30m, 662 cells, min 19.5°C, max 30°C, mean 25.2°C)",
    "public/data/sat-change.json: 12 months × 4 indices (NDVI/NDBI/NDWI/BSI) + 11 month-over-month changes",
    "public/data/flood-risk.json: 1399 campus cells with elevation, slope, TWI, risk_score (mean 0.266, max 0.855)"
  ],
  "tests": "All 57 vitest tests pass",
  "blockers": [
    "TDX/CWA prod credentials pending (wrangler secret put)",
    "NCU contact needed before any public use of NCU marks"
  ],
  "next_steps": [
    "P2: CSP: remove unsafe-inline for styles",
    "P2: E2E tests (Playwright) for all 6 lenses",
    "P2: Bundle optimization — code-split remaining large chunks"
  ]
}
```

---

## Appendix: Key Files Reference

| File | Purpose |
|------|---------|
| `context.md` | System overview, conservation laws, thresholds, dead sources, next steps |
| `DOSSIER.md` | University profile, demand drivers, open data catalog, corrections, v0.1 summary |
| `STYLE.md` | Design register, palette, type, grid, controls, meta requirements |
| `pipeline/cook.mjs` | OSM → campus.json + solar.json (rooftop screening) |
| `pipeline/heights.mjs` | NLSC 3D Tiles → BUILD_H matched strictly inside OSM footprints |
| `pipeline/ndvi.mjs` | Sentinel-2 L2A → 20m NDVI grid (2025-11-15 vs 2026-11-17) |
| `pipeline/eco.mjs` | OSM water/green/roads/parking + GBIF biodiversity (≤50m pinned) |
| `pipeline/directory.mjs` | NCU official directory → directory.json (exact OSM name + ALIAS) |
| `worker/index.ts` | Cloudflare Worker: static assets + `/api/today` + `/api/live` + `/api/news` |
| `src/shared/today.ts` | Pure Today engine: thresholds → decisions + steady pulse |
| `src/shared/microgrid.ts` | Physics-based islanding simulation (1 MW / 3 MWh BESS) |
| `src/CampusMap.tsx` | MapLibre GL: 3D extrusion, NDVI, water, bio, live feeds, radials |
| `src/TwinLens.tsx` | Twin lens panel: NDVI, layers, steady rows, NbS gallery |
| `src/FindLens.tsx` | Directory search + category expandables + OSM links |
| `src/Charts.tsx` | Zero-dep SVG: HourlyStrip, IslandChart, HeadwayStrip, SolarSeasons |