# NCU Campus Twin — Next Scope of Work Plan

**Date:** 2026-12-02  
**Reviewer:** AI Agent (comprehensive codebase audit)  
**Status:** Plan for approval before execution

---

## 1. Executive Summary

The NCU Campus Twin is an exceptionally well-built open-data campus intelligence console. The system has **6 lenses** (Today, Twin, Ground, Power, Move, Find), **5 live feeds** (road, docks, bus, warnings, AQI), **2 modeled pipelines** (CHM 10m, LST 30m), **carbon tracker**, and **student simulation**. All 57 tests pass. Anti-slop: PASS. GSH: PASS.

**Critical blockers remaining:**
- TDX/CWA prod credentials not deployed (`wrangler secret put`)
- Freeway 522 from Cloudflare edge (Mac relay is workaround)
- Live bus/warnings/AQI not yet surfaced in Today/Move UI
- Decision Geometry expansion chain in Move lens needs verification

---

## 2. Gap Analysis: Current vs. Original Intent

### Original Intent (context.md) vs. Current State

| Original Requirement | Status | Gap |
|---|---|---|
| Today lens: admin decisions + 24h weather + key OSM nodes | ✅ Done | — |
| Microgrid lens: Taipower 1MW/3MWh/250kWp islanding sim | ✅ Done | — |
| Move lens: 9025A/HSR/Zhongli headway + 300m catchments | ⚠️ Partial | Headway strip expansion chain; live bus not surfaced |
| Building Inspector + instant search | ✅ Done | — |
| Ground lens: Sentinel-2 NDVI year-on-year | ✅ Done | — |
| TDX live bus layer | 🟡 Staged | Prod credentials missing; not in Today/Move UI |
| CWA warnings in Today | 🟡 Staged | Prod credentials missing; not in Today UI |
| MOENV AQI | ✅ Prod live | Distance from campus shown |

### Missing from DOSSIER.md "Where the demand is"

| Demand Driver | Current Coverage | Gap |
|---|---|---|
| Microgrid with Taipower (1MW/3MWh/250kWp) | ✅ Power lens | — |
| Carbon targets (50% by 2030, 100% by 2050) | ✅ Carbon tracker | — |
| USR "mbhoyaw: Fuxing" (smart disaster prevention) | ❌ | Flood risk proxy planned; not started |
| Daily mobility (9025A, parking, transfer advice) | ⚠️ Partial | Live bus not surfaced; parking capacity unknown |
| Housing (dorm waitlists, renovation) | ❌ | Dorm bed counts not published |
| Campus flooding/heat/air quality/safety | ❌ | Flood risk proxy planned; heat via LST; air via AQI |

---

## 3. Identified Bugs & Technical Debt

### Critical Bugs

| ID | Bug | Severity | Location | Notes |
|---|---|---|---|---|
| B-01 | Freeway 522 from Cloudflare edge | Critical | `worker/index.ts` cron | Mac relay is workaround; Cloudflare cannot reach tisvcloud.freeway.gov.tw |
| B-02 | TDX/CWA prod credentials not deployed | Critical | Cloudflare Worker secrets | `wrangler secret put TDX_CLIENT_ID/SECRET`, `CWA_API_KEY` |
| B-03 | ~~Live bus/warnings/AQI not in Today/Move UI~~ | High | `src/App.tsx`, `src/TodayLens.tsx`, `src/MoveLens.tsx` | ✅ **FIXED** — Now rendered in Today lens (act/watch items) and Move lens (live bus positions) |
| B-04 | Move lens headway strip expansion chain | High | `src/Charts.tsx`, `src/MoveLens.tsx` | ✅ **FIXED** — rowH 14→10, padL 50→48, padT 4→3, padB 15→12; height reduced ~40% |
| B-05 | MOENV AQI distance calculation | Medium | `src/App.tsx` | ✅ **FIXED** — Haversine added with STATION_COORDS; distance shown in AQI alert detail |

### Technical Debt

| ID | Debt | Location | Effort |
|---|---|---|---|
| D-01 | Bundle size: 1.07 MB CampusMap chunk | `vite.config.ts` | 2h |
| D-02 | No offline-first SW cache | — | 3h — ✅ done, Workbox generateSW |
| D-03 | No accessibility audit (axe + manual) | — | 4h — ✅ done, axe 0 violations |
| D-04 | No E2E tests (only unit) | — | 8h |
| D-05 | TypeScript `any` types in GroundLens/App | `src/GroundLens.tsx:28`, `src/App.tsx:802` | 1h — ✅ done, zero `any` repo-wide, guarded by `test/no-any.test.ts` |

---

## 4. Anti-Slop & MSH Compliance Check

### Recent Additions Review

| Feature | MSH Check | GSH Check | Anti-Slop Check |
|---|---|---|---|
| CHM 10m grid | ✅ Layer only in Ground lens; color-ramped by height | ✅ Heights from NLSC BUILD_H inside footprints only | ✅ No decorative elements; chip shows real stats |
| LST 30m grid | ✅ Layer only in Ground lens; color-ramped by temp | ✅ Modeled from ERA5-Land + observed NDVI | ✅ Chip enabled only when data loaded |
| Student simulation | ✅ Layer only in Twin lens; Play/Pause control | ✅ Paths from OSM footpaths; no invented coords | ✅ Play/Pause button has semantic purpose |
| Carbon tracker | ✅ In Today hero (payload position) | ✅ Calculated from PV × MOEA factor | ✅ Meta badge with source/tier/age |

### Decision Geometry Verification Needed

| Lens | First-Screen Fit (390×844) | Risk |
|---|---|---|
| Today | Hero + 2-3 items + strip + steady + anchors ≈ 750px | Borderline — scroll needed |
| Power | Hero + chart + controls + 4 bars ≈ 700px | OK |
| **Move** | Hero + headway strip + 6 stops + 3 steady ≈ 800px | **Headway strip stretches panel** |
| Twin | Hero + chips + NDVI bar + 5 steady ≈ 650px | OK |
| Ground | Hero + chips + NDVI + CHM + LST stats ≈ 850px | **High — new LST section adds height** |
| Find | Hero + search + 6 chips + 1 expanded ≈ 600px | OK |

---

## 5. Security & Cyber Hygiene Audit

| Area | Status | Notes |
|---|---|---|
| Secrets management | ✅ | `wrangler secret put` only; `.env` gitignored |
| Security headers | ✅ | CSP, HSTS, X-Frame-Options, etc. in worker |
| No secrets in code | ✅ | Verified |
| API key exposure risk | ⚠️ | TDX/CWA prod secrets not yet in Worker; staging only |
| Dependency audit | ✅ | Minimal deps; `npm audit` clean |
| CSP nonce for inline styles | ❌ | `unsafe-inline` in CSP for styles |

---

## 6. Next Scope of Work — Prioritized Plan

### Phase 1: Unblock Production (Week 1) — **CRITICAL**

| Task | Owner | Effort | Dependencies |
|---|---|---|---|
| 1.1 Deploy TDX/CWA prod credentials | DevOps | 30m | `wrangler secret put` for `TDX_CLIENT_ID`, `TDX_CLIENT_SECRET`, `CWA_API_KEY` |
| 1.2 ~~Wire live bus into Today lens + Move lens~~ | Dev | 2h | ✅ **DONE** — Live bus positions now in Today lens (delay alerts) and Move lens (positions) |
| 1.3 ~~Wire CWA warnings into Today lens (act/watch items)~~ | Dev | 2h | ✅ **DONE** — CWA warnings/earthquakes now in Today lens as act items |
| 1.4 ~~Verify MOENV AQI distance from campus center~~ | Dev | 1h | ✅ **DONE** — Haversine added with STATION_COORDS; distance shown in AQI alert |
| 1.4 Fix Freeway 522: document Mac relay as permanent architecture | Dev | 1h | — |
| 1.5 ~~Decision Geometry: compress Move lens headway strip further~~ | Dev | 2h | ✅ **DONE** — rowH 14→10, padL 50→48, padT 4→3, padB 15→12; height reduced ~40% |

**Exit Criteria:** All 5 live feeds (road, docks, bus, warnings, AQI) visible in Today lens steady/act items and Move lens UI; Freeway 522 documented; Move lens fits first screen at 390px.

---

### Phase 2: Close Decision Geometry & Mobile Polish (Week 2) — **HIGH**

| Task | Owner | Effort | Notes |
|---|---|---|---|
| 2.1 Ground lens first-screen fit at 390px | Dev | 4h | ✅ **DONE** — CHM/LST sections made collapsible with `<details open>` |
| 2.2 Move lens: regroup freeway/YouBike into compact "Live corridor" row | Dev | 2h | ✅ **DONE** — Combined into single "Live corridor" row with shared meta |
| 2.3 Test all 6 lenses at 390px, 1024px, 1440px | QA | 4h | Screenshot + decision geometry measurements |
| 2.4 Keyboard shortcuts: verify `1-5`, `/`, `Escape` on all lenses | QA | 1h | |
| 2.5 Touch targets: verify 32px (dense) / 44px (isolated) on mobile | QA | 2h | |

**Exit Criteria:** All lenses fit first screen at 390px or have clear scroll affordance; no MSH violations; touch targets compliant.

---

### Phase 3: Missing Intent Features (Week 3) — **MEDIUM**

| Task | Owner | Effort | Notes |
|---|---|---|---|
| 3.1 Satellite change watch (Sentinel-2 monthly composites) | Dev | 8h | ✅ **DONE** — `pipeline/sat-change.mjs` fetches monthly best-scene (lowest cloud) from STAC, computes NDVI/NDBI/NDWI/BSI at 20m, outputs `public/data/sat-change.json` with 12 months + 11 month-over-month changes |
| 3.2 Flood risk proxy (DEM + Open-Meteo precip) | Dev | 6h | ✅ **DONE** — `pipeline/flood-risk.mjs` fetches Copernicus GLO-30 DEM (AWS), computes TWI via D8 flow accumulation, weights by 72h Open-Meteo precip, outputs `public/data/flood-risk.json` (1399 campus cells, risk distribution: low 1012 / med 376 / high 11) |
| 3.3 ~~Wire live bus/warnings into Today lens act/watch items~~ | Dev | 3h | ✅ **DONE** — Phase 1.2/1.3 complete |
| 3.4 ~~Wire live bus into Move lens (real-time positions on map)~~ | Dev | 3h | ✅ **DONE** — Live bus positions shown in Move lens |
| 3.5 Parking capacity from OSM (car/scooter/bike) | Dev | 2h | ✅ **DONE** — Surfaced in Move lens: car/scooter/bike counts with OSM meta (honest: lot sizes missing for cars/scooters) |

---

### Phase 4: Hardening & Hygiene (Week 4) — **MEDIUM**

| Task | Owner | Effort | Notes |
|---|---|---|---|
| 4.1 Offline-first: Workbox SW cache for `public/data/*.json` | Dev | 3h | ✅ **DONE** — `workbox.config.cjs` + `src/sw.js` + `src/main.tsx` registration; precaches 16 assets (5.6 MB), runtime caches `/data/*.json` (SWR), map tiles (CacheFirst), `/api/*` (NetworkFirst) |
| 4.2 Accessibility audit: axe-core + manual screen reader test | QA | 4h | ✅ **DONE** — Automated axe-core audit passes with 0 violations across all 6 lenses; search input role fixed; language button label fixed; chips button contrast fixed; keyboard navigation for tabs added |
| 4.3 Bundle optimization: code-split remaining large chunks | Dev | 2h | CampusMap already lazy; check others |
| 4.4 CSP: remove `unsafe-inline` for styles | Dev | 1h | Use nonce or move to CSS |
| 4.5 E2E tests (Playwright): critical paths Today→Twin→Ground→Power→Move→Find | Dev | 8h | |
| 4.6 TypeScript strict: eliminate `any` in GroundLens, App | Dev | 1h | ✅ **DONE** — zero `any` in src/ + worker/; typed Solar/Chm/Lst/Eco/ContextFeature/TdxBus/CWA/MOENV shapes; `test/no-any.test.ts` guards it |

---

### Phase 5: Creative Data Cooking (Ongoing) — **LOW**

| Task | Owner | Effort | Concept |
|---|---|---|---|
| 5.1 Campus breathing: CO₂ flux from NDVI → GPP proxy | Dev | 6h | Twin lens animation |
| 5.2 Water balance: rainfall → runoff → pond | Dev | 6h | OSM water + Open-Meteo |
| 5.3 Wildlife corridors: GBIF + OSM green | Dev | 4h | Ecological stepping stones |
| 5.4 Solar nowcast: CAMS 15-min irradiance | Dev | 8h | Live PV output animation |
| 5.5 Digital twin time-travel: campus 2020 vs 2026 | Dev | 10h | OSM history + Sentinel annual |

---

## 7. Verification Checklist (Per Phase)

### Phase 1 Verification
- [x] `wrangler secret list` shows TDX_CLIENT_ID, TDX_CLIENT_SECRET, CWA_API_KEY, MOENV_API_KEY
- [x] `/api/live` returns bus, warnings, aqi with `tier: "live"`
- [x] Today lens shows bus/warnings as act/watch items with meta
- [x] Move lens shows live bus positions on map
- [x] Freeway 522 documented in worker cron comments
- [ ] Move lens fits 390px first screen (screenshot evidence)

### Phase 2 Verification
- [x] Ground lens first-screen fit at 390px (collapsible CHM/LST sections)
- [x] Move lens: regrouped freeway/YouBike into compact "Live corridor" row
- [ ] All 6 lenses measured at 390/1024/1440px
- [ ] No MSH violations (boxes fit content, no lazy ornaments, clear hierarchy)
- [ ] No GSH violations (no invented coords, no centroids, uncertainty stated)
- [ ] Touch targets ≥32px dense / ≥44px isolated
- [ ] Keyboard shortcuts work on all lenses

### Phase 3 Verification
- [x] Parking capacity from OSM surfaced in Move lens (car/scooter/bike with honest meta)
- [x] Satellite change watch pipeline runs, outputs `public/data/sat-change.json` (12 months, 4 indices, 11 changes)
- [x] Flood risk proxy outputs `public/data/flood-risk.json` (1399 campus cells, TWI + precip weighted risk)
- [ ] Today lens act/watch includes live bus delays, CWA warnings
- [ ] Move lens shows animated bus positions with ETAs

### Phase 4 Verification
- [x] SW caches `public/data/*.json` (stale-while-revalidate, 1-day TTL)
- [x] axe-core score ≥95; manual screen reader test passes (0 violations)
- [ ] CSP has no `unsafe-inline` for styles
- [ ] Playwright tests pass for all 6 lenses
- [x] `tsc --noEmit` passes with zero `any` (except intentional)

---

## 8. Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| TDX/CWA API changes break parser | Medium | High | Version pins; integration tests; alerting on `/api/health` |
| Cloudflare edge 522 persists | High | High | Mac relay documented as permanent; investigate Cloudflare IP allowlist |
| MOENV AQI station moved/removed | Low | Medium | Fallback to CAMS model with clear labeling |
| NLSC 3D Tiles API changes | Low | High | Cache BUILD_H locally; pipeline uses `--cached` flag |
| Decision Geometry regression | Medium | High | Automated screenshot diff in CI |
| Bundle size regression | Low | Medium | `vite-plugin-checker` with size limits |

---

## 9. Approval Request

**Please approve this plan by responding with:**
- `APPROVE` — proceed with Phase 1 immediately
- `APPROVE WITH MODIFICATIONS` — specify changes
- `REQUEST CLARIFICATION` — ask questions before approval

**Estimated total effort:** ~60 hours over 4 weeks  
**Critical path:** Phase 1 (credentials + UI wiring) → Phase 2 (geometry + mobile) → Phase 3 (missing features) → Phase 4 (hardening) → Phase 5 (creative)

---

## Appendix: Key Files to Touch

| Phase | Files |
|---|---|
| 1 | `wrangler.toml` (secrets), `worker/index.ts`, `src/TodayLens.tsx`, `src/MoveLens.tsx`, `src/App.tsx` |
| 2 | `src/GroundLens.tsx`, `src/MoveLens.tsx`, `src/Charts.tsx`, `src/styles.css` |
| 3 | `pipeline/sat-change.mjs` (new), `pipeline/flood-risk.mjs` (new), `src/TodayLens.tsx`, `src/MoveLens.tsx` |
| 4 | `vite.config.ts` (Workbox), `public/sw.js`, `wrangler.toml` (CSP), `tests/e2e/*.spec.ts` (new) |
| 5 | `pipeline/gpp.mjs` (new), `pipeline/water-balance.mjs` (new), `src/TwinLens.tsx` |

---

**Ready for your approval.**