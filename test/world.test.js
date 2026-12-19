import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, reachable, asteroidPos, cometState } from '../src/world.js';
import { paramsFor, levelFor } from '../src/difficulty.js';
import { C } from '../src/config.js';

const snap = (w, n) => JSON.stringify([w.planets.slice(0, n), w.gaps.slice(0, n)]);

test('same seed gives identical first 50 planets (and gaps)', () => {
  const a = createWorld(1234), b = createWorld(1234);
  a.ensure(50); b.ensure(50);
  assert.equal(snap(a, 50), snap(b, 50));
});

test('generation does not depend on how it is requested', () => {
  const a = createWorld(77), b = createWorld(77);
  a.ensure(10); a.ensure(40); b.ensure(40);
  assert.equal(snap(a, 40), snap(b, 40));
});

test('different seeds give different worlds', () => {
  const a = createWorld(1), b = createWorld(2);
  a.ensure(10); b.ensure(10);
  assert.notEqual(snap(a, 10), snap(b, 10));
});

test('every gap is reachable for both orbit directions (1000 seeds)', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const w = createWorld(seed); w.ensure(30);
    for (let i = 1; i < 30; i++) {
      const from = w.planets[i - 1], to = w.planets[i], g = w.gaps[i];
      for (const dir of [1, -1])
        assert.ok(reachable(from, to, dir, g.rocks) > 0, `seed ${seed} gap ${i} dir ${dir}`);
    }
  }
});

test('teaching planets: gap 245, no hazards, no crumble; later planets crumble', () => {
  const w = createWorld(5); w.ensure(8);
  for (let i = 1; i < C.TEACH_PLANETS; i++) {
    const d = Math.hypot(w.planets[i].x - w.planets[i - 1].x, w.planets[i].y - w.planets[i - 1].y);
    assert.ok(Math.abs(d - 245) < 1e-6, `gap ${i} = ${d}`);
    assert.equal(w.planets[i].r, 70);
    assert.deepEqual([w.gaps[i].asteroid, w.gaps[i].comet, w.gaps[i].rocks.length], [null, null, 0]);
  }
  for (let i = 0; i < C.TEACH_PLANETS; i++) assert.equal(w.planets[i].crumble, null);
  assert.ok(w.planets[3].crumble > 0);
});

test('spark orbit never starts inside a neighbouring ring', () => {
  for (let seed = 0; seed < 50; seed++) {
    const w = createWorld(seed); w.ensure(40);
    for (let i = 1; i < 40; i++) {
      const a = w.planets[i - 1], b = w.planets[i];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(d >= a.r + C.ORBIT_OFFSET + b.r + b.band, `seed ${seed} gap ${i}`);
      assert.ok(d >= b.r + C.ORBIT_OFFSET + a.r + a.band, `seed ${seed} gap ${i} back`);
    }
  }
});

test('headings stay within 35 deg of the previous and the world moves forward', () => {
  const w = createWorld(9); w.ensure(60);
  for (let i = 4; i < 60; i++) {
    assert.ok(Math.abs(w.planets[i].heading - w.planets[i - 1].heading) <= 35 * Math.PI / 180 + 1e-9);
    assert.ok(w.planets[i].x > w.planets[i - 1].x);
  }
});

test('rocks appear only from level 2, and the first one arrives within 3 gaps (fairness may reject a rock)', () => {
  for (let seed = 0; seed < 100; seed++) {
    const w = createWorld(seed); w.ensure(40);
    let seen = false, since = 0;
    for (let i = 1; i < 40; i++) {
      const L = levelFor(w.planets[i - 1].x - w.startX);
      if (L < 2) assert.equal(w.gaps[i].rocks.length, 0, `seed ${seed} gap ${i}`);
      else if (!seen) { since++; if (w.gaps[i].rocks.length) seen = true; else assert.ok(since <= 3, `first rock late seed ${seed}`); }
    }
    assert.ok(seen, `no rock seed ${seed}`);
  }
});

test('crumble time follows the difficulty table for non-teach planets', () => {
  const w = createWorld(3); w.ensure(30);
  for (let i = 3; i < 30; i++) {
    const L = levelFor(w.planets[i - 1].x - w.startX);
    assert.equal(w.planets[i].crumble, paramsFor(L).crumble);
  }
});

test('asteroid motion is bounded and deterministic; comet phases', () => {
  const a = { bx: 0, by: 0, ax: 0, ay: 1, amp: 80, omega: 1, phase: 0, r: 15 };
  assert.deepEqual(asteroidPos(a, 3), asteroidPos(a, 3));
  for (let t = 0; t < 30; t += 0.7) assert.ok(Math.abs(asteroidPos(a, t).y) <= 80 + 1e-9);
  const c = { px: 0, py: 0, dx: 1, dy: 0, delay: 1, fireAt: null };
  assert.equal(cometState(c, 5).phase, 'idle');
  c.fireAt = 10;
  assert.equal(cometState(c, 9).phase, 'idle');
  assert.equal(cometState(c, 9.5).phase, 'warn');
  const f = cometState(c, 11);
  assert.equal(f.phase, 'fly'); assert.ok(Math.abs(f.head.x) < 1e-9);
  assert.equal(cometState(c, 12.5).phase, 'done');
});

test('discardBefore frees old planets without breaking later ones', () => {
  const w = createWorld(4); w.ensure(20); w.discardBefore(10);
  assert.equal(w.planets[5], undefined); assert.ok(w.planets[12]); w.ensure(25);
  assert.ok(w.planets[25]);
});

test('rocks and asteroids never intersect either planet orbit (fairness)', () => {
  for (let seed = 0; seed < 300; seed++) {
    const w = createWorld(seed); w.ensure(60);
    for (let i = 1; i < 60; i++) {
      const a = w.planets[i - 1], b = w.planets[i], g = w.gaps[i];
      const clearOf = (x, y, rad) => [a, b].every((p) => Math.hypot(x - p.x, y - p.y) >= p.r + C.ORBIT_OFFSET + rad + C.SPARK_R);
      for (const r of g.rocks) assert.ok(clearOf(r.x, r.y, r.r), `rock seed ${seed} gap ${i}`);
      if (g.asteroid) for (let t = 0; t < 40; t += 0.25)
        { const q = asteroidPos(g.asteroid, t); assert.ok(clearOf(q.x, q.y, g.asteroid.r), `asteroid seed ${seed} gap ${i} t ${t}`); }
    }
  }
});

test('headings stay within 40 degrees', () => {
  for (let seed = 0; seed < 30; seed++) {
    const w = createWorld(seed); w.ensure(40);
    for (const pl of w.planets) assert.ok(Math.abs(pl.heading) <= 40 * Math.PI / 180 + 1e-9);
  }
});

test('discardBefore frees old entries: live length stays bounded, absolute indexes still work', () => {
  const w = createWorld(4);
  for (let i = 0; i < 200; i++) { w.ensure(i + 6); w.discardBefore(i - 3); }
  assert.ok(w.planets.length <= 12, `live ${w.planets.length}`);
  assert.ok(w.gaps.length <= 12);
  assert.equal(w.count, 206);
  assert.equal(w.planets[100], undefined);
  assert.equal(w.planets[199].id, 199);
  assert.equal(w.gaps[205].stars !== undefined, true);
});
