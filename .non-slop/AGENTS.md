# Non-Slop: read this before any UI work

<!-- decision-geometry:v1 -->
## Task geometry before styling

Read [Decision geometry](DECISION-GEOMETRY.md) for every UI composition change.
Trace oversized introductions, sibling-stretched maps and separated controls to
the first unnecessary expansion. Keep the task, its evidence and its next action
legible together. Color, typography, alignment and zero horizontal overflow do
not clear a failed composition. Preserve earned content and operating regions;
use task-specific budgets, real viewport/state captures, a failing regression
mutation and independent review. The guide's fixture numbers are not universal.
<!-- /decision-geometry:v1 -->

<!-- slop-field-guide:v3 -->
## Design slop & layout hallucination (Non's law)
Edition: Dr Non Arkara's edition · linkedin.com/in/drnon · canonical Nonarkara/Non-Slop.
Full guide: `docs/design/SLOP-FIELD-GUIDE.md`. Binding: `docs/design/SLOP-BINDING.md`.
Read both before any UI work or review.
Precedence: human task & contrast > repo STYLE.md > repo MSH.md / ANTI-SPATIAL-HALLUCINATION.md > this guide > framework defaults.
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
9. Run `non-slop scan .` and `non-slop render <url>` locally (free; never spends Actions minutes). Validate with `non-slop geometry` against a failing mutation.
10. Builder ≠ auditor. Different agent (msh-auditor) reports Verdict PASS/REVISE/BLOCK, auditor, URL, widths, langs, findings, kept-on-purpose, unverified.
11. Never invent data/proof, rename product, reorder sections, or "fix" by deleting earned content. Handwriting credited "Dr Non's own handwriting".
12. No scores, quotas or AI-likeness percentages. Evidence + independent reviewer decide. Repairs follow runbooks (§17); measurements follow §18.
13. Resolutions O16–O23: hit-area ≠ visual box; script faces don't count toward ≤2 families; data cells aren't boxes; consent = slim band; shipped-locale stress = real (S1).
<!-- /slop-field-guide:v3 -->




This applies to every agent (Claude, Codex, Cursor, Copilot, Windsurf, Gemini, Grok Bot) and every person, on every page, dashboard, deck or visual. If your model's habit disagrees with this file, this file wins. If this file disagrees with the repo's `STYLE.md`, `STYLE.md` wins.

## 0. Style is not slop

**Slop is a default nobody chose. Style is a choice somebody made.** Remove the first; protect the second.

- Read `STYLE.md` (or the `## Signature` section of `AGENTS.md`) first. Never strip, "fix" or flag anything it lists. If a listed choice seems to cause a real problem (contrast, legibility, a broken layout), ask the owner. Don't change it.
- Before you remove anything, ask: **would removing this make the page more generic? Then keep it.** Would it make the page clearer, smaller or more honest? Then remove it.
- Judge the stack, not the item. One serif headline, one emoji in prose, one gradient with a job, or one rounded corner is a choice. Inter + purple gradient + three identical cards + "seamlessly" is a fingerprint.
- AI using a device doesn't make it slop. Em dashes, semicolons, serif type, warm paper, hairlines, humour and ornament are fine; their *misuse* (stretched, repeated, meaningless) is not.
- Minimal is the floor, not the goal. A page can pass every rule and still be generic. The fix is to add something specific (a named reference, a real number, a point of view), not to delete more.
- Never "make it sound less AI" on text the owner wrote. Their voice stays.
- Every edit should help a reader do something or understand the subject better. Preserve meaningful choices; question generic ones. Quote the exact sentence and propose the smallest change before rewriting. No AI-likeness percentage, and no mistakes added so the text looks human. `skills/writing/SKILL.md`.
- No `STYLE.md` yet? Anything consistent and clearly chosen gets asked about, not deleted. Offer to start one from `templates/STYLE.md`.

For composition, image placement, narrative heroes or unexplained gaps, read [Anti-spatial-hallucination](ANTI-SPATIAL-HALLUCINATION.md). Decide the image’s role and its relationship to the task before changing its size. The overlay gate does not relax this project’s style or access rules.

For the full catalogue of the two visual failure families — **spatial hallucination** (geometry the renderer never agreed to: SP-01…SP-20) and **design slop** (ST/CP/TP/MO/AX), with the pattern ids every finding must cite — read [Visual slop: the field guide](skills/detect/references/visual-slop.md). It is the part that says what a number means: the geometry contract, the token-entropy thresholds, the content-state stress battery, the uniqueness playbook, and the calibration section that says when **not** to flag. Half of it is measured by the scanner — each rule below is proved red by a fixture in `test/field-guide.test.mjs` — and half is judged by eye. A finding without a selector and a measurement is a vibe, not a finding.

For where the eye goes and what it reads first, read [Glance path](GLANCE-PATH-FOR-AI.md) (`skills/glance-path/`): weight picks the entry, the headline and primary action sit on its exit, and no related copy leapfrogs a heavy visual. For energy, rotation, overlap or diagonal type, read [Kinetic grids](KINETIC-GRIDS-FOR-AI.md) (`skills/kinetic-grid/`): name one grid (`radial` | `axial` | `column` | `modular`) before you code, snap to it, leave voids on purpose — no name, no break. Both sit under [MSH](MSH.md) and never relax it, access or the project's style.

## 1. Before you code: write the brief

Five lines, in the PR or the design file: **who** uses it, the page's **one job**, the **hierarchy** (what wins first, second, third), the **constraints** (languages, devices, data), and a **visual direction taken from the subject's own world** (its materials, documents, maps, vernacular), not a style label. Then review the brief against the defaults: if you'd have made the same choice for any similar page, it's a default; change it. Method and domain presets: `skills/direction/SKILL.md`.

## 2. While you code: decide, then subtract

- Reuse the repo's design system and tokens. Don't invent a new look per page. No system yet? Define semantic colours, a spacing scale, a type scale (≤8 sizes), one radius system, states (hover, focus, disabled, loading, empty, error) and breakpoints before the first component.
- **Empty space is a decision.** Decide what the space is for, usually the map, the data or the reading column, and give it that. Don't stretch small things to fill it; don't leave it dead by accident.
- **Subtract before you add.** Slop often starts as a small element (a card, a box, a chip) blown up to fill space. Before adding a box, shadow, radius or badge, remove one.
- House limits per screen, unless `STYLE.md` says otherwise: ≤3 drop shadows, one radius system, ≤5 pills or badges, ≤8 font sizes, no emoji used as UI icons, no decorative gradient or glass added without a job, no modal on first load, light by default. These limits are about what you add. A single choice that already has a job stays; if `STYLE.md` or `## Signature` lists it, it is not stripped. Prose ≤65ch, about 32em at body size (about 30–45 Chinese characters). A small thing is never more than 2× wider or 1.6× taller than its content. Box count is a composition discipline, not a number the scanner can read: the worst patterns are caught by `box-soup` (≥30 boxes with ≥5 radii), `card-grid-3` (three identical cards in a row), `rounded-card-kit` (rounded shadow on every box), and `stretch-to-fill` (a 2× wider or 1.6× taller thing).
**The field guide's gates add four more limits the scanner now measures:** ≤6 distinct z-index values on the scale `0 · 10 · 100 · 1000 · 1100 · 1200` (`z-index-guess`), one section container width (`container-drift`), no grid row that strands a single item — the column count must divide the item count (`grid-orphan`). Two sections must not say the same words (`duplicate-sections`). A marketing page must not scroll past 10 screens with no data surface (`vertical-runaway`). Two more are **signals** — `spacing-entropy` and `default-token-share` report and carry no points, because a signal that fails builds teaches the owner to ignore the instrument.
- Something must win: one obvious first look, with a real step in size (1.5–2×), weight or colour to the next level.
- Use real, realistically shaped content early: long Thai and German labels, missing data, errors, 10× the rows.
- Words: verb + object on buttons, no filler ("seamless", "unlock", "supercharge"), no fake stats, testimonials or logo clouds.
- **Words have laws.** Prose moves a precise idea into another person's head. Four moves: **land it** (the idea arrives whole — if you cannot name the thing, you have not thought it), **cut it** (nothing that is not load-bearing; the seconds you add to your own life come out of minutes in your reader's), **stage it** (you are the camera: the subject of a sentence is where the reader's attention lands first), **hold it** (one spotlight, given before new, the same action gets the same word everywhere). Name the actor; spell out jargon on first use; find the verb inside a noun-shaped abstraction. The passive voice is a camera angle, not a defect — it is only a question when the outcome is stated and the cause is missing. Some famous rules are badly stated, not forbidden ("never use the passive", "never use a fancy word", "murder your darlings"); apply one only when it makes the reader's job easier. A deliberate break is allowed when it is **local, paid off, oriented first, and named** — never on a first screen, a UI label, an error message, or safety, medical, legal or financial copy. `skills/writing-laws/`.
- **No AI-generated visuals** unless the owner asks for one by name. Real photos, data, drawings, or nothing.

## 3. Map-first "surgical table"

On any map or data product the map is the operating table and everything else is an instrument at its edge. The map takes **≥60% of the first desktop screen** and the first full phone screen; top and bottom bars are **≤56px**; panels are compact, docked at the edges and sized to their content; nothing covers the map on load; numbers sit next to the place they describe.

## 3b. Space must have a job (spatial hallucination)

**Spatial hallucination is when an interface invents a reason to occupy space instead of arranging around how people read, choose and act.** The test for every region: *why is this here, why this size, why this far from that?* "The grid put it there" is a failed answer.

- Space must have a job: reading, grouping, comparison, orientation, interaction, or deliberate emphasis. No job, no geometry.
- Chrome earns its pixels: bars fit their useful contents; do not stack identity, title, status and controls into separate bands when they are one group.
- Content determines size; the task determines the composition. Controls fit their labels. Reading columns fit a comfortable measure. Maps, charts and canvases get the space to operate.
- Compose the first screen before extending the page: make the task composition work at 390 × 844 and 1440 × 900, check 1024 too. Never force a fit by clipping, shrinking readable text, or nesting scroll areas.
- Hierarchy must survive the viewport: one thing wins, then a second, then a third.
- Relationships determine distance: related controls together, less space within a group than between groups.
- Every image earns its role: decide the role before the size.
- **Glance, then a licensed break.** The eye enters on the heaviest image, video or saturated card. The headline and the action sit on its exit, immediately below or beside, and the copy stays with the headline. A stack that does Title → huge image → copy fails when the image dwarfs the title; the visual order is image, then headline, then copy, and the keyboard follows it. A title is unapologetically larger than body (16px to 20px is not a step). Rotated type and overlap need a named grid and an obvious order: biggest header, biggest visual, biggest text. Empty space pushes the eye: leave it, and do not box a logo to plug it. Colour is a quiet ground plus at most two saturated accents. If it moves: steep ease, skeleton then content, a hard cut. Full checks: `ANTI-SPATIAL-HALLUCINATION.md`.

**When you find SH, massacre.** Fix the first unnecessary expansion; do not decorate the consequences. Preserve the product — live maps, charts, canvases, earned content, keyboard access, readable type, usable targets. A pass needs evidence at 390, 1024 and 1440 px: chrome cost, task visibility, geometry failures, hierarchy, preservation. If rendering was unavailable, report **unverified**. Full law: `ANTI-SPATIAL-HALLUCINATION.md` (packaged as `skills/spatial-hallucination/`). Its two companions are the glance path (`GLANCE-PATH-FOR-AI.md`, `skills/glance-path/`) and kinetic grids (`KINETIC-GRIDS-FOR-AI.md`, `skills/kinetic-grid/`); MSH's box-fit and compact-first rules outrank both.

## 4. Languages

Public frontends ship in **English, Thai and Chinese** unless the repo says otherwise. Set `lang` on every block (`en`, `th`, `zh-Hans`). Thai uses a non-looped face (Prompt, Kanit) and needs room for taller lines; Chinese is Simplified unless stated. Each language gets its own register, not a word-for-word translation. Never claim a fluent-reader check that didn't happen.

## 5. After you code: scan, render, look

```bash
node .non-slop/bin/non-slop.mjs scan .                 # source tells, honours STYLE.md
node .non-slop/bin/non-slop.mjs render http://localhost:3000   # needs Playwright
```

(Inside the Non-Slop repo itself, or with npx: `npx github:Nonarkara/Non-Slop scan .`.) Then open the screenshots at 1440, 1024 and 390, and the **silhouette**: if the block outline could belong to any SaaS landing page, redesign the hierarchy, not the colours. Fix every SLOP hit that isn't ALLOWED. A hit marked **ASK-OWNER** is an access rule the owner already listed (contrast, focus, alt, an unnamed control, lang, zoom, reduced motion): raise it, don't change it. Explain or fix every REVIEW hit. The scanner is a screen, not a judge. Catalog and fixes: `skills/detect/`.

## 6. Before merge: a different reviewer

**One agent builds; a different agent or person checks. Never self-review.** The reviewer renders the page and checks keyboard paths and visible focus, contrast, tap targets ≥44px, empty/loading/error states, 320px reflow, dense real data, all three languages, the map-first rule, and whether the primary action is obvious without explanation. The reviewer also walks the **spatial law**, including the glance path and the kinetic constraint: at 390, 1024 and 1440 px, record chrome cost, task visibility, geometry failures, hierarchy and preservation. A clean scan is not a visual pass. The review lists **what was kept on purpose** as well as what was removed. The same gate walks small interactions (readable labels, icon alignment, focus, loading, a second click that must not submit twice) and a real-task trial: a non-technical person or a different test agent finds X, downloads Y, and gets back without hints. The scanner cannot judge that trial. Gate and report format: `skills/review/SKILL.md`.

Scale the gate to the stakes: a throwaway sketch needs the scan; anything public, civic or shipped to real users needs all of it.

You are done when the brief exists, the scan and render are clean or every hit is explained, the screenshots were looked at, and an independent review passed. Not before.

## 7. Credit

Credit every source you borrow from (code, rules, images, data) in the repo's credits file, with its licence. Paraphrase anything whose licence doesn't allow copying.
