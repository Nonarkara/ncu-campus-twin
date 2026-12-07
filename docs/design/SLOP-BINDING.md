# SLOP-BINDING — NCU Campus Twin

- **Project** `Nonarkara/ncu-campus-twin` (`https://ncu.nonarkara.org`)
- **Edition** Dr Non Arkara's Field Guide `v2026.12-non.4-ncu` (`docs/design/SLOP-FIELD-GUIDE.md`)
- **Owner** Dr Non Arkara · **Last checked** 2026-12-07

## 1. Authority Order
1. Human task, accessibility, and contrast (`AX-*`, `FM-01`, `MO-07`, `S0` hard bans)
2. Repository `STYLE.md` (Palette Plate 241, Console register, Jost + Noto Sans TC, Radius 0, 32px dense controls)
3. `.non-slop/MSH.md`, `.non-slop/ANTI-SPATIAL-HALLUCINATION.md`, `.non-slop/GLANCE-PATH-FOR-AI.md`, `.non-slop/KINETIC-GRIDS-FOR-AI.md`
4. `docs/design/SLOP-FIELD-GUIDE.md` (`v2026.12-non.4-ncu`)
5. Framework / browser defaults (lowest — never win)

## 2. Geometry & Viewport Budgets
- **Tested viewports:** `320×568`, `390×844`, `768×1024`, `1024×768`, `1440×900` (`+1920×1080` with `--wide`).
- **Shipped locales:** `zh-Hant` (default) and `en` (toggle in top bar). Both must pass `SP-01` (`≤2px` overflow) and `SP-12` (no text spill).
- **Appearance modes:** `light` (`#fbf6e8` / `#213236`) and `dark` (`#142023` / `#f5eedb`).
- **Map share (`MP-01`):** `≥60%` of first screen at `390×844` (Today/Twin map-first), `1024×768`, and `1440×900`.
- **Chrome bars (`MP-02`):** Top bar stack `≤56px` on desktop. The map controls and layer key follow the canvas in the grid. Credits and scale have independent space at the inside edge of the map.
- **Touch targets (`AX-02` / `O16`):** Dense text tabs/chips `32px` on touch (`24px` fine pointer, MSH ruling in `STYLE.md`); isolated primary controls `≥44px` effective hit area (hit area may exceed visual box per `O16`).
- **Mobile inputs (`FM-01`):** `font-size ≥ 16px` on all focusable inputs at `≤899px` width to prevent iOS Safari focus zoom.

## 3. Machine-Readable Protection
- Static gate: `npm run check:slop` (`node .non-slop/bin/non-slop.mjs scan . --baseline non-slop-baseline.json --fail-on=P1`) reads `STYLE.md` `## Allow`.
- Runtime gate: `node tools/slop-check.mjs <url> --ncu --shots --locale zh-TW --appearance light --allowlist slop-allowlist.json`. Repeat with `--locale en-US --appearance dark`. The checker waits for the campus render, checks the visible canvas and flags unreachable controls.
- Self-test and browser gates: `npm run check:all` runs injected geometry faults and the deterministic lens matrix, including enlarged-text Traditional Chinese in Twin and Move.
- Preservation gate: `node tools/preservation-diff.mjs` captures and compares headings, product facts, CTA labels, and section order before/after any UI edit (`MSH-10`).
- Evidence packet directory: `slop-out/<YYYY-MM-DD>-<host>/` (gitignored).

## 4. Auditor Independence
The builder never signs the Verdict. Before merge/deploy of any UI change, a different agent session/model renders the target URL, inspects the evidence packet, and emits the house Verdict block (`PASS` / `REVISE` / `BLOCK`).
