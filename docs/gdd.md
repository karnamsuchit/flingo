# Flingo GDD (one page)

Numbers are design starting values set by this GDD (no external source); tune in playtest. Tags: [feel] tune by eye, [curve] difficulty ramp, [gate] hard limit/threshold. Units: px in a 1000-wide logical world, seconds.

## 1. Overview
Core loop (one sentence): Orbit a planet, tap to fling along the tangent, and catch the next planet's gravity ring before you drift into the void, chaining catches for a bigger multiplier.

Platform: browser, desktop + phone. Vanilla JS ES modules + canvas, no build step, no external assets (procedural art, WebAudio synthesis). Endless, seeded procedural world.
10-second pitch: the title says "TAP to fling. Land on the next planet." over a live orbiting spark.

## 2. Controls
- Space / mouse click / touch tap: fling (while orbiting). On title/game over: start/restart. One input everywhere.
- P / Esc: pause. Tab hidden or window blur: auto-pause. Any input resumes from a "tap to resume" overlay.
- Mobile-safe: `touch-action:none`, `user-select:none`, no-zoom viewport, no scroll, canvas letterboxed, preventDefault on touch.

## 3. Rules
1. Spark orbits the current planet at constant angular speed; direction is set by the catch.
2. Fling: spark leaves along the tangent at fling speed, straight line, no steering.
3. Catch: entering any ringed planet's gravity ring (radius r + catch band) locks the spark into orbit at r + 22. Cannot re-catch the planet just left for 0.3 s [gate].
4. Void: spark more than 700 px from the current planet, or off screen by 120 px = game over.
5. Graze: from level 2 some planets are "rocks" (no ring, solid). Passing within 14 px of a rock's surface = graze bonus; touching it = death.
6. Combo: each consecutive catch adds 1 to chain; multiplier from chain (see Formulas), cap x8. Orbiting >4 s without flinging resets chain.
7. Stars: touch (radius 14) = +10, not multiplied.
8. Hazards: asteroid or comet touch = death. Crumble: orbiting one planet past its crumble time shatters it and force-flings the spark on the tangent (chain kept).
9. Camera keeps the current planet at ~35% of screen along the travel direction; world generates ahead, discards behind.

## 4. Entities and tuning (starting values)
| Entity | Parameter | Value | Tag |
|---|---|---|---|
| Spark | radius / orbit speed | 8 / 2.6 rad/s | feel |
| Spark | fling speed | 520 px/s (ramps) | feel/curve |
| Planet | radius r | 40-90 (start 70) | curve |
| Planet | catch band beyond r | 55 (min 32) | curve/gate |
| Planet | crumble time / warning | 5.0 s (min 2.6) / last 1.5 s shake+shrink | curve/feel |
| Rock | graze distance | 14 px from surface | feel |
| Star | pickup radius / value | 14 / 10 | feel |
| Asteroid | radius / drift | 12-22 / 30-90 px/s | curve |
| Comet | width / speed / telegraph | 16 / 700 px/s / 0.8 s streak warning | curve/feel |
| Combo | multiplier cap | x8 | gate |

## 5. Formulas
- `mult = min(8, 1 + floor(chain/2))` (chain 0,1 -> x1; 2,3 -> x2; ...).
- Catch: `100 * mult`. Graze: `+50 * mult`. Distance: +1 per 10 px forward (unmultiplied). Star: +10.
- Level `L = min(12, floor(forward_px / 500))` [gate]. Best score in localStorage `flingo.best`.

## 5b. Second wind (shield) [added 2026-12-20, Manager decision]
The run starts with 1 shield charge (pip under the score). The first time the spark would die by leaving the play area (void/offscreen), it is eased back over 0.6 s into orbit around the nearest live planet among the previous two, current or next. Chain resets to 0, the charge is spent, the catch cue plays, the banner "Second wind!" shows and press input is ignored while it eases. Rocks, asteroids and comets still kill. A charge is re-earned when the chain reaches 3 (cap 1; was 5, lowered 2026-12-20 so naive tappers can earn it back) with a pip pulse. Constants: RESCUE_TIME 0.6, SHIELD_CHAIN 3 in src/sim.js. Reason: playtest showed naive tapping died in the first planets with no recovery.

## 6. Difficulty ramp (by L; linear interpolation between rows) [curve]
| L | Gap | Planet r | Catch band | Fling speed | Crumble s | Hazards per gap |
|---|---|---|---|---|---|---|
| 0 | 220 | 70 | 55 | 520 | 5.0 | none |
| 2 | 260 | 66 | 50 | 540 | 4.5 | 10% asteroid, rocks begin |
| 4 | 310 | 60 | 45 | 570 | 4.0 | 20% asteroid |
| 6 | 360 | 54 | 40 | 600 | 3.5 | 25% asteroid, 10% comet |
| 9 | 420 | 48 | 36 | 640 | 3.0 | 30% asteroid, 15% comet |
| 12 | 480 | 42 | 32 | 680 | 2.6 | 35% asteroid, 20% comet |
First 3 planets: gap 220, no hazards, no crumble (teaching) [gate].

## 7. Procedural world (seeded)
Mulberry32 RNG; seed random per run, shown on game over, `?seed=` overrides. Next planet at gap +/-15% along a heading within +/-35 deg of the previous. World-gen reachability check: some tangent from the current orbit must hit the next ring, else regenerate. Same seed + same inputs = same run.

## 8. First minute (designed)
- 0-5 s: Title over a live orbiting spark: "TAP to fling", best score. Tap starts instantly.
- 5-15 s: Planet 1; a dotted tangent line hints the path to planet 2. Player learns: tap releases, ring catches.
- 15-30 s: Planets 2-3 close and big, no hazards; first catch pops "x2"; stars on the path teach collecting.
- 30-45 s: Star line hugs a rock-free planet edge, then planet 4 shows the faint crumble tell, teaching "do not linger". First graze appears as soon as L2 (about 1000 px).
- 45-60 s: First slow asteroid. A typical first death lands here; game over in 0.6 s; one tap restarts.

## 9. Flow and screens
Title -> Play -> Game Over -> Play (one tap). Death to next live run < 3 s [gate]; a short run is 20-60 s.
- Title: "FLINGO", "TAP / SPACE to play", best, mute toggle.
- HUD: score top-center, multiplier + chain pips top-left, best top-right small, pause and mute icons (44 px targets).
- Pause: dim overlay "PAUSED - tap to resume".
- Game Over: 0.4 s freeze + shake, then score, "NEW BEST!" if beaten, best, seed, "TAP to retry". Input ignored for the first 0.35 s [gate].

## 10. Feel list [feel]
Spark trail (24 fading points); catch: ring pulse, particles, rising blip (pitch up per chain step), shake 4 px/0.12 s; graze: flash + tick; combo pop text scaling in 0.2 s; star sparkle + chime; crumble rumble, shake, fragments; death red flash, 0.4 s shake, burst, low thud; fling whoosh + camera kick; parallax star background; WebAudio starts on first input.

## 11. Edge cases
- Overlapping rings: catch nearest center. Spawn inside a ring: lockout applies only to the source planet.
- Crumble ejection and player fling same frame: one fling.
- Tab hidden / resize / rotate: pause, rescale, dt clamped to 50 ms [gate].
- Graze and star same frame: both awarded. Stars on a crumbling planet stay collectible.
- localStorage missing/corrupt: play without saving, best = 0, no crash.
- Touch + click double-fire: dedupe within 50 ms; ignore key repeat. Invalid seed: random.

## 12. Modules (src/) and owners
Logic (pure, no DOM, node --test; owner: logic agent): `rng.js`, `world.js` (generation + reachability), `physics.js` (orbit, fling, catch, graze, crumble, collisions), `scoring.js` (formulas, combo), `difficulty.js` (ramp table).
Shell (owner: frontend agent): `game.js` (state machine title/play/pause/over), `render.js` (canvas, particles, shake), `input.js`, `audio.js` (synth), `ui.js` (HUD, screens, localStorage), `main.js` (bootstrap, loop, resize). Tests in `test/*.test.js`.

## 13. Dependencies
No external libs or assets. Needs a browser with canvas, WebAudio, localStorage, ES modules; serve over http (not file://) [FILL: static serve command].

## 14. Acceptance criteria (testable)
1. Same seed gives identical first 50 planets (node test).
2. Every generated gap is reachable (property test, 1000 seeds).
3. Catch inside ring locks; outside does not; 0.3 s lockout holds.
4. Chain 0..10 gives mult 1,1,2,2,3,3,4,4,5,5,6; cap 8.
5. Difficulty matches table at L=0,2,4,6,9,12 and clamps past 12.
6. Crumble ejects at crumble time, chain preserved.
7. Game over to restart = one input after the 0.35 s guard.
8. Best score survives reload; corrupt storage does not crash.
9. Tab hidden pauses; resume has no jump.
10. Phone: no scroll/zoom, tap works; 60 fps on [FILL: measured device].
11. No network requests; only .js/.html/.css files in the shipped game (grep check; docs/ is excluded - Manager decision 2026-12-20).
12. Manual playthrough matches section 8.

## 15. Out of scope
Leaderboards, accounts, skins, extra modes, level editor, music tracks, localization, analytics, app-store packaging, gamepad, multiplayer, tutorial beyond section 8.

## 16. Reverse spin (added 2026-12-20, owner request)
- While the spark is orbiting (not in flight, rescue, pause, title or game over) the player can reverse the spin: only the sign of `spark.dir` flips; the angle and position do not jump. The next fling tangent flips with it, so the aim line changes.
- Limit (owner decision): ONE reverse per planet. `sim.reverseCharge` starts at 1, is spent by a reverse and refilled by the next catch (any catch, including re-catching) and by finishing a second-wind rescue. A reverse with no charge is a silent no-op (no sound, no error).
- Inputs: R key (arrows are not used) and a round on-screen DOM button (56 px, bottom-right, aria-label "Reverse spin"). It is outside the canvas so its taps never fling or start/restart a run. Shown only during play; dimmed with `aria-disabled="true"` when spent or mid-flight.
- `sim.stats.reversals` counts uses; nothing new in the HUD. Title small print lists R.
- Audio: quiet 'flip' tick, rate-limited 0.12 s.
- Balance risk: reversing roughly doubles the aim options per planet and may make the game easier, especially against timed hazards. The charge limit is the mitigation. Not play-tested by a human.
- Fairness: existing fuzz tests already cover both spin directions (reachableAngles for dir 1 and -1), so no change was needed there.
