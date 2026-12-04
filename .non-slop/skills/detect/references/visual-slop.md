# Visual slop: the field guide

> Part II of the design-slop law. Part I is the truth-and-data field guide (`field-guide.md`, in the `design-slop-field-guide` skill) — *what the page claims*. This part is *form and geometry*: what the page looks like, and whether the space it claims is real.
>
> The two halves fail differently. Part I fails when the numbers are wrong. Part II fails when the numbers are right and the page still looks like every other page — or when the layout asserts space the renderer never agreed to.

Two failure families, one law:

- **(A) Spatial hallucination** — geometry the model imagined and the browser disagreed with. Overflow, collision, void, drift, a row that strands one item.
- **(B) Design slop** — statistically-average styling that is technically valid and brand-dead. The AI-purple gradient, the glass card, the three equal columns, the pill badge above the headline.

## 0. Operating protocol

Audit in this order. Never flag a pattern without evidence.

1. **Render** the page. Static review cannot catch spatial hallucination — the model that wrote the code cannot see it.
2. **Measure** at every width where the layout changes. House widths: 390, 1024, 1440. The field guide's wider sweep (320 / 390 / 768 / 1280 / 1920) is for marketing pages and long-form.
3. **Grep** the source for the fingerprints in §11.
4. **Stress** the content states (§12): empty, stale, 100×, long string, missing media.
5. **Look** at the screenshots. §16 is the part no scanner can do.
6. **Report** each finding with a selector and a measurement, or a `file:line`, or a screenshot region. "Looks generic" is not a finding.

**Evidence rule.** Every finding cites a pattern id and carries its number. `SP-01: scrollWidth 412 vs clientWidth 390 at 390px, offender div.hero` is a finding. `SP-01: the hero looks wide` is a vibe.

**Lanes.** `S` = static grep · `R` = runtime measurement · `V` = visual review. A finding without a lane is not a finding.

**What the machine already checks.** The scanner in this package measures the patterns marked **[gate]** below. The gate is real: each rule is proved red by a fixture in `test/field-guide.test.mjs`. Everything marked **[eye]** is judged by a human or an agent looking at the screen — no number decides it, and a made-up number is worse than no rule.

**Where the deeper reference lives.** This part is the portable edition. A workspace may hold a longer, stricter edition with its own binding — its own house law, its own instruments, its own reconciliation of this guide against them. **The binding wins where it is stricter.** A project that has one must ship it with the guide, or an agent will read this page and miss the stricter rule.

## 1. Severity

| Severity | Meaning | Gate |
|---|---|---|
| **S0 BLOCKER** | Geometry broken, content unreachable, or deceptive. | Cannot ship. Auto-fail regardless of score. |
| **S1 MAJOR** | Measurable imbalance, sameness at brand level, a11y failure. | Ship only with an explicit waiver. |
| **S2 MINOR** | Cliché or tell; erodes distinctiveness. | Fix in the polish pass. |
| **S3 NIT** | Taste level. | Optional. |

**Auto-S0.** Horizontal overflow > 2px at any tested width · an interactive element occluded · a scroll trap · a near-duplicate section (>0.9 similarity over >200 words) · a marketing page over 20 viewport-heights · a 404 on a critical asset.

## 2. Why models emit this

Know the cause, know where to look.

| Cause | Produces | Audit here |
|---|---|---|
| No render loop — geometry written blind | SP-01…SP-20 | Every absolute position, fixed size, viewport unit |
| Distribution collapse — output is the mean of the template set | ST-01…ST-18, TP-01…TP-08 | Palette, fonts, radii, section skeleton |
| Completionism — fills the template it memorised | SP-02, SP-03, CP-03 | Section count, page height, triads |
| Symmetry prior — everything centred, equal, three columns | SP-06, TP-01 | Grid item counts, alignment, weight balance |
| Safe-default prior — reaches for framework defaults | ST-05, ST-09 | Token entropy (§11) |
| Happy-path-only imagination — assumes ideal content | SP-11, SP-12, SP-20 | Stress tests (§12) |
| Number guessing — any value it could not derive | SP-05, SP-18 | Arbitrary values, `z-[999]`, `mt-[13px]` |

**Heuristic.** Audit hardest where the model had to guess a number or complete a pattern.

## 3. Spatial hallucination

### SP-01 · Horizontal bleed — the page scrolls sideways
**Tell.** Horizontal scrollbar; content cut at the right edge; body wider than the viewport.
**Cause.** `w-screen`/`100vw` inside padded parents (100vw includes the scrollbar); absolute decoration without a clipping ancestor; fixed-width children in fluid grids; unbreakable strings; negative margins without compensation.
**Detect [gate].** `mobile-overflow` (R). `SP-07` `grid-span-overflow` (S) for the grid case.
**Fix.** `width:100%`, not `100vw`; `scrollbar-gutter:stable`; clip decorative absolutes at their section (`overflow:clip`); `repeat(n,minmax(0,1fr))`; `min-width:0` on flex children; `overflow-wrap:anywhere` on user content. `body{overflow-x:clip}` is a guard, not a fix — find the offender. Never `overflow-x:hidden` on body: it breaks `position:sticky`.
**Severity.** S0.

### SP-02 · Vertical runaway — endless scroll
**Tell.** A marketing page 15–40 viewports tall; the scrollbar thumb is a sliver; every section `min-h-screen`.
**Cause.** Completionism, `min-h-screen` stacked per section, unbounded lists rendered in full.
**Detect [gate].** `vertical-runaway` (R) — over 20 screens with no map or data on the first screen.
**Calibration.** A dashboard, a log, a catalogue and a document are legitimately long. The rule fires only where there is no data surface: a marketing page that scrolls forever is the defect, an ops console with a long table is the job.
**Fix.** Delete restating sections; one full-viewport moment at most; height follows content; paginate or virtualise long lists.
**Severity.** S1 → S0.

### SP-03 · Section duplication — the content loop
**Tell.** Two feature grids with reworded identical cards; testimonials repeated; a generation loop; duplicate React keys in the console.
**Detect [gate].** `duplicate-sections` (R) — character 3-gram containment above 0.8 between sections, so Thai and Chinese work: "200 words" means nothing in a script that does not put spaces between words. A section is *substantial* at ≥180 whitespace-words (spaced scripts) or ≥350 characters (Thai/CJK); above 0.9 containment on a substantial section it is S0. `index-key` (S) for the key that causes the loop's symptoms.
**Fix.** Dedupe. Every section must answer a question no other section answers.
**Severity.** S0 over 0.9 similarity on substantial text; else S1.

### SP-04 · Collision and occlusion
**Tell.** A fixed header covers an anchored heading; sticky elements stack on each other; a banner sits on the primary action; hero text overlaps the hero image at mid-widths.
**Detect.** After `scrollIntoView` on each `[id]`, `elementFromPoint` at the heading's centre must return the heading or a descendant. Sample the bounding boxes of fixed elements against interactive elements.
**Fix.** `html{scroll-padding-top:var(--header-h)}` and `section{scroll-margin-top:var(--header-h)}`; reserve body padding for fixed bars; one sticky owner per edge.
**Severity.** S0 when interactive content is occluded; else S1.

### SP-05 · Z-index inflation
**Tell.** `z-[9999]`; `z-50` on everything; a modal renders under the navbar; tooltip wars.
**Detect [gate].** `z-index-guess` (S) for a value invented off the scale; `z-index-guess` (R) for more than six distinct layers or one above the toast.
**Fix.** One scale: `base:0 · raised:10 · sticky:100 · overlay:1000 · modal:1100 · toast:1200`. Portals for modals and tooltips. Nothing above the toast layer.
**Severity.** S1, S0 if it causes occlusion.

### SP-06 · Void and imbalance
**Tell.** Five items in a three-column grid → an orphan row of two stretched wide; a band of empty viewport; `justify-between` flinging two items to opposite edges; a centred 400px column in a 1920px desert.
**Cause.** Symmetry prior, and item counts never checked against column counts.
**Detect [gate].** `grid-orphan` (R) — a grid whose last row strands exactly one item (`N % columns = 1`).
**House law.** The column count must divide the item count, or the last item spans the row. A grid of 6 items takes 2, 3 or 6 columns; 10 takes 2 or 5; 4 takes 2 or 4. `auto-fit` picks columns from the width, not the count — that is where strands come from.
**Fix.** Counts that divide; asymmetric splits (60/40) with intent; voids only as deliberate breathing room next to dense content.
**Severity.** S1.

### SP-07 · Grid and flex blowout
**Tell.** One long word forces a track past the container; a child spanning more columns than the grid has; nested containers stacking padding 2rem inside 2rem inside 2rem.
**Detect [gate].** `grid-span-overflow` (S).
**Fix.** `repeat(n,minmax(0,1fr))`; `min-width:0` on shrinking flex children; tables inside `overflow-x:auto`; one container owns padding.
**Severity.** S0 if it bleeds; else S1.

### SP-08 · Viewport-unit hallucination
**Tell.** A hero cut off on mobile (100vh is not the visible height); `100vw` overflowing with a classic scrollbar; a full-screen modal taller than the screen.
**Fix.** `100svh`/`100dvh` with the `100vh` fallback line first, for full-height moments; `100%` for width; `dvh` for modals and sheets.
**Severity.** S1, S0 if content is unreachable.

### SP-09 · Container drift — the zigzag
**Tell.** Section left edges step down the page: hero at 1200px, features at 1024px, footer at 1400px.
**Cause.** Each section generated independently with its own guessed `max-width`.
**Detect [gate].** `container-drift` (R) — more than two distinct section container widths.
**Fix.** One container token and one gutter rule. Full bleed is an explicit, rare opt-in (at most one per page).
**Severity.** S1.

### SP-10 · Responsive phantom
**Tell.** Responsive classes exist but the layout was never rendered below 1280; the mobile nav opens under the content or does not close; hover-only menus are unreachable by touch; a three-column grid stays three columns at 320px.
**Detect.** The width sweep plus a continuous resize; open every menu, modal and drawer at 390px; check the `(hover:none)` paths.
**Fix.** Mobile-first; every hover interaction needs a tap or focus equivalent.
**Severity.** S0 if a flow is unreachable on a phone; else S1.

### SP-11 · Media distortion
**Tell.** A stretched avatar; a 16:9 image squeezed into a square; the layout jumps when images load; icons at 14, 18, 22 and 26px in the same row.
**Detect.** `naturalWidth/naturalHeight` against the rendered ratio (Δ > 5% is distortion); CLS via PerformanceObserver.
**Fix.** `aspect-ratio` plus `object-fit:cover`; intrinsic `width`/`height` on all media; one icon size per context (16/20/24).
**Severity.** S1.

### SP-12 · Text overflow and truncation failure
**Tell.** A long username bursts the card; a missing `line-clamp` makes one card three times taller than its row; clipped descenders from `overflow:hidden` on tight line-height.
**Detect.** Stress (§12), then re-measure SP-01; compare card heights within a row (Δ > 25% is a rhythm flag).
**Fix.** `overflow-wrap:break-word` on text; `line-clamp-2/3` with a `title`; `text-wrap:balance` on headings, `pretty` on paragraphs; never a fixed height on a text container.
**Severity.** S1, S0 on bleed.

### SP-13 · Phantom interactives
**Tell.** An invisible full-screen overlay eats every click; a button looks enabled and does nothing; `href="#"`; a zero-size element with padding making a mystery gap.
**Detect.** `elementFromPoint` at the centre of every button and link must return it or a descendant; enumerate `href="#"` and empty handlers.
**Fix.** `pointer-events:none` on decoration layers; wire or remove every action.
**Severity.** S0 for a click-eating overlay or a dead primary action.

### SP-14 · Scroll traps and jacking
**Tell.** A nested scroller captures the wheel mid-page; a horizontal carousel converts vertical scroll; `scroll-snap-type:mandatory` on the whole page fights the reader.
**Detect.** Scroll the page in 20 steps and verify monotonic progress; flag inner `overflow:auto` taller than half a viewport.
**Fix.** No scroll-jacking on marketing pages; inner scrollers get a max-height and a visible affordance; snap only on deliberate galleries.
**Severity.** S0 if the page cannot be scrolled past a point; else S1.

### SP-15 · Footer detachment — short-page geometry
**Tell.** The footer floats mid-viewport on a short route (login, 404, empty state) with a void beneath, or overlaps the content.
**Fix.** `body{min-height:100dvh;display:flex;flex-direction:column} main{flex:1}`.
**Severity.** S2, S1 if the void is egregious.

### SP-16 · Safe-area and notch violations
**Tell.** A fixed bottom bar under the home indicator; content under the notch in landscape; `viewport-fit=cover` with no `env()` compensation.
**Detect [gate].** `safe-area-missing` (S) — `viewport-fit=cover` and no `env(safe-area-inset-*)` anywhere in the project.
**Fix.** `padding-bottom:calc(var(--bar-h) + env(safe-area-inset-bottom))` on fixed bottom elements.
**Severity.** S1.

### SP-17 · Hallucinated assets and dead references
**Tell.** 404 images; `source.unsplash.com` (dead); `picsum.photos` shipped to production; `i.pravatar.cc` fake team photos; an icon name that does not exist in the installed set; a font referenced but never loaded.
**Detect [gate].** `placeholder-content` (S), `font-not-loaded` (S); capture HTTP ≥ 400 and console errors (R).
**Severity.** S0 on a critical-path asset; S1 otherwise.

### SP-18 · Spacing entropy
**Tell.** `mt-[13px]`, `gap-7`, `p-[2.3rem]` sprinkled among the scale; a different vertical rhythm in every section; double margins from nested wrappers.
**Cause.** Guessed numbers.
**Detect [gate].** `spacing-entropy` (R) — more than 20 distinct spacing values on a page.
**Fix.** A 4px scale (`4, 8, 12, 16, 24, 32, 48, 64, 96`); one section-padding token; an arbitrary value needs a comment justifying it.
**Severity.** S1.

### SP-19 · Alignment drift
**Tell.** Icon baselines 2–3px off beside text; cards in a row starting at different x; mixed left and centre alignment inside one component.
**Detect [eye].** Zoom 200% on a component row; compare the left edge of the first text child across sibling cards (Δ > 2px is a flag).
**Severity.** S2.

### SP-20 · State-space hallucination — happy-path-only design
**Tell.** The design assumes three cards, a twelve-character name and loaded data. Reality: zero items, forty-seven items, a two-hundred-character title, an error, a loading state.
**Detect.** The stress battery (§12).
**Fix.** Design all five states: empty (illustrated, with an action), loading (a skeleton of the final geometry), error (recoverable), partial, overflow.
**Severity.** S1 per missing state; S0 if a state breaks geometry.

## 4. Style slop

Individually S2; **four or more co-occurring is an S1 composite — a template-grade page.**

| id | Pattern | Tell | Detect | Fix |
|---|---|---|---|---|
| ST-01 | **AI purple** | indigo→violet→purple→pink; `#667eea→#764ba2` | [gate] `memorised-gradient` (S), `purple-gradient` (S), `default-purple` (S) | One flat colour from the subject's world. A gradient needs a job. |
| ST-02 | **Gradient headline text** | `bg-clip-text text-transparent` on one word | [gate] `gradient-text` (S) | Solid ink; let size and weight win. Also a contrast risk. |
| ST-03 | **Glass everywhere with aurora blobs** | `backdrop-blur` on most surfaces; `blur-3xl rounded-full opacity-30` orbs | [gate] `glass` (S), `effect-library` (S) | Glass is one layered surface, at most. Delete the blobs. |
| ST-04 | **Uniform cardism** | every surface `rounded-2xl shadow-lg border` | [gate] `rounded-card-kit` (S), `radius-soup` (S), `shadow-everything` (S) | Two or three radius tokens by component class; shadow means elevation, not decoration. |
| ST-05 | **Default font starter pack** | Inter / Geist / Space Grotesk / Plus Jakarta Sans / Manrope / DM Sans / Outfit / Sora / Poppins as the only voice | [gate] `default-font` (S) | The project's own house list wins. Where there is none, Jost for Latin, Prompt or Kanit for Thai (non-looped), and at most two families. A face the owner has rejected stays rejected — a guide's example list is never a reinstatement. |
| ST-06 | **Italic serif accent word** | "Build something *beautiful*" in Instrument Serif | [eye] | Earn the emphasis from the content. |
| ST-07 | **Emoji as icon** | 🚀 ✨ 🎯 🔒 in feature cards, nav, buttons | [gate] `emoji-icons` (S) | One real icon set, consistent stroke. Emoji only in a playful voice. |
| ST-08 | **Lucide-default iconism** | untouched lucide defaults; `Sparkles` meaning "AI" | [gate] `sparkle-ai` (S) | One set, tuned stroke and size; custom glyphs for signature features. |
| ST-09 | **Untouched framework defaults** | shadcn zinc/slate, default radii, `muted-foreground` everywhere | [gate] `shadcn-untouched` (S), `default-token-share` (R) | Theme the primitives: tokens, borders, density, focus rings. |
| ST-10 | **Reflex dark mode and neon** | `#0f172a` ground with cyan or violet neon | [gate] `dark-command-centre` (S), `neon-glow` (S) | Light by default; dark only where the product is used in the dark. |
| ST-11 | **Bento compulsion** | a bento grid over content that wanted a plain grid | [eye] — see the house law below | Bento only where the tiles are genuinely different. |
| ST-12 | **Hero pill badge** | "✨ Introducing…" above the h1 | [gate] `hero-pill-badge` (S) | Delete unless it carries real, dated news. |
| ST-13 | **Fake social proof** | an invented logo cloud; "10,000+ users · 99.9% uptime · 4.9★" | [gate] `fake-proof` (S) | Real proof or none. Fabricated metrics are a truthfulness failure (Part I). |
| ST-14 | **Abstract 3D blob art** | generic isometric or blob illustration unrelated to the product | [eye] | Real photography, product screenshots, or a purposeful diagram. |
| ST-15 | **Glow and gradient borders** | conic-gradient border cards, neon hover glow | [gate] `neon-glow` (S) | One signature treatment, brand-justified. |
| ST-16 | **Grid-line background and noise** | the "Vercel grid" plus film grain over everything | [eye] | Texture only if it is the brand's signature. |
| ST-17 | **Rainbow icon squares** | a different pastel rounded square per feature icon | [gate] `icon-tile` (S) | One accent; differentiate by content, not skittles. |
| ST-18 | **Button hierarchy collapse** | every action is the primary gradient button | [eye] — see the house law | One primary per viewport; real secondary and tertiary tiers. |

**House law on ST-11.** A good layout is a **bento box**: neat, varied, easy to transport, every part earning its place. So bento is not banned — bento *compulsion* is. The rule fires when the tiles are homogeneous and a plain grid would serve; it does not fire when the tiles are genuinely different and the bento is what makes them legible. Judge by whether every part earns its place, never by "it looks balanced".

**House law on ST-18.** One primary action per viewport is a rule about *marketing and openers*, where competing calls to action split the reader. An operations console may offer several equal actions — but it must still be obvious which one the reader is expected to take first, and the expected one is the one that gets the emphasis.

## 5. Copy slop

| id | Pattern | Fingerprint |
|---|---|---|
| CP-01 | Verb-your-noun headline | "Unlock / Unleash / Supercharge / Empower / Revolutionize / Elevate your…" |
| CP-02 | Buzzword density | seamless, effortless, cutting-edge, game-changing, blazing fast, "in today's fast-paced world" |
| CP-03 | Triadic everything | exactly three features, three steps, three tiers, three testimonials — regardless of content |
| CP-04 | Antithesis tic | "It's not just X — it's Y", "Stop X. Start Y." |
| CP-05 | Placeholder brand names | Acme, Nexus, Nova, Lumina, Zenith, Aether, Flux, Orbit, Prism, Pulse |
| CP-06 | Filler metrics | "10,000+ happy customers", "99.9% uptime", "10x faster" — unsourced |
| CP-07 | CTA clichés | "Get Started Free", "Start your journey", "Join the revolution" |
| CP-08 | Restating headers | "Our Features", "Why Choose Us" — a header that names the template slot |
| CP-09 | Debris | lorem ipsum, TODO, "Your Company", "Feature description goes here", a stale hardcoded © year |

**Detect [gate].** `hype-copy` (S), `generic-promise` (S, REVIEW), `fake-proof` (S), `generic-cta` (S), `placeholder-content` (S), `agentless-passive` and `zombie-noun` (S, REVIEW).
**Rule.** Copy must contain at least one fact only this product could claim — a number, a name, a mechanism. Zero such facts is an S1 truthfulness failure.
**Fix.** Rewrite from the real product. Headers state the benefit, not the slot.

## 6. Template slop

The skeleton is the tell.

| id | Skeleton | Canonical shape |
|---|---|---|
| TP-01 | Landing | navbar → pill badge → gradient headline → dual CTA → screenshot in a browser frame → logo cloud → 3 or 6 feature cards → bento → 1-2-3 steps → stats band → 3 testimonials → 3-tier pricing → FAQ → gradient mega-CTA → 4-column footer |
| TP-02 | Dashboard | "Welcome back, User 👋" → 4 KPI cards all up 12.5% → gradient area chart → activity table → lucide sidebar |
| TP-03 | Pricing spotlight | the middle tier elevated and badged regardless of strategy |
| TP-04 | How-it-works 1-2-3 | three numbered steps even when the product has one step |
| TP-05 | FAQ padding | an accordion of questions nobody asked, added for length and SEO |
| TP-06 | Mega-CTA band | a full-width gradient "Ready to get started?" restating the hero |
| TP-07 | Heart footer | 4 link columns, social icons, "Built with ❤️" |
| TP-08 | Split auth page | form left, gradient panel right with a fake testimonial |

**Detect [eye].** Map the section sequence. Six or more consecutive canonical slots is an S1 template-grade structure.
**Rule.** A skeleton is allowed; **sleepwalking through it is not.** Every slot must justify itself against the content. Delete at least one expected section and reorder at least one.
**Calibration.** The break-the-skeleton rule is a rule for **marketing and openers**. An operations console has a job — alert, locate, act, log — and its structure is not a template to break. A dashboard that lists four live counters because there are four live counters is not TP-02; a dashboard that shows a 12.5% badge on every tile is.
**Note.** Repeated *structure* is not repeated *content*. A product grid repeats by design; SP-03 is about two sections saying the same words.

## 7. Motion slop

| id | Pattern | Tell | Fix |
|---|---|---|---|
| MO-01 | Fade-up everywhere | every element `initial={{opacity:0,y:20}} whileInView` | One entrance pattern, one zone; content visible by default. |
| MO-02 | Infinite logo marquee | auto-scrolling logos, often fake | A static row; motion only if it earns attention. |
| MO-03 | Ambient orb drift | floating gradient blobs looping forever | Delete. At most one ambient animation per page. |
| MO-04 | Hover-scale everything | `hover:scale-105` on every card | Hover states communicate interactivity, not confetti. |
| MO-05 | Animated counters | stats count up on scroll, often invented | Static real numbers with their date. |
| MO-06 | Typewriter hero | rotating typed words | One static, specific headline. |
| MO-07 | **No reduced-motion path** | zero `prefers-reduced-motion` handling | **S1 a11y failure.** Kill non-essential motion. |
| MO-08 | Layout-animating properties | animating `height/top/left/margin` | Animate `transform` and `opacity` only; ≤300ms UI, ≤600ms entrance. |

**Detect [gate].** `fade-up-everything` (S), `count-up` (S), `bounce-easing` (S), `reduced-motion` (S).

## 8. Accessibility-adjacent slop

| id | Check | Threshold |
|---|---|---|
| AX-01 | Contrast on gradients, glass and gradient text | 4.5:1 body, 3:1 large text and UI components. A gradient is measured at its lightest stop. |
| AX-02 | Touch targets | ≥24×24px WCAG 2.2 AA floor; **44×44 house floor** |
| AX-03 | Focus | `outline:none` with no replacement ring is S1. Visible focus on every interactive. |
| AX-04 | Heading hierarchy | one h1; no skipped levels; headings are not styled divs |
| AX-05 | Icon-only controls | an accessible name is required |
| AX-06 | Viewport meta | present; `user-scalable=no` or `maximum-scale=1` is S1 |

**Detect [gate].** `low-contrast` (S, R), `small-targets` (R), `focus-removed` (S), `focus-invisible` (R), `img-alt` (S), `unnamed-button` (S), `viewport` (S), `html-lang` (S).

## 9. The geometry contract

```css
:root {
  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px;
  --space-6:24px; --space-8:32px; --space-12:48px; --space-16:64px; --space-24:96px;
  --container:72rem; --header-h:4rem;
  --z-raised:10; --z-sticky:100; --z-overlay:1000; --z-modal:1100; --z-toast:1200;
}
html { scroll-padding-top:var(--header-h); scrollbar-gutter:stable; }
body { min-height:100vh; min-height:100dvh; display:flex; flex-direction:column;
       overflow-x:clip; }               /* guard only — offenders must still be fixed */
main { flex:1; }
.container { width:100%; max-width:var(--container); margin-inline:auto;
             padding-inline:clamp(1rem,4vw,2rem); }
img,video,canvas,svg { max-width:100%; height:auto; }
.grid > *, .flex > * { min-width:0; }
h1,h2,h3,p,li,td { overflow-wrap:break-word; }
h1,h2,h3 { text-wrap:balance; } p { text-wrap:pretty; }
section { scroll-margin-top:var(--header-h); }
.hero { min-height:100vh; min-height:100svh; }   /* fallback first */
.fixed-bottom { padding-bottom:calc(var(--space-4) + env(safe-area-inset-bottom)); }
@media (prefers-reduced-motion:reduce) {
  *,*::before,*::after { animation-duration:.01ms!important; transition-duration:.01ms!important; }
}
```

Grids: `repeat(n, minmax(0,1fr))` — never a bare `1fr` where the content can be wide. Media: `aspect-ratio` plus `object-fit:cover` plus intrinsic `width`/`height`.

## 10. Token-entropy metrics

Three statuses, and the difference decides whether a number **fails** a build or merely **informs** a review:

- **HARD** — the owner's law. It fails a review.
- **PROPOSED** — a starting budget. It scores once a project adopts it in `STYLE.md`.
- **SIGNAL** — it flags a case to look at. It never decides, and it carries no points. A signal that fails builds teaches the owner to ignore the instrument.

| Metric | Healthy | Flag | Rule | Status |
|---|---|---|---|---|
| Distinct spacing values | ≤12 | >20 → SP-18 | `spacing-entropy` | SIGNAL — computed styles resolve `clamp`/`%`/`auto`, so counts run high; compare a product baseline |
| Distinct radii | 2–4 | >6, or one value everywhere → ST-04 | `radius-soup`, `rounded-same` | HARD |
| Distinct shadows | ≤3 | >5, or 1 everywhere → ST-04 | `shadow-everything` | HARD |
| Font families | 1–2 (3 max) | >3, or starter-pack-only → ST-05 | `default-font`, `type-chaos` | HARD |
| Distinct z-index values | ≤6 | >6, or one ≥1000 off the scale → SP-05 | `z-index-guess` | PROPOSED — vendor panes (Leaflet/MapLibre 200–1000) are excluded |
| Default-token share of painted colour | <0.4 | >0.6 → ST-09 | `default-token-share` | SIGNAL — exact hex only; `oklch`/`lab` are not counted |
| Section container widths | 1 (plus one deliberate wide) | >2 → SP-09 | `container-drift` | HARD |
| Page height ÷ viewport | 4–8 on marketing | >10 → S1 · >20 → S0 | `vertical-runaway`, `vertical-runaway-severe` | PROPOSED — dashboards and maps are exempt |
| Prose measure | 45–75ch | >90ch | `long-lines` | HARD |
| CLS / LCP / INP | ≤0.1 / ≤2.5s / ≤200ms | above | measured, not gated | PROPOSED |

## 11. Static grep battery

```bash
rg -ni '667eea|764ba2|6366f1|8b5cf6|a855f7|d946ef|ec4899'          # ST-01
rg -n 'bg-clip-text|background-clip:\s*text|backdrop-blur|blur-3xl' # ST-02, ST-03
rg -n 'w-screen|100vw|min-h-screen|h-screen|100vh'                # SP-01, SP-08
rg -n --pcre2 'col-span-(\d{1,2})'                                 # SP-07
rg -n 'z-index:\s*\d{3,}|z-\[\d{3,}\]'                            # SP-05
rg -n 'key=\{\s*(i|idx|index)\s*\}'                                # SP-03
rg -n 'viewport-fit=cover'                                         # SP-16 (then check for env())
rg -n --pcre2 '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]'             # ST-07
rg -ni 'seamless|empower|unleash|supercharge|revolutioniz|next level|game.chang|lorem ipsum|your company|acme'
rg -ni 'source\.unsplash|via\.placeholder|picsum|pravatar|ui-avatars|placehold\.co'
rg -n 'prefers-reduced-motion'                                    # absence = MO-07
rg -n 'user-scalable=no|maximum-scale=1'                          # AX-06
```

## 12. Content-state stress battery

Run it, then re-measure SP-01, SP-06 and SP-12.

1. **Long string** — append a long compound to every leaf text node.
2. **Empty** — remove every list and grid item; check for a collapsed void and a real empty state.
3. **Scale** — clone rows and cards to 100; check pagination or virtualisation, and the page height.
4. **Missing media** — point every image at a 404; check the fallback and that the space is still reserved.
5. **Stale and failed** — freeze the payload six hours old and make the upstream return 5xx. This is Part I's law and it applies here: the layout must not change its claim when the data stops.
6. **RTL** — set `dir="rtl"` on the root; check mirrored assumptions.

Also open every modal, menu and drawer at 390px; tab through the page (AX-03); click every action (SP-13).

## 13. The uniqueness playbook

1. **Palette from the subject, not from defaults.** Derive the hue from the brand or the content; build in oklch; one accent and neutrals *tinted toward* the accent hue. Default indigo and violet are banned unless the brand owns them.
2. **Type pairing with contrast.** One display face for tone, one text face for reading; a modular scale of 1.2–1.333; body line-height 1.5–1.7; a 45–75ch measure. The faces come from the project's house list, not from this page.
3. **Pick exactly one signature motif** — ruled hairlines · offset asymmetric columns · oversized numerals · duotone photography · a custom illustration system · paper grain · brutalist borders · one bold flat colour field. One, not five.
4. **Rhythm over symmetry.** Alternate dense and sparse sections; 60/40 splits; vary section heights; at most one full-bleed moment; orphan rows designed, never accidental.
5. **Content truthfulness.** Real names and numbers, or clearly-labelled placeholders. Every page carries at least one fact only this product could claim.
6. **Theme the primitives.** If you use shadcn or Tailwind, retune the tokens, radii, borders, density and focus rings until the default fingerprint drops below 0.4.
7. **Motion budget.** One entrance pattern, ≤300ms for UI, at most one ambient loop, reduced motion honoured.
8. **Delete test.** Remove every section that restates another. Length follows content, never the template.
9. **Break the skeleton** *(marketing and openers only — see §6).* Delete at least one canonical slot and reorder at least one.
10. **One weird thing.** Every page needs at least one decision no template would have made. If you cannot name it, the page is not finished.
11. **Lineup test.** Screenshot beside ten competitors. Indistinguishable → redo the signature, not the gradients.

## 14. Scoring

Do not build a second rubric beside the scanner's. The house verdict is the scanner's: **≥8 points is SLOP, 3–7 is REVIEW**, where P0 counts 3, P1 counts 2 and P2 counts 1, and each rule counts once. A P0 stacked with another P0 or P1, or P0/P1 hits in three categories, is SLOP on its own.

Use the field guide's severity to *classify* a finding (S0 blocks the ship, S1 needs a waiver, S2 is polish) and the scanner's points to *decide the verdict*. Two rubrics would mean two verdicts, and one of them would be wrong.

**The coverage matrix.** Before calling a pass, write down what was measured: surface × width × control × language × property. A pass on the sign-in screen is not a pass on the panel. If the surface you meant was never reached, say **unverified** — do not report a green you did not observe.

**Signals never decide.** A rule marked SIGNAL in §10 reports and carries no points. A rule marked PROPOSED scores only once the project adopts it. If a signal starts failing builds, it is wrong — not the build.

## 15. Calibration — when not to flag

A false finding costs more than a missed one, because it teaches the owner to ignore the instrument.

- **Internal tools, consoles and prototypes.** Framework defaults are *appropriate* here. The distinctiveness axis carries almost no weight; the geometry rules carry all of it.
- **Gradients, glass or dark mode that the brand owns.** ST-01/03/10 need a *default* fingerprint, not mere existence. Brand purple is not AI purple.
- **Bento with genuinely heterogeneous tiles.** Legitimate. ST-11 is about compulsion, and the house law requires bento to be judged by whether every part earns its place.
- **Long pages.** Docs, catalogues, logs and long-form are legitimately long. SP-02's thresholds apply to marketing pages; a catalogue needs pagination, not deletion.
- **Repeated structure is not repeated content.** A product grid repeats by design.
- **Emoji.** Fine in a playful voice; a finding only when it masquerades as an icon system.
- **One Inter.** Inter as the text face in a real pairing is fine; ST-05 is sole-voice sameness.
- **A deliberate blank band.** A void next to dense content is breathing room. An accidental void is not.
- **The rule of evidence.** If you cannot produce a selector and a measurement, a `file:line`, or a screenshot region, it is a vibe, not a finding. Do not emit it.

## 16. The house additions

These are Dr Non's standing laws. They are not in the field guide's original text because they are not about slop in general — they are about *this* house's taste, and they bind every surface.

1. **The subject is the hero.** The map, the dog, the table, the document — it owns the screen. Everything else goes around or under it. A control strip standing on the picture is an AI tell. Reading material opens *under* the subject, never over it. No page bleeds.
2. **Two bands saying one thing are one band.** A logo strip above a topbar is one band; merge them and let scale and negative space do the grouping.
3. **A mark on glass needs real alpha.** A white-background JPEG logo on a translucent bar floats in a visible white box. Key the white out to a real alpha PNG or WebP first.
4. **De Stijl grid, Palette colour.** One orthogonal grid of black rules, unequal compartments, colour as structure. The colours are Palette's — coral, yellow, navy, teal, sky on paper white — never literal Mondrian primaries. One colour block per fold.
5. **The scroll spends the reader's interest.** Measure the page in *screens*, not sections. A long scroll through mostly empty space makes the reader uninterested. Compact up, make each screen lead to something more interesting, turn text into symbols where possible. No slop.
6. **Fidelity over detail.** Depict a real subject faithfully and streamline the details; never add detail the subject does not have. "Stylised" usually means it does not look like the thing.
7. **A column count must divide its item count.** 6 items take 2, 3 or 6 columns; 10 take 2 or 5; 4 take 2 or 4 — or the last item spans the row. `auto-fit` chooses columns from the width, not the count, and that is where strands come from.
8. **"Live" means the bytes reached the screen.** A feed reported as live is counted from frames that arrived in the reader's browser, never from a registry that says a URL exists. Name the silent ones.
9. **The name is spelled correctly, always.** Dr Non Arkaraprasertkul — in every credit line, citation, bio, PDF author field and slide. The wrong form was published on a public site once; a spell-checker that does not know the name is not a spell-checker.
10. **Never review your own work.** A different agent or a person checks the result. A completed checklist certifies nothing.

## 17. Reporting

Every finding is one row. Cite the pattern id, the lane, and the number.

```json
{
  "pattern": "SP-01",
  "severity": "S0",
  "viewport": 390,
  "selector": "section.features > div.grid",
  "evidence": { "scrollWidth": 412, "clientWidth": 390, "offenderRight": 412 },
  "lane": "R",
  "gate": "mobile-overflow",
  "fix": "grid-cols-3 → repeat(3,minmax(0,1fr)); min-width:0 on children; long-word wrap",
  "screenshot": "audit-390.png#region"
}
```

Then the report in words: **Found** (element, viewport, task cost) · **Changed** (the demand removed) · **Verified** (shots, measured before and after, independent review) · **Remaining** (unresolved — never claim a clean pass with any left).

*A pass is only evidence if the surface audited was the surface reached.*
