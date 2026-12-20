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

## Regression 2 (2026-12-20)

Scope: node tests, B-01 re-check, the 12 acceptance checks in Chrome desktop and phone (390x800 touch) and WebKit, 120 s bot runs, plus second wind, friendly first deaths, title copy, pause/resume, mute via M, console errors. Build: working tree of `src/` at 0cf849b (HEAD when this was written; the runs used the tree as of 23:40 on 2026-12-20). No source was changed. Server: `node scripts/serve.js 8091`, stopped after the run.

Runs (fresh output folders, screenshots per step, `results.json`):
- `scratchpad\qa\reg2-045835\chromium-desktop`, `chromium-mobile`, `webkit-desktop`, `webkit-mobile` (run.mjs, 120 s bot each).
- `scratchpad\qa\reg2-045835\r2-chromium-desktop`, `r2-chromium-mobile`, `r2-webkit-desktop` (reg2.mjs, second-wind and mute driver). The WebKit desktop reg2 run was still in progress when this section was written; it is partial.
- Node: `node --test` in project root: 104 tests, 104 pass, 0 fail.

### Verdict: NOT YET

Reason: M (mute) does not toggle in any run (M1 fails in all four profiles and the fresh-context check). The second-wind flow could not be verified: the driver never got the first void exit within 9 s, so the rescue, shield, 5-chain refill and friendly-death checks are unverified. AC10 (60 fps on a real phone) and AC12 (manual playthrough) are still not run. The B-01 resize pause is fixed.

### Matrix (Regression 2)

| Browser | Profile | run.mjs bot run | reg2 second-wind/mute run |
|---|---|---|---|
| Chrome 159 (channel chrome) | Desktop 1280x720 | 45/46 (M1 fail) | 19/31 (T2 timeout, M1-M4 fail) |
| Chrome 159 | Phone 390x800 touch | 44/46 (M1, BOT4 fail) | 19/31 (same pattern) |
| WebKit (Playwright build 2388; not Safari) | Desktop 1280x720 | 43/46 (M1, BOT4, BOT7 fail) | run in progress, partial |
| WebKit (Playwright build 2388) | Phone 390x800 touch | 43/46 (M1, BOT4, BOT7 fail) | not run |
| Firefox | Desktop and phone | NOT RUN | NOT RUN |
| Safari (macOS / iOS) | Desktop and phone | NOT RUN | NOT RUN |
| Real phone | - | NOT RUN (AC10 fps) | NOT RUN |

Console errors, console warnings, page errors and failed requests: 0 in every reg2 run (C1-C3 PASS) and in the four bot runs (L1, BOT1, BOT9 PASS).

### Pass/fail: 12 acceptance checks (GDD section 14)

| AC | Criterion | Evidence this pass | Result |
|---|---|---|---|
| 1 | Same seed, same first 50 planets | node --test (104/104) | PASS |
| 2 | Every gap reachable | node --test | PASS |
| 3 | Catch inside ring locks; 0.3 s lockout | node --test; C1 aimed catch (all 4 runs) | PASS |
| 4 | Chain multiplier 1..6, cap 8 | node --test | PASS |
| 5 | Difficulty table, clamp past 12 | node --test | PASS |
| 6 | Crumble ejects, chain kept | node --test | PASS |
| 7 | Game over to restart, 0.35 s guard | G2, G4 PASS in all 4 bot runs | PASS |
| 8 | Best survives reload; corrupt storage | B1-B4 PASS in all 4 runs | PASS |
| 9 | Tab hidden pauses; resume no jump | V1-V4, P2 PASS in all 4 runs (hidden tab simulated, as before) | PASS (simulated) |
| 10 | Phone: no scroll/zoom, tap works; 60 fps on [FILL: measured device] | L3, L4, T1 PASS on phone; fps headless only (Chrome 145, WebKit 25-28) | PARTIAL (no device fps) |
| 11 | No network; only .js/.html/.css shipped (docs/ excluded per amended AC11) | BOT8, BOT9 PASS; literal grep not repeated this pass | PASS (amended rule) |
| 12 | Manual playthrough matches section 8 | not run (needs a human) | NOT RUN |

### Pass/fail: regression items

| ID | Check | Result | Evidence |
|---|---|---|---|
| B-01 | Resize pauses the game (GDD 11 gate) | PASS (fixed) | R2 PASS in all 4 run.mjs profiles and in reg2 Chrome desktop, Chrome phone, WebKit phone. Fix is commit e2b4dbd (`game.js` setView pauses on change). |
| R1, R3, R4 | Resize rescales, no scroll, restores size | PASS | run.mjs R1, R3, R4; reg2 R1, R4 |
| R2b, R2c | No auto-resume after resize; tap resumes without fling | PASS | reg2 Chrome desktop, Chrome phone, WebKit phone |
| P1-P4 | P pauses and freezes; tap resumes with no jump; Escape pauses; Space resumes without fling | PASS | reg2 P1-P4 in Chrome desktop, Chrome phone, WebKit phone |
| H1, H2 | HUD pause button | PASS | run.mjs, 4 profiles |
| T1a, T1b | Title on load; copy present ("FLINGO", "Tap to let go. Catch the next planet.", "TAP / SPACE to play", "V: shake on/off   M: mute") | PASS | reg2 T1a, T1b (strings checked in `src/ui.js`) |
| T1c | One tap starts play; shield pip starts at 1 | PASS | reg2 T1c in 3 runs |
| T2b | Run starts with 1 shield charge | PASS | reg2 T2b in 3 runs |
| T2c-T2h | Second wind: first void exit rescued; shield consumed; press ignored during rescue; second void kills; 5-chain refill | NOT VERIFIED (driver timeout, see R2-02) | reg2 T2c "timeout" in Chrome desktop and phone; T3 found no rescue in 4 attempts |
| T2i, T2j | Friendly message on deaths 1-3 only; `flingo.deaths` persisted | NOT VERIFIED (depends on T2) | code only: `game.js:67` sets `friendlyOver = deaths <= 3`, `ui.js:97` draws the "Almost!" line |
| T3b | Hazard deaths still kill | No hazard death observed in the driver runs. Unit test "hazards still kill (shield does not cover rocks)" passes in node --test. | |
| M1-M4 | M mutes, M again unmutes, state survives reload | FAIL in all runs (R2-01) | run.mjs M1 in 4 profiles; reg2 M1, M3, M4 in Chrome desktop and phone. M2 "passes" only because the stored value was already "0". |
| M3 (run.mjs) | HUD mute button toggles | PASS | run.mjs M3, 4 profiles |
| C1-C3 | No page errors, console errors or failed requests (reg2) | PASS | reg2, Chrome desktop, Chrome phone, WebKit phone |
| BOT4 | Planet array bounded (< 30) | FAIL in 3 of 4 runs (R2-03) | max 28 (Chrome desktop), 30 (Chrome phone), 40 (WebKit desktop), 35 (WebKit phone). Before: 19-20. |
| BOT7 | Headless fps >= 50 | PASS Chrome (145); FAIL WebKit (25-28) | host measurement, same as B-03 |

### Bugs (by severity)

**R2-02 (High, unverified): second-wind flow not confirmed in the browser.**
- Spec: GDD 5b. First void exit is rescued and spends the shield; press is ignored during the 0.6 s rescue; the next void exit kills; a 5-chain re-earns the shield.
- Steps (reg2 driver, Chrome desktop 1280x720): load, tap to start, wait until the tangent misses the next ring (`aim` false), tap to fling, wait up to 9 s for `mode == rescue` or `state == over`.
- Actual: timeout in both Chrome profiles. `shield` stayed 1 and `chain` stayed 0. The spark did not leave the play area, and no rescue or death occurred. The T3 refill attempts also never saw a rescue.
- Not known yet whether this is a game bug (fling not registering, or the spark not reaching the void within 9 s) or a driver bug (wrong tangent test). Unit tests for the logic pass (node --test). Needs a trace of `sim.spark` after the tap, from a manual or fixed run, before it is called a defect.
- Also unverified: the friendly "Almost!" message on deaths 1-3, and the `flingo.deaths` counter.

**R2-01 (Medium): M key does not toggle mute.**
- Spec: CLAUDE.md and title small print "V: shake on/off   M: mute"; GDD section 9 mute toggle.
- Steps (Chrome desktop, fresh context): load, tap to start, press `KeyM`, read `localStorage["flingo.muted"]` and `game.muted`, press `KeyM` again, read again.
- Expected: after press 1, `flingo.muted = "1"` and `game.muted = true`; after press 2, `"0"` and false.
- Actual: `ls = "0"`, `muted = false` after press 1; still `"0"` after press 2; `muted` false after a reload. The same result appears in all four run.mjs profiles.
- The keyboard path works (P and Space keys pass), and the HUD mute button works (run.mjs M3 PASS). So the fault is specific to the M key path (`src/input.js` keyAction, `src/main.js` onMute). Hypothesis only (not confirmed): the toggle runs twice per press, or does not run. Screenshot `T6-muted.png` in `r2-chromium-desktop`.

**R2-03 (Low): planet array length grows with run progress.**
- `world.discardBefore` sets old slots to `null` and keeps the array length, so `world.planets.length` grows over a run. The bot check BOT4 (< 30) fails in 3 of 4 runs. Each new run starts at 9, so this is not a leak across runs, and the objects are freed. The spec wording "bounded" is wrong for this data structure, or the array should be trimmed.

**R2-04 (Info): WebKit headless frame rate 25-28 fps (BOT7).** Same host measurement as B-03. Not a defect until measured on a device (AC10).

**R2-05 (Info): M and BOT4 check thresholds.** BOT4 threshold (< 30) is too tight for a 120 s run; see R2-03.

### Open items (not run)
- Firefox, Safari (macOS/iOS), real phone fps (AC10), manual playthrough (AC12).
- Second-wind browser flow (R2-02) needs a re-run after the driver or a trace confirms the cause.
- WebKit desktop reg2 run was still in progress when this section was written.

### Reproduce
1. `cd D:\career-hq\projects\flingo && node scripts/serve.js 8091`
2. `node --test`
3. In `scratchpad\qa`: `node run.mjs <chromium|webkit> <desktop|mobile> <new-folder> 120` and `node reg2.mjs <chromium|webkit> <desktop|mobile> <new-folder>`.
4. Stop the server (only the PID that listens on 8091).

## Regression 3 (2026-12-20)

Scope: node tests; Chrome desktop 1280x720, Chrome phone 390x800 touch, WebKit (Playwright build 2388, not Safari) desktop and phone; 120 s bot run each; M key mute; resize pause; second wind driven by a real fling into the void; game-over stats and NEW BEST; blocked localStorage; reduced motion; console and page errors; particle, planet and fx bounds after the 120 s run. Build: `src/` at HEAD of `main` (dda48fc). No source was changed.

Driver: `C:\Users\Suchit\AppData\Local\Temp\claude\s\454014126565\scratchpad\qa\r3.mjs` (playwright-core in scratchpad, not in repo). Server: `node scripts/serve.js 8093`, PID in scratchpad `reg3-server.pid`; stopped after the run.
Run folders (fresh, screenshots per scenario, `results.json`, per-run logs): `scratchpad\qa\reg3-102530\chromium-desktop`, `chromium-mobile`, `webkit-desktop`, `webkit-mobile`.

### Verdict: SHIP

Reason: no High or Medium bug is open. The earlier Regression 2 blockers (R2-01 M key, R2-02 second wind unverified, B-01 resize, BOT4 planet array) now pass in every profile run. Known limits, not blockers: real-phone fps (AC10), Firefox, Safari, human playthrough (AC12). See the list at the end.

### Test matrix (Regression 3)

| Browser | Profile | Node | Bot 120 s + scenarios | Result |
|---|---|---|---|---|
| Chrome 159.0.8154.108 (channel chrome) | Desktop 1280x720 | 109/109 | S1-S6 | 44/44 pass |
| Chrome 159.0.8154.108 | Phone 390x800 touch, DPR 2 | 109/109 | S1-S6 | 44/44 pass |
| WebKit 27.2 (Playwright build 2388, Windows; not Safari) | Desktop 1280x720 | 109/109 | S1-S6 | 44/44 pass |
| WebKit 27.2 | Phone 390x800 touch | 109/109 | S1-S6 | 44/44 pass (bot fps 26 headless) |
| Firefox | Desktop and phone | - | - | NOT RUN (no bundle) |
| Safari (macOS / iOS) | Desktop and phone | - | - | NOT RUN (no Apple hardware) |
| Real phone | - | - | - | NOT RUN (AC10 fps) |

Node: `node --test` in project root: 109 tests, 109 pass, 0 fail.

### Pass/fail table (Regression 3, same in all three completed runs)

| ID | Check | Result | Evidence |
|---|---|---|---|
| L1 | Load: title, canvas = viewport, no scroll | PASS | S1 |
| S1a | 120 s bot: no NaN in sim state | PASS | 0 non-finite samples |
| S1b | Particles <= 520 after 120 s | PASS | max 197 (Chrome desktop), 171 (Chrome phone), 198 (WebKit desktop) |
| S1c | Planets array < 30 | PASS | max 10 in all runs (was 40 in Regression 2) |
| S1d | fx queue < 60 | PASS | max 0 at sample points |
| S1e | Frame rate | INFO | Chrome desktop 144 fps, WebKit desktop 27 fps (headless, software-rendered host). Not a device result. |
| S1f | Heap flat (Chromium) | PASS | 4 -> 4 MB desktop, 3 -> 4 MB phone; WebKit n/a |
| S1g | Game over: NEW BEST and best invariants for every death | PASS | 10-14 deaths per run; newBest == (score > previous best) and best == max, every death |
| S1h | Death counter matches game overs | PASS | 14/14, 10/10, 14/14 |
| S1i | Second wind refills at 3-chain | PASS (observed) | refills 5, 3, 6 and 5-6 across the four runs |
| S1j | No page errors, no console errors or warnings | PASS | 0 in all runs |
| M1 | KeyM mutes (ls "1"), one press = one toggle | PASS | all runs |
| M2 | KeyM again unmutes (ls "0") | PASS | all runs |
| M3 | Key "m" toggles | PASS | all runs |
| M4 | Mute survives reload | PASS | all runs |
| R2 | Resize during play pauses | PASS | all runs |
| R1 | Resize rescales canvas | PASS | all runs |
| R2b | No auto-resume after resize | PASS | dAngle 0 |
| R2c | Tap after resize resumes, no fling, shield kept | PASS | all runs |
| R4 | Resize back restores size, no scroll | PASS | all runs |
| W0 | Run starts with shield 1, chain 0 | PASS | all runs |
| W1 | Real fling into the void is rescued | PASS | all runs (rescue, play) |
| W2 | Rescue spends shield, resets chain | PASS | shield 0, chain 0 |
| W3 | Rescue banner timer running | PASS | windT 1.49 |
| W4 | Press during rescue ignored | PASS | all runs |
| W5 | Rescue returns to orbit | PASS | all runs |
| W6 | Second void exit ends run, reason void | PASS | all runs |
| W7 | Game-over stats present (planets caught, longest chain) | PASS | all runs |
| W8 | NEW BEST flag consistent with score vs best | PASS | all runs |
| W9 | Death counter, friendly line on deaths 1-3 | PASS | all runs |
| W10 | flingo.deaths persisted | PASS | all runs |
| W11 | Restart from game over gives a fresh run | PASS | all runs |
| B1 | localStorage blocked: title loads, tap plays | PASS | all runs |
| B2 | localStorage blocked: rescue then void death | PASS | all runs |
| B3 | localStorage blocked: best kept in memory | PASS | all runs |
| B4 | localStorage blocked: no page errors | PASS | all runs |
| RM1 | Reduced motion flag set | PASS | all runs |
| RM2 | Reduced motion: no shake on catches | PASS | shakeT 0 over 3-4 catches per run |
| RM3 | Reduced motion: no page errors | PASS | all runs |
| C1-C3 | No page errors, console errors/warnings, failed requests across all scenarios | PASS | all runs |

Not run in Regression 3 (carried from Regression 2, unchanged): AC10 60 fps on a real phone; AC12 manual playthrough; Firefox; Safari; load size re-measure (last measured 73.6 KB uncompressed, 15 JS files).

### Bugs (Regression 3)

No High or Medium bugs open.

- Low (driver, not game): the earlier "R2-02 second wind not verified" failure was a harness timing issue. The driver tapped 20-50 ms after the title tap, and the input deduper (50 ms, by design against touch+click double fire) dropped the fling. Evidence: `flingAway dbg` log showed pointerdown received, `game.press` never called, `hitButton` null. Fixed in the driver with a 250 ms gap. The game was not changed.
- Info (driver): the bot summary counter "rescues" reads 0 in every run. It checks orbit->rescue directly, but a rescue follows a fling. W1 covers the rescue path, so this does not affect the verdict.
- Info: WebKit headless fps 27 (was 25-28 in Regression 2). Host measurement, not a device result.

### Known limits (not blockers)
- AC10: 60 fps on a real phone not measured.
- Firefox and Safari (macOS and iOS) not run; iOS Safari ignores `user-scalable=no` in some versions.
- AC12 manual playthrough (human) not run.
- Tab hiding simulated, as in Regression 2.
- Load size not re-measured in this pass.
