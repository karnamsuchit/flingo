import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, stepSim, scoreOf } from '../src/sim.js';
import { reachableAngles, bestAim } from '../src/world.js';
import { orbitPos, tangentVel } from '../src/physics.js';
import { C } from '../src/config.js';

const VIEW = { w: 1000, h: 600 };
const DT = C.DT;
const types = (ev) => ev.map((e) => e.type);
function run(sim, seconds, press = () => false) {
  const all = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n && !sim.dead; i++) all.push(...stepSim(sim, DT, press(i, sim)));
  return all;
}
function setAngle(sim, th) {
  const s = sim.spark, p = sim.world.planets[s.planetId];
  s.angle = th; const q = orbitPos(p.x, p.y, th, s.orbitR); s.x = q.x; s.y = q.y;
}
function aimAt(sim, nextId) {
  const w = sim.world, from = w.planets[sim.spark.planetId], to = w.planets[nextId];
  const list = reachableAngles(from, to, sim.spark.dir, []);
  setAngle(sim, bestAim(list).th);
}

test('init: spark orbits planet 0 at r+22, clean state', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  assert.equal(sim.spark.mode, 'orbit');
  assert.equal(sim.spark.planetId, 0);
  assert.ok(Math.abs(Math.hypot(sim.spark.x, sim.spark.y) - 92) < 1e-9);
  assert.equal(sim.dead, false);
  assert.equal(scoreOf(sim), 0);
});

test('orbit angular speed is 2.6 rad/s regardless of step size', () => {
  const a = createSim({ seed: 1, view: VIEW }), b = createSim({ seed: 1, view: VIEW });
  const a0 = a.spark.angle;
  run(a, 1);
  for (let i = 0; i < 60; i++) stepSim(b, 1 / 60, false);
  assert.ok(Math.abs(a.spark.angle - a0 - 2.6) < 0.02);
  assert.ok(Math.abs(b.spark.angle - a0 - 2.6) < 0.05);
});

test('fling leaves along the tangent at fling speed, emits one fling event', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  aimAt(sim, 1);
  const a0 = sim.spark.angle;
  const ev = stepSim(sim, DT, true);
  assert.equal(sim.spark.mode, 'fling');
  assert.ok(Math.abs(Math.hypot(sim.spark.vx, sim.spark.vy) - 520) < 1e-6);
  assert.equal(types(ev).filter((t) => t === 'fling').length, 1);
  const v = tangentVel(a0, 1, 520); // velocity is the tangent at the launch angle
  assert.ok(Math.abs(sim.spark.vx - v.vx) < 1e-6 && Math.abs(sim.spark.vy - v.vy) < 1e-6);
});

test('fling is ignored while already flinging', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  aimAt(sim, 1);
  stepSim(sim, DT, true);
  const ev = stepSim(sim, DT, true);
  assert.equal(types(ev).includes('fling'), false);
});

test('aimed fling catches planet 1: chain, points, orbit locks at r+22', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  aimAt(sim, 1);
  const ev = [...stepSim(sim, DT, true), ...run(sim, 3)];
  assert.ok(types(ev).includes('catch'));
  assert.equal(sim.spark.mode, 'orbit');
  assert.equal(sim.spark.planetId, 1);
  assert.equal(sim.combo.chain, 1);
  const stars = ev.filter((e) => e.type === 'star').length;
  assert.equal(sim.bonus, 100 + 10 * stars);
  run(sim, 0.5);
  const p = sim.world.planets[1];
  assert.ok(Math.abs(Math.hypot(sim.spark.x - p.x, sim.spark.y - p.y) - (p.r + 22)) < 0.5);
});

test('lockout: cannot re-catch the source planet within 0.3 s, can after', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.planets[1].ring = false; // keep planet 1 out of the way
  aimAt(sim, 1);
  stepSim(sim, DT, true);
  run(sim, 0.29);
  assert.equal(sim.spark.mode, 'fling');
  assert.ok(sim.spark.lock > 0);
  // fling backwards into the source ring after lock expires: force position inside ring
  sim.spark.lock = 0; sim.spark.x = 100; sim.spark.y = 0; sim.spark.vx = 0; sim.spark.vy = 1;
  const ev = stepSim(sim, DT, false);
  assert.ok(types(ev).includes('catch'));
});

test('re-catching an already caught planet does not score again', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.planets[0].caught = true;
  const before = sim.bonus;
  aimAt(sim, 1); stepSim(sim, DT, true);
  sim.spark.lock = 0; sim.spark.x = 100; sim.spark.y = 0; sim.spark.vx = 0; sim.spark.vy = 1;
  const ev = stepSim(sim, DT, false);
  assert.equal(ev.find((e) => e.type === 'catch').points, 0);
  assert.equal(sim.combo.chain, 0); assert.ok(sim.bonus - before < 100);
});

test('flinging away from everything ends the run in the void', () => {
  const sim = createSim({ seed: 1, view: VIEW }); sim.shield = 0;
  setAngle(sim, Math.PI / 2); // at the bottom moving left: heads away from planet 1
  stepSim(sim, DT, true);
  const ev = run(sim, 4);
  assert.equal(sim.dead, true);
  assert.ok(types(ev).includes('hit'));
  assert.equal(sim.deathReason, 'void');
});

test('same seed + same inputs = identical run', () => {
  const play = () => {
    const sim = createSim({ seed: 99, view: VIEW });
    const ev = run(sim, 6, (i) => i % 200 === 150);
    return JSON.stringify([sim.spark, sim.combo, sim.bonus, sim.dead, ev.length]);
  };
  assert.equal(play(), play());
});

test('crumble ejects at crumble time, keeps chain, planet is gone', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.planets[0].crumble = 1.0; sim.combo.chain = 3;
  const ev = run(sim, 1.1);
  assert.ok(types(ev).includes('crumble'));
  assert.equal(sim.world.planets[0].gone, true);
  assert.equal(sim.spark.mode, 'fling');
  assert.equal(sim.combo.chain, 3);
});

test('crack fires once when the orbited planet enters its crumble warning, before the break', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.planets[0].crumble = 3.0;   // warning window starts at age 1.5
  const early = run(sim, 1.0);
  assert.equal(types(early).includes('crack'), false, 'no crack before the warning window');
  const mid = run(sim, 1.0);            // age ~2.0, inside the warning
  assert.equal(types(mid).filter((t) => t === 'crack').length, 1);
  const rest = run(sim, 1.5);           // past the break at 3.0
  assert.equal(types(rest).filter((t) => t === 'crack').length, 0, 'the crack never repeats');
  assert.ok(types(rest).includes('crumble'));
});

test('crumble and player fling in the same frame produce one fling', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.planets[0].crumble = 1.0;
  sim.world.planets[0].age = 1.0 - DT * 0.5;
  const ev = stepSim(sim, DT, true);
  assert.equal(types(ev).filter((t) => t === 'fling').length, 1);
  assert.equal(sim.world.planets[0].gone, true);
  assert.equal(sim.spark.mode, 'fling');
});

test('lingering over 4 s resets the chain and reports it', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.combo.chain = 5;
  const ev = run(sim, 4.1);
  assert.equal(sim.combo.chain, 0);
  assert.ok(types(ev).includes('chainlost'));
});

test('graze awards once; touching a rock kills; star is unmultiplied', () => {
  const mk = () => {
    const sim = createSim({ seed: 1, view: VIEW });
    aimAt(sim, 1);
    sim.combo.chain = 4; // x3
    sim.world.gaps[1].stars = [];
    return sim;
  };
  // graze: rock whose surface is ~10 px from the straight flight line
  let sim = mk();
  const sx = sim.spark.x, sy = sim.spark.y;
  stepSim(sim, DT, true);
  const vx = sim.spark.vx / 520, vy = sim.spark.vy / 520;
  sim.world.gaps[1].stars = [];
  sim.world.gaps[1].rocks = [{ id: 'r', x: sx + vx * 30 - vy * (20 + C.SPARK_R + 10), y: sy + vy * 30 + vx * (20 + C.SPARK_R + 10), r: 20, ring: false, grazed: false }];
  let ev = run(sim, 0.12);
  assert.equal(types(ev).filter((t) => t === 'graze').length, 1);
  assert.equal(sim.bonus, 50 * 3);
  assert.equal(sim.dead, false);
  // hit: rock on the line
  sim = mk();
  stepSim(sim, DT, true);
  sim.world.gaps[1].stars = [];
  sim.world.gaps[1].rocks = [{ id: 'r', x: sim.spark.x + sim.spark.vx / 520 * 40, y: sim.spark.y + sim.spark.vy / 520 * 40, r: 20, ring: false, grazed: false }];
  run(sim, 0.4);
  assert.equal(sim.dead, true); assert.equal(sim.deathReason, 'rock');
  // star: +10 regardless of multiplier
  sim = mk();
  stepSim(sim, DT, true);
  sim.world.gaps[1].stars = [{ x: sim.spark.x + sim.spark.vx / 520 * 30, y: sim.spark.y + sim.spark.vy / 520 * 30, got: false }];
  ev = run(sim, 0.1);
  assert.equal(sim.bonus, 10);
  assert.equal(types(ev).filter((t) => t === 'star').length, 1);
});

test('asteroid and comet contact kill', () => {
  let sim = createSim({ seed: 1, view: VIEW });
  aimAt(sim, 1); stepSim(sim, DT, true);
  sim.world.gaps[1].stars = [];
  sim.world.gaps[1].asteroid = { bx: sim.spark.x + sim.spark.vx / 520 * 40, by: sim.spark.y + sim.spark.vy / 520 * 40, ax: 0, ay: 1, amp: 0, omega: 1, phase: 0, r: 15 };
  run(sim, 0.4);
  assert.equal(sim.deathReason, 'asteroid');
  sim = createSim({ seed: 1, view: VIEW });
  aimAt(sim, 1); stepSim(sim, DT, true);
  sim.world.gaps[1].stars = [];
  const px = sim.spark.x + sim.spark.vx / 520 * 40, py = sim.spark.y + sim.spark.vy / 520 * 40;
  // comet whose pass point is where the spark will be when the comet reaches it
  sim.world.gaps[1].comet = { px, py, dx: 0, dy: 1, delay: 0, fireAt: sim.time + 0.04 - 1.0 };
  run(sim, 0.4);
  assert.equal(sim.deathReason, 'comet');
});

test('comet is armed with its delay when the spark catches the previous planet', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.gaps[2].comet = { px: 0, py: 0, dx: 0, dy: 1, delay: 1.5, fireAt: null };
  aimAt(sim, 1); stepSim(sim, DT, true);
  run(sim, 1);
  const c = sim.world.gaps[2].comet;
  assert.equal(sim.spark.planetId, 1);
  assert.ok(c.fireAt !== null && c.fireAt > 1.5 && c.fireAt < sim.time + 1.5);
});

test('forward progress, level and fling speed follow difficulty', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  Object.assign(sim.spark, { mode: 'fling', x: 2100, y: 0, vx: 0, vy: 0 });
  stepSim(sim, DT, false);
  assert.ok(sim.forward >= 2000);
  assert.equal(sim.level, 4);
  assert.equal(scoreOf(sim), sim.bonus + Math.floor(sim.forward / 10));
});

test('dead sim stays dead and ignores input', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.dead = true;
  assert.deepEqual(stepSim(sim, DT, true), []);
});

test('camera follows the current planet with it left of centre', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  run(sim, 0.1);
  assert.ok(Math.abs(sim.camera.x - (sim.world.planets[0].x + 0.15 * VIEW.w)) < 1);
});

test('camera y leans toward the next planet; reduced motion leans less', () => {
  const sim = createSim({ seed: 3, view: VIEW });
  sim.world.ensure(8);
  const p = sim.world.planets, n = p[1];
  n.y = p[0].y + 300; // force a tilted next planet
  sim.camBias = 0.4;
  run(sim, 3);
  assert.ok(Math.abs(sim.camera.y - (p[0].y + 0.4 * 300)) < 2, `y ${sim.camera.y}`);
  sim.camBias = 0.25;
  run(sim, 3);
  assert.ok(Math.abs(sim.camera.y - (p[0].y + 0.25 * 300)) < 2);
});

// ---- second wind (shield) ----
function voidOut(sim) { Object.assign(sim.spark, { mode: 'fling', x: sim.spark.x + 5000, y: sim.spark.y, vx: 0, vy: 0 }); }

test('run starts with one shield charge', () => {
  assert.equal(createSim({ seed: 1, view: VIEW }).shield, 1);
});

test('first void exit is rescued: eased pull into orbit, chain reset, shield spent, no death', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.combo.chain = 3;
  voidOut(sim);
  const ev = stepSim(sim, DT, false);
  assert.equal(sim.dead, false);
  assert.equal(sim.shield, 0);
  assert.equal(sim.combo.chain, 0);
  assert.ok(types(ev).includes('secondwind'));
  assert.equal(sim.spark.mode, 'rescue');
  const x0 = sim.spark.x;
  stepSim(sim, DT, false);
  assert.ok(Math.abs(sim.spark.x - x0) < 60, 'no hard teleport');
  const all = run(sim, 0.8);
  assert.equal(sim.spark.mode, 'orbit');
  assert.equal(sim.dead, false);
  const p = sim.world.planets[sim.spark.planetId];
  assert.ok(Math.abs(Math.hypot(sim.spark.x - p.x, sim.spark.y - p.y) - (p.r + C.ORBIT_OFFSET)) < 30);
});

test('press is ignored during rescue; second void exit kills', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  voidOut(sim); stepSim(sim, DT, false);
  stepSim(sim, DT, true);
  assert.equal(sim.spark.mode, 'rescue');
  run(sim, 0.8);
  voidOut(sim); run(sim, 0.1);
  assert.equal(sim.dead, true);
  assert.equal(sim.deathReason, 'void');
});

test('hazards still kill (shield does not cover rocks)', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  sim.world.ensure(8);
  const gap = sim.world.gaps[1];
  gap.rocks.push({ id: 'r', x: sim.spark.x, y: sim.spark.y, r: 20, ring: false, kind: 'rock', grazed: false });
  stepSim(sim, DT, false);
  assert.equal(sim.dead, true);
  assert.equal(sim.deathReason, 'rock');
});

test('shield is re-earned at a 3-chain, capped at 1', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  voidOut(sim); stepSim(sim, DT, false); run(sim, 0.8);
  assert.equal(sim.shield, 0);
  const w = sim.world; w.ensure(20);
  let refills = 0;
  for (let i = 0; i < 6; i++) {
    const pl = w.planets[sim.spark.planetId + 1 + (i % 2)];
    Object.assign(sim.spark, { mode: 'fling', x: pl.x, y: pl.y, vx: 0, vy: 0, lock: 0 });
    Object.assign(sim.spark, { mode: 'fling', x: pl.x, y: pl.y, vx: 0, vy: 0, lock: 0 }); sim.camera.x = pl.x; sim.camera.y = pl.y;
    const ev = stepSim(sim, DT, false);
    refills += ev.filter((e) => e.type === 'shieldrefill').length;
    if (i < 2) assert.equal(sim.shield, 0);
  }
  assert.equal(sim.shield, 1);
  assert.equal(refills, 1);
});

test('run stats: planets caught and longest chain are tracked, survive a chain reset', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  assert.equal(sim.stats.caught, 0);
  assert.equal(sim.stats.bestChain, 0);
  const w = sim.world; w.ensure(20);
  for (let i = 0; i < 4; i++) {
    const pl = w.planets[sim.spark.planetId + 1];
    Object.assign(sim.spark, { mode: 'fling', x: pl.x, y: pl.y, vx: 0, vy: 0, lock: 0 }); sim.camera.x = pl.x; sim.camera.y = pl.y;
    stepSim(sim, DT, false);
  }
  assert.equal(sim.stats.caught, 4);
  assert.equal(sim.stats.bestChain, 4);
  sim.combo.chain = 0;
  assert.equal(sim.stats.bestChain, 4);
});

import { reverseSpin } from '../src/sim.js';
import { advanceAngle } from '../src/physics.js';

test('a fresh sim has one reverse charge and zero reversals', () => {
  const sim = createSim({ seed: 1, view: VIEW });
  assert.equal(sim.reverseCharge, 1);
  assert.equal(sim.stats.reversals, 0);
});

test('reverseSpin spends the charge, flips dir without moving the spark, emits flip', () => {
  const sim = createSim({ seed: 7, view: VIEW });
  const s = sim.spark, before = { x: s.x, y: s.y, angle: s.angle, dir: s.dir };
  const ev = reverseSpin(sim);
  assert.deepEqual(types(ev), ['flip']);
  assert.equal(s.dir, -before.dir);
  assert.equal(s.angle, before.angle);
  assert.equal(s.x, before.x); assert.equal(s.y, before.y);
  assert.equal(sim.stats.reversals, 1);
  assert.equal(sim.reverseCharge, 0);
});

test('with no charge, reverseSpin does nothing and emits nothing', () => {
  const sim = createSim({ seed: 7, view: VIEW });
  reverseSpin(sim);
  assert.deepEqual(reverseSpin(sim), []);
  assert.equal(sim.spark.dir, -1);
  assert.equal(sim.stats.reversals, 1);
});

test('after reversing, the angle travels the other way and the fling tangent flips', () => {
  const sim = createSim({ seed: 7, view: VIEW });
  const a0 = sim.spark.angle;
  stepSim(sim, DT, false);
  const fwd = sim.spark.angle - a0;
  reverseSpin(sim);
  const a1 = sim.spark.angle;
  stepSim(sim, DT, false);
  assert.ok(Math.abs((sim.spark.angle - a1) + fwd) < 1e-9, 'steps back by the same amount');
  assert.equal(sim.spark.angle, advanceAngle(a1, -1, DT));
  const v = tangentVel(sim.spark.angle, sim.spark.dir, 1), w = tangentVel(sim.spark.angle, -sim.spark.dir, 1);
  assert.ok(Math.abs(v.vx + w.vx) < 1e-12 && Math.abs(v.vy + w.vy) < 1e-12);
  assert.ok(types(stepSim(sim, DT, true)).includes('fling'));
});

test('reverseSpin does nothing in flight, rescue or when dead, and keeps the charge', () => {
  for (const mode of ['fling', 'rescue']) {
    const sim = createSim({ seed: 7, view: VIEW });
    sim.spark.mode = mode;
    assert.deepEqual(reverseSpin(sim), []);
    assert.equal(sim.spark.dir, 1);
    assert.equal(sim.reverseCharge, 1);
  }
  const sim = createSim({ seed: 7, view: VIEW });
  sim.dead = true;
  assert.deepEqual(reverseSpin(sim), []);
  assert.equal(sim.reverseCharge, 1);
});

test('catching the next planet refills the charge; reversed aim still catches', () => {
  const sim = createSim({ seed: 11, view: VIEW });
  reverseSpin(sim);
  assert.equal(sim.reverseCharge, 0);
  aimAt(sim, 1);
  const ev = run(sim, 4, (i) => i === 0);
  assert.ok(types(ev).includes('catch'));
  assert.equal(sim.reverseCharge, 1);
  assert.equal(sim.stats.reversals, 1, 'refill does not reset the counter');
});

test('finishing a second-wind rescue refills the charge', () => {
  const sim = createSim({ seed: 11, view: VIEW });
  reverseSpin(sim);
  Object.assign(sim.spark, { mode: 'fling', x: sim.spark.x + 5000, y: sim.spark.y + 5000, vx: 0, vy: 0 });
  const ev = run(sim, 1.5);
  assert.ok(types(ev).includes('rescued'));
  assert.equal(sim.reverseCharge, 1);
});
