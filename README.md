# Flingo

A one-button browser game: orbit a planet, tap to fling, catch the next gravity ring. Vanilla JS and canvas, zero dependencies, no build step, no asset files.

Hook: "TAP to fling. Land on the next planet." Chain catches for a bigger multiplier (up to x8), and do not linger, because planets crumble.

Live play: [FILL: live-play link, not deployed yet]

![Title screen](docs/shots/title.png)
![Gameplay](docs/shots/play.png)
![Game over](docs/shots/over.png)
![Second wind: shield rescue](docs/shots/second-wind.png)

## How to play

| Input | Action |
|---|---|
| Space / mouse click / touch tap | Fling (while orbiting). Also starts and restarts a run. |
| P or Esc | Pause. Any input resumes from the "tap to resume" overlay. |
| R or the round Reverse button (bottom-right) | Reverse the orbit spin (clockwise <-> counter-clockwise) while orbiting. One reverse per planet; it refills when you catch the next planet. The fling direction flips with it. |
| M | Mute / unmute (saved in localStorage) |
| V | Toggle screen shake (saved in localStorage) |

- The spark leaves along the tangent in a straight line. No steering. Time the tap so the line points at the next planet's ring.
- Pause behaviour: the game auto-pauses when the tab is hidden, the window loses focus, the orientation changes, or the view is resized.
- You start with one "second wind" shield that rescues the first exit into the void. It is re-earned at a chain of 5. Rocks, asteroids and comets still kill.
- `?seed=123` in the URL fixes the world seed. The seed is shown on the game-over screen.

## Run locally

Needs Node 22+ (per CLAUDE.md). No `npm install` is needed because there are no dependencies.

```
node scripts/serve.js        # or: npm start  -> http://localhost:8080
node scripts/serve.js 3000   # another port
npm test                     # node --test
```

Checked on 2026-12-20: the server started and answered HTTP 200, and `node --test` printed `tests 104, pass 104, fail 0`.

## What's inside

- Pure, unit-tested logic (no DOM): `rng`, `difficulty`, `scoring`, `physics`, `world`, `sim`, `game` (state machine with storage, audio and randomness injected), and the pure helpers in `input` and `fx`.
- Browser-only shell: `render`, `ui`, `main`, `audio`, and `createInput` in `input`.
- Rules never live in the shell. A rule goes into a pure module with a failing test first.
- Seeded and deterministic: a Mulberry32 RNG drives world generation in strict order, with a fixed 1/120 s timestep. Same seed plus same inputs gives the same run. A property test checks that every generated gap is reachable across 1000 seeds.
- Zero dependencies, no build, no image or sound files. Art is procedural canvas drawing. Audio (effects and a looping music bed) is synthesised at runtime with WebAudio. Only `.js`, `.html` and `.css` are served, and the game makes no network requests (checked in the QA report).
- CI: `.github/workflows/ci.yml`. Licence: MIT.

## How it was built

An agent team, with the owner reviewing every change and the specs, tests and review gates acting as the guardrails:

1. Designer agent wrote the one-page GDD (`docs/gdd.md`) with numeric tuning and testable acceptance criteria.
2. Gameplay programmer agent built the game test-first (red, then green) from the GDD.
3. Audio and feel agents then worked in parallel on `src/audio.js` and the render and fx layer.
4. QA and playtest agents ran next (`docs/qa-report.md`, `docs/playtest.md`).
5. A fix pass addressed their findings, followed by the "second wind" mechanic.

Each task appended an entry to `docs/agent-log.md` covering files, decisions and what the agent got wrong or was unsure about. The code was written by AI agents. The owner directed the work and reviewed it.

## Evidence

- Unit tests: 104 tests, 104 pass, 0 fail (`node --test`, run 2026-12-20 for this README).
- QA verdict (`docs/qa-report.md`, run at 91 tests): **NOT YET**. One gate rule failed (resize did not pause on desktop) and 60 fps on a real phone was not measured. Console and page errors were 0 across all runs. The 120 s bot runs showed no NaN, bounded particles and a flat heap on Chrome. Acceptance criteria 1 to 9 passed, 10 and 11 were partial, and 12 (manual playthrough) was not run. The resize bug was fixed afterwards (`game.setView` pauses on size change, tested). A second regression pass (`docs/qa-report.md`, Regression 2, 104 tests) was also NOT YET, because of an M-key bug and an unconfirmed second-wind flow; both were then fixed or explained A third regression pass (Regression 3, 109 tests, Chrome and WebKit, desktop and phone-size) gave **SHIP**: 44/44 scenario checks passed with 0 console errors and no High or Medium bug open.
- Bot simulation (`docs/agent-log.md`, 300 runs each, bot scripts not in the repo):
  - Naive bot tapping 0.3 to 1 s after arrival: median planets reached 2 before the shield, 3 with it. Share dying before planet 3: 0.63, then 0.58 after tuning, then 0.42 with the shield. Median survival 3.5 s, then 5.8 s.
  - Aimed bot with no timing error: unchanged by the shield. With 0.25 error: score 8453 to 8658.
- Load size: about 73.6 KB uncompressed, 15 JS files, per the QA report.

## What the AI got wrong

From `docs/agent-log.md`, `docs/qa-report.md` and `docs/playtest.md`:

- **Onboarding missed for naive players.** The playtest agent flagged that the title taught the button but not the timing, and that the hint vanished after planet 0. The fix pass added new copy, hints on planets 0 to 2 and a deaths counter. The naive bot still did not reach the target (median 4 or more planets). Wider bands, bigger gaps and orbit-speed changes did not help. The cause is geometry, because the catch window is only about 0.6 to 0.7 s of a 2.4 s orbit. The shield helped (see above) but still missed the target.
- **Resize did not pause the game.** The spec marked it as a hard gate, but the original build only handled orientation change. QA caught it on desktop Chrome and WebKit.
- **Plausible but unrun numbers.** The first playtest agent had no shell, so its figures were analytic estimates and said so. The bot results came later.
- **Teaching planets used hardcoded values** (gap 220, band 55) that disagreed with the difficulty table. The fix changed them to 245 and 80.
- **Documented but unbound key.** The M key was in the docs but not wired up. A later pass bound it.
- **A spec and code mismatch.** The GDD said the first catch pops "x2", but the code gives x2 on the second catch. The agent log records the choice (catch 2 is the first x2).
- **Agents hitting turn limits.** The gameplay programmer, feel engineer, QA engineer (twice) and the fix agent each stopped at the 25-turn cap without a report and had to be resumed. Also: the M mute key stopped working after an agent bound it in `input.js` while `audio.js` already had its own listener, so each press toggled twice (fixed in b052d3e).
- **Smaller misses:** a scoring test with a timer arithmetic error, a star placement that gave a 54 px path, existing tests that broke when the shield was added, and a small frame-time regression under 6x CPU throttle after the feel pass (p99 7.1 ms unthrottled both before and after).

## Known limits

- 60 fps has not been measured on a real phone. Headless Chrome ran at about 145 fps, and headless WebKit on Windows ran at 25 to 28 fps (software rendering, not a verified defect).
- Firefox and Safari were not tested. The "WebKit" runs used the Playwright build on Windows, which is not Safari.
- Audio has been tested only with a fake AudioContext. A human has not heard it, and iOS unlock and tab-visibility resume are unchecked. Loudness was set by ear.
- No human playtest. The manual playthrough (AC12) was not run, and the late-game camera lean and difficulty are only bot and unit checked. The stuck-point predictions in `docs/playtest.md` are predicted, not observed.
- Tab hiding was simulated, not tested with a real tab switch.
- Not planned, per GDD section 15: leaderboards, accounts, skins, extra modes, music tracks, gamepad and multiplayer.
