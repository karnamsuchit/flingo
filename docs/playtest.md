# Flingo playtest (bored-stranger read, code + tuning + screenshots)

Date: 2026-12-20. Method: read docs/gdd.md, src/{config,difficulty,scoring,physics,world,sim}.js, the title/hint code in render.js and ui.js, and docs/shots/{title,play,over}.png.

HONEST LIMITS
- No hand-play and no shell was available in this run, so the aimed-bot / naive-bot Monte Carlo was NOT executed. Every number below is an analytic estimate derived from the code constants, and each shows its formula so it can be checked. Draft bot scripts (unrun) are in the session scratchpad, not the repo: C:\Users\Suchit\AppData\Local\Temp\claude\s\454014126565\scratchpad\bot.mjs and main.mjs. Run them before trusting the "estimate" rows.
- No console or phone-size capture was possible. Phone behaviour is reasoned from render.js (view width stays 1000 logical px, height grows in portrait).

## Core finding: the catch window shrinks about 5x
A fling goes along the tangent, so a launch angle th hits the next ring if `|G*cos(th) - R| < Rt` and the tangent points forward (sin th < 0 for clockwise). Here G = centre gap, R = planet r + 22, Rt = next r + band. cos(th) therefore lies in ((R-Rt)/G, (R+Rt)/G). Orbit speed is 2.6 rad/s, so window seconds = width_rad / 2.6. One orbit is 2.42 s.

| L | G | r | band | window deg | window seconds | share of orbit |
|---|---|---|---|---|---|---|
| 0 | 220 | 70 | 55 | 89 | 0.60 | 25% |
| 2 | 260 | 66 | 50 | 58 | 0.39 | 16% |
| 4 | 310 | 60 | 45 | 41 | 0.28 | 11% |
| 6 | 360 | 54 | 40 | 31 | 0.21 | 9% |
| 9 | 420 | 48 | 36 | 23 | 0.16 | 6.5% |
| 12 | 480 | 42 | 32 | 18 | 0.12 | 5% |

The world generator only guarantees `MIN_PATHS = 3` of 72 samples (5 degrees each), which is a floor of roughly 10 degrees, about 0.07 s. That is below human timing jitter. Rocks can push a gap to that floor.

Estimate of per-tap success for a player who aims at the window centre with timing error sigma = 50 ms (my assumption, no source): P = erf(half_window / (sigma*sqrt 2)). Gives about 99% at L0-4, 96% at L6, 88% at L9, 77% at L12. Chained over the planets in each band (about 4 to 5 planets per band, 22 planets to L12), reaching L12 alive from hazards alone is roughly 45%. Hazards then cut it further. So the wall is the geometry, not the hazards.

## Early game: not unwinnable
- Planets 0-2 are deterministic (teach, heading 0, gap 220, no hazards, no crumble), so all seeds share the same first 440 px. Unwinnable early layouts: 0% by construction (window is 89 degrees, 0.60 s).
- Fallback gap (30 failed attempts) is a plain straight gap with no reachability check but it is wide open, so it is safe.
- A naive tapper at a random phase succeeds 25% per planet at L0: P(first catch) about 25%, P(three catches) about 1.6%. Median naive score is the distance-only 6 to 18 (matches BEST 18 and 58 in the shots). A tapper who waits about 0.5 s and then taps does fine.

## Findings, ranked by impact

### 1. Window collapse at L6-12 makes the ramp a cliff for ordinary players (HIGH)
Seen as: windows go 0.60 s to 0.12 s; the player never gets a "slow down and aim" cue; death is a clean miss with no explanation.
Fix (config only, difficulty.js ROWS): keep window at or above 0.18 s at every level.
- L6: gap 360->340, r 54, band 40->46 (window 0.236 s)
- L9: gap 420->370, r 48, band 36->44 (0.197 s)
- L12: gap 480->400, r 42->44, band 32->46 (0.178 s)
- Raise `MIN_PATHS` from 3 to 6 (about 25 degrees, 0.17 s floor) so rocks cannot shrink a gap below the floor.
Expected: per-tap success at L12 rises from about 77% to about 93% (same sigma).

### 2. Onboarding does not explain the timing, and the hint vanishes after planet 0 (HIGH)
- Title copy "TAP to fling. Land on the next planet." (ui.js:48) tells the button, not the skill. The spark is 8 px next to 140 px planets, and it is never shown flinging; the title demo only orbits.
- The call to action "TAP / SPACE to play" (ui.js:50) is the dimmest text on the title (grey in title.png), the instruction line is brighter.
- The dotted tangent hint is drawn only for `cur === 0` (render.js:341), so planets 1 and 2 (still teaching) get no hint, and the first death gets no feedback: over.png shows score 6 with the spark gone off the top and no reason.
Fixes:
- Copy: "Tap when the dotted line points at the next planet." Show it for cur < C.TEACH_PLANETS (3), and fade it after the first catch on planets 2+.
- Raise the CTA minimum alpha to 0.75 (it pulses lower now).
- Attract mode: on the title, auto-fling and catch once every 3 s so the loop is shown, not told.
- First 3 deaths of a profile (localStorage counter): one line under the score, "Missed. Aim the dotted line at the ring."

### 3. Target planet can be off-screen from L6 on (HIGH)
Heading is a random walk of +/-35 degrees per gap clamped to +/-60 degrees (world.js MAX_HEADING). The camera follows only the current planet (sim.js camTarget). In a 1024x600 view the half-height is about 293 px. dy = G*sin(heading): at 45 degrees and L12 gap 480 that is 339 px, and at 60 degrees with gap 552 it is 478 px. So at L9-12 a large share of gaps (heading beyond about 45 degrees; my guess is a quarter to a third of gaps, not measured) have the target centre off-screen, and the OFFSCREEN death margin is 120 px. Phone portrait has a taller view so this mostly hits desktop 16:9.
Fix: `MAX_HEADING` 60 -> 40 degrees, and bias the camera toward the next planet: camTarget.y = cur.y + 0.4*(next.y - cur.y). Then dy on screen at L12 stays under about 215 px.

### 4. First 0.4 s of play is a dead trap, then the window opens (MEDIUM)
START_ANGLE = -pi/2 - 1.2 (sim.js:10) puts the spark 60 degrees before the first window, so it opens 0.40 s after the start tap and lasts 0.60 s. A stranger who taps again straight after the title tap (double tap, bored tapping) flings into the void at score about 6. Fix: START_ANGLE = -pi/2 - 2.6 so the first window opens about 0.9 s in, and ignore presses for the first 0.5 s of the first run. (Cost: one constant.)

### 5. The combo has no skill expression (MEDIUM)
The chain only resets on death or after 4 s orbiting. The longest wait for a window is one orbit, 2.42 s, so the 4 s linger limit (config LINGER and scoring.js:15) basically never triggers. Chain is just "catches so far", so x8 arrives at catch 14 for everyone who is still alive and distance points (1 per 10 px, about 22 per gap) are under 3% of a catch.
Fix: LINGER 4 -> 2.5 s (about one orbit: skip a window, lose the chain). Optional: a PERFECT catch bonus of +50*mult when the entry point is inside 50% of the ring depth. This also gives a reason to retry for a better line.

### 6. Comets are almost toothless for prompt players, lethal for hesitant ones (LOW-MEDIUM)
Comet fireAt = catch time of the previous planet + 0.8-2.2 s and it crosses the pass point 1.0 s later, i.e. 1.8-3.2 s after the catch. A player who flings within about 1.5 s has crossed the gap before it arrives. A player who skips the first window and waits for the second (about 2.9 s) meets the comet often, with only a 0.8 s streak telegraph. It works as "do not hesitate", but nobody is told. Fix: fireAt delay 0.8-2.2 -> 0.4-1.2 s so it crosses 1.4-2.2 s after the catch, inside the first-window flight at L6+. Check with the bot after change.

### 7. Reasons to retry and dead time (LOW)
- Good: death to restart is 0.4 s freeze + 0.35 s guard (config), under the 3 s gate; first catch jumps score from single digits to 100, so a first NEW BEST arrives fast; seed is shown.
- Gap: after the first catches there is nothing to chase except a bare best score. The GDD rule that the first catch pops "x2" is wrong in code: chain 1 gives mult x1, x2 appears on the second catch (scoring.js multiplier). Either change `multiplier` to `1 + floor((chain+1)/2)` or fix the GDD text.
- Dead time per planet is about 0.5 s (arrival to window opening) plus 0.3-0.7 s flight, so a full 22-planet run is about 40-60 s, matching the GDD. Waiting is not a problem; skipped windows (2.4 s) are the only real dead time, and they now cost chain only after finding 5.
- Phone: 1000 px logical width is fixed, so on a portrait phone (about 390 px wide) everything renders at 0.39x: the 8 px spark is about 3 px. Needs a minimum spark/trail size on small screens (e.g. spark draw radius max(8, 6/scale)). Unverified by capture.

## Three fixes to do first, in order
1. Difficulty table plus `MIN_PATHS` 6 (finding 1): window floor 0.18 s at all levels.
2. Teach the timing (finding 2): new title copy, hint on planets 0-2, first-deaths line, brighter CTA.
3. Camera and heading (finding 3): MAX_HEADING 40 degrees and camera bias 0.4 toward the next planet.

## Stuck-point log for gd-hint-designer (predicted, not observed; confirm by watching a real player)
| Screen | ID | Predicted seconds stuck | Likely attempt |
|---|---|---|---|
| Title | onboarding | 3-8 | taps once, waits, does not know when to tap again |
| Planet 0 | gap 0->1 | 1-3 (or die) | taps immediately, spark leaves upward, void death at score about 6 |
| Planet 2+ | gap 1->2, 2->3 | 1-4 | no dotted line, repeats the tap-too-early mistake |
| L9+ | any gap | die | tap within the 0.16 s window misses, or target off-screen |

A puzzle passes only if observed players solve it unaided; none of the above is observed yet.
