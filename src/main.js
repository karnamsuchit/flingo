// Bootstrap: wires canvas, input, game and the render loop.
import { createGame } from './game.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { hitButton } from './ui.js';
import { audio } from './audio.js';

function safeStorage() { try { return window.localStorage; } catch { return null; } }

const canvas = document.getElementById('game');
const storage = safeStorage();
const renderer = createRenderer(canvas);
const view = renderer.resize();
const game = createGame({
  storage, view, audio,
  seedParam: new URLSearchParams(location.search).get('seed'),
});

try { audio.setMuted(storage && storage.getItem('flingo.muted') === '1'); } catch { /* ignore */ }
function toggleMute() {
  audio.setMuted(!audio.isMuted());
  game.muted = audio.isMuted(); // HUD icon updates this frame
  try { storage.setItem('flingo.muted', audio.isMuted() ? '1' : '0'); } catch { /* ignore */ }
}

function onResize() { game.setView(renderer.resize().w, renderer.view.h); }
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => { game.pause(); onResize(); });

createInput({
  canvas,
  onPress(pt) {
    const hit = pt ? hitButton(renderer.w, pt.x, pt.y, game.state) : null;
    if (hit === 'mute') toggleMute();
    else if (hit === 'pause') game.togglePause();
    else game.press();
  },
  onPause: () => game.togglePause(),
  onMute: toggleMute,
  onHide: () => game.pause(),
});

let last = performance.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden) last = performance.now(); });
function frame(ts) {
  const dt = (ts - last) / 1000; last = ts;
  game.advance(dt * renderer.timeScale(Math.min(dt, 0.05))); // hit-stop slow-mo
  game.muted = audio.isMuted();
  game.setReducedMotion(renderer.reduced);
  audio.setScene(game.state, game.paused);
  renderer.draw(game, ts / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener("keydown", (e) => { if (e.key === "v" || e.key === "V") renderer.toggleShake(); }); // screen-shake toggle
window.__flingo = { game, renderer }; // debugging / headless checks
