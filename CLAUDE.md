# Flingo

One-button browser game: orbit a planet, tap to fling, catch the next gravity ring. Spec: docs/gdd.md.

## Stack
Vanilla JS ES modules + canvas. No build step, no dependencies, no external assets. Node 22+ for tests and the dev server.

## Commands
- Test: `node --test` (runs test/*.test.js)
- Run: `npm start` -> http://localhost:8080 (zero-dep server in scripts/serve.js; `node scripts/serve.js 3000` for another port)
- `?seed=123` in the URL fixes the world seed.
- Keys: Space/click/tap = fling, P/Esc = pause, R = reverse spin (1 per planet), V = toggle screen shake, M = mute. Listed in the title small print.

## Layout
- Pure logic (no DOM, unit tested): src/rng.js, difficulty.js, scoring.js, physics.js, world.js, sim.js, game.js (state machine; storage/audio/rand injected), input.js (pure helpers exported)
- Shell (browser only): render.js, ui.js, main.js, audio.js (stub hook), input.js createInput
- Tuning constants: src/config.js. Difficulty table: src/difficulty.js (GDD section 6).

## Second wind
sim.shield (1 at start) rescues the first void exit (src/sim.js tryRescue, spark.mode 'rescue'); re-earned at chain 3. Events: secondwind, rescued, shieldrefill. Hazard hits still kill. See GDD section 5b.

## Conventions
- Rules never live in render/ui/main. Add rules to a pure module with a test first (red, then green).
- Fixed timestep C.DT = 1/120; frame dt clamped to 50 ms. Movement is always dt-based.
- Determinism: all randomness in world gen goes through the seeded RNG in strict order. Never use Math.random in src/sim.js, world.js or physics.js (render particles may).
- State resets in init()/createSim(); a new run builds a fresh sim.
- Audio: game.js calls audio.play(name, info) for fling, catch, graze, star, crumble, hit, gameover, combo, flip (spin reverse), rescue (second wind), refill (shield back). Replace the stub in src/audio.js.
- Only .js/.html/.css files ship; no network requests.
- Git: small commits, plain messages, no AI attribution lines.
