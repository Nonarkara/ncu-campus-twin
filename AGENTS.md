# AGENTS.md

<!-- non-slop:start -->
## Design quality: Non-Slop
Before any UI, page, dashboard, deck or visual work, read `.non-slop/AGENTS.md` and follow it.
`STYLE.md` lists this repo's deliberate choices: it wins over every generic rule, and nothing listed there is stripped.
Check with `node .non-slop/bin/non-slop.mjs scan .` (and `render <url>` when Playwright is installed). A different agent or person reviews; never self-review.
<!-- non-slop:end -->

<!-- slop-field-guide:v3 -->
## Design slop & layout hallucination (Non's law)
Edition: Dr Non Arkara's edition · linkedin.com/in/drnon · canonical Nonarkara/Non-Slop.
Full guide: `docs/design/SLOP-FIELD-GUIDE.md`. Binding: `docs/design/SLOP-BINDING.md`.
Read both before any UI work or review.
Precedence: human task & contrast > repo STYLE.md > .non-slop/MSH.md / ANTI-SPATIAL-HALLUCINATION.md > this guide > framework defaults.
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
9. Run `npm run check:slop` and `node tools/slop-check.mjs <url> --map --shots --allowlist slop-allowlist.json` locally (free; never spends Actions minutes). Validate with `npm run check:slop:fixture`.
10. Builder ≠ auditor. Different agent (msh-auditor) reports Verdict PASS/REVISE/BLOCK, auditor, URL, widths, langs, findings, kept-on-purpose, unverified.
11. Never invent data/proof, rename product, reorder sections, or "fix" by deleting earned content. Handwriting credited "Dr Non's own handwriting".
12. No scores, quotas or AI-likeness percentages. Evidence + independent reviewer decide. Repairs follow runbooks (§17); measurements follow §18.
13. Resolutions O16–O23: hit-area ≠ visual box; script faces don't count toward ≤2 families; data cells aren't boxes; consent = slim band; shipped-locale stress = real (S1).
<!-- /slop-field-guide:v3 -->
