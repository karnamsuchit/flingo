# Flingo audio

Source: all sound is synthesised at runtime in `src/audio.js` (WebAudio oscillators, filtered noise, one generated 0.5 s noise buffer). No sample or music files ship. Licence of the code: MIT (repo LICENSE). Generated audio: yes, procedural (no AI-generated or third-party audio).

## Files
| File | Source | Licence |
|---|---|---|
| src/audio.js | written for this repo (agent-generated code, reviewed by owner) | MIT |
| test/audio.test.js | written for this repo | MIT |
| src/main.js (one line: `audio.setScene(...)`) | repo code | MIT |

## Events (game.js calls `audio.play(name, info)`)
| Event | Sound |
|---|---|
| fling | filtered noise whoosh + short sine sweep |
| catch | triangle blip, pitch climbs with chain (pentatonic step 2 + chain, capped at 10) plus octave partial |
| graze | short triangle tick |
| star | sine chime; successive stars climb the C major pentatonic from C5 (resets after 3 s without a star, holds at the top) |
| crack | warning before a break: five short bandpassed noise snaps (2-3.5 kHz) at irregular offsets plus a low 150-95 Hz sine creak; ~0.66 s; rate-limited to one per 0.8 s |
| flip | reverse-spin tick: two quiet triangle blips (900-700 Hz then 1200-1000 Hz, 0.045 s apart, peaks 0.06/0.05); rate-limited to one per 0.12 s; silent when no charge is left (sim emits no event) |
| crumble | low lowpass rumble + falling sine (the break itself) |
| hit | low thud + noise crunch |
| gameover | three falling pentatonic notes; stops the music bed |
| combo | two-note triangle arpeggio, pitch from chain |

`play(name, info, level?)`: combo level comes from the explicit third argument, else a numeric second argument, else `info.chain`, else `info.mult`.

## Crack trigger
- `src/sim.js` (orbit branch) pushes `{type:'crack'}` once per planet when `crumbleState` reports `warning` (last 1.5 s before the break). `planet.cracked` guards the repeat.
- Only the orbited planet ages (`planet.age` advances only in orbit), so only that planet can enter a warning. Nothing else warns at once.
- game.js forwards it like any other cue (`NAMES` includes `crack`); no game.js change.
- The break cue (`crumble`) is unchanged and fires at the end of the warning.

## Music bed
Am - F - C - G, 88 BPM, 2.7 s per chord. Soft sine pads under a triangle arpeggio. Starts on the first `unlock()`, ducks while paused, stops on gameover, returns on the next run (`audio.setScene(state, paused)` each frame from main.js).

## Levels and safety
- Master gain 0.5, then a DynamicsCompressor (threshold -10 dB, ratio 12:1) so overlapping events do not clip.
- Music bus 0.6 when on; pads 0.03 and arp 0.05 peak per voice.
- At most ~32 live nodes; extra events are dropped.
- Loudness is set by ear and by the numbers above (not measured in LUFS). [FILL: measured loudness if needed]

## Browser rules
- The AudioContext is created only inside `unlock()`, which game.js calls on the first press (tap, click or key). Nothing is created on page load.
- If the context is suspended (iOS, tab hidden), `unlock()` and the `visibilitychange` handler call `resume()`.
- No AudioContext (node tests, old browsers): every call is a silent no-op.

## Mute
- `M` key or the mute button toggles. State persists in localStorage key `flingo.muted` ('1' muted, '0' on). Reads and writes are in try/catch.

## Verification
- `node --test` (112 tests in total; test/audio.test.js has 8): event coverage, pentatonic ladder, combo level, crack rate limit, AudioContext created only on first unlock, music on/duck/stop/return, bounded voices, mute persistence and storage errors.
- Crack trigger: test/sim.test.js (fires once, in the warning window, not before, never repeats) and test/game.test.js (one `crack` call, then `crumble`).
- Not run in a real browser yet: first-tap unlock on iOS Safari and tab-visibility resume. [FILL: manual browser check]
