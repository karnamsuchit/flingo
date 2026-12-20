import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, loadBest } from '../src/game.js';
import { reachableAngles, bestAim } from '../src/world.js';
import { orbitPos } from '../src/physics.js';
import { C } from '../src/config.js';

const memStore = (init = {}) => { const m = { ...init }; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };
const spyAudio = () => { const calls = []; return { calls, play: (n, o) => calls.push(n), NAMES: ['fling', 'catch', 'graze', 'star', 'crack', 'crumble', 'hit', 'gameover', 'combo', 'rescue', 'refill', 'flip'] }; };
const mk = (opts = {}) => createGame({ storage: memStore(), view: { w: 1000, h: 600 }, audio: spyAudio(), rand: () => 0.25, ...opts });
const frames = (g, n, dt = 1 / 60) => { for (let i = 0; i < n; i++) g.advance(dt); };
function killNow(g) {
  g.sim.shield = 0; const s = g.sim.spark;
  Object.assign(s, { mode: 'fling', x: 5000, y: 5000, vx: 0, vy: 0 });
  frames(g, 2);
}

test('a planet entering its crumble warning plays one crack, then the break', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press();
  const p = g.sim.world.planets[g.sim.spark.planetId];
  p.crumble = 3.0;
  frames(g, 100);                       // ~1.67 s: inside the 1.5 s warning
  assert.equal(audio.calls.filter((n) => n === 'crack').length, 1);
  frames(g, 120);                       // past the break
  assert.equal(audio.calls.filter((n) => n === 'crack').length, 1, 'no retrigger');
  assert.ok(audio.calls.includes('crumble'));
});

test('starts on the title with a live demo spark', () => {
  const g = mk();
  assert.equal(g.state, 'title');
  const a0 = g.sim.spark.angle;
  frames(g, 10);
  assert.notEqual(g.sim.spark.angle, a0);
});

test('one press on title starts a fresh run; it does not fling', () => {
  const g = mk();
  frames(g, 30);
  g.press();
  assert.equal(g.state, 'play');
  assert.equal(g.sim.time, 0);
  frames(g, 3);
  assert.equal(g.sim.spark.mode, 'orbit');
});

test('press while playing flings once, even if pressed twice before the next step', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press();
  g.press(); g.press();
  frames(g, 2);
  assert.equal(g.sim.spark.mode, 'fling');
  assert.equal(audio.calls.filter((c) => c === 'fling').length, 1);
});

test('dt is clamped to 50 ms (about 6 fixed steps)', () => {
  const g = mk();
  g.press(); // play
  const t0 = g.sim.time;
  g.advance(5);
  assert.ok(g.sim.time - t0 <= 0.0501 + 1e-9);
});

test('death -> game over; input ignored for 0.35 s then one press restarts', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press();
  killNow(g);
  assert.equal(g.state, 'over');
  g.press();
  assert.equal(g.state, 'over');
  frames(g, 18, 1 / 60); // 0.3 s
  g.press();
  assert.equal(g.state, 'over');
  frames(g, 4, 1 / 60); // now past 0.35 s
  g.press();
  assert.equal(g.state, 'play');
  assert.equal(g.sim.time, 0);
  assert.ok(audio.calls.includes('hit'));
});

test('gameover sound fires once after the 0.4 s freeze', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press(); killNow(g);
  assert.equal(audio.calls.includes('gameover'), false);
  frames(g, 30);
  assert.equal(audio.calls.filter((c) => c === 'gameover').length, 1);
});

test('best score persists across games and flags NEW BEST', () => {
  const storage = memStore();
  const g = mk({ storage });
  g.press();
  g.sim.bonus = 500; killNow(g);
  assert.equal(g.newBest, true);
  assert.equal(g.best, g.score);
  assert.equal(storage.m['flingo.best'], String(g.score));
  const g2 = mk({ storage });
  assert.equal(g2.best, g.score);
});

test('corrupt or throwing storage never crashes', () => {
  for (const v of ['abc', '-5', 'NaN', '', '1e999']) assert.equal(loadBest({ getItem: () => v }), 0);
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const g = mk({ storage: bad });
  assert.equal(g.best, 0);
  g.press(); g.sim.bonus = 50; killNow(g);
  assert.equal(g.best > 0, true);
  assert.equal(loadBest(null), 0);
  assert.equal(mk({ storage: null }).best, 0);
});

test('seed param overrides every run; invalid seed falls back to random', () => {
  const g = mk({ seedParam: '4242' });
  g.press(); assert.equal(g.sim.seed, 4242);
  killNow(g); frames(g, 30); g.press(); assert.equal(g.sim.seed, 4242);
  const h = mk({ seedParam: 'oops', rand: () => 0.5 });
  h.press(); assert.equal(h.sim.seed, 2147483648);
});

test('pause freezes the sim, any press resumes without fling or time jump', () => {
  const g = mk();
  g.press(); frames(g, 6);
  const t = g.sim.time;
  g.pause();
  assert.equal(g.paused, true);
  frames(g, 30);
  assert.equal(g.sim.time, t);
  g.press();
  assert.equal(g.paused, false);
  g.advance(10); // huge frame right after resume: clamped
  assert.ok(g.sim.time - t <= 0.0501 + 1e-9);
  assert.equal(g.sim.spark.mode, 'orbit');
});

test('togglePause only works while playing; pause() on title is a no-op', () => {
  const g = mk();
  g.pause(); assert.equal(g.paused, false);
  g.togglePause(); assert.equal(g.paused, false);
  g.press(); g.togglePause(); assert.equal(g.paused, true);
  g.togglePause(); assert.equal(g.paused, false);
});

test('init() resets everything for a clean restart', () => {
  const g = mk();
  g.press(); frames(g, 10); g.sim.bonus = 99;
  g.init();
  assert.equal(g.state, 'title'); assert.equal(g.paused, false); assert.equal(g.newBest, false);
});

test('events reach the audio hook: catch, star, combo path via real play', () => {
  const audio = spyAudio();
  const g = mk({ audio, seedParam: '1' });
  g.press();
  const sim = g.sim, from = sim.world.planets[0], to = sim.world.planets[1];
  const th = bestAim(reachableAngles(from, to, 1, [])).th;
  const q = orbitPos(from.x, from.y, th, sim.spark.orbitR);
  Object.assign(sim.spark, { angle: th, x: q.x, y: q.y });
  g.press();
  frames(g, 60);
  assert.ok(audio.calls.includes('fling'));
  assert.ok(audio.calls.includes('catch'));
});

test('shield refill plays the refill cue', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press();
  g.fx.length = 0;
  // inject through the same emit path: a refill event from the sim
  g.sim.shield = 0; g.sim.combo.chain = 2;
  const p = g.sim.world.planets[1]; p.caught = false; g.sim.world.ensure(8);
  Object.assign(g.sim.spark, { mode: 'fling', x: p.x, y: p.y, vx: 0, vy: 0, lock: 0 }); g.sim.camera.x = p.x; g.sim.camera.y = p.y;
  frames(g, 2);
  assert.ok(g.fx.some((e) => e.type === 'shieldrefill'));
  assert.ok(audio.calls.includes('refill'));
});

test('resizing the view during play pauses; same size does not; title unaffected', () => {
  const g = mk();
  g.setView(900, 520);
  assert.equal(g.paused, false);
  g.press();
  g.setView(900, 520);
  assert.equal(g.paused, false);
  g.setView(800, 500);
  assert.equal(g.paused, true);
  assert.equal(g.view.w, 800);
});

test('first three deaths are counted in storage and flagged for a friendly message', () => {
  const storage = memStore();
  const g = mk({ storage });
  for (let i = 1; i <= 4; i++) {
    g.press(); killNow(g);
    assert.equal(g.state, 'over');
    assert.equal(g.deaths, i);
    assert.equal(g.friendlyOver, i <= 3);
    assert.equal(storage.m['flingo.deaths'], String(i));
    frames(g, 60);
  }
  const g2 = mk({ storage });
  assert.equal(g2.deaths, 4);
});

test('death count survives storage failure', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  const g = mk({ storage: bad });
  g.press(); killNow(g);
  assert.equal(g.deaths, 1);
  assert.equal(g.friendlyOver, true);
});

test('second wind plays its own rescue cue (not catch) and does not end the run', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.press();
  Object.assign(g.sim.spark, { mode: 'fling', x: 5000, y: 5000, vx: 0, vy: 0 });
  frames(g, 2);
  assert.equal(g.state, 'play');
  assert.ok(g.fx.some((e) => e.type === 'secondwind'));
  assert.ok(audio.calls.includes('rescue'));
  assert.ok(!audio.calls.includes('catch'));
});

test('game.reverse: one per planet, only during play, plays flip once, never flings or restarts', () => {
  const audio = spyAudio();
  const g = mk({ audio });
  g.reverse();                                    // title
  assert.equal(g.state, 'title');
  assert.equal(g.sim.spark.dir, 1);
  g.press();
  g.reverse();
  assert.equal(g.sim.spark.dir, -1);
  g.reverse();                                    // spent: nothing, no tick
  assert.equal(g.sim.spark.dir, -1);
  assert.equal(audio.calls.filter((n) => n === 'flip').length, 1);
  assert.equal(g._press, false, 'reversing is not a fling');
  g.sim.reverseCharge = 1; g.pause(); g.reverse();
  assert.equal(g.sim.spark.dir, -1, 'paused: ignored');
  assert.equal(g.sim.reverseCharge, 1);
  g.resume();
  killNow(g);
  assert.equal(g.state, 'over');
  g.reverse();
  assert.equal(g.sim.spark.dir, -1, 'game over: ignored');
  assert.equal(g.state, 'over', 'reverse never restarts');
});
