# NCU Campus Twin — context

- **What:** an independent open-data campus intelligence console for National Central University in Zhongli, Taoyuan. **Today** summarizes conditions and forecast decisions. **Twin** shows sourced buildings and dated environmental observations. **Microgrid** screens battery, PV and siting scenarios. **Move** shows published departures and 300 m straight-line bands around mapped stops. **Find** searches the official directory and mapped buildings. Research is in `DOSSIER.md`.
- **Repo:** https://github.com/Nonarkara/ncu-campus-twin (public, GitHub Actions CI).
- **Live:** https://ncu.nonarkara.org (Cloudflare Worker `ncu-campus-twin`, static assets + `/api/today` with hourly GHI, edge-cached 5 min).
- **Tier:** T0 demo. Public read-only, no keys, no personal data.
- **Pipeline:** raw in `var/raw` (gitignored), `npm run cook` writes `public/data/{campus,solar}.json`. Re-harvest OSM with the Overpass queries in the 2026-11-22 session; overpass.kumi.systems and overpass-api.de both worked after retries.
- **Conservation laws (tests):** campus kWp equals the sum over buildings and stays within roof × density. Every Today item and steady row carries `{source, tier, asOf}`; a missing feed means no row.
- **Thresholds** live in `src/shared/today.ts` `RULES`, each with its source (CWA, MOENV, Beaufort, house rule).
- **Air quality:** official MOENV Zhongli station AQI is served via `/api/live` (`worker/station-aqi.ts`). Campus PM2.5 is modeled by Open-Meteo CAMS. The legacy Civil IoT query returned HTTP 500 on 2026-12-01. The local archive is in `var/civiliot/` (14 h, 10,941 rows), where available.
- **Conditional feeds:** TDX live buses and CWA warnings and earthquakes require verified production credentials and payloads. Put any credentials in Worker secrets. An NCU contact is needed before anything public uses NCU marks.
- **Environmental data:** dated Sentinel-2 year-over-year and repeat-change products live in Twin. Review recovery-branch layers individually for reproducible source data, reuse rights, coverage and resolution before publishing.
- **Hill topography (Twin → Hills):** `pipeline/hill-terrain.mjs` publishes the Copernicus GLO-30 elevation field over the terrain-wetness analysis bounds (~90 m published step), with D8 catchment routing: campus sits at 109.5–154.8 m (mean 130.3 m, same as the surveyed area mean), ground falls mainly NNW, and only 0.07 km² outside campus drains through it — the campus sheds water outward. Terrain tile is the pinned, checksum-verified file in `var/raw/dem/` (gitignored).
- **Salvaged recovery layers (Twin rows, 2026-12-14):** CHM (`pipeline/chm.mjs`), LST (`pipeline/lst.mjs`), flood-risk proxy (`pipeline/flood-risk.mjs`) and satellite change watch (`pipeline/sat-change.mjs`) plus their cooked JSON were merged from `recovery/inflight-work-20261205`; CHM/LST/flood stats surface as Twin rows with source·tier·date, map layers not yet wired. The recovery branch's Ground lens, service worker and worker feeds were NOT merged — main's restructured lenses and station-AQI architecture superseded them.

## v0.3 — Twin + Find (2026-11-22)
- **Twin lens** (3D camera, drag to rotate):
  - Sentinel-2 NDVI 20 m grid. Run `node pipeline/ndvi.mjs`. The pair 2026-11-17 vs 2025-11-15 was chosen by scoring every 2025 and 2026 autumn scene for SCL-clear sky over campus. The 2025-10-13 scene was hazy and faked a +18 pt "gain".
  - Water network and wildlife from OSM and GBIF. Run `node pipeline/eco.mjs`. Only GBIF records with position ≤ 50 m and unrounded coordinates are pinned (11); eBird hotspot and moth-network records are counted, not pinned.
  - Live YouBike docks, fetched by the browser: the feed allows CORS but returns 403 to Cloudflare servers. Do not spoof headers.
  - Live Freeway 1 detectors at the Zhongli exit. A cron (*/5) pulls `VDLive.xml` into KV `LIVE` (id 2ce57fb11c484cc0b302fc6e36b1ba22, key `road`). Some edge locations get 522 from the source, so requests never fetch it directly.
- **Find lens**: `public/data/directory.json` from `var/raw/directory/directory.json`, cooked by `pipeline/directory.mjs`.
  - 169 official entries, each linked to its page.
  - Entries link to an OSM footprint only by exact name or the hand-checked ALIAS table (44 linked).
- **Heights:** 80 of 109 footprints carry NLSC `BUILD_H` (H_SOURCE 0 = LiDAR DSM, survey months 2022-09 through 2024-08) from the public [Taoyuan 3D Tiles](https://3dtiles.nlsc.gov.tw/building/tiles3d/37/tileset.json). A measured block counts only if its centroid is inside the OSM footprint. A footprint holding several roof sections takes the tallest and records the count and range (`nlsc_n`, `nlsc_min`). The other 29 footprints stay flat. Source floor counts remain available in the inspector. The tallest is 女十四舍 at 42.6 m. Rebuild with `node pipeline/cook.mjs && node pipeline/heights.mjs --cached && node pipeline/directory.mjs`.
- Not published anywhere: dorm bed counts, current car/scooter capacity, restaurant count.
- **Freeway feed status (2026-11-22 13:15):** the */5 cron runs, but every pull from Cloudflare returns 522: Cloudflare's network cannot reach tisvcloud.freeway.gov.tw. Requests from a Taiwanese ISP work fine. `/api/live` hides readings older than 30 min and exposes `lastError`. Two ways to make it live:
  - (a) a TDX key (official API), or
  - (b) a 5-min relay on Dr Non's always-on Mac that runs `wrangler kv key put road`.
- **Freeway relay (2026-11-22 → unloaded 2026-12-09):** the launchd job `com.nonarkara.ncu-road-relay` (`~/Library/LaunchAgents/com.nonarkara.ncu-road-relay.plist`) was disabled with `launchctl unload -w` on 2026-12-09 after direct fetches from the Mac timed out ~2,200 times while Cloudflare's own Worker cron now keeps KV `road` live (`4/4` detectors). The plist remains on disk if ever needed again.
