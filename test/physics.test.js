import test from 'node:test';
import assert from 'node:assert/strict';
import { orbitPos, advanceAngle, tangentVel, orbitDir, findCatch, grazeState,
  circleHit, capsuleHit, crumbleState, isVoid, rayCircleEntry, pointSegDist } from '../src/physics.js';
import { C } from '../src/config.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('orbit position and angular speed are delta-time based', () => {
  const p = orbitPos(10, 20, 0, 92);
  near(p.x, 102); near(p.y, 20);
  near(advanceAngle(0, 1, 1), 2.6);
  near(advanceAngle(0, -1, 0.5), -1.3);
  // two half steps equal one full step
  near(advanceAngle(advanceAngle(0, 1, 0.1), 1, 0.1), advanceAngle(0, 1, 0.2));
});

test('fling velocity is the tangent at fling speed, direction by orbit dir', () => {
  const v = tangentVel(0, 1, 520); near(v.vx, 0); near(v.vy, 520);
  const w = tangentVel(-Math.PI / 2, 1, 520); near(w.vx, 520); near(w.vy, 0, 1e-9);
  const u = tangentVel(0, -1, 520); near(u.vy, -520);
});

test('orbitDir derives rotation sense from position and velocity', () => {
  assert.equal(orbitDir(0, 0, 90, 0, 0, 100), 1);
  assert.equal(orbitDir(0, 0, 90, 0, 0, -100), -1);
});

const ringed = (id, x, y, r = 70, band = 55) => ({ id, x, y, r, band, ring: true, gone: false });

test('catch: inside ring locks, outside does not', () => {
  const pl = [ringed(1, 0, 0)];
  assert.equal(findCatch(124, 0, pl, -1, 0), pl[0]);
  assert.equal(findCatch(126, 0, pl, -1, 0), null);
});

test('catch: lockout applies only to the source planet and holds 0.3 s', () => {
  const a = ringed(1, 0, 0), b = ringed(2, 100, 0);
  assert.equal(findCatch(10, 0, [a], 1, 0.2), null);
  assert.equal(findCatch(10, 0, [a], 1, 0), a);
  assert.equal(findCatch(10, 0, [a, b], 1, 0.2), b); // other planet still catchable
  assert.equal(C.LOCKOUT, 0.3);
});

test('catch: overlapping rings pick the nearest center; gone and rocks ignored', () => {
  const a = ringed(1, 0, 0), b = ringed(2, 100, 0);
  assert.equal(findCatch(60, 0, [a, b], -1, 0), b);
  assert.equal(findCatch(40, 0, [a, b], -1, 0), a);
  assert.equal(findCatch(10, 0, [{ ...a, gone: true }], -1, 0), null);
  assert.equal(findCatch(10, 0, [{ ...a, ring: false }], -1, 0), null);
});

test('graze: within 14 px of the surface, touching is a hit', () => {
  const rock = { x: 0, y: 0, r: 30 };
  const at = (clear) => grazeState(30 + C.SPARK_R + clear, 0, rock);
  assert.equal(at(-1), 'hit');
  assert.equal(at(0), 'hit');
  assert.equal(at(5), 'graze');
  assert.equal(at(14), 'graze');
  assert.equal(at(15), 'none');
});

test('circle and capsule hits', () => {
  assert.equal(circleHit(25, 0, { x: 0, y: 0, r: 17 }), true);
  assert.equal(circleHit(26, 0, { x: 0, y: 0, r: 17 }), false);
  const head = { x: 100, y: 0 }, tail = { x: 0, y: 0 };
  assert.equal(capsuleHit(50, 10, head, tail, 8), true);   // 10 < 8 + 8
  assert.equal(capsuleHit(50, 17, head, tail, 8), false);
  near(pointSegDist(5, 5, 0, 0, 10, 0), 5);
});

test('crumble state: warning only in the last 1.5 s', () => {
  assert.deepEqual(crumbleState(0, 5), { left: 5, warning: false, t: 0, done: false });
  const s = crumbleState(4, 5);
  assert.equal(s.warning, true); near(s.left, 1); near(s.t, 0.5 / 1.5);
  assert.equal(crumbleState(5, 5).done, true);
  assert.equal(crumbleState(100, null).done, false);
});

test('void: >700 from planet or 120 px outside the view', () => {
  const pl = { x: 0, y: 0 };
  const view = { left: -500, top: -300, right: 500, bottom: 300 };
  assert.equal(isVoid(300, 0, pl, view), false);
  assert.equal(isVoid(0, 701, pl, null), true);
  assert.equal(isVoid(0, 699, pl, null), false);
  assert.equal(isVoid(619, 0, { x: 600, y: 0 }, view), false);
  assert.equal(isVoid(621, 0, { x: 600, y: 0 }, view), true);
});

test('rayCircleEntry', () => {
  near(rayCircleEntry(-100, 0, 1, 0, 0, 0, 50), 50);
  assert.equal(rayCircleEntry(-100, 80, 1, 0, 0, 0, 50), null);
  assert.equal(rayCircleEntry(0, 0, 1, 0, 0, 0, 50), 0);
  assert.equal(rayCircleEntry(100, 0, 1, 0, 0, 0, 50), null); // pointing away
});
