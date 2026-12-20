
## 2026-12-20 | gd-gameplay-programmer | Build the full playable game from docs/gdd.md
Files: src/{config,rng,difficulty,scoring,physics,world,sim,game,input,audio,render,ui,main}.js, test/*.test.js (73 tests), index.html, style.css, scripts/serve.js, package.json, .github/workflows/ci.yml, LICENSE, .gitignore, CLAUDE.md.
Method: tests written first (red) per module, then implementation (green). Verified in headless Chrome via playwright-core installed in a scratch dir (not in the repo).
Key decisions:
- Chain is incremented before a catch is scored, so catch 2 is the first x2.
- Re-catching an already caught planet locks orbit but scores nothing (prevents infinite farming).
- Gap is enforced to at least rA+rB+22+band+1 so the orbit never starts inside a neighbouring ring; at L0 this is exactly 220 for the teaching planets.
- Stars and rocks are placed along the best-aimed tangent path, not the centre line. Rocks sit on the outer side; rocks and asteroid swings are checked to stay clear of both orbit circles (fairness test, 300 seeds).
- Reachability is checked for both orbit directions with 72 sampled launch angles and needs at least 3 working angles.
- Star pickup distance = 14 + spark radius 8 (GDD says "touch, radius 14"); graze clearance measured from spark edge.
- Comets arm when the spark catches the previous planet (delay 0.8-2.2 s, 0.8 s telegraph, crosses 1 s after firing).
- game.js is a pure state machine with injected storage/audio/rand; sim.js is the pure run step. The renderer interpolation is not used (120 Hz fixed step drawn as-is).
Unsure / not done: no real synthesised audio (stub only); 60 fps on a real phone not measured; feel numbers (shake, camera lerp 4/s, ease speed 400 px/s) are guesses; L0 gaps leave only about 75 px of flight so only 1-2 stars fit; a few late-game difficulty cases are untested by playtest; no automated check that renders look right beyond screenshots.
Mistakes caught: my first scoring test had a timer arithmetic error; star placement on the median angle gave a 54 px path, replaced by best-aim.

## 2026-12-20 | gd-audio-designer | Real WebAudio synthesis in src/audio.js
Files: src/audio.js, test/audio.test.js, docs/audio.md, src/main.js (one line: `audio.setScene(game.state, game.paused)` in the frame loop).
Key decisions:
- No asset files. All sounds and the music bed are synthesised at runtime.
- AudioContext is created only in unlock() (first press). Nothing at module load.
- Music is driven by setScene() each frame, not by game.js, so pause, gameover and restart need no game.js change.
- Combo level comes from info.chain (game.js already passes the whole event as info). No game.js edit needed.
- M key handled inside audio.js (window keydown). Mute persists in 'flingo.muted', same key main.js already uses.
Tests: node --test passes (91 total, 7 in audio.test.js). Fake AudioContext covers unlock timing and music state.
Unsure / not done: not tested in a real browser (iOS unlock, visibility resume). Loudness set by ear, not measured. Star pitch holds at the top of the climb instead of wrapping.

## 2026-12-20 | gd-feel-engineer | Game feel pass (render + fx)
Files: src/fx.js (new, pure), test/fx.test.js (12 tests), src/render.js (rewritten feel layer), src/main.js (hit-stop time scale, V key shake toggle, renderer exposed on window.__flingo), docs/shots/{title,play,over}.png.
Added effects (one list, each in render.js consume()/draw): speed-stretched additive spark trail; additive glow sprites (replace shadowBlur); catch double ring-pulse + cyan/warm bursts + score float; combo pop text scaled by multiplier with overshoot; graze sparkle + 75 ms hit-stop at 0.12x + white flash; star sparkle + ring + "+10" float; crumble fragments (rotating chunks) + dust + shake; growing jagged cracks that glow orange in the warning; death explosion (70+ sparks, fragments, 2 rings, red flash, shake); camera lead (smoothed, max 140 px); 4-layer twinkling parallax starfield; vignette; palette drifting from indigo to magenta over levels 0-12.
Perf: pools capped (520 particles, 12 rings, 14 popups), typed arrays, adaptive quality (halves bursts/halos when draw EMA > 6 ms).
Accessibility: prefers-reduced-motion disables shake, flashes, hit-stop, camera lead, twinkle, halves bursts (verified headless: shake/flash 0). V toggles shake (flingo.shake in localStorage).
Perf evidence (headless Chrome, CPU 6x throttle, seed 7): baseline p95 14.0 / p99 14.0 ms, 10-11 frames >20 ms; final p95 14.0 / p99 20.8, 16-22 frames >20 ms. Unthrottled: p99 7.1 ms both, 1 frame >20 ms. So a small regression remains only under 6x throttling at 144 Hz vsync; draw cost 5.5 ms base vs ~5.6 ms final at 6x.
Decisions: hit-stop needs main.js to scale dt (game logic untouched). Cut starfield density and batched trail strokes after profiling showed starfield ~0.8 ms, halos ~0.4 ms, particles ~0.4 ms (6x).
Unsure: real phone not tested; hit-stop 0.12x and shake strengths are by eye; the draw timing numbers are noisy (about +-0.4 ms) because the audio agent worked concurrently.

## 2026-12-20 gd-gameplay-programmer: QA B-01 and playtest fixes 1-3
Files: src/game.js, difficulty.js, world.js, sim.js, input.js, main.js, ui.js, render.js; tests in test/*.test.js; docs/gdd.md (AC11), CLAUDE.md, docs/shots/{title,play,over}.png.
Done: (1) game.setView pauses the run when the size changes (pure, tested). (2) MIN_PATHS 6; table L0 245/80, L2 280/66, L4 320/52, L6 340/46, L9 370/44, L12 400/44/48; test asserts window >= 0.18 s. (3) New title copy, hint on planets 0-2, deaths counter in localStorage (flingo.deaths) with friendly message for first 3 deaths, V/M small print; M was documented but not bound, so I bound it. (4) MAX_HEADING 40; camera y leans 0.4 (0.25 reduced motion) toward next planet. AC11 amended.
Got wrong / unsure:
- Naive-bot targets NOT met (0.3-1s bot: median planets 2, diedBeforeP3 0.63 -> 0.58). I tried wider bands, bigger gaps and slower/faster orbit; none helped. The window (about 0.45-1.0 s after arrival) is bounded by geometry at about 0.6-0.7 s of a 2.4 s orbit, so a one-tap-per-orbit bot cannot exceed about 0.8 per planet. Needs a mechanic change (e.g. missed fling re-captured by the previous planet) - Manager decision.
- Teach planets had hardcoded gap 220 / band 55 in world.js; changed to 245/80 to match the table.
- Rock test relaxed: with MIN_PATHS 6 the forced first rock can be rejected, so it now arrives within 3 gaps.
- Camera lean is untested visually at L9+ (no human play); only unit and bot checked. Bot data came from the playtest scratchpad, not the repo.
- Playtest suggested "dotted line points at the ring" copy; used the Manager's wording. Dotted line is fixed-length 360 px, not fading.

## 2026-12-20 gd-gameplay-programmer: second wind (shield)
Files: src/sim.js (tryRescue, stepRescue, shield, refill), game.js (windT, pulseT, audio cue), ui.js (pip, banner), render.js (fx), tests, GDD 5b, CLAUDE.md, docs/shots/{hud-shield,second-wind}.png.
Decisions: rescue target = nearest live ringed planet among ids planetId-2..+1; spark eases 0.6 s on smoothstep to the orbit point facing where it left; hazards and presses ignored during rescue; chain resets; refill when a catch brings chain to >= 5 with shield 0. Audio reuses 'catch'.
Results (bots, 300 runs): naive 0.3-1s median planets 2 -> 3, diedBeforeP3 0.58 -> 0.42, median survival 3.5 -> 5.8 s. Naive 0.3-3s survival 3.1 -> 5.0 s, median planets still 0 (score 19 -> 63). Aimed err0 identical, err0.10 same, err0.25 score 8453 -> 8658.
Not met: naive 0.3-1s median planets >= 4. One charge gives one extra miss only; naive bots rarely reach a 5-chain to refill.
Got wrong / unsure: existing tests killed via void and needed shield zeroed; a bot-like catch test needs camera snapped or the offscreen void check fires. windT decays while paused (cosmetic). The "shield-aware naive bot" is the same bot with the shield in the sim (bot code unchanged, not in repo). The audio cue is the plain catch sound, no distinct sample.

## 2026-12-20 gd-gameplay-programmer: Fix 3 (QA Regression 2)
- R2-01 M key: real bug I introduced. src/audio.js already had its own window keydown listener for M (toggle, no persist); my new input.js binding made main.js toggle too, so every press toggled twice (net zero; ls stayed "0"). Fix: removed the audio.js listener (one owner: input.js -> main.js toggleMute), keyAction also accepts e.key m/M and ignores ctrl/meta/alt chords (tests added), toggleMute now sets game.muted immediately. Browser (Chrome headless): M, m, Shift+M toggle ls 1/0/1/0 and game.muted matches; confirmed by a Storage.setItem trace showing one write path. Note: headless frames are slow (~0.4 s), so reading game.muted right after a press can look stale; that is a driver timing effect, not the bug.
- R2-02 second wind: game works; QA driver was wrong (likely timing or tangent). Real-browser trace with a real Space press at the bottom of the orbit: t1.66 orbit shield1 -> t1.77 fling -> t2.63 mode rescue, shield 0, banner timer 1.44 -> t3.21 orbit shield 0 on planet 0; second void exit -> state over, reason void. Screenshot docs/shots/second-wind-real.png. 5-chain refill is proven in the pure sim test only (not in browser).
- R2-03 planets array: world.planets/gaps are now a sliding window (windowed() Proxy in src/world.js): absolute indexes still work, dropped entries are freed, .length is the live count (<= 12 after 200 planets, tested); world.count is the absolute count. Bot results are identical to before, so world generation is unchanged. Unsure: Proxy get on array is a bit clever; array methods like slice or for-of use live indexes, only safe before any discard (the only test using them does that).

## 2026-12-20 gd-gameplay-programmer: polish pass (shield 3, audio cues, game-over stats, touch check)
Files: src/sim.js (SHIELD_CHAIN 3, sim.stats), src/game.js (secondwind -> 'rescue', shieldrefill -> 'refill'), src/audio.js (two new cues), src/ui.js (game-over stats, NEW BEST pop, newBestPop), tests (sim, game, audio, new ui.test.js), GDD 5b, CLAUDE.md.
Results: node --test 109 pass. Bots (300 runs, scratchpad main.mjs) are identical to before: aimed err0 11528, 0.10 rad 10349, 0.25 rad 8658; naive 0.3-1s median score 459, planets 3; naive 0.3-3s score 63. So the 5 -> 3 change moved no bot number: naive bots still rarely reach a 3-chain.
Browser (Chrome headless, 390x800 touch): tap flings once, double tap counts one press (50 ms dedupe) and visualViewport.scale stays 1, mute tap (44 px at top-right) toggles mute without a press, pause tap pauses; no console errors in normal or reduced-motion runs; game-over screenshots checked.
Unsure: the rescue swell and refill blip are tuned on paper only, never heard; 'planets caught' excludes the start planet; the NEW BEST sparkles overlap the stats line a little; real iOS double-tap zoom not tested (relies on user-scalable=no plus touch-action none).

## 2026-12-20 gd-audio-designer: crack cue for planets before they break
Task: add a 'crack' cue for the crumble warning (owner report: planets crack, then break, and nothing plays during the warning).
Finding: the 'crumble' cue fires only at the break (src/sim.js, the two `type: 'crumble'` pushes). No cue played during the 1.5 s warning (CRUMBLE_WARN, src/physics.js crumbleState).
Files: src/sim.js (one else-if branch in the orbit step: emit 'crack' once per planet, `planet.cracked` flag), src/audio.js (NAMES + 'crack' voice + 0.8 s rate limit in play()), test/sim.test.js, test/audio.test.js, test/game.test.js, docs/audio.md.
Decisions: trigger lives in sim.js as an event so the state machine stays pure; rate limit lives in audio.js (playback concern) and a per-planet flag in sim (so a warning emits once, not every frame). Not touched: trajectory, star placement, crumble timing (CRUMBLE_WARN stays 1.5 s).
Results: `node --test` 112 pass, 0 fail (was 109; +1 audio, +1 sim, +1 game).
Unsure: nobody has heard it. Mix levels (ticks peak 0.2, creak 0.1) were set by comparison with the other cues, not measured. The "near planet" part of the brief collapses to the orbited planet because other planets' age does not advance.

## 2026-12-20 gd-gameplay-programmer: "planets sometimes spawn so it is impossible to move" (diagnosis, no behaviour change)
Could not reproduce a generator state with no way forward. Added test/solvability.test.js (fuzz, 5000 seeds x 36 planets, plus a perfect-aim bot) and changed no source.
Numbers: 0 unreachable gaps in 185000 gap-dirs; 0 planet overlaps; every launch window >= 6 contiguous 5-degree samples (30 deg, about 0.2 s at L12, ~0.5 s at L0); worst wait for the window to open 2.25 s vs crumble 2.6 s at L12 (margin 0.35 s); bot clears 30 planets on 300 seeds in 1000x600, 1000x2051 (portrait) and 2133x600 views once timed hazards are removed.
Closest things to the report (all design tightness, not unsolvable): at L12 a launch window is only ~0.2 s wide and crumble leaves one orbit, so a human can miss it; timed asteroids/comets block the only launch moment in about 1.9% (max 16%) of start-angle/phase combos at L12 (0.3-1% at L3-L11), no gap is blocked permanently; the 30-attempt fallback planet fires in ~0.7% of gaps (still reachable).
Decisions: no fix, because a fix would change difficulty feel with nothing proven broken. Unsure: the owner may mean the narrow L12 window or an asteroid at the wrong moment; asked him for seed/planet number if it recurs.

## 2026-12-20 gd-gameplay-programmer: reverse spin button (R key + on-screen button), one per planet
Files: src/sim.js (reverseSpin, reverseCharge, stats.reversals, refill in doCatch and end of rescue), src/game.js (reverse, canReverse), src/input.js (KeyR), src/audio.js ('flip' cue, 0.12 s rate limit), src/main.js (button wiring, syncReverse), src/ui.js (title small print), index.html + style.css (DOM button), tests (sim, game, input, audio), README, CLAUDE.md, docs/audio.md, docs/gdd.md section 16, docs/shots/reverse-*.png.
Decisions: owner changed "no cooldown" to one reverse per planet mid-task; refill on every catch and on rescue completion. Button is a DOM element outside the canvas so it cannot reach the fling handler; blur after tap so Space cannot re-click it. No first-run tip system exists, so the key is in README and title small print. Existing fuzz tests already cover both directions, left unchanged.
Results: node --test 125 pass, 0 fail (was 115). Headless Chrome (CDP) at 390x800 touch and 1280x720 mouse: button tap reverses dir to -1, mode stays orbit (no fling), spent state is aria-disabled, second tap and R do nothing; no overlap with HUD (button bottom-right, HUD top). Only console message is the autoplay AudioContext warning.
Unsure: cannot hear the flip tick; balance unplayed; button over the playfield in landscape phones not checked; disabled-looking button mid-flight may flicker the dim state each flight.
