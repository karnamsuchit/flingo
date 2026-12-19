# Flingo QA report

Date: 2026-12-20. Tester: gd-qa-engineer. Build: `src/` at HEAD of `main` (commit 3c344da), served with `node scripts/serve.js 8091` (static, no build). No source was changed.

## Verdict: NOT YET

Reason: one gate-tagged rule fails on desktop (GDD section 11: resize must pause; it does not), and the 60 fps device check (AC10) has not been measured on a real phone. Firefox and Safari were not run. Everything else passed in every run that was executed.

## Test matrix

Viewports: desktop 1280x720 (mouse + keyboard), phone 390x800 at DPR 2 (touch, `isMobile`, `hasTouch`). Each cell ran the full functional suite plus a 120 s bot run (aimed and random presses).

| Browser | Profile | Status | Result | Notes |
|---|---|---|---|---|
| Chrome 159.0.8154.108 (installed, channel chrome) | Desktop 1280x720 | Run | 45/46 pass | Fails R2 (resize does not pause). |
| Chrome 159.0.8154.108 | Phone 390x800 touch | Run | 46/46 pass | R2 passes here, likely because Chrome emulation fires `orientationchange` on the resize (not confirmed). |
| WebKit (Playwright build 2388, Windows; not Safari) | Desktop 1280x720 | Run | 44/46 pass | Fails R2; BOT7 headless fps 28 (see perf note). |
| WebKit (Playwright build 2388, Windows; not Safari) | Phone 390x800 touch | Run | 45/46 pass | BOT7 headless fps 25 only. |
| Firefox | Desktop and phone | NOT RUN | - | No Firefox bundle installed; not downloaded. |
| Safari (macOS / iOS) | Desktop and phone | NOT RUN | - | No Apple hardware here. The WebKit row above is not Safari. |
| Real phone device | - | NOT RUN | - | Needed for AC10 60 fps. |

Console errors and page errors: **0** in every run, across all scenarios and bot runs.

Bot run stats (120 s each; presses / catches / deaths / max particles / max planets in array / heap):
- Chrome desktop: 205 / 145 / 30 / 211 / 20 / 2-5 MB, no NaN, no failed requests.
- Chrome phone: 196 / 140 / 28 / 218 / 19 / 3-5 MB.
- WebKit desktop: 200 / 150 / 25 / 216 / 19 / heap not measured (Chromium-only API).
- WebKit phone: 190 / 127 / 31 / 210 / 18 / heap not measured.

Load size: `index.html` 570 B, `style.css` 443 B, 15 JS files totalling about 72 KB; total 73.6 KB uncompressed (gzip not measured). No external requests in any run.

## Pass/fail table: GDD acceptance criteria (section 14)

| AC | Criterion | Evidence | Result |
|---|---|---|---|
| 1 | Same seed gives identical first 50 planets | `node --test`: "same seed gives identical first 50 planets (and gaps)" | PASS |
| 2 | Every gap reachable (1000 seeds) | `node --test`: "every gap is reachable for both orbit directions (1000 seeds)" | PASS |
| 3 | Catch inside ring locks, outside does not; 0.3 s lockout | node physics + sim tests; browser C1 (aimed fling catches planet 1) | PASS |
| 4 | Chain 0..10 gives mult 1,1,2,2,3,3,4,4,5,5,6; cap 8 | node: "multiplier for chain 0..10 and cap x8" | PASS |
| 5 | Difficulty table at L=0,2,4,6,9,12, clamps past 12 | node: difficulty tests (table, interpolation, clamp) | PASS |
| 6 | Crumble ejects at crumble time, chain preserved | node: "crumble ejects at crumble time, keeps chain" | PASS |
| 7 | Game over to restart = one input after 0.35 s guard | node: game.test death/restart; browser G2 (input at 0.12 s ignored), G4 (one press restarts a fresh run) | PASS |
| 8 | Best survives reload; corrupt storage does not crash | browser B1 (best 635 kept after reload), B2 (`abc;DROP` -> best 0, plays); B3/B4 storage blocked | PASS |
| 9 | Tab hidden pauses; resume has no jump | browser V1 (blur pauses), V2 (hidden pauses), V3 (no advance while hidden), V4 (no auto-resume), P2 (no jump on resume). Tab hiding was simulated (`visibilitychange` + `document.hidden` override); headless cannot hide a real tab. | PASS (simulated) |
| 10 | Phone: no scroll/zoom, tap works; 60 fps on [FILL: measured device] | L3/L4 (no scroll, touch-action none, user-scalable=no), T1 (tap starts run), bot runs on phone profile. 60 fps: headless Chrome 145 fps, headless WebKit 25-28 fps; no real device. | PARTIAL (fps not verified on device) |
| 11 | No network requests; only .js/.html/.css (grep check) | Browser: all requests same-origin, 0 failed (BOT8/BOT9). Grep for fetch/XHR/WebSocket/http URLs in src/ and index/style: none. Literal "only .js/.html/.css" check: FAILS, because the repo tracks `docs/shots/*.png` (see B-03). Served by the server: only index/style/src (allowlist verified). | PARTIAL (literal check fails) |
| 12 | Manual playthrough matches section 8 | Not run: needs a human. Bot runs only. | NOT RUN |

## Pass/fail table: other requested checks

| ID | Check | Result | Evidence |
|---|---|---|---|
| L1-L4 | Load clean, canvas fills viewport, no scroll, touch-action/user-select/viewport meta | PASS (all 4 cells) | Scenario A |
| T1 | Title: one tap/click starts play instantly, no fling | PASS | ~165-415 ms to play state |
| C1 | Aimed fling catches next ring | PASS | planetId 1, chain 1 |
| P1-P4 | P pauses and freezes sim; tap resumes with no jump; Escape pauses; Space resumes without fling | PASS | P2 checks |
| H1-H2 | HUD pause button (44 px) pauses/resumes | PASS | Scenario A |
| M1-M3 | M key mutes, persists `flingo.muted`; M again unmutes; HUD mute button | PASS | M1 `{"muted":true,"ls":"1"}` |
| R1 | Resize rescales canvas | PASS | canvas matches new window |
| R2 | Resize pauses (GDD section 11, gate) | **FAIL on desktop** (Chrome and WebKit). PASS on phone profile. | B-01 |
| R3-R4 | No scroll after resize; restore to original size | PASS | |
| G1 | Death leads to game over | PASS | void death |
| G3 | Game over screen: score, best, NEW BEST, storage write | PASS | `flingo.best` = 635 |
| G5 | Death to next live run < 3 s | PASS | ~1.02 s measured including poll loop and 0.7 s wait |
| RM1-RM2 | prefers-reduced-motion: renderer flags reduced, no shake on catch | PASS | `shake.t` 0 |
| X1 | V key toggles shake (not in GDD) | PASS (info; undocumented feature) | `flingo.shake` = 0 |
| D1-D2 | Touch+click double-fire dedupe within 50 ms; key repeat ignored | PASS | press count 1; 0 |
| BOT1-BOT9 | 120 s bot: no pageerror, no console error, no NaN, particles <= 520, planets array bounded, heap flat (Chrome), progress, fps, same-origin requests, no failed requests | PASS except BOT7 on WebKit (see B-04) | Section "Bot run stats" |

## Bugs

Severity scale: High = blocks release or breaks a gate in normal play; Medium = gate or spec deviation with possible player impact; Low = spec or hygiene issue with small impact; Info = not a defect, needs follow-up.

### B-01 (Medium): Window resize during play does not pause the game
- Spec: GDD section 11, gate-tagged: "Tab hidden / resize / rotate: pause, rescale, dt clamped". Only orientation change is handled in `src/main.js` (`orientationchange` calls `game.pause()`); `resize` calls only `onResize`, which rescales.
- Steps (Chrome, desktop 1280x720):
  1. Load `http://127.0.0.1:8091/`.
  2. Tap or click the canvas to start a run. Wait 1 s.
  3. Resize the window (or `setViewportSize` 900x520).
  4. Read `game.state` and `game.paused`.
- Expected: `paused = true`, play overlay "PAUSED - tap to resume" visible.
- Actual: `paused = false`, `state = play`. The run keeps going at the new size. Reproduced in Chrome and WebKit desktop (R2 in both).
- Phone profile (800x390 landscape) passes R2 (paused = true). Chrome emulation probably fired `orientationchange`; a real resize-only event on a phone is not covered.
- Risk: the view is rescaled while the spark keeps flying. A shrink can push the spark past the 120 px off-screen limit and kill it with no warning. Not observed in the test (the bot did not resize), so this is a theory to confirm.
- Fix suggestion (for the owner, not applied): call `game.pause()` in the `resize` handler as well, or in `onResize` before `setView`.

### B-02 (Low): Repository has non-code files that GDD AC11 forbids
- Spec: GDD AC11, "Only .js/.html/.css files ship (grep check)".
- Steps: `git ls-files | grep -v -E '\.(js|html|css)$'`.
- Actual: `docs/shots/over.png`, `docs/shots/play.png`, `docs/shots/title.png` are tracked, plus `docs/*.md` and `.github/workflows/ci.yml`. The server does not serve them, so the shipped runtime is clean.
- Expected: either the grep check excludes docs and the screenshots (and the GDD says so), or the screenshots are removed from the repo. The spec should say which.

### B-03 (Info): Headless WebKit frame rate low; device 60 fps unverified
- Steps: 120 s bot on WebKit (Playwright build, Windows, software-rendered headless).
- Actual: 25-28 fps in the last second. Headless Chrome 145 fps. Chrome sample points were stable.
- This is a host/browser measurement, not a verified device result. AC10 needs a real phone measurement (`[FILL: measured device]` in the GDD). Do not treat the WebKit fps as a defect until measured on hardware.

### B-04 (Info): Undocumented feature
- The `V` key toggles screen shake and stores `flingo.shake`. Not in the GDD. Either document it or remove it.

## Test gaps (not run)
- Firefox (desktop and phone): no bundle installed.
- Safari on macOS and iOS: needs Apple hardware. iOS Safari ignores `user-scalable=no` in some versions; pinch-zoom was only checked via the `gesturestart` handler in code, not in a browser.
- Real phone: fps (AC10), touch latency, and real orientation events.
- Tab hiding: simulated via `visibilitychange` and `document.hidden` override; real tab switching not tested.
- Manual playthrough (AC12) and "feel" items.
- Storage quota errors on `setItem` are only covered by the blocked-storage scenario (B3/B4), not by a full quota.

## Evidence
- Driver (scratchpad, not in repo): `C:\Users\Suchit\AppData\Local\Temp\claude\s\454014126565\scratchpad\qa\run.mjs`. Run as `node run.mjs <chromium|webkit> <desktop|mobile> <outDir> <botSecs>`. Uses `playwright-core` installed in the scratchpad (no global install).
- Final run folders (screenshots per step, `results.json`, logs), all with a fresh timestamped folder:
  - `...\scratchpad\qa\final-043056-chromium-desktop\`
  - `...\scratchpad\qa\final-043056-chromium-mobile\`
  - `...\scratchpad\qa\final-043056-w120-webkit-desktop\`
  - `...\scratchpad\qa\final-043056-w120-webkit-mobile\`
- Node tests: `node --test` in project root: 91 tests, 91 pass, 0 fail.

## How to reproduce
1. `cd D:\career-hq\projects\flingo && node scripts/serve.js 8091`
2. `node --test`
3. In the scratchpad `qa` folder: `node run.mjs chromium desktop <new-folder> 120` (and the other three combinations).
4. Stop the server afterwards (`taskkill` the PID that listens on 8091; do not touch other processes on 8080).
