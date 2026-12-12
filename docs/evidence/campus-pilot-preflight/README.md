# Campus pilot preflight · 1.0.9

A record of one run, not a gate. `preflight.json` is the output of `preflight.mjs`, run from the
repository root against production on 12 December 2026.

- Build `9950df9`; health read `degraded` at the time because the freeway detectors were stale.
- Profile: Chromium and WebKit, English and Traditional Chinese, 390×844 with touch emulation —
  desktop engines at a phone viewport, not handsets.
- 24 checks: six per engine-and-language combination.

The script asserts every check and prints the JSON only after the last one, so this file existing
means all 24 passed. The JSON lists check names, not verdicts; read `preflight.mjs` for what each
name asserts. The script pins the build SHA, so it is a one-shot record and fails by design
against a newer build.

The reusable gate is `npm run verify:release` (`tools/verify-release.mjs`), which compares the
whole asset graph against production and runs the destination and field journeys in both engines.
