# NCU Campus Twin · 中央大學校園孿生

An independent campus console for National Central University in Taoyuan. Today summarizes available conditions. Twin shows mapped buildings and dated observations. Move combines published schedules and available open feeds. Microgrid screens modeled scenarios. Find links to the official directory.

以開放資料建置的獨立校園工具。今日彙整現況，孿生呈現校園建物與有日期的觀測，交通提供公開班表與即時資料，微電網進行情境估算，查詢連結校方名錄。

[Live console · 校園工具](https://ncu.nonarkara.org/) · [Feed health · 資料狀態](https://ncu.nonarkara.org/api/health)

## Local development · 本機開發

```sh
npm ci
npx playwright install chromium
npm run check:all
npm run worker:dev
```

Run `npm run dev` for Vite interface development. Build before running the Worker to serve static assets with its API routes. Sensor, schedule and forecast age travel with each feed.

使用 `npm run dev` 開發介面。若需在本機測試 API，先建置再啟動 Worker。感測、班表與預報各自保留資料時間。

## Data and releases · 資料與版本

- Static outputs are under `public/data/`. The source and cooking notes are in [context.md](context.md) and [DOSSIER.md](DOSSIER.md). Interface tokens are in [STYLE.md](STYLE.md).
- `npm run check:all` runs unit tests, the build, both Non-Slop gates and the browser suite. Deploy the clean, merged tree with `npm run deploy`, which repeats those checks. Verify the full commit hash in `/api/health`, the assets referenced by the live HTML and the map and feed interactions.
- If a release regresses, inspect `npx wrangler deployments list` and use `npx wrangler rollback <version-id>` for the last verified Worker version. Recheck the live map and health after rollback.
- 靜態資料位於 `public/data/`。部署前請先提交變更。部署後確認 `/api/health` 的版本、地圖和資料狀態。

## Twin map overlays · 孿生圖層

**Students · sim** runs 24 modeled figures along mapped campus pedestrian lines at 1.25 m/s. Figures are 1.7 m tall at close zoom. Overview dots mark the same positions. The figures reverse at the ends of the modeled lines. This example uses no counts or observations of real people. **Parking** draws mapped car, motorcycle and bicycle parking. P, M and B identify the type. Capacities and access appear only where tagged in OpenStreetMap.

**學生・模擬**依校內圖資步道，顯示 24 位高 1.7 公尺、每秒行走 1.25 公尺的模擬行人。無實測人數。**停車**圖層以 P、M、B 區分汽車、機車及自行車停車處，容量與通行資訊依 OpenStreetMap 標註。

To refresh the [ODbL source geometry](https://www.openstreetmap.org/copyright), record the retrieval date and use the campus bounding box. Keep the downloaded XML outside the public directory.

```sh
curl --fail --compressed 'https://api.openstreetmap.org/api/0.6/map?bbox=121.1845,24.9648,121.1971,24.972' -o /tmp/ncu-campus.osm
python3 pipeline/campus-layers.py /tmp/ncu-campus.osm --as-of "$(date +%F)"
```

## Zhongli air quality · 中壢空氣品質

Today shows the Ministry of Environment's published hourly AQI for Zhongli's traffic station, about 3.5 km from the campus centre. The monitoring website uses station ID 12. The open-data catalogue uses ID 68. The portal file is keyed to the Taiwan sampling hour. The reader checks the station name, county and separately embedded publication hour before accepting the value. The campus PM2.5 estimate is shown separately.

The five-minute Worker schedule checks whether a newly published hour is due, with a 15-minute publication allowance and failure retry interval. A station reading expires after 95 minutes. Health reports the observation time, most recent attempt, and most recent successful ingestion separately. The public monitoring JSON requires no project credential.

[MOENV monitoring network](https://airtw.moenv.gov.tw/ENG/default.aspx) · [MOENV station catalogue](https://data.moenv.gov.tw/dataset/detail/AQX_P_07)

## Today bulletin validity · 今日公告時效

The app keeps a saved bulletin for reference when refresh fails. Its decisions expire after 15 minutes, or at the end of the forecast hour for a time-specific item. The archived forecast keeps its original publication context. Road, YouBike and station AQI keep independent source timestamps and expiry rules.

Campus PM2.5 is a concentration, with its model or sensor source beside it. Use the official Zhongli station AQI row and the ministry's linked activity guidance for AQI interpretation.

The browser refreshes Today every five minutes while the page is visible. The Worker caches each five-minute result internally and sends public Today responses with `Cache-Control: no-store`. Microgrid uses an eight-hour window starting at the current Taiwan forecast hour. If a solar value is missing or the bulletin expires, the chart shows a battery-only scenario and omits forecast PV assistance. Starting charge and load are scenario assumptions. Irradiance, rain, gust and UV values are plotted at the start of the interval they describe. Open-Meteo timestamps those intervals at their end.

## Operational health · 營運狀態

`/api/health` is healthy when the three scheduled feeds are current: official Zhongli AQI, Freeway 1 detector readings, and news. Road health reports known and fresh detector counts separately. A local relay can keep observations current during an edge fetch failure. Today and YouBike show their own availability in the console. YouBike availability requires valid counts and observation time. Docks without verified coordinates stay out of the map.

The archived Civil IoT sensor data remains under `var/civiliot/` where available. The catalogue lists the service and the legacy observations query returned HTTP 500 on 2026-12-01. Today labels campus PM2.5 from Open-Meteo CAMS as modeled. [Civil IoT catalogue](https://scidm.nchc.org.tw/zh_TW/dataset/moenviot)

News records keep separate publication and first-seen dates. Explicit publication dates determine recent coverage. Undated stories remain available in the archive. TDX live-bus and CWA warning feeds require verified production credentials and responses before they can be shown.

## Campus heights and repeat vegetation changes

Only the NLSC measured building heights are extruded. The current snapshot has 80 measured footprints and 29 flat footprints. When OSM supplies only a floor count, it appears as a floor count in the inspector.

In Twin → Repeat change, the field-check list groups edge-adjacent 20 m cells that declined in both Sentinel‑2 comparison passes. The locator centers on a source cell in the group. The area is the approximate footprint of those cells and the source scenes are listed beside the comparison method.

Move draws a 300 m straight-line radius around a mapped stop. The published timetable and source link appear with the stop details.

## District boundary and terrain wetness

In Twin, **District** fits the full Zhongli boundary from OpenStreetMap relation
1526714. The campus-oriented street and building detail is local. Closing
District returns the camera to the campus view. The source date beside the
boundary refers to the relation version.

**Terrain wetness** shows the static topographic wetness index for Copernicus
GLO-30 surface samples around campus. Stronger teal marks higher values within
the displayed grid. Flat cells, sinks and cells with uncertain inflow from the
analysis edge are omitted. The overlay describes terrain and does not predict
flood depth, drainage capacity or route safety. [Method and source credits](public/data/terrain-wetness-notice.txt)

To reproduce the two assets from the reviewed source inputs:

```sh
curl -fL https://api.openstreetmap.org/api/0.6/relation/1526714/full.json -o /tmp/zhongli.json
node pipeline/zhongli-boundary.mjs /tmp/zhongli.json
npm run surroundings
curl -fL https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N24_00_E121_00_DEM/Copernicus_DSM_COG_10_N24_00_E121_00_DEM.tif -o /tmp/ncu-glo30.tif
node pipeline/terrain-wetness.mjs /tmp/ncu-glo30.tif 2026-12-08
```

The terrain cook checks the reviewed tile hash and GeoTIFF sample registration.
Use the actual processing date for a newly produced snapshot. The two layers
credit OpenStreetMap contributors and the Copernicus WorldDEM-30 providers.

## Share a destination or field check

Find offers destination cards for the [Main Library](https://ncu.nonarkara.org/?place=library&lang=en) and [Office of International Affairs](https://ncu.nonarkara.org/?place=international-affairs&lang=en). Use Copy link to share the selected language. The building name and official page are available without the map. The office publishes its [first-floor location](https://oia.ncu.edu.tw/), and NCU lists the [Library YouBike station](https://admission.ncu.edu.tw/p/412-1024-2400.php).

In Twin, select Repeat change and open the largest field-check group. Compare the dated passes beside the field card on desktop or below the map on a phone. Print the field card to take the source-cell sketch, reference coordinate, and observation dates on site. The shared link identifies the scene edition and exact group outline. A replaced edition gives an unavailable card message. The card marks a candidate for a ground observation.

The directory loads when a view needs it. YouBike uses the existing source for Today, Twin, Move, and the Library destination. Returning to a tab inside its normal refresh interval reuses the reading while it is current.

### Field editions and verification

The field page offers its localized A4 PDF beside Print. When a satellite snapshot changes, a registered older link offers that edition’s PDF. The registry at `data/field-editions.json` holds the reviewed outlines and reference cell. Each PDF stays at its edition path with its recorded checksum.

With the app running locally, use `node tools/export-field-pdf.mjs http://127.0.0.1:5173 ndvi-1fg0ttv <new-output-directory>` to render review copies. Publish a new edition after checking its cell membership, scene dates, both one-page PDFs, and the source links. Keep previous edition files available.

- `npm run deploy` checks a clean, current `origin/main` checkout before and after the test suite.
- `npm --silent run verify:release > release-proof.json` checks the live commit, static bytes, and link and download journeys in Chromium and WebKit. Install those browser engines first. The proof names engines with OpenFreeMap glyph failures and engines with missing diagnostics. Incomplete browser proof fails verification. A matching glyph CORS error is a provider diagnostic. Unexpected page errors, app connection-policy violations, and asset or journey failures fail verification.
- `npm run bench:arrival -- <baseline-dist> <baseline-sha> <candidate-dist> <candidate-sha> <timings.json>` compares built versions that both support shared destination links. Read the render timestamps and the test detection timestamps separately.
- [Bilingual campus pilot guide](docs/campus-pilot.md)
