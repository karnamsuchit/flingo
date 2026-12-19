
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
