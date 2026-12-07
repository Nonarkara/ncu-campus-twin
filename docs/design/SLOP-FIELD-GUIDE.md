# DESIGN-SLOP & LAYOUT-HALLUCINATION FIELD GUIDE — Dr Non Arkara's edition
id: design-slop-field-guide · version: 2026.12-non.4-ncu · 7 Dec 2026 (Asia/Bangkok) · status: ACTIVE (hardcoded in Nonarkara/ncu-campus-twin)
Edition owner: **Dr Non Arkara** · https://www.linkedin.com/in/drnon/ · canonical copy: `Nonarkara/Non-Slop`
Self-contained. Hand this one file to any agent that builds or reviews web UI.
Based on the 2026.12 guide written by another agent (kept: every pattern ID, the evidence rule, the render-first loop), reconciled with Non's standing law (`MSH.md`, `ANTI-SPATIAL-HALLUCINATION.md`, `AGENTS.md`) in non.1, extended in non.2 (resolutions, runbooks, algorithms, checker, form/data-viz/print families), and in non.3 integrating the eight Romney specimens and rebranded as Dr Non Arkara's edition. Where they conflict, **Non's law wins** (§1).
Marks: `[+]` = added in this edition · `[~]` = original rule changed (reason in §1 or the pattern row) · unmarked = original, kept.
What this is for. Detect, prove and fix two failures of machine-made UI: geometry faults (the model asserted space the renderer never agreed to) and slop (defaults nobody chose). It is a detector and a repair manual. It is not a style, and it must never make Non's sites look alike or plain.

---

## 0. Drop-in agent block (copy into `AGENTS.md` / `CLAUDE.md` / `.cursor/rules/slop.mdc`)

```html
<!-- slop-field-guide:v3 -->
## Design slop & layout hallucination (Non's law)
Edition: Dr Non Arkara's edition · linkedin.com/in/drnon · canonical Nonarkara/Non-Slop.
Full guide: docs/design/SLOP-FIELD-GUIDE.md. Read before any UI work or review.
Precedence: human task & contrast > repo STYLE.md > Non-Slop MSH.md / ANTI-SPATIAL-HALLUCINATION.md > this guide > framework defaults.
Slop = a default nobody chose. Style = a choice somebody made. Never strip Non's voice, humour, colour or signature.
Three "spatial hallucinations": layout MSH (unjustified space), geometry faults (overflow/occlusion), map MSH (invented lat/lng). Never mix.
1. Render it. Geometry is never judged from source. Capture 320, 390, 768, 1024, 1440 (+1920 --wide).
2. Finding = pattern ID + selector + measurement (or file:line, or screenshot region). "Looks generic" is not a finding.
3. Compact first: task fits first screen; scroll only for interesting detail; symbols over prose; boxes fit content (≤2× width, ≤1.6× height).
4. Map/data: map ≥60% first screen, top/bottom bars ≤56px each, nothing covers map on load.
5. Logos sit directly on the page surface: no box, border, chip, pill, shadow or backing panel, ever.
6. Eight giveaways banned unless STYLE.md names them (NG-01…08, Romney specimens §6.2). Banned faces: NG-05. House: Jost/Josefin Sans/League Spartan; Thai Prompt/Kanit.
7. Subtract before add: ≤15 boxes, ≤3 shadows, one radius system, ≤5 pills, ≤8 type sizes, no emoji icons, no decorative gradient/glass, no first-load modal.
8. Thai/Chinese first-class: lang per block, Thai line-height ≥1.5, no tracking/italics on Thai/CJK, grapheme-safe truncation, ~1.5× English length for Thai.
9. Run `node tools/slop-check.mjs <url> [--map] [--wide] [--shots]` locally (free; never spends Actions minutes). Reference build: Appendix A; validate with Appendix B.
10. Builder ≠ auditor. Different agent (msh-auditor) reports Verdict PASS/REVISE/BLOCK, auditor, URL, widths, langs, findings, kept-on-purpose, unverified.
11. Never invent data/proof, rename product, reorder sections, or "fix" by deleting earned content. Handwriting credited "Dr Non's own handwriting".
12. No scores, quotas or AI-likeness percentages. Evidence + independent reviewer decide. Repairs follow runbooks (§17); measurements follow §18.
13. Resolutions O16–O23: hit-area ≠ visual box; script faces don't count toward ≤2 families; data cells aren't boxes; consent = slim band; shipped-locale stress = real (S1).
<!-- /slop-field-guide:v3 -->
```
(Block is 21 lines. Markers let a script find and upgrade it; same convention as Non-Slop's `decision-geometry:v1`.)

---

## 1. NON'S OVERRIDES (read before judging anything)

Order of authority: human task & contrast → repo `STYLE.md` (named choices are style, protect them) → Non-Slop `MSH.md` / `ANTI-SPATIAL-HALLUCINATION.md` / `AGENTS.md` → this guide → framework defaults. A pattern here is a suspect, not a verdict, until `STYLE.md` has been read.

| # | Original guide said | Non's law | Resolution & reason |
|---|---|---|---|
| O1 | Break skeleton: delete ≥1 slot, reorder ≥1; "one weird thing" | Never change section order or invent features; style is deliberate, not quota-driven | Dropped as quotas. Replaced by template test (competitor's name still fits → Signature missing) and the product's stated Signature in STYLE.md. A forced weird thing is itself a template move. |
| O2 | Score /100, ship ≥85; default-token ratio <0.4 | No AI-likeness percentage; no universal quota/score | Scores advisory only, never a gate. Verdict PASS/REVISE/BLOCK from S0–S3 + independent auditor. |
| O3 | 2–4 radii, ≤3 shadows, ≤12 spacing "healthy" | One radius system (or none), ≤3 shadows, ≤15 boxes, ≤5 pills, ≤8 type sizes | Non's caps are hard limits. Spacing/colour counts are signals with per-product baseline (§7). |
| O4 | Hero min-height:100svh; flex-column body | No void >⅓ first screen; map-first owns viewport | Removed from baseline CSS. Full-height shell for sites; app/map shells use own grid (§11). |
| O5 | Bento/hero/pill fine when "genuine" | Eight giveaways banned by default; allowed only if STYLE.md names them | Giveaways first-class NG-01…08 with STYLE.md escape hatch; specimens in §6.2. |
| O6 | Inter fine as text face; ban list a "starter pack" | Banned as primary: Inter, Poppins, Montserrat, Roboto, Open Sans, Lato, DM Sans, Space Grotesk, Geist, Plus Jakarta Sans, Manrope, Nunito, naked system-ui. House: Jost, Josefin Sans, League Spartan; Thai Prompt/Kanit; ≤2 families | Union of lists (§6.2, §9.6). Banned faces allowed only as named STYLE.md choice or body face behind a deliberate display pairing. |
| O7 | Touch floor 24px, 44/48 "recommended" | ≥44px taps (B13) | 24px automatic hard fail; 44px Non's bar for primary touch controls. Dense markers: enlarged hit area or list route (MP-05). |
| O8 | Dark flagged when reflexive; neon = slop | Light default; dark only when used in the dark | Same direction. Control-room dark legitimate if STYLE.md says so; navy+neon+glass without reason = ST-10. |
| O9 | Measure 45–75ch, >90ch flag | A4/A5 physical measure; Thai/CJK hold fewer chars | ch wrong for Thai/CJK. Physical width: ~30–45 ZH chars, ~40–60 Thai chars/line (§8). |
| O10 | Emoji OK in "playful voices" | Zero emoji as icons | Only if STYLE.md names emoji as voice. Non's humour stays; emoji-as-icon-system does not. |
| O11 | Em-dash punchlines a copy tell | Em dashes, semicolons, serif, humour, ornament fine; misuse isn't | Em-dash count not a signal. CP-04 flags antithesis construction only. |
| O12 | Height÷viewport 4–8, >10 S1, >20 S0 | Compact first; scroll only for interesting detail | Measure at 1440×900 and 390×844 only. 320×568 inflates (real Non page: 3.5 @1440×900, 9.4 @320×568). Dashboards/maps expect ~1. |
| O13 | overflow-x:hidden never on body (breaks sticky) | — | Corrected: breaks sticky only when html also sets overflow (body becomes scroller). Prefer overflow-x:clip guard; still find offender. |
| O14 | Five viewports 320/390/768/1280/1920 | Non captures 1440, 1024, 390 (+320) | Set = 320×568, 390×844, 768×1024, 1024×768, 1440×900 (+1920×1080 --wide). |
| O15 | "Style slop = looks like Tailwind defaults" | Judge the stack, not the item | ST patterns are stack detectors: single hit S3; ≥4 co-occurring S1. Never delete a single hit STYLE.md or a named reference explains. The Romney poster itself is a worked example (§15). |

### 1.1 Resolutions added in non.2 [+] (conflicts inside Non's own law; both sides preserved)

| # | Tension | Resolution [+] | Reason |
|---|---|---|---|
| O16 | ≥44px tap floor (B13) vs box-fit ≤1.6× content height (B3) | **Hit area ≠ visual box.** Visible bordered/filled box fits content; tap area extends invisibly (transparent padding, `::after` inset, padded wrapper with no chrome). Checker measures visual box for B3 and effective hit rect for B13 separately (§18.4). | A 16px glyph needs a 44px hit area; forcing the visual box to 44px violates B3, forcing it to 16px violates B13. Both laws hold when the two rects are decoupled. |
| O17 | ≤15 boxes/screen vs data tables, dashboards, marker clusters | **Definition of "box":** a container with border, fill, or elevation that *groups* content. Data cells, unchromed list rows, table rows, and map markers are **not** boxes. A table is one box; a docked instrument panel is one box. | Without a definition the cap is unimplementable on data products. The cap targets chrome, not data. |
| O18 | "One radius system" vs ≤5 pills (9999px) | Radius system = **one base radius** (or none) + full-round reserved for pills only. Mixed 8/12/16px across surfaces = fail. Pills counted separately (≤5). | Keeps "one system" literal while allowing the pill cap to mean something. |
| O19 | Map ≥60% vs attribution, legend, docked panels, overlay controls | **Formula:** map share = sample points over first screen whose topmost *visually opaque* node is inside the map subtree ÷ total points (§18.5). Docked panels and opaque overlays count against; transparent control wrappers and the map canvas itself do not. Attribution must remain visible (MP-03) even though it costs a few points. | Makes MP-01/MP-03 jointly measurable instead of contradictory. |
| O20 | "No first-load modal" vs legally required cookie/consent notice | Consent ships as a **slim docked band ≤56px** (counts in bottom-bar budget), never a modal wall, never covering map data on load. Jurisdiction-gate it where lawful. | Honors the no-modal law and the legal requirement; the band is chrome, budgeted like chrome. |
| O21 | "Stress failures S2 until real content reproduces" vs locale swap (LN-01) | **Synthetic** Latin compound injection = S2 candidate. **Shipped-locale strings** (Thai/Chinese the product actually serves) = real content → S1 on reproduction. Auditor runs the checker per locale URL (§17 RB-05). | Thai long strings are not a hypothetical; they are the product. The S2 grace applies only to invented stressors. |
| O22 | ≤2 font families (HARD) vs Thai Prompt/Kanit + ZH Noto Sans SC + Latin Jost | **The ≤2 cap applies to the Latin voice** (display + text). Script-coverage faces required by TH-05/ZH-01 are **not counted** toward the cap. Checker census reports per-script (§18.9). | A trilingual Non site cannot comply otherwise. The cap governs voice, not Unicode coverage. |
| O23 | "Symbols over prose" (B6) vs icon-only controls need names (AX-05) | Marks must be **conventional** (↑ ↓ ✓ ★ ✗ gauge, status mark) and carry `aria-label` + `title`. Invented glyphs or unlabelled marks fail AX-05. | Symbols compress sight, not access. Both laws hold with naming. |

Non's non-negotiables that survive every rule below: MSH is the root of slop · compact UI first · symbols over prose when clear · boxes fit content · logos never in boxes · map takes most of the screen with slim bars · empty space is a decision; subtract before you add · builder ≠ auditor · handwriting credited as Dr Non's own · Non's voice, humour and colour are never "fixed".

---

## 2. THREE THINGS CALLED "SPATIAL HALLUCINATION" (keep them apart)

| Family | What it invents | IDs here | Canonical home |
|---|---|---|---|
| Layout MSH (Massacre Spatial Hallucination) | Space with no job: oversized boxes, stretch-to-fill, voids, forever-scroll, chrome that eats the task | MSH-, CH-, SP-02/06/15, NG-* | Non-Slop MSH.md, ANTI-SPATIAL-HALLUCINATION.md |
| Geometry faults (original guide's "spatial hallucination") | Breaks of renderer physics: bleed, collision, occlusion, z-index wars, viewport-unit lies | SP-01…SP-20 | this guide |
| Map MSH | Fake lat/lng, centroids, guessed depth, invented place names | not in this guide | skills anti-spatial-hallucination, spatial-hallucination-kill; FloodDash knowledge/spatial-hallucination.md |

A map product with a UI can fail all three. Fixing a layout never touches pins; fixing a pin never touches layout. If a finding is about coordinates, stop and use the Map MSH skills.
Root-cause rule (MSH): fix the **first unnecessary expansion** in the chain (element grows → row/panel grows → content drops below first screen → related things separate → user scrolls through emptiness). Do not decorate the consequences. Runbook RB-03 [+] operationalizes this.

---

## 3. OPERATING PROTOCOL

1. **RENDER** the page. The model that wrote the code cannot see its own layout; source review cannot catch geometry faults.
2. **MEASURE** at 320×568, 390×844, 768×1024, 1024×768, 1440×900 (+1920×1080). Sweep-resize 320→1920 for breakpoint gaps. Run the local checker (§10.2, Appendix A).
3. **GREP** the source for fingerprints (§10.1). Read `STYLE.md` first; anything it names is style.
4. **STRESS** content: long strings (Latin, Thai, Chinese), empty, 100× rows, missing media, error (§10.3). Apply O21 severity.
5. **SCREENSHOT** and look at the first screen at 390 and 1440 and the silhouette (squint: could it be any SaaS page?). Compare against the eight Romney specimens (§6.2) as visual references.
6. **PRESERVATION DIFF [+]**: before any repair, inventory headings + product-specific facts + features (§13.5). After repair, assert zero substantive loss (MSH-10). Compaction moves detail behind disclosure; it never deletes earned content.
7. **REPORT** findings with pattern IDs; verdict PASS/REVISE/BLOCK (§13). A different agent audits before merge; evidence packet saved (§13.2).

Evidence rule. Runtime finding = `selector` + measurement. Static = `file:line`. Visual = screenshot + region. Anything else is a vibe and is **not emitted**. Example: "MP-01: `main#map` covers 44% of the 1024×768 first screen (rule ≥60%)." Lanes: `S` static grep · `R` runtime DOM · `V` visual review.
Severity: **S0** blocker (broken geometry, unreachable or deceptive content; cannot ship) · **S1** major (fix or written waiver) · **S2** minor tell · **S3** nit/taste.
Auto-S0: horizontal overflow >2px at a tested viewport · visible interactive covered by fixed/sticky layer · scroll trap · click-eating overlay or dead primary CTA · near-duplicate substantial sections · 404 on critical asset · map covered on load by modal/panel.

---

## 4. WHY MODELS EMIT THIS (where to audit hardest)

| Model failure | Produces | Audit |
|---|---|---|
| No render loop | SP-01…20 | every absolute position, fixed size, viewport unit |
| Distribution collapse (mean of Dribbble/Tailwind) | ST, TP, NG | palette, fonts, radii, section skeleton |
| Completionism (fills memorized template) | SP-02/03, CP-03, TP | section count, page height, triads |
| Symmetry prior (centred, equal, 3-col) | SP-06, TP-01, NG-06 | grid counts, weight balance |
| Safe-default prior | ST-05/09 | token census |
| Happy-path imagination (ideal lengths) | SP-11/12/20, TH-* | stress tests (§10.3) |
| Number guessing | SP-05/18 | z-[999], mt-[13px] |
| English-only imagination [+] | TH-, LN- | Thai/Chinese render, translation length |
| Screen-only imagination [+] | FM-, PR- | iOS input zoom, print preview, autofill, focus return |
| Chart-as-decoration imagination [+] | DV- | axes, datum, units, zone, encoding |

Heuristic: audit hardest wherever the model had to **guess a number** or **complete a pattern**.

---

## 5. PATTERN CATALOG — GEOMETRY FAULTS (SP)

| ID | Fault | Tell | Detect | Fix | Sev |
|---|---|---|---|---|---|
| SP-01 | Horizontal bleed | sideways scroll; content cut at right edge | R: scrollWidth−clientWidth>2, then walk offenders (box beyond edge **or text spilling out of its box**, §18.1); S: `rg 'w-screen\|100vw\|-ml-\|-mr-'` | width:100% not 100vw; minmax(0,1fr); min-width:0 on flex children; overflow-wrap:anywhere on user text; clip decorative absolutes at their section. overflow-x:clip on body is a guard, not a fix. **Fixed-position offenders escape body clip — fix at source** [+] | S0 |
| SP-02 | Vertical runaway | 15–40 viewports tall; every section min-h-screen; sliver scrollbar | R: scrollHeight/innerHeight at 1440×900 and 390×844; count min-h-screen\|h-screen; rows >50 unpaginated | one full-viewport moment max; height follows content; paginate/virtualise; merge restating sections via RB-08 (never delete facts). Thresholds [~ per O12]: marketing >10 S1, >20 S0; sections >12 flag; dashboards/maps exempt | S1→S0 |
| SP-03 | Section duplication / loop | reworded identical feature grids; duplicate React keys | R: **character 3-gram containment** (§18.7), not words, so Thai/CJK work; >0.8 candidate; >0.9 & substantial → S0. Substantial [~]: ≥180 whitespace-words (spaced scripts) **or ≥350 chars (Thai/CJK)** — "200 words" is meaningless without spaces | dedupe; every section answers a question no other answers | S0/S1 |
| SP-04 | Collision & occlusion | fixed header covers #anchor headings; sticky stacks; chat widget on CTA | R: after scrollIntoView on each [id], elementFromPoint at heading centre must hit it; interactive centres + inset corners must hit themselves (§18.2; skip points clipped by a scroll container) | scroll-padding-top + scroll-margin-top; reserve space for fixed bars; one sticky owner per edge | S0 if interactive covered |
| SP-05 | z-index inflation | z-[9999], modal under navbar | S: `rg 'z-\[\|z-index:\s*\d{3,}'`; R: distinct values excluding vendor widgets (Leaflet/MapLibre panes 200–1000) | token scale 10/100/1000/1100/1200; portals | S1 |
| SP-06 | Void & imbalance | orphan row stretched; >⅓-viewport empty band; 400px column in 1920 desert | V; R: grid children % columns; largest content-free band (§18.6) | counts that fit columns or a designed orphan; voids only with a named job | S1 |
| SP-07 | Grid/flex blowout | one long word widens a track; nested double padding | R: scrollWidth>clientWidth with overflow visible | repeat(n,minmax(0,1fr)); min-width:0; tables in overflow-x:auto; one container owns padding | S0/S1 |
| SP-08 | Viewport-unit lie | hero cut by mobile chrome; 100vw scrollbar overflow | S: `rg '100vh\|100vw\|h-screen'` | 100dvh/svh with 100vh fallback first; % for width. App shells: dvh (toolbar collapse resizes map); first-screen guarantees: svh [+] | S1 |
| SP-09 | Container drift | left edge zigzags (1200/1024/1400) | R: distinct section max-width >2 | one --container, one gutter; ≤1 full-bleed | S1 |
| SP-10 | Responsive phantom | never rendered below 1280; nav opens under content; hover-only menus | R: viewport sweep; open every menu/modal at 390; (hover:none) paths | mobile-first; every hover has tap/focus equivalent | S0/S1 |
| SP-11 | Media distortion | stretched avatars; CLS on load; icons 14/18/22px in one row | R: naturalWidth/Height vs rendered ratio (>5%); CLS | aspect-ratio + object-fit; intrinsic width/height; one icon size per context | S1 |
| SP-12 | Text overflow/truncation | usernames/URLs/Thai strings burst cards; clipped tone marks | R: stress injection (§10.3) then re-measure SP-01; card height Δ>25% in a row. Synthetic-stress hits S2 until real content reproduces; **shipped-locale hits S1 (O21)** [~] | overflow-wrap:anywhere on user text; line-clamp + title; **grapheme-safe truncation (TH-07)** [+]; text-wrap:balance headings; never fixed heights on text | S1/S2 |
| SP-13 | Phantom interactives | invisible overlay eats clicks; dead href="#" | R: elementFromPoint at centre of every control; enumerate href="#", empty handlers | pointer-events:none on decoration; wire or remove | S0 |
| SP-14 | Scroll traps & jacking | nested scroller captures wheel; map swallows page scroll on mobile; scroll-snap mandatory | R: 20-step programmatic scroll must reach bottom (§18.10; force scroll-behavior:auto during sweep [+]); inner scrollers >50vh | no scroll-jacking; embedded maps use two-finger/cooperative gestures; snap proximity | S0/S1 |
| SP-15 | Footer detachment | footer floats mid-viewport on short routes | V: 404/login at 1440×900 | flex column + main{flex:1} on content sites only | S2 |
| SP-16 | Safe-area violation | bar under iOS home indicator | S: viewport-fit=cover with no env(safe-area-inset-*) | padding-bottom:calc(var(--bar-h) + env(safe-area-inset-bottom)) | S1 |
| SP-17 | Hallucinated assets | 404 images; dead source.unsplash.com; placeholder hosts; icon names missing from set | R: HTTP ≥400 + console errors (same-site S1; third-party tile/API 4xx S2); S: placeholder grep | real assets or designed placeholders; verify every icon import | S0/S1 |
| SP-18 | Spacing entropy | mt-[13px], gap-7 among a scale; rhythm differs per section | R: distinct margin/padding/gap values (caveat §7); S: arbitrary-value grep | 4px scale 4/8/12/16/24/32/48/64/96; arbitrary values need a comment | S1/S2 |
| SP-19 | Alignment drift | icon baseline off 2–3px; card text starts at different x | V at 200% zoom; R: first-child text left Δ>2px across siblings | flex items-center; one alignment per component | S2 |
| SP-20 | State-space hallucination | assumes 3 cards, 12-char name, loaded data | R: empty / 100× / long-string / 404-media / error battery | design empty, loading (skeleton at exact final size), error, partial, overflow | S1 |

### 5.1 Layout-MSH patterns (from Non-Slop MSH.md, made checkable)

| ID | Pattern | Fail if | Detect |
|---|---|---|---|
| MSH-01 | First-screen task (B1) | primary info + primary action not visible together at 390×844 and 1440×900 | V + R: both inside 0..innerHeight |
| MSH-02 | Box fit (B3) | text ≪ its box; control/chip/stat >2× content width or >1.6× content height | R: content union via Range (§18.3) on bordered/filled boxes; **visual box only — hit area excluded (O16)** [+] |
| MSH-03 | Void (B4) | flat region >⅓ first screen with no named job; phone-width column floating on desktop; blank half while loading | V; R: occupancy grid, largest empty row-run (§18.6) |
| MSH-04 | Stretch (B4) | one tall grid column stretches its row; lone last tile spans the row | R: card height vs content height |
| MSH-05 | Scroll honesty (B5) | extra screens add no new fact or action | V; RB-08 inventory |
| MSH-06 | Symbols (B6) | long labels repeated where a clear mark (↑↓, gauge, status mark with aria-label) would do | V; names required (O23) |
| MSH-07 | Hierarchy (B7) | no 1st/2nd/3rd; type steps <1.5× | V; R: font-size ratio title:body |
| MSH-08 | Proximity (B8) | related controls on separate rows/edges; more space inside a group than between groups | V |
| MSH-09 | Glance path | headline separated from its copy by a heavy visual; Title → huge image → copy | V |
| MSH-10 | Preservation (B14) | "fixed" by deleting earned content or features | diff review; **automated inventory assert (§13.5)** [+] |
| CH-01 | Chrome cost (B2) | fixed/sticky/stacked bars exceed budget (§7) | R: edge-band union (§18.4) |
| CH-02 | Stacked identity | brand + page title + status + controls as separate bands when they are one group | V |
| LG-01 | Logo boxed (B10) | any border, outline, chip, pill, card, shadow or differing backing on a logo or its ancestors up to the section | R: logo img/svg + ancestors computed border/box-shadow/outline/background (§18.8); hairline borders count |

### 5.2 Map & data dashboards

| ID | Rule | Detect |
|---|---|---|
| MP-01 | Map ≥60% first screen at 390×844, 1440×900, 1024×768; panels are docked instruments; docked side panels count against map | R: visible-map sampling (§18.5, O19) |
| MP-02 | Top bar stack ≤56px and bottom bar stack ≤56px (each), counting stacked bands; nothing covers map on load (no modal, wall, welcome card; consent = band, O20) | R: edge-band union; V |
| MP-03 | Overlay controls (zoom, tools, time dock, legend) compact and off the data; attribution visible and uncovered (licence) | V; R: attribution rect vs bars |
| MP-04 | Marker/label collisions handled (declutter, priority labels), not left to overlap | R: marker/label rect overlaps |
| MP-05 | Marker hit area ≥44px (pad hit area, not glyph) or every marker reachable from list/search | R: effective hit probe (§18.4); V |
| MP-06 | Tile/layer 4xx (e.g. satellite frame not yet published) degrades silently to last good layer; never blank map | R: network 4xx on tile hosts |
| MP-07 | Live data shows timestamp and zone; stale labelled, not hidden | V; AX-09 announces changes [+] |
| MP-08 | Map is not a poster: readout and next action sit on map's edge; no hero band above map | V |
| MP-09 | Geographic honesty (pins, centroids, depth) is Map MSH, out of scope here | skills |
| MP-10 [+] | Keyboard & list route: map pan/zoom keyboard-operable; every marker reachable via list/search; visible focus on map controls; Escape closes popups | R: tab path; V |

---

## 6. STYLE, COPY, TEMPLATE, MOTION, A11Y, FORMS, DATA-VIZ, PRINT

### 6.1 Style slop (ST) — stack detectors; ≥4 co-occurring = S1 "template-grade page"; one hit alone S3 unless Non-Slop bans it

| ID | Pattern | Fingerprint | Detect | Fix |
|---|---|---|---|---|
| ST-01 | AI purple | indigo→violet→purple→pink gradients; #667eea→#764ba2 | S+R §9.1 | brand-derived palette; no default purple unless brand is purple |
| ST-02 | Gradient headline text | bg-clip-text text-transparent | S | solid ink; emphasis by weight/size (AX-01 risk) |
| ST-03 | Glass + aurora blobs | backdrop-blur on >30% surfaces; blur-3xl orbs | S | glass = one layered surface; blobs deleted |
| ST-04 | Uniform cardism | every surface rounded-2xl shadow-lg border | R: radius/shadow histogram | one radius system (O18); shadow = elevation, not decoration |
| ST-05 | Default font starter pack | one banned/starter face as only voice | R: font census | pair display face chosen for tone (§6.2) |
| ST-06 | Italic serif accent word | "Build *beautiful*" in Instrument Serif italic | S+V | earn emphasis from content (= NG-03) |
| ST-07 | Emoji-as-icon | 🚀✨🎯🔒⚡ in cards/nav/buttons | S: refined regex (§9.5) — pictographs + dingbats **minus Non's marks ✓✔★☆✗ and ↑↓**; **U+FE0F (emoji presentation) on a mark = emoji** [+] | real icon set; emoji only if STYLE.md names it |
| ST-08 | Lucide-default iconism | untouched defaults; Sparkles = "AI" | S: import census | one set, tuned stroke; custom glyph for signature features |
| ST-09 | Untouched framework defaults | shadcn zinc + default radii everywhere | R | theme the primitives |
| ST-10 | Reflex dark + neon | #0f172a/#111827/#18181b + cyan/violet neon, no reason | R: bg census | light default; dark only when used in dark (O8) |
| ST-11 | Bento compulsion | bento for homogeneous content | V | plain grid, or genuinely heterogeneous tiles |
| ST-12 | Hero pill badge | "✨ Introducing…" chip above h1 | V+S | delete unless real dated news |
| ST-13 | Fake social proof | invented logo cloud, "10,000+ users", pravatar testimonials | S+V | real proof or none (truthfulness failure) |
| ST-14 | Abstract 3D blob art | unrelated isometric/blob art | V | product screenshots, real photos, purposeful diagrams (no generated images unless Non asks) |
| ST-15 | Glow/gradient borders | conic-gradient border cards | S | one signature treatment max |
| ST-16 | Grid-line bg + noise | "Vercel grid" + grain everywhere | S | only if brand's signature |
| ST-17 | Rainbow icon squares | each feature icon in a different pastel tile | V | one accent; differ by content |
| ST-18 | Button hierarchy collapse | five competing "Get Started" | V (heuristic; "primary" judged by human) | one primary per viewport |

### 6.2 The eight giveaways — Romney specimens [+]
Source: **"Ban these before AI designs your site — The giveaways developers and designers told me they ban"**, Mitchell Romney (Senior Product Engineer and AI teacher), LinkedIn, 2026. Each card in the source poster is a *specimen*: the banned pattern rendered honestly so auditors can match it by eye. Each is **banned as a default**; allowed only as a deliberate choice stated in that product's `STYLE.md`. Review = grep + look + specimen match (V).

| ID | Giveaway (source name) · credit | Specimen (V reference from the poster) | Grep / runtime |
|---|---|---|---|
| NG-01 | **Eyebrows** · Johannes Nagl | Navy card; small tracked purple caps "FEATURES" sitting above a bold white heading "Everything you need". The kicker adds no fact. | `rg 'eyebrow\|kicker'`; R: small uppercase/tracked element immediately before h1–h3 |
| NG-02 | **Colour down one side** · Phil Whitehouse, Austin Ballard | Two navy rows, each with a bright cyan/violet vertical bar on the left edge and skeleton text lines; the bar signals nothing. | `rg 'border-l-\|border-left'`; R: border-left-width>2px with other sides 0 |
| NG-03 | **One italic word** · Austin Ballard | "Build *faster* with AI" — one word flipped to pink italic serif inside an otherwise plain bold headline. | R: h1–h3 em/i/span with different style/colour; `rg 'italic'` in headings (= ST-06/ST-02) |
| NG-04 | **All caps for looks** · sadeeqah S. | Tracked caps "BUILT FOR MODERN TEAMS" over a violet caps button "START FREE TRIAL"; caps used for texture, not acronyms. | `rg 'uppercase\|tracking-\|letter-spacing'`; R: text-transform:uppercase count. **Scope tracking checks to Latin blocks; :lang(th)/:lang(zh) resets are lawful (TH-03)** [+] |
| NG-05 | **Inter on everything** · sadeeqah S. | Plain Inter heading "The platform for everything" + grey blurb "Ship faster with tools your team will love." One default face as the whole voice. | R: font census (§9.6). Banned primary: Inter, Poppins, Montserrat, Roboto, Open Sans, Lato, DM Sans, Space Grotesk, Geist, Plus Jakarta Sans, Manrope, Nunito, naked system-ui; plus guide's Outfit, Sora, Syne, Clash Display, Satoshi, Cabinet Grotesk. House: Jost (first), Josefin Sans, League Spartan; Thai Prompt/Kanit; ≤2 families **per Latin voice (O22)** |
| NG-06 | **Too many cards** · Bryce Galbraith | Three equal outlined stat cards "24 · 3 · 99%" each with a skeleton underline; a row of equal boxes where a ruled strip or inline numbers would do. | R: ≥3 sibling boxes equal width, one big number each; fix = ruled strip or inline numbers |
| NG-07 | **A blurb under every title** · (no individual credit shown in source) | "Settings" followed by a muted violet blurb "All user settings in one place, grouped by tabs." and a skeleton bar; the blurb restates the title. | V; R: heading followed by small muted `<p>` repeated ≥3× |
| NG-08 | **Blinking status dots** · (no individual credit shown in source) | Green dot "All Systems Operational", violet dot "AI Engine Active"; decorative pulse implying liveness with no real feed. | `rg 'animate-pulse\|animate-ping\|@keyframes (pulse\|blink)'`; show status only if real, live, actionable, as plain text with a time |

Specimen-match technique [+]: when reviewing screenshots, compare each candidate region against the eight specimens above. A match is a *candidate*, then `STYLE.md` decides. The specimens are reference images, not a style to copy.
Calibration note [+]: the source poster itself sets "Ban" in hot pink inside a black headline (an NG-03-shaped move) and lays out eight equal rounded cards. Both are deliberate, named choices by its author, and the cards are heterogeneous specimens, not a stat-row. This is O15 in the wild: judge the stack and the intent, not the item. See §15.

### 6.3 Copy slop (CP)

| ID | Pattern | Fingerprint |
|---|---|---|
| CP-01 | Verb-your-noun headline | Unlock/Unleash/Supercharge/Empower/Revolutionize/Elevate/Reimagine/Transform your … |
| CP-02 | Buzzword density | seamless(ly), effortless, cutting-edge, game-changing, blazing-fast, next level, "in today's fast-paced world" |
| CP-03 | Triadic everything | exactly 3 features/steps/tiers/testimonials/stats regardless of content — S3, human judgement only |
| CP-04 | Antithesis tic | "It's not just X — it's Y", "Stop X. Start Y.", "Say goodbye to X" (construction, not em dash) |
| CP-05 | Placeholder brand names | Acme, Nexus, Nova, Lumina, Zenith, Aether, Flux… — exclude repo's own product names (a real "Pulse") |
| CP-06 | Filler metrics | "10,000+ happy customers", "99.9% uptime", "4.9/5", "10x faster" — unsourced |
| CP-07 | CTA clichés | "Get Started Free", "Start your journey", "Join the revolution" |
| CP-08 | Restating headers | "Our Features", "Why Choose Us", "What We Offer" |
| CP-09 | Debris | lorem ipsum, TODO, "Your Company", stale hardcoded © year |
| CP-10 [+] | Register / calque drift | Thai particles ครับ/ค่ะ inconsistent with product voice; ZH 您/你 mixed; machine-translation calques; half-translated labels. Human check; each language gets its own register (§8) |
| CP-11 [+] | Mixed-script strings | dates/units/numbers violate TH-06/ZH-02; B.E. and C.E. in one string; number split from unit (LN-06) |

Rule: copy holds ≥1 fact only this product could claim (number, name, mechanism); zero = S1 truthfulness failure. Verb + object on buttons; no exclamation marks in UI; no "Welcome back 👋". Non's own voice and humour are never "fixed".

### 6.4 Template slop (TP) — detector only; never a licence to reorder or delete a real product's sections

| ID | Skeleton |
|---|---|
| TP-01 | navbar → pill → gradient-word h1 → dual CTA → screenshot-in-frame → logo cloud → feature cards → bento → 1-2-3 steps → stats band → testimonials → 3-tier pricing → FAQ → mega-CTA → 4-col footer. ≥6 consecutive canonical slots = S1 |
| TP-02 | "Welcome back" → 4 KPI cards all ↑12.5% → gradient area chart → activity table → lucide sidebar |
| TP-03 | Pricing spotlight (middle tier elevated regardless of strategy) |
| TP-04 | How-it-works 1-2-3 when product has one step |
| TP-05 | FAQ padding |
| TP-06 | Mega-CTA band restating hero |
| TP-07 | Heart footer (4 columns + "Built with ❤️") |
| TP-08 | Split auth page with fake testimonial |

Repeated structure (product cards, specimen sheets) ≠ repeated content (SP-03).

### 6.5 Motion (MO) and Accessibility (AX)

| ID | Pattern | Fix |
|---|---|---|
| MO-01 | Fade-up-everywhere | one entrance pattern, content visible by default |
| MO-02 | Infinite logo marquee | static row |
| MO-03 | Ambient orb drift | delete; ≤1 ambient animation per page |
| MO-04 | Hover-scale-everything | hover states say "interactive", not confetti |
| MO-05 | Animated counters | static real numbers |
| MO-06 | Typewriter hero | one static, specific headline |
| MO-07 | No reduced-motion path | S1. prefers-reduced-motion kills non-essential motion (keep essential progress indicators) |
| MO-08 | Animating layout properties | transform/opacity only; ≤300ms UI, ≤600ms entrance; no transition-all |

| ID | Check | Threshold |
|---|---|---|
| AX-01 | Contrast incl. gradient/glass/gradient text (lightest stop) | 4.5:1 body, 3:1 large/UI |
| AX-02 | Touch targets | <24×24 fail (inline text links exempt, WCAG 2.5.8); ≥44×44 primary touch controls (Non B13). **Hit area may exceed visual box (O16)** |
| AX-03 | Focus | outline:none without replacement ring = S1 |
| AX-04 | Heading hierarchy | one h1, no skipped levels |
| AX-05 | Icon-only controls | accessible name (O23) |
| AX-06 | Viewport meta | present; user-scalable=no / maximum-scale=1 = S1 |
| AX-07 | lang | on `<html>` and every block in another language (en, th, zh-Hans/zh-Hant) |
| AX-08 | Text zoom | usable at 200% text size and 320px reflow |
| AX-09 [+] | Async status announced | load/error/stale changes reach aria-live=polite region; never colour-only; ties MP-07, FM-04 |
| AX-10 [+] | Modal/drawer focus | trap while open, Escape closes, focus returns to invoker; background inert/aria-hidden; no focus loss to body |

### 6.6 Forms & input geometry (FM) [+] — the mobile faults screen-only models never see

| ID | Fault | Tell | Detect | Fix | Sev |
|---|---|---|---|---|---|
| FM-01 | iOS focus zoom | input/select/textarea font-size <16px → Safari zooms on focus; layout bleeds, controls unreachable | R: computed font-size of fields at 390 <16px | ≥16px (1rem) on focusable fields; never mask with maximum-scale=1 (AX-06) | S1 |
| FM-02 | Label & name | placeholder used as label; missing for/id, name, autocomplete | R: fields without associated label; S | real `<label>`, autocomplete where standard; placeholder ≠ label | S1 |
| FM-03 | Input mode | numeric field opens letter keyboard; Thai text autocapitalized | S: type/inputmode/enterkeyhint/autocapitalize | inputmode=numeric/decimal, enterkeyhint=search/go, autocapitalize=off on Thai (TH-08) | S2 |
| FM-04 | Error & status | error shown by red border only; async result silent | R: aria-describedby/aria-live; V | inline error tied to field, polite live region, text + mark not colour alone | S1 |
| FM-05 | Autofill contrast | -webkit-autofill yellow on dark surface unreadable | S+V | restyle autofill to palette (inset box-shadow trick), keep text contrast | S2 |
| FM-06 | Dead disabled | submit disabled with no reason; loading looks dead | V | visible helper reason; loading shows progress + label, not a grey wall | S2 |
| FM-07 | Silent destructive | delete with no confirm/undo | V | confirm or undo toast ≥6s with action; never silent loss | S1 |

### 6.7 Data-viz honesty (DV) [+] — charts are claims, not decoration

| ID | Fault | Fail if | Sev |
|---|---|---|---|
| DV-01 | Truncated axis | y-axis baseline cut without break mark or stated baseline; flood levels without datum | S1 |
| DV-02 | Colour-only encoding | series distinguishable by hue alone; no direct labels/pattern/luminance; >8 hues | S1 |
| DV-03 | Units & datum missing | axis/legend lacks unit (m MSL vs m ground, mm/h, °C); datum is a geographic claim → Map MSH if invented | S1 |
| DV-04 | Time axis naked | no zone, no stamp; B.E./C.E. mixed (TH-06) | S1 |
| DV-05 | Rainbow depth scale | depth/risk scale not perceptually ordered; use ordered lightness (sequential), legend with breaks | S1 |
| DV-06 | Chartjunk | gradient fill under every line, 3D bars, needless dual axes (ties ST) | S2 |
| DV-07 | Scale-less sparkline | no min/max/last or ticks; reader cannot judge magnitude | S2 |
| DV-08 | Stale live chart | no timestamp + stale label (MP-07 sibling); announced via AX-09 | S1 |

### 6.8 Print / A4 / A5 (PR) [+] — Non's reports are physical objects

| ID | Rule | Detect | Sev |
|---|---|---|---|
| PR-01 | @page size A4/A5 + margins; body measure physical (§7), not ch | S: @page; V: print preview | HARD (Non) |
| PR-02 | Fixed/sticky chrome, map controls, toasts hidden in print; map prints as static snapshot with attribution + timestamp | V: print preview | S1 |
| PR-03 | Break control: break-inside:avoid on cards/rows/figures; break-after:avoid on headings; orphans/widows ≥2 | V: multi-page preview | S1 |
| PR-04 | Light print tokens; never ink-flood dark surfaces; hairline borders | V | S1 |
| PR-05 | Thai/CJK print: line-height ≥1.5/1.7 preserved; fonts embedded/subset; no tofu in PDF | V: PDF text extraction | S1 |
| PR-06 | External links show href in reports (per STYLE.md); QR/short URL for map links | V | S3 |
| PR-07 | Print uses resolved absolute URLs; lazy images loaded before print (beforeprint) | S+R | S1 |
| PR-08 | Multi-page reports: page numbers, running header, report ID + generated-at + zone | V | S2 |

---

## 7. BUDGETS & THRESHOLDS (one table; status says how much to trust each)
HARD = Non's law, fails review · PROPOSED = starting budget, measure and adjust per product in STYLE.md · SIGNAL = flags a case to look at, never decides.

| Quantity | Value | Status |
|---|---|---|
| Horizontal overflow | ≤2px every tested viewport | HARD |
| Interactive covered by fixed/sticky layer | 0 | HARD |
| Map share first screen (map products) | ≥60% (390×844, 1440×900, 1024×768); formula O19/§18.5 | HARD (Non) |
| Top bar stack / bottom bar stack (map products) | ≤56px each; consent band counts (O20) | HARD (Non) |
| Fixed+sticky chrome, content sites | ≤18% viewport height phones, ≤12% desktop (≈150px @844, ≈108px @900) | PROPOSED |
| Box vs content (visual box, O16) | ≤2× content width, ≤1.6× content height; "box" defined O17 | HARD (Non) |
| Void on first screen | no flat region >⅓ without named job | HARD (Non) |
| Per screen | ≤15 boxes · ≤3 shadows · one radius system (O18) · ≤5 pills · ≤8 type sizes · 0 emoji icons | HARD (Non) unless STYLE.md |
| Type step title:body | ≥1.5× | HARD (Non) |
| Touch targets | <24px fail; ≥44px primary touch (effective hit, O16) | HARD / HARD (Non) |
| Input font-size on mobile | ≥16px on focusable fields (FM-01) [+] | HARD |
| Page height ÷ viewport @1440×900 & 390×844 (marketing) | 4–8 normal · >10 S1 · >20 S0; compact-first (MSH-05) is the law, ratio is evidence [+] | PROPOSED |
| z-index distinct values (own code) | ≤6; none ≥1000 outside scale | PROPOSED |
| Distinct spacing values | ≲12 coherent page, >20 look (computed styles resolve clamp/%/auto/negatives → counts run high; compare product baseline) | SIGNAL |
| Font families | ≤2 Latin voice; script-coverage faces excluded (O22) [+] | HARD (families) |
| Distinct colours | per-product baseline | SIGNAL |
| Default-token ratio (painted colours ≈ §9.1, normalized §18.11) | 0–0.2 usual; exact-hex misses oklch/lab → normalize via canvas; never a gate (O2) | SIGNAL |
| Section count (marketing) | 5–9 typical, >12 look | SIGNAL |
| CLS / LCP / INP | ≤0.1 / ≤2.5s / ≤200ms | PROPOSED (perf finding, not slop) |
| Body measure | ~60–70 Latin chars (A4/A5); Thai ~40–60, ZH ~30–45 by physical width (§8) | HARD (Non) |
| Primary CTAs per viewport | 1 (human calls "primary") | SIGNAL |
| Print measure & breaks | A4/A5 @page; orphans/widows ≥2 (PR-01/03) [+] | HARD (Non) / PROPOSED |

---

## 8. THAI, CHINESE, TRILINGUAL LAYOUT
Non's public frontends ship English, Thai and Chinese (Simplified unless stated) unless repo says otherwise. Each language gets its own register, not word-for-word translation.

| ID | Rule | Detect |
|---|---|---|
| TH-01 | lang on `<html>` and per block (th, en, zh-Hans/zh-Hant). Thai word-breaking depends on lang | S/R: documentElement.lang; Thai-char blocks with no lang=th ancestor |
| TH-02 | Thai body line-height ≥1.5 (headings ≥1.3); stacked vowels/tone marks clip at ~1.2 under overflow:hidden. Checker: body <1.5 → S1; any Thai <1.3 → clip-risk S1; 1.3–1.5 body → S1 (law) [~ clarified] | R: Thai text nodes computed line-height/font-size |
| TH-03 | No letter-spacing, no synthetic italic, no text-transform on Thai/CJK; faux-bold only if family ships bold | S: tracking on Thai blocks; R: computed |
| TH-04 | Thai/CJK no spaces: overflow-wrap:anywhere on user/data strings; never word-break:keep-all on Thai; text-wrap:balance fine on headings; no justify without text-justify:inter-character | R: stress string (§10.3) |
| TH-05 | Face: Thai Prompt or Kanit (non-looped, house); coverage fallbacks so nothing is tofu: "Prompt","Kanit","Noto Sans Thai","Thonburi","Leelawadee UI",sans-serif. Load Thai subset (unicode-range); font-display:swap with metric-matched fallback (size-adjust) so swap doesn't shift | R: **CDP CSS.getPlatformFontsForNode on Thai nodes (§18.9)** — computed stack ≠ rendered face; network: Thai subset fetched |
| TH-06 | Buddhist-era vs Gregorian consistent: Thai UI B.E. (2569), English C.E. (2026); never mix in one string; times carry zone (Bangkok vs Tokyo) | V; S: formatter locale/calendar |
| TH-07 [+] | Grapheme-safe truncation: never slice a Thai tone cluster. Use Intl.Segmenter('th',{granularity:'grapheme'}) for ellipsis/line-clamp fallbacks; CSS line-clamp is safe, JS .slice(0,n) is not | S: `rg '\.slice\(0,'` near Thai text; R: stress |
| TH-08 [+] | Thai input affordances: autocapitalize=off, spellcheck=false where red squiggles misfire, inputmode per FM-03; never force uppercase on Thai | S |
| ZH-01 | lang="zh-Hans" (zh-Hant for TW). Stack "Noto Sans SC","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif (TC: "Noto Sans TC","PingFang TC","Microsoft JhengHei"). Match weights to Latin; body ≥14px, line-height 1.6–1.8 | R: font census |
| ZH-02 | Measure ~30–45 ZH chars/line (same physical width as Latin). No italics/tracking/all-caps logic. Full-width punctuation; never split number from unit | V |
| ZH-03 [+] | CJK line-break rules: line-break:strict (kinsoku) where supported; no line-start closing punctuation 。，、；）】; graceful degradation elsewhere | R: computed line-break; V |
| LN-01 | Length budget: Thai UI labels up to ~1.5× English, Chinese ~0.5× (planning heuristic). Fixed-width buttons/bars/tabs must survive longest real translation; a bar sized for Chinese breaks in Thai | R: swap lang, re-measure SP-01/12; **shipped-locale = S1 (O21)** |
| LN-02 | Language switch shows each language in its own script (ไทย · EN · 中文), not flags; fits top bar without wrapping at 320 | V |
| LN-03 | Bars/tabs ≥56px only if a 2-line Thai label needs it; otherwise shorten label (symbols over prose) rather than grow bar | R: chrome budget with lang=th |
| LN-04 | Same layout intent in all three languages: reading order, focus order, glance path checked in each | V |
| LN-05 | Mixed scripts one line: no manual spaces; check baseline alignment; Latin face must not make Thai look smaller (font-size-adjust or per-lang sizes) | V at 200% |
| LN-06 [+] | Number + unit stay together: U+00A0 or white-space:nowrap on the group; applies to all scripts (CP-11, ZH-02) | S+R |
| HW-01 | Handwriting credit: any handwriting/signature/annotation/scrawl is **Dr Non's own handwriting**; credit in CREDITS.md/About. Never attribute to a font/foundry/Google font; never fake with script font or generated image presented as his. Decorative script font labelled as that font | S: `rg -i 'handwrit\|Caveat\|Kalam\|Mali\|Sriracha\|Itim\|Patrick Hand\|Permanent Marker'` then confirm credit; authenticity human check |

---

## 9. FINGERPRINT TABLES

9.1 Default-palette hexes (Tailwind-family; v4 emits oklch — normalize §18.11 before matching): `#667eea→#764ba2` (strongest tell) · `#6366f1` indigo-500 · `#8b5cf6` violet-500 · `#a855f7` purple-500 · `#d946ef` fuchsia-500 · `#ec4899` pink-500 · `#3b82f6` blue-500 · `#10b981` emerald-500 ("↑12.5%") · `#22d3ee` cyan-400 · `#0f172a / #111827 / #18181b` reflex dark.
9.2 Fonts: see NG-05 / §9.6. One banned face as sole voice = ST-05/NG-05. Display+text pairing with intent fine.
9.3 Radius/shadow defaults: rounded-lg=8 · xl=12 · 2xl=16 · 3xl=24px. Histogram mode 16px + single shadow-lg everywhere = ST-04. One radius system per O18.
9.4 Placeholder hosts: source.unsplash.com (dead) · via.placeholder.com · picsum.photos · i.pravatar.cc · ui-avatars.com · placehold.co → SP-17/ST-13 in production.
9.5 [+] Marks vs emoji. Non's marks: ✓ U+2713, ✔ U+2714, ★ U+2605, ☆ U+2606, ✗ U+2717, ✕ U+2715, ↑ U+2191, ↓ U+2193 (and gauges). These are **not** emoji-as-icons when used as named marks (O23); the Romney poster's pink ✗ bullets are exactly this case. U+FE0F (variation selector-16) forces emoji presentation on any symbol → flag. Pictographs U+1F300–1FAFF always flag unless STYLE.md names emoji voice.
9.6 [+] Banned-primary faces (consolidated grep): Inter, Poppins, Montserrat, Roboto, Open Sans, Lato, DM Sans, Space Grotesk, Geist, Plus Jakarta Sans, Manrope, Nunito, Outfit, Sora, Syne, Clash Display, Satoshi, Cabinet Grotesk, naked system-ui. House: Jost, Josefin Sans, League Spartan; Thai Prompt/Kanit; ZH coverage per ZH-01 (not counted, O22).
9.7 [+] Named reference palettes (style when cited in STYLE.md, not slop): the Romney poster — warm paper ground, deep navy specimen cards, one hot-pink accent, black grotesque display. Described visually, not measured; matching it is a deliberate choice only if STYLE.md names it.

---

## 10. DETECTION TOOLKIT

### 10.1 Static grep battery (rg)
```bash
rg -n --pcre2 '(from|via|to)-(indigo|violet|purple|fuchsia|pink)-\d{2,3}' -g '*.{tsx,jsx,vue,svelte,html,css}'   # ST-01
rg -ni '667eea|764ba2|6366f1|8b5cf6|a855f7|d946ef|ec4899'                                                       # ST-01
rg -n 'bg-clip-text|background-clip:\s*text|backdrop-blur|blur-3xl'                                             # ST-02/03
rg -n 'w-screen|100vw|min-h-screen|h-screen|100vh'                                                              # SP-01/02/08 (verify intent)
rg -n 'z-\[|z-index:\s*[0-9]{3,}'                                                                               # SP-05
# ST-07 [~]: pictographs always; dingbats minus Non's marks (incl. ✗ ✕); FE0F = emoji presentation
rg -n --pcre2 '[\x{1F300}-\x{1FAFF}]|\x{FE0F}|(?![\x{2713}\x{2714}\x{2605}\x{2606}\x{2717}\x{2715}])[\x{2600}-\x{27BF}]' -g '*.{tsx,jsx,html,md}'
rg -ni 'seamless|empower|unleash|supercharge|revolutioniz|next level|game.chang|cutting.edge|blazing|lightning.fast|lorem ipsum|your company'  # CP
rg -ni 'source\.unsplash|via\.placeholder|picsum|pravatar|ui-avatars|placehold\.co'                             # SP-17
rg -n 'uppercase|tracking-|letter-spacing|border-l-|border-left|animate-(pulse|ping)|@keyframes (pulse|blink)' # NG-01…04,08 (scope tracking to Latin)
rg -n 'whileInView|initial=\{\{\s*opacity|hover:scale|transition-all'                                           # MO
rg -n 'prefers-reduced-motion'                                                                                  # ABSENCE = MO-07
rg -n 'user-scalable=no|maximum-scale=1'                                                                        # AX-06
rg -n 'key=\{(i|idx|index)\}|Math\.random\(\)'                                                                  # SP-03
rg -ni 'handwrit|Caveat|Kalam|Mali|Sriracha|Itim|Patrick Hand|Permanent Marker'                                # HW-01 (confirm credit)
rg -n '\.slice\(0,' -g '*.{ts,tsx,js,jsx}'                                                                      # TH-07 (grapheme-unsafe truncation) [+]
rg -n 'inputmode|enterkeyhint|autocapitalize|autocomplete'                                                      # FM-02/03 [+]
rg -n '@page|break-inside|orphans|widows|beforeprint'                                                           # PR [+]
```
Hits are candidates: read STYLE.md, then decide. z-50/rounded-* alone are not findings.

### 10.2 Local runtime checker (free; no GitHub Actions)
`tools/slop-check.mjs` — **reference build shipped in Appendix A [+]**. Spec: §18 algorithms; validate with Appendix B fixture before trusting. It measures per viewport: overflow + offenders (clip-filtered + text spill), occlusion, effective tap hits, chrome edge-band union, visible map share, logo boxing, box-fit, void occupancy, Thai lang/line-height/spacing/italic + rendered platform fonts, font/radius/shadow/box/pill/type census, dup 3-gram, 4xx classification, scroll sweep, reduced-motion/viewport meta, advisory normalized default-token ratio. Emits evidence, not a score. ADVISORY lines never gate. Complements, not replaces, Non-Slop scan/render and Palette slop-lint/spatial-audit.
```bash
npm i -D playwright-core   # or playwright (then npx playwright install chromium)
CHROME_PATH=/usr/bin/google-chrome PW_MODULE=$(pwd)/node_modules/playwright-core/index.mjs \
  node tools/slop-check.mjs https://flood.nonarkara.org --map --wide --shots --out ./slop-out
# Per locale (O21): run once per shipped locale URL; report lists langs checked.
```
Read-only by default: no clicks, no mutations. `--stress` mutates the in-page DOM only (never the server) and tags synthetic hits S2. Exit codes: 2=S0 present, 1=S1 present, 0=clean — a finding signal, not a score.

### 10.3 Content-state stress battery
```js
// 1) Long strings: Latin compound + unbroken Thai + Chinese
const S=' Donaudampfschifffahrtsgesellschaftskapitän สถานีตรวจวัดระดับน้ำลุ่มน้ำเจ้าพระยาตอนล่างบริเวณปากคลองประปา 智慧城市数据平台综合监测预警系统';
document.querySelectorAll('h1,h2,h3,p,button,a,td,li,span').forEach(el=>{ if(!el.children.length&&el.textContent.trim()) el.textContent+=S; });
// 2) Empty: remove list/grid items → collapsed voids, missing empty state?
// 3) Scale: clone rows/cards ×100 → pagination/virtualisation, page height
// 4) Missing media: point every img.src at a 404 → fallback + reserved size
// 5) Locale: load each shipped locale URL (th/en/zh-Hans), re-measure bars/tabs (LN-01). Shipped-locale hits = S1 (O21).
// 6) [+] Grapheme: truncate Thai via .slice(0,n) vs Intl.Segmenter → tone-cluster cut (TH-07)
```
Synthetic stress failures S2 until real content reproduces; shipped-locale S1. Also: open every menu/modal at 390 (Escape + focus return, AX-10); tab through page (AX-03); click every CTA (SP-13); print preview A4/A5 (PR).

### 10.4 Visual heuristics
Left-edge line (SP-09) · orphan last row (SP-06) · empty band >⅓ viewport (MSH-03) · text <16px from edge · overlapping text · purple+glass+emoji+pill co-occurring · sliver scrollbar on marketing page · footer mid-viewport on short route · silhouette test (could this outline be any SaaS page? → fix hierarchy, not colours) · **eight-specimen match (§6.2)** [+] · iOS focus zoom (FM-01) · autofill yellow-on-dark (FM-05) · print chrome/ink-flood/orphans (PR) · focus ring visible on every stop (AX-03/10).

---

## 11. GEOMETRY CONTRACT (baseline CSS for content sites)
```css
:root{ --space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-6:24px;--space-8:32px;--space-12:48px;--space-16:64px;--space-24:96px;
  --container:72rem; --header-h:3.5rem; --z-raised:10;--z-sticky:100;--z-overlay:1000;--z-modal:1100;--z-toast:1200; }
html{ scroll-padding-top:var(--header-h); }
body{ overflow-x:clip; }   /* guard only; find offender. Fixed-position elements ESCAPE this clip [+] */
.container{ width:100%; max-width:var(--container); margin-inline:auto; padding-inline:clamp(1rem,4vw,2rem); }
img,video,canvas,svg{ max-width:100%; height:auto; }
.grid>*,.flex>*{ min-width:0; }   /* remove where intentional overflow is designed */
p,li,td,h1,h2,h3{ overflow-wrap:break-word; } .user-text{ overflow-wrap:anywhere; }
h1,h2,h3{ text-wrap:balance; } p{ text-wrap:pretty; }
section{ scroll-margin-top:var(--header-h); }
.fixed-bottom{ padding-bottom:calc(var(--space-4) + env(safe-area-inset-bottom)); }
input,select,textarea{ font-size:max(1rem,16px); }   /* FM-01 [+] */
:lang(th){ line-height:1.55; letter-spacing:0; font-style:normal; }
:lang(zh){ line-height:1.7; letter-spacing:0; font-style:normal; line-break:strict; }  /* :lang(zh) matches zh-Hans/zh-Hant; ZH-03 [+] */
@media (prefers-reduced-motion:reduce){ *,*::before,*::after{ animation-duration:.01ms!important; transition-duration:.01ms!important; } }
@media print{  /* PR [+] — extend per product */
  header,nav,.fixed-bottom,.toast,[data-chrome]{ display:none!important; }
  body{ background:#fff; color:#111; }
  figure,table tr,.card{ break-inside:avoid; } h1,h2,h3{ break-after:avoid; }
  p{ orphans:2; widows:2; }
}
```
Grids use repeat(n,minmax(0,1fr)), never bare 1fr where content can be wide. Media: aspect-ratio + object-fit + intrinsic width/height.
Removed from original (kept removed): scrollbar-gutter:stable (blank gutter on app shells), flex-column body (breaks grid app shells), .hero{min-height:100svh} (void by default). Map/app shells instead: `html,body{height:100dvh;margin:0} #app{display:grid;grid-template-rows:auto 1fr auto;height:100dvh} #map{min-height:0}`. First-screen guarantees use svh; shells use dvh (SP-08 note).

---

## 12. DISTINCTIVENESS (subtract, then be specific)
Slop is falling back on defaults; style is deliberate. The cure for a generic page is something specific, not a quota and not more deletion.
- Palette from the subject, built in oklch; one accent that means something; neutrals tinted toward it; ≤2 saturated accents per view.
- One display face for tone + one text face for reading (house list, NG-05); scale steps ≥1.5× between levels; ≤8 sizes.
- A signature stated in STYLE.md (ruled hairlines, an oversized numeral, paper texture, one flat colour field, Non's handwriting…). A decision, written down, owned by the product.
- Template test: put a competitor's name on the screen; if it still fits, push the Signature and the product's World (its real objects, maps, documents).
- Truthful content: real numbers/names or clearly labelled placeholders; ≥1 fact only this product could claim.
- Theme the primitives (tokens, borders, density, focus rings) before shipping shadcn/Tailwind.
- Motion budget: one entrance pattern, ≤300ms UI, ≤1 ambient loop, snap/steep easing, reduced-motion honoured.
- Delete test: remove any section that restates another; length follows content. **Compaction preserves facts behind disclosure (RB-08); it never deletes earned content.** [+]
- Lineup test: screenshot beside ten competitors; if indistinguishable, redo the Signature, not the gradients.
Never: rename product, change features or section order, invent data, swap one trend for another, strip Non's voice/humour/colour to look "clean", or make every site equally plain.

---

## 13. REPORTING

Verdict block (house format):
```
Verdict: PASS / REVISE / BLOCK
Auditor (≠ builder):
URL / PR:
Widths / langs checked:
Findings (pattern ID → selector → measurement → smallest repair):
Scanner / slop-check: clean / S0 / S1 / S2 (advisory lines listed separately)
Kept on purpose (STYLE.md):
Unverified:
```
PASS = no S0, S1 fixed or waived in writing, independent auditor named, evidence kept (before/after @390 & 1440). REVISE = fixable without product loss. BLOCK = S0, self-review only, or map/geo hallucination on a live pin.
Finding JSON (what slop-check emits): `{"pattern":"MP-01","severity":"S1","viewport":1024,"selector":"main#map","evidence":{"firstScreenPct":44,"rule":">=60"},"lane":"R","fix":"…","screenshot":"slop-1024.png"}`

### 13.1 Written waiver schema [+] (S1 "waived in writing" needs a shape)
```json
{"pattern":"ST-11","selector":"section.bento","reason":"heterogeneous tiles: live map, doc scan, gauge photo","owner":"Non","styleAnchor":"STYLE.md#signature-bento","expires":"2027-03-01","auditor":"msh-auditor"}
```
No waiver without owner + reason + STYLE.md anchor (or explicit owner override) + expiry. Expired waivers re-open as S1.

### 13.2 Evidence packet [+] (saved per audit)
`slop-out/<date>-<host>/`: `findings.json` · `advisory.json` · `console.log` · `network-4xx.json` · `before-390.png` `before-1440.png` (+after) · `widths-lang.txt` · `inventory-before.json` `inventory-after.json` (§13.5) · `waivers.json` · `allowlist.json`. Naming is stable so scripts diff across runs. Packet is the audit's memory; a verdict without a packet is unverified.

### 13.3 Per-repo allowlist [+] (stop nagging named choices)
`slop-allowlist.json`: `[{pattern, selector, reason, styleAnchor, expires}]`. Checker suppresses matching ADVISORY/S2/S3 lines (never S0; S1 only with a valid waiver). Allowlist entries expire; expiry re-opens the finding. This is the STYLE.md escape hatch made machine-readable.

### 13.4 Auditor independence [+]
"Different agent" = different session/model with no shared builder context. Auditor re-renders and re-measures; never trusts builder screenshots or builder-reported measurements. Builder may not sign the verdict. If only one agent is available, verdict is BLOCK (self-review) until a second pass exists.

### 13.5 Preservation diff [+] (MSH-10 made checkable)
Before repair: extract inventory = normalized heading texts + product-specific fact strings (numbers with units, names, dates) + feature/CTA labels + section order. After repair: assert (a) no heading/fact/feature removed, (b) section order unchanged, (c) any moved detail still reachable (disclosure expand, link, or page). Diff output saved in packet. A repair that fails this is MSH-10 S1 regardless of how much better it looks.

---

## 14. CHECKLISTS

60-second triage: overflow @320/390? · map ≥60% & bars ≤56px (map products)? · logos boxed? · NG-01…08 not named in STYLE.md (specimen match §6.2)? · purple/glass/emoji/pill co-occurring? · placeholder hosts or 4xx? · reduced-motion handled? · Thai line-height ≥1.5 & lang set? · one primary CTA? · input font-size ≥16px @390? · different agent audited?

Full audit per viewport: overflow offenders listed · anchors land below fixed header · every control hit-testable at centre + inset corners · menus/modals open/close/Escape/focus-return @390 · sweep 320→1920 no collision/void windows · taps ≥24 (≥44 primary, effective hit) · media undistorted, CLS ≤0.1 · stress battery incl. Thai/ZH (O21 severity) · short-route footer · all three languages · keyboard path + visible focus · print preview A4/A5 · preservation diff clean · evidence saved.

Pre-ship: zero S0 · S1 fixed or waived in writing · independent auditor named · STYLE.md current (names every deliberate giveaway) · ≥1 product-specific fact in copy, zero fabricated proof · all five content states designed · handwriting credited · packet complete · allowlist/waivers unexpired.

---

## 15. CALIBRATION — WHEN NOT TO FLAG
- Internal tools/prototypes: framework defaults fine; geometry rules still apply fully.
- Brand purple ≠ AI purple; gradients/glass/dark flagged only as default fingerprints with no job.
- Product grids repeat by design (SP-03 is content similarity, not card count). Docs/catalogs/long-form legitimately long. **Specimen sheets (like the Romney poster) repeat structure to teach; the cards are heterogeneous examples, not a stat-row.** [+]
- Map markers overlapping/small are informational (MP-04/05) — still offer list route.
- Inline text links exempt from tap-size checks. Third-party tile 404s are not page 404s.
- A named STYLE.md choice is style. If it truly harms contrast/legibility, ask the owner; do not change it.
- **The Romney poster itself [+]**: "Ban" set in hot pink inside a black headline is an NG-03-shaped move, and the eight equal rounded cards look like ST-04/NG-06. Both are deliberate, named choices by the author; the pink word is the poster's signature and the cards are specimens. This is O15 in the wild — judge the stack and the intent, not the item. The poster's palette (paper ground, navy cards, one hot-pink accent, black grotesque) is a named reference (§9.7); citing it in STYLE.md makes matching it style.
- Data cells, unchromed rows, markers are not boxes (O17). Script-coverage faces don't count toward ≤2 families (O22). Consent band is not a modal (O20). Synthetic Latin stress ≠ shipped-locale failure (O21). Hit area exceeding visual box is required, not a violation (O16). Non's marks ✓★✗↑↓ with names are not emoji (O23, §9.5).
- No selector + measurement, no file:line, no screenshot region → it is a vibe. Do not emit it.

---

## 16. PROVENANCE & CHANGES
Original: "DESIGN-SLOP & SPATIAL-HALLUCINATION FIELD GUIDE" v2026.12, authored by another agent for Non (590 lines). non.1: restructured, de-duplicated, reconciled with Non-Slop MSH.md / ANTI-SPATIAL-HALLUCINATION.md / AGENTS.md; added MSH/CH/LG/MP/TH/ZH/LN/HW/NG patterns and a tested local checker. non.2: resolutions O16–O23; families FM/DV/PR; CP-10/11, AX-09/10, MP-10, TH-07/08, ZH-03, LN-06; runbooks RB-01…10 (§17); measurement algorithms (§18); reference checker (Appendix A) and self-test fixture (Appendix B); evidence packet, waiver/allowlist schemas, auditor independence, preservation diff (§13). **non.3 (this edition) [+]:** rebranded as **Dr Non Arkara's edition** (https://www.linkedin.com/in/drnon/); integrated the eight Romney specimens with exact source names, per-card credits, and visual reference descriptions (§6.2); added specimen-match technique, the poster-as-calibration case (§15), named-reference palette entry (§9.7), and ✗/✕ to the marks allowlist (§9.5, §10.1).
Credits: eight giveaways and specimens, **Mitchell Romney** ("Ban these before AI designs your site", Senior Product Engineer and AI teacher, LinkedIn 2026) and the designers he cites — Johannes Nagl (NG-01), Phil Whitehouse & Austin Ballard (NG-02), Austin Ballard (NG-03), sadeeqah S. (NG-04, NG-05), Bryce Galbraith (NG-06); NG-07/NG-08 carry no individual credit in the source. unslop methods, Damir Sokolovsky (CC BY 4.0, heydamir/unslop). MSH, glance path, kinetic grids, MoMA: **Dr Non Arkaraprasertkul** (Dr Non Arkara, https://www.linkedin.com/in/drnon/). Change this file when a rule goes out of date; bump version line and slop-field-guide:vN marker so scripts re-sync.

---

## 17. REPAIR RUNBOOKS [+] (ordered; every runbook ends with verification + preservation guard)

**RB-01 Horizontal bleed hunt.** Trigger SP-01/07. (1) Measure scrollWidth−clientWidth at failing width. (2) Offender walk §18.1 (clip-filtered; include text spill). (3) Classify: viewport-unit / fixed-width / unbreakable string / negative margin / fixed-element escaping clip. (4) Smallest repair at source (§5 row). (5) Re-measure all widths. Guard: preservation diff; body clip is a guard, never the fix.

**RB-02 Occlusion & anchors.** Trigger SP-04/13, CH-01. (1) Hit-test controls + anchor headings §18.2. (2) Identify layer owner (fixed/sticky/portal). (3) Reserve space: scroll-padding/margin, body padding for fixed bars; one sticky owner per edge. (4) Decoration gets pointer-events:none. (5) Re-test anchors + every control @390/1440. Guard: no content removed to "make room".

**RB-03 MSH root-cause chain.** Trigger MSH-01…04, SP-06. (1) Walk the expansion chain from symptom to first unnecessary growth. (2) Shrink at source: box-fit (visual), symbols over prose, proximity regroup. (3) Never decorate consequences (no extra padding to hide a void). (4) Verify first-screen task, void ≤⅓, chrome budget. Guard: facts preserved; hierarchy steps ≥1.5×.

**RB-04 Map share recovery.** Trigger MP-01/02/08. (1) Sample visible map §18.5. (2) Dock panels as instruments; slim bars ≤56px each. (3) Remove load modal; consent → band (O20). (4) Instruments compact, off data; attribution visible. (5) Re-measure ≥60% @390/1024/1440. Guard: no data layer removed; timestamps/zones intact (MP-07).

**RB-05 Thai/CJK clipping & length.** Trigger TH-*, LN-*, SP-12. (1) lang audit per block. (2) Reset line-height/letter-spacing/italic per §11. (3) Grapheme-safe truncation (TH-07). (4) Load each shipped locale URL; re-measure bars/tabs/overflow. (5) Verify rendered platform fonts §18.9 (no tofu). Severity: shipped-locale S1 (O21). Guard: register preserved (CP-10); no label shortened by deleting meaning — use symbols (O23).

**RB-06 Chrome diet.** Trigger CH-01/02, MP-02. (1) Edge-band union §18.4. (2) Merge stacked identity into one group. (3) Symbols over prose (named). (4) ≤56px map bars / ≤18% phone content chrome. (5) Verify glance path + first-screen task. Guard: controls remain reachable (MP-10 keyboard/list).

**RB-07 Logo unboxing.** Trigger LG-01. (1) Walk logo ancestors to section §18.8. (2) Strip border/outline/shadow/background/radius chip. (3) Place directly on page surface; clear space ≥ half logo height (PROPOSED). (4) Re-scan LG-01 clean. Guard: logo asset unchanged; credit intact (HW-01 if handwriting).

**RB-08 Compaction without deletion.** Trigger SP-02, MSH-05, TP-05/06. (1) Inventory facts (§13.5). (2) Merge restating sections; move detail behind progressive disclosure (earned content preserved, reachable). (3) Tighten boxes/spacing at source (RB-03). (4) Page-height evidence @1440×900 & 390×844. Guard: preservation diff MUST show zero fact loss and unchanged section order; disclosure expand tested.

**RB-09 Giveaway stack removal.** Trigger NG-*, ST stack ≥4. (1) Read STYLE.md; list named choices. (2) Remove unnamed defaults (kicker, side bar, accent word, caps-for-looks, blurb-under-every-title, stat-card row, blinking dot) using the §6.2 specimens as references. (3) Keep named choices untouched. (4) Re-grep + look; stack <4. Guard: Non's voice/humour/colour never stripped; serif/em-dash/ornament not targeted (O11).

**RB-10 Form & print readiness.** Trigger FM-*, PR-*, DV-*. (1) FM battery: font-size ≥16, labels, inputmode, autofill, error/live, destructive undo. (2) DV: axes/datum/units/zone/encoding. (3) Print preview A4/A5; hide chrome, light tokens, breaks, fonts embedded. (4) Verify no ink-flood/orphans/tofu; focus return (AX-10). Guard: report ID + generated-at + zone present (PR-08).

---

## 18. MEASUREMENT ALGORITHMS [+] (precise; Appendix A implements)

**18.1 Offender walk + text spill.** If doc.scrollWidth−clientWidth>2: for each body descendant, rect.right>vw+1 or rect.left<−1 → candidate; skip if any ancestor overflow-x ∈ {hidden,clip,auto,scroll}. Text spill: for text-bearing elements, union Range.getClientRects of text nodes; if union exceeds padding box by >2px → SP-12 candidate even without page bleed. Fixed-position candidates are never skipped by body clip.

**18.2 Occlusion.** For each interactive el: points = centre + 4 corners inset 3px. At each point, stack=document.elementsFromPoint(x,y); pass if stack contains el, a descendant, or an ancestor of el (ancestor hit = visible). Skip points outside el's clip ancestors' rects. Visual (non-click) occlusion by transparent scrims is a V check, not R.

**18.3 Box-fit (visual only, O16/O17).** Box = element with border-width>0 OR background alpha>0 OR box-shadow≠none that groups content; exclude table cells/rows, unchromed list items, map markers. Content union = Range rects of descendant text + media rects. Fail if box.width/content.width>2 OR box.height/content.height>1.6. Hit-area padding (transparent, ::after) excluded from visual box.

**18.4 Chrome union + effective tap.** Edge-docked top = fixed/sticky with rect.top≤2 && width≥0.6vw; topStack=max(rect.bottom). Bottom = rect.bottom≥vh−2; bottomStack=vh−min(rect.top). Overlaps counted once (union). Effective tap: probe centre ±21px in 4 directions; all probes must hit el/descendant → ≥44 hit area even if visual rect smaller (O16). Primary controls need readable glyph AND ≥44 hit; auditor judges.

**18.5 Visible map share (O19).** Sample 32×32 grid over first screen. At each point walk elementsFromPoint top-down; first node that is visually opaque (bg alpha≥0.5, or img/canvas/video/svg, or has text) decides. If that node ∈ map subtree → map point. share=mapPoints/total. Transparent control wrappers don't reduce; docked panels/opaque overlays do. Attribution costs points but must stay visible (MP-03).

**18.6 Void occupancy.** Sample 48×32 grid over first screen; occupied if topmost visual node has text/media or background differs from page surface. Largest run of empty rows spanning ≥60% width; runHeight>vh/3 → MSH-03 candidate (named-job escape via STYLE.md/allowlist). Desktop column desert: content bbox width<0.4vw with both side voids>⅓ → candidate.

**18.7 Duplication (script-aware).** Normalize whitespace; lowercase Latin. Char 3-gram sets A,B; containment=|A∩B|/min(|A|,|B|). >0.8 candidate. Substantial = ≥180 whitespace-words (spaced) OR ≥350 chars (Thai/CJK). >0.9 && substantial → S0.

**18.8 Logo boxing.** Logo = img/svg with alt/src/id/class matching /logo|brand|wordmark/i OR inside header a[href="/"]. Walk ancestors to section/main/body; flag border-width>0, outline-style≠none, box-shadow≠none, background alpha>0 differing from page bg, or radius+bg (chip). Hairline counts. Report property + ancestor selector.

**18.9 Font census + rendered Thai faces.** Computed font-family census per script (Latin voice ≤2, O22; script faces excluded). Rendered truth via CDP: DOM.enable, CSS.enable; for first N Thai text nodes, Runtime.evaluate → objectIds → DOM.requestNode → CSS.getPlatformFontsForNode; flag familyName outside Thai stack or fallback/tofu. Computed stack ≠ rendered face.

**18.10 Scroll sweep.** Force scroll-behavior:auto. 20 steps scrollTo(0, i*(scrollHeight−vh)/19); scrollY monotonic non-decreasing; final ≥scrollHeight−vh−2. Stall >2 steps before bottom → trap candidate. List inner overflow:auto elements height>0.5vh.

**18.11 Colour normalization (advisory).** Computed color may be oklch()/lab()/color(). Normalize: canvas fillStyle=str; fillRect; getImageData → sRGB hex. Match §9.1 with per-channel tolerance ≤8. Advisory only; never a gate (O2).

---

## APPENDIX A [+] — tools/slop-check.mjs (reference build)
**Not executed during this document's authoring. Validate with Appendix B before trusting.** Read-only by default; `--stress` mutates in-page DOM only. Requires playwright-core + CHROME_PATH (or PW_MODULE). Emits evidence, not a score.

```js
#!/usr/bin/env node
// slop-check.mjs — Dr Non Arkara's edition reference build (v2026.12-non.3). Evidence, not scores.
import fs from 'node:fs'; import path from 'node:path';
const argv = process.argv.slice(2);
const URL_ = argv.find(a => !a.startsWith('--'));
const flag = n => argv.includes(n);
const outDir = (argv[argv.indexOf('--out') + 1] && !argv[argv.indexOf('--out') + 1].startsWith('--')) ? argv[argv.indexOf('--out') + 1] : './slop-out';
const MAP = flag('--map'), WIDE = flag('--wide'), SHOTS = flag('--shots'), STRESS = flag('--stress');
if (!URL_) { console.error('usage: node slop-check.mjs <url> [--map] [--wide] [--shots] [--stress] [--out dir]'); process.exit(64); }
const PW = process.env.PW_MODULE || 'playwright-core';
const { chromium } = await import(PW);
const exe = process.env.CHROME_PATH || undefined;
const VPS = [[320,568],[390,844],[768,1024],[1024,768],[1440,900]].concat(WIDE ? [[1920,1080]] : []);
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: exe, headless: true });
const findings = [], advisory = [], net4xx = [], consoleMsgs = [];
const add = (pattern, severity, viewport, selector, evidence, fix) => findings.push({ pattern, severity, viewport, selector, evidence, lane: 'R', fix });
const adv = (pattern, viewport, evidence) => advisory.push({ pattern, viewport, evidence, lane: 'R' });

const PAGE_FN = function (opts) {
  const doc = document.documentElement, vw = doc.clientWidth, vh = innerHeight;
  const F = []; const A = [];
  const sel = el => { if (!el || el === document.body) return 'body'; let s = el.tagName.toLowerCase(); if (el.id) return s + '#' + el.id; if (typeof el.className === 'string' && el.className) s += '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.'); const p = el.parentElement; if (p && p !== document.body) { const i = [...p.children].indexOf(el) + 1; s = p.tagName.toLowerCase() + '>' + s + ':nth-child(' + i + ')'; } return s; };
  const clipAnc = el => { let p = el.parentElement; while (p) { const s = getComputedStyle(p); if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return p; p = p.parentElement; } return null; };
  const opaque = el => { const s = getComputedStyle(el); const bg = s.backgroundColor; const m = bg.match(/rgba?\(([^)]+)\)/); const a = m && m[1].split(',')[3] !== undefined ? parseFloat(m[1].split(',')[3]) : (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? 1 : 0); return a >= 0.5 || /^(IMG|CANVAS|VIDEO|SVG)$/.test(el.tagName) || (el.textContent || '').trim().length > 0; };
  const hit = (el, x, y) => { const st = document.elementsFromPoint(x, y); return st.some(n => n === el || el.contains(n) || n.contains(el)); };
  // SP-01 offenders + SP-12 text spill
  const overflowX = doc.scrollWidth - vw;
  if (overflowX > 2) { const off = []; for (const el of document.querySelectorAll('body *')) { const b = el.getBoundingClientRect(); if (b.width > 0 && (b.right > vw + 1 || b.left < -1)) { const c = clipAnc(el); if (!c) off.push({ sel: sel(el), left: Math.round(b.left), right: Math.round(b.right), pos: getComputedStyle(el).position }); } } F.push({ pattern: 'SP-01', severity: 'S0', selector: 'html', evidence: { overflowX, offenders: off.slice(0, 15) }, fix: 'RB-01: fix offender at source; body clip is guard only' }); }
  for (const el of document.querySelectorAll('p,h1,h2,h3,li,td,button,a,span')) { if (!el.textContent.trim() || el.children.length) continue; const r = document.createRange(); r.selectNodeContents(el); const u = r.getClientRects(); if (!u.length) continue; let L = 1e9, R = -1e9, T = 1e9, B = -1e9; for (const q of u) { L = Math.min(L, q.left); R = Math.max(R, q.right); T = Math.min(T, q.top); B = Math.max(B, q.bottom); } const b = el.getBoundingClientRect(); const s = getComputedStyle(el); const pl = parseFloat(s.paddingLeft), pr = parseFloat(s.paddingRight), pt = parseFloat(s.paddingTop), pb = parseFloat(s.paddingBottom); if (R > b.right - pr + 2 || L < b.left + pl - 2 || B > b.bottom - pb + 2) F.push({ pattern: 'SP-12', severity: opts.stress ? 'S2' : 'S1', selector: sel(el), evidence: { spillRight: Math.round(R - (b.right - pr)), spillBottom: Math.round(B - (b.bottom - pb)) }, fix: 'overflow-wrap:anywhere; grapheme-safe clamp (TH-07); never fixed height' }); }
  // SP-04/13 occlusion + AX-02 effective tap
  const controls = [...document.querySelectorAll('a,button,[role="button"],input,select,textarea')];
  for (const el of controls) { const b = el.getBoundingClientRect(); if (b.width <= 0 || b.height <= 0 || b.bottom < 0 || b.top > vh) continue; const cx = b.left + b.width / 2, cy = b.top + b.height / 2; if (!hit(el, cx, cy)) { F.push({ pattern: 'SP-13', severity: 'S0', selector: sel(el), evidence: { centre: [Math.round(cx), Math.round(cy)], top: sel(document.elementsFromPoint(cx, cy)[0]) }, fix: 'pointer-events:none on decoration; wire or remove; RB-02' }); continue; } const probes = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]]; const hitOk = probes.every(([x, y]) => x < 0 || y < 0 || x > vw || y > vh || hit(el, x, y)); if ((b.width < 24 || b.height < 24) && !hitOk) F.push({ pattern: 'AX-02', severity: 'S1', selector: sel(el), evidence: { w: Math.round(b.width), h: Math.round(b.height), hit44: hitOk }, fix: 'extend hit area invisibly (O16); ≥44 primary touch' }); else if (b.width < 24 || b.height < 24) A.push({ pattern: 'AX-02', evidence: { sel: sel(el), w: Math.round(b.width), h: Math.round(b.height), hit44: hitOk, note: 'small visual, hit≥44 — auditor judges (O16)' } }); }
  // CH-01 / MP-02 chrome union
  const fixed = [...document.querySelectorAll('*')].filter(el => { const p = getComputedStyle(el).position; return p === 'fixed' || p === 'sticky'; });
  let topStack = 0, botStack = 0;
  for (const el of fixed) { const b = el.getBoundingClientRect(); if (b.width < vw * 0.6 || b.height <= 0) continue; if (b.top <= 2 && b.bottom < vh * 0.6) topStack = Math.max(topStack, b.bottom); if (b.bottom >= vh - 2 && b.top > vh * 0.4) botStack = Math.max(botStack, vh - b.top); }
  const chromePct = Math.round((topStack + botStack) / vh * 100);
  if (opts.map) { if (topStack > 56) F.push({ pattern: 'MP-02', severity: 'S1', selector: 'header/fixed', evidence: { topStack: Math.round(topStack), rule: '<=56' }, fix: 'RB-06 merge bands; symbols over prose' }); if (botStack > 56) F.push({ pattern: 'MP-02', severity: 'S1', selector: 'footer/fixed', evidence: { bottomStack: Math.round(botStack), rule: '<=56' }, fix: 'RB-06; consent band counts (O20)' }); }
  else if ((vh < 800 && chromePct > 18) || (vh >= 800 && chromePct > 12)) F.push({ pattern: 'CH-01', severity: 'S1', selector: 'fixed/sticky', evidence: { chromePct, topStack: Math.round(topStack), bottomStack: Math.round(botStack) }, fix: 'RB-06 chrome diet' });
  // MP-01 visible map share
  if (opts.map) { const mapEl = document.querySelector('#map,[data-map],.leaflet-container,.maplibregl-map,main canvas'); if (mapEl) { let mp = 0, tot = 0; for (let iy = 0; iy < 32; iy++) for (let ix = 0; ix < 32; ix++) { const x = (ix + 0.5) * vw / 32, y = (iy + 0.5) * vh / 32; tot++; const st = document.elementsFromPoint(x, y); const dec = st.find(opaque); if (dec && mapEl.contains(dec)) mp++; } const pct = Math.round(mp / tot * 100); if (pct < 60) F.push({ pattern: 'MP-01', severity: 'S1', selector: sel(mapEl), evidence: { firstScreenPct: pct, rule: '>=60' }, fix: 'RB-04 dock panels; slim bars; remove load modal' }); else A.push({ pattern: 'MP-01', evidence: { firstScreenPct: pct, status: 'pass' } }); } else F.push({ pattern: 'MP-01', severity: 'S1', selector: 'main', evidence: { mapEl: null }, fix: 'map element not found; verify selector' }); }
  // LG-01 logo boxing
  const logos = [...document.querySelectorAll('img,svg')].filter(el => /logo|brand|wordmark/i.test((el.getAttribute('alt') || '') + (el.getAttribute('src') || '') + el.id + (typeof el.className === 'string' ? el.className : '')) || (el.closest('header a[href="/"]')));
  for (const lg of logos) { let p = lg; while (p && p !== document.body && !/^(SECTION|MAIN)$/.test(p.tagName)) { const s = getComputedStyle(p); const bw = parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth); const bg = s.backgroundColor; const hasBg = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'; if (bw > 0 || s.outlineStyle !== 'none' || s.boxShadow !== 'none' || (hasBg && parseFloat(s.borderRadius) > 0)) { F.push({ pattern: 'LG-01', severity: 'S1', selector: sel(p), evidence: { border: bw, shadow: s.boxShadow !== 'none', bg: hasBg, radius: s.borderRadius }, fix: 'RB-07: logo directly on surface; strip chip/box/shadow' }); break; } p = p.parentElement; } }
  // MSH-02 box-fit (visual, O16/O17)
  for (const el of document.querySelectorAll('div,section,article,aside,button,a')) { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); if (b.width < 20 || b.height < 12 || b.top > vh || b.bottom < 0) continue; const isBox = parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'); if (!isBox || /^(TD|TH|TR|LI)$/.test(el.tagName) || el.closest('table,[role="grid"],.leaflet-container,.maplibregl-map')) continue; const r = document.createRange(); r.selectNodeContents(el); const rects = [...r.getClientRects()].filter(q => q.width > 0 && q.height > 0); if (!rects.length) continue; let L = 1e9, R = -1e9, T = 1e9, B = -1e9; for (const q of rects) { L = Math.min(L, q.left); R = Math.max(R, q.right); T = Math.min(T, q.top); B = Math.max(B, q.bottom); } const cw = R - L, ch = B - T; if (cw > 0 && ch > 0 && (b.width / cw > 2 || b.height / ch > 1.6)) A.push({ pattern: 'MSH-02', evidence: { sel: sel(el), wRatio: +(b.width / cw).toFixed(2), hRatio: +(b.height / ch).toFixed(2), note: 'candidate — auditor confirms grouping box vs instrument (O17)' } }); }
  // MSH-03 void occupancy
  { let rows = []; for (let iy = 0; iy < 32; iy++) { let occ = 0; for (let ix = 0; ix < 48; ix++) { const st = document.elementsFromPoint((ix + 0.5) * vw / 48, (iy + 0.5) * vh / 32); const d = st.find(opaque); if (d && d !== document.body && d !== doc) occ++; } rows.push(occ >= 48 * 0.6); } let run = 0, max = 0; for (const o of rows) { run = o ? 0 : run + 1; max = Math.max(max, run); } const voidPct = Math.round(max / 32 * 100); if (voidPct > 33) F.push({ pattern: 'MSH-03', severity: 'S1', selector: 'first-screen', evidence: { voidPct, rule: '<=33' }, fix: 'RB-03: shrink first expansion; named job or remove void' }); }
  // TH-01/02/03 + census
  const TH = /[\u0E00-\u0E7F]/; const fonts = {}, radii = {}, shadows = new Set(); let boxes = 0, pills = 0, sizes = new Set(), upper = 0, thaiBad = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = walk.nextNode())) { const t = n.textContent; if (!t.trim()) continue; const el = n.parentElement; if (!el) continue; const s = getComputedStyle(el); const fs = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) || fs * 1.2; const f = s.fontFamily.split(',')[0].replace(/["']/g, ''); fonts[f] = (fonts[f] || 0) + 1; sizes.add(Math.round(fs)); if (s.textTransform === 'uppercase') upper++; if (TH.test(t)) { const langOk = el.closest('[lang="th"],[lang^="th-"]') || /^th/i.test(doc.lang); if (!langOk) F.push({ pattern: 'TH-01', severity: 'S1', selector: sel(el), evidence: { text: t.slice(0, 30) }, fix: 'lang=th on block' }); if (lh / fs < 1.3) F.push({ pattern: 'TH-02', severity: 'S1', selector: sel(el), evidence: { ratio: +(lh / fs).toFixed(2) }, fix: 'Thai line-height ≥1.5 body / ≥1.3 heading' }); else if (lh / fs < 1.5 && !/^(H1|H2|H3|H4)$/.test(el.tagName)) F.push({ pattern: 'TH-02', severity: 'S1', selector: sel(el), evidence: { ratio: +(lh / fs).toFixed(2), role: 'body' }, fix: 'Thai body ≥1.5' }); if (s.letterSpacing !== '0px' && s.letterSpacing !== 'normal') F.push({ pattern: 'TH-03', severity: 'S1', selector: sel(el), evidence: { letterSpacing: s.letterSpacing }, fix: 'no tracking on Thai' }); if (s.fontStyle === 'italic') F.push({ pattern: 'TH-03', severity: 'S1', selector: sel(el), evidence: { italic: true }, fix: 'no synthetic italic on Thai' }); thaiBad++; } }
  for (const el of document.querySelectorAll('body *')) { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); if (b.width <= 0) continue; if (s.borderRadius !== '0px') radii[s.borderRadius] = (radii[s.borderRadius] || 0) + 1; if (s.boxShadow !== 'none') shadows.add(s.boxShadow); const isBox = parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'); if (isBox && b.top < vh && !el.closest('table,[role="grid"],.leaflet-container,.maplibregl-map') && !/^(TD|TH|TR)$/.test(el.tagName)) boxes++; if (parseFloat(s.borderRadius) >= b.height / 2 && b.height > 0 && b.width > b.height) pills++; }
  if (shadows.size > 3) F.push({ pattern: 'ST-04', severity: 'S1', selector: 'page', evidence: { distinctShadows: shadows.size, rule: '<=3' }, fix: 'shadow = elevation; ≤3' });
  if (boxes > 15) F.push({ pattern: 'MSH-02', severity: 'S1', selector: 'first-screen', evidence: { boxes, rule: '<=15', note: 'O17 definition applied' }, fix: 'subtract chrome; data cells excluded' });
  if (pills > 5) F.push({ pattern: 'ST-04', severity: 'S1', selector: 'page', evidence: { pills, rule: '<=5' }, fix: '≤5 pills' });
  if (sizes.size > 8) A.push({ pattern: 'SP-18', evidence: { typeSizes: sizes.size, rule: '<=8', note: 'census includes hidden/utility sizes — auditor confirms per screen' } });
  A.push({ pattern: 'CENSUS', evidence: { fonts: Object.keys(fonts), radii: Object.keys(radii).length, shadows: shadows.size, boxes, pills, typeSizes: sizes.size, uppercase: upper, thaiNodes: thaiBad } });
  // FM-01 input zoom
  if (vw <= 430) for (const el of document.querySelectorAll('input,select,textarea')) { const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 16) F.push({ pattern: 'FM-01', severity: 'S1', selector: sel(el), evidence: { fontSize: fs }, fix: '≥16px on focusable fields; never maximum-scale=1' }); }
  // SP-03 dup 3-gram
  const secs = [...document.querySelectorAll('section,main>div')].map(s => (s.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase());
  const grams = t => { const g = new Set(); for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3)); return g; };
  const substantial = t => { const w = t.split(/\s+/).filter(Boolean).length; const cjk = /[\u0E00-\u0E7F\u4E00-\u9FFF]/.test(t); return cjk ? t.length >= 350 : w >= 180; };
  for (let i = 0; i < secs.length; i++) for (let j = i + 1; j < secs.length; j++) { if (!secs[i] || !secs[j]) continue; const a = grams(secs[i]), b = grams(secs[j]); let inter = 0; for (const g of a) if (b.has(g)) inter++; const cont = inter / Math.max(1, Math.min(a.size, b.size)); if (cont > 0.8) { const sev = cont > 0.9 && substantial(secs[i]) && substantial(secs[j]) ? 'S0' : 'S1'; F.push({ pattern: 'SP-03', severity: sev, selector: 'sections[' + i + ',' + j + ']', evidence: { containment: +cont.toFixed(2), substantial: substantial(secs[i]) && substantial(secs[j]) }, fix: 'dedupe; every section answers a unique question' }); } }
  // SP-14 scroll sweep
  const prev = doc.style.scrollBehavior; doc.style.scrollBehavior = 'auto'; const max = doc.scrollHeight - vh; let last = -1, stall = 0, ok = true;
  for (let i = 0; i < 20; i++) { scrollTo(0, Math.round(i * max / 19)); const y = scrollY; if (y < last - 2) ok = false; if (Math.abs(y - last) < 2 && y < max - 2) stall++; last = y; }
  scrollTo(0, 0); doc.style.scrollBehavior = prev;
  if (!ok || stall > 2 || last < max - 2) F.push({ pattern: 'SP-14', severity: 'S0', selector: 'html', evidence: { monotonic: ok, stall, reachedBottom: last >= max - 2 }, fix: 'no scroll-jacking; cooperative map gestures; snap proximity' });
  // meta / motion / page height
  if (!document.querySelector('meta[name="viewport"]')) F.push({ pattern: 'AX-06', severity: 'S1', selector: 'head', evidence: { viewportMeta: false }, fix: 'add viewport meta' });
  if (/user-scalable=no|maximum-scale=1/.test(document.querySelector('meta[name="viewport"]')?.content || '')) F.push({ pattern: 'AX-06', severity: 'S1', selector: 'meta[viewport]', evidence: { content: document.querySelector('meta[name="viewport"]').content }, fix: 'allow zoom' });
  let rm = false; for (const ss of document.styleSheets) { try { rm ||= [...ss.cssRules].some(r => (r.cssText || '').includes('prefers-reduced-motion')); } catch {} }
  if (!rm) F.push({ pattern: 'MO-07', severity: 'S1', selector: 'styles', evidence: { reducedMotion: false }, fix: 'prefers-reduced-motion path' });
  const ratio = +(doc.scrollHeight / vh).toFixed(1);
  if (!opts.map && (vw === 1440 || vw === 390)) { if (ratio > 20) F.push({ pattern: 'SP-02', severity: 'S0', selector: 'html', evidence: { viewportHeights: ratio }, fix: 'RB-08 compaction without deletion' }); else if (ratio > 10) F.push({ pattern: 'SP-02', severity: 'S1', selector: 'html', evidence: { viewportHeights: ratio }, fix: 'RB-08; MSH-05 scroll honesty' }); }
  // advisory default-token ratio (normalized)
  try { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d'); const targets = ['667eea', '764ba2', '6366f1', '8b5cf6', 'a855f7', 'd946ef', 'ec4899', '3b82f6', '10b981', '22d3ee', '0f172a', '111827', '18181b'].map(h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]); let hit = 0, tot = 0; for (const el of document.querySelectorAll('body *')) { const s = getComputedStyle(el); for (const c of [s.color, s.backgroundColor]) { if (!c || c === 'rgba(0, 0, 0, 0)' || c === 'transparent') continue; cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; tot++; if (targets.some(t => Math.abs(t[0] - d[0]) <= 8 && Math.abs(t[1] - d[1]) <= 8 && Math.abs(t[2] - d[2]) <= 8)) hit++; } } A.push({ pattern: 'ST-01', evidence: { defaultTokenRatio: tot ? +(hit / tot).toFixed(2) : 0, note: 'ADVISORY only; never a gate (O2)' } }); } catch {}
  return { findings: F, advisory: A, meta: { vw, vh, overflowX, pageHeight: doc.scrollHeight, viewportHeights: ratio, topStack: Math.round(topStack), bottomStack: Math.round(botStack), lang: doc.lang } };
};

for (const [width, height] of VPS) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) consoleMsgs.push(`[${width}] ${m.text().slice(0, 200)}`); });
  page.on('response', r => { if (r.status() >= 400) { const u = r.url(); const same = new URL(u).host === new URL(URL_).host; const tile = /tile|tiles|basemaps|mapbox|maptiler|openstreetmap|arcgis/i.test(u); net4xx.push({ url: u, status: r.status(), width }); add('SP-17', same ? 'S1' : 'S2', width, u, { status: r.status(), sameSite: same, tile }, same ? 'fix asset path' : 'third-party/tile: degrade silently (MP-06)'); } });
  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
  if (STRESS) await page.evaluate(() => { const S = ' Donaudampfschifffahrtsgesellschaftskapitän สถานีตรวจวัดระดับน้ำลุ่มน้ำเจ้าพระยาตอนล่างบริเวณปากคลองประปา 智慧城市数据平台综合监测预警系统'; document.querySelectorAll('h1,h2,h3,p,button,a,td,li,span').forEach(el => { if (!el.children.length && el.textContent.trim()) el.textContent += S; }); });
  const r = await page.evaluate(PAGE_FN, { map: MAP, stress: STRESS });
  for (const f of r.findings) add(f.pattern, f.severity, width, f.selector, f.evidence, f.fix);
  for (const a of r.advisory) adv(a.pattern, width, a.evidence);
  if (SHOTS) { await page.screenshot({ path: path.join(outDir, `first-${width}.png`) }); await page.screenshot({ path: path.join(outDir, `full-${width}.png`), fullPage: true }); }
  await page.close();
}
await browser.close();
const packet = { url: URL_, widths: VPS, langs: 'run per locale URL (O21)', findings, advisory, net4xx, console: consoleMsgs, meta: { map: MAP, wide: WIDE, stress: STRESS, version: '2026.12-non.3', edition: 'Dr Non Arkara' } };
fs.writeFileSync(path.join(outDir, 'findings.json'), JSON.stringify(packet, null, 2));
const s0 = findings.filter(f => f.severity === 'S0').length, s1 = findings.filter(f => f.severity === 'S1').length;
for (const f of findings) console.log(`${f.severity} ${f.pattern} @${f.viewport} ${f.selector} ${JSON.stringify(f.evidence)}`);
for (const a of advisory) console.log(`ADVISORY ${a.pattern} @${a.viewport} ${JSON.stringify(a.evidence)}`);
console.log(`SUMMARY S0=${s0} S1=${s1} advisory=${advisory.length} out=${outDir}`);
process.exit(s0 ? 2 : s1 ? 1 : 0);
```
Known limitations (honest): CDP rendered-font check (§18.9) is specified but not in this reference build — add via CSS.getPlatformFontsForNode before trusting Thai face findings; box-fit/void are candidates for auditor confirmation; elementsFromPoint returns shadow hosts (pierce manually for web components); iframes opaque to hit-tests; scroll sweep forces behavior:auto; full-page shots of endless pages are huge — cap if needed.

---

## APPENDIX B [+] — checker self-test fixture (validate before trusting)
Save as `tools/__fixtures__/slop-fixture.html`; serve locally; run checker; expect the table below. **This fixture was not executed during authoring — run it.**

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;font-family:Inter,sans-serif}.bar{position:fixed;top:0;left:0;right:0;height:90px;background:#fff;z-index:1000}
.box{width:1200px;height:40px;background:#eee}.logo{border:1px solid #ccc;padding:8px;background:#fff}
.thai{line-height:1.1;font-size:16px}.tiny{width:16px;height:16px}.void{height:60vh}
input{font-size:12px}</style></head><body>
<div class="bar">chrome 90px</div>
<img class="logo" alt="logo" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='24'%3E%3C/svg%3E">
<div class="box">wide box forces overflow</div>
<p class="thai" lang="th">สถานีตรวจวัดระดับน้ำ</p>
<button class="tiny" aria-label="x">×</button>
<input aria-label="q">
<div class="void"></div>
<section>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</section>
<section>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</section>
</body></html>
```
Expected (minimum): SP-01 S0 @320/390 (box 1200px) · CH-01 S1 (90px chrome) · LG-01 S1 (bordered logo) · TH-02 S1 (ratio 1.1) · AX-02 S1 (16px button, no hit extension) · FM-01 S1 @390 (12px input) · MSH-03 S1 (60vh void) · SP-03 S0 (identical substantial sections) · MO-07 S1 (no reduced-motion) · ST-05/NG-05 advisory (Inter). If the checker misses these, fix the checker before auditing live sites.

*End of guide — Dr Non Arkara's edition. Agents: cite pattern IDs, measure before judging, follow the runbooks, keep the packet, and remember — the page is not done when the template is full; it is done when the content is served, the geometry is true, and nothing earned was lost.*


---

## 19. REPO-SPECIFIC EXTENSIONS — NCU CAMPUS TWIN & CYBER-HYGIENE (`v2026.12-non.4-ncu`) [+]

These extensions harden the guide into machine-enforced engineering gates inside `Nonarkara/ncu-campus-twin`:

| ID | Rule | Enforcement | Sev |
|---|---|---|---|
| CH-HYG-01 | Zero `any` type annotations and zero `@ts-ignore` / `@ts-nocheck` escape hatches in shipped `src/` and `worker/` | `test/no-any.test.ts` (runs in `npm test` and CI) | S1 |
| CH-HYG-02 | Zero unreferenced static data files >100 KB in `public/data/` (no dead payload bloat shipped to Cloudflare Workers) | PR review + `public/data/` manifest check | S1 |
| CH-HYG-03 | Explicit HTTP `404` on unknown `/api/*` (`{"error":"Not found"}`) and non-asset paths (`Not found`), with `cache-control: no-store` and security headers; `not_found_handling: "none"` in `wrangler.jsonc` | `test/worker-today.test.ts` + `wrangler dev` verification | S1 |
| CH-HYG-04 | Zero dead upstream endpoints left in hot request paths (retired services like Civil IoT `sta.colife.org.tw` are archived offline, never probed per request) | `worker/index.ts` audit + `/api/health` loop check | S1 |

### Implementation upgrades active in this repository
- **§18.9 CDP rendered-font check** is implemented in `tools/slop-check.mjs` via `CSS.getPlatformFontsForNode` on sampled text nodes per script.
- **§13.3 Allowlist** is enforced by `slop-allowlist.json` (runtime) and `STYLE.md` `## Allow` (static `.non-slop`); expired entries automatically re-open as `S1`.
- **§13.5 Preservation diff** is automated via `tools/preservation-diff.mjs` (`--capture` / `--compare`).
- **Appendix B self-test** is runnable anytime via `npm run check:slop:fixture`.
