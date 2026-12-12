# STYLE — NCU Campus Twin

Register: **Console** (dense, map-led operator surface). Design Read: *a duty officer's clipboard laid over the campus plan. One number wins, then the list of decisions.* Reference artifact: the Vignelli 1972 diagram's discipline of hairlines and distinct route inks.

- Palette Plate 241 supplies the relationship between Pale Lemon Yellow, Dark Medici Blue, Isabella Color and Red Orange. The screen uses their tonal adaptations. Light uses field `#fbf6e8` and ink `#213236`. Dark uses field `#142023` and ink `#f5eedb`.
- Medici blue carries the navigation, water and measured-height ramp. Isabella distinguishes streets and background buildings. Clay locates campus roofs in the plan and marks falling vegetation signal in the Twin overlay, where roofs use the separate height ramp. Amber marks focus, decisions and explicitly keyed thresholds. Appearance follows the initial device preference and remembers a manual choice.
- Type: **Jost** (Latin) + **Noto Sans TC** (Traditional Chinese). Two families. Tabular numerals. Four sizes: 40 / 18 / 14 / 11.
- Radius 0, no shadows, no gradients. The map uses hairlines, a metric scale, and distinct inks for water, streets and campus footprints. The Power lens ramps amber by kWp.
- Grid: 400 px panel + map (≥ 60% of desktop width). Phone: one column. Today and Twin lead with a 60% viewport-height map and its key below. Twin controls sit on the map edge. Move keeps departure and stop actions together. Move and Find reveal the map on selection and return focus to the originating control.
- Controls: text tabs and toggles at 32 px (dense group, MSH ruling).
- Every number shows source · tier · age. Missing feeds show nothing, never zero.

## Allow
- rule cream-terracotta: Palette Plate 241 (Pale Lemon Yellow #fbf6e8/#f5eedb + Clay/Red-Orange #914331) is the deliberate house palette (owner: Non, anchor: STYLE.md#L5-L6, expires: 2027-12-01)
- colour #fbf6e8: Palette Plate 241 light field
- colour #f5eedb: Palette Plate 241 dark ink
- colour #914331: Palette Plate 241 clay/red-orange accent
- font "Jost": house Latin display and body face
- font "Noto Sans TC": house Traditional Chinese face
- rule default-font in tools/__fixtures__/slop-fixture.html: intentional negative test fixture for Field Guide Appendix B validation
- rule lang-zh in src/CampusLinkDetails.tsx: false positive — this file marks language through JSX expressions (lang={en ? 'en' : 'zh-Hant'} at L26, L38, L40, L114, L130) and the rule at .non-slop/lib/rules.mjs:273 only reads literal lang="zh…" / lang: 'zh…' attributes. The rule's fix text prescribes zh-Hans; this house is Traditional Chinese, so applying it would switch the script. Re-check when the file gains literal attributes or the rule reads expression form (owner: Non, anchor: src/CampusLinkDetails.tsx#L26-L130, expires: 2027-06-01)
