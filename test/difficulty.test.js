import test from 'node:test';
import assert from 'node:assert/strict';
import { levelFor, paramsFor } from '../src/difficulty.js';

test('levelFor floors forward/500 and clamps to 0..12', () => {
  assert.equal(levelFor(0), 0);
  assert.equal(levelFor(499), 0);
  assert.equal(levelFor(500), 1);
  assert.equal(levelFor(1000), 2);
  assert.equal(levelFor(5999), 11);
  assert.equal(levelFor(6000), 12);
  assert.equal(levelFor(99999), 12);
  assert.equal(levelFor(-50), 0);
});

const rows = {
  0: [245, 70, 80, 520, 5.0, 0, 0],
  2: [280, 66, 66, 540, 4.5, 0.10, 0],
  4: [320, 60, 52, 570, 4.0, 0.20, 0],
  6: [340, 54, 46, 600, 3.5, 0.25, 0.10],
  9: [370, 48, 44, 640, 3.0, 0.30, 0.15],
  12: [400, 44, 48, 680, 2.6, 0.35, 0.20],
};
test('params match the GDD table at the listed levels', () => {
  for (const [L, [gap, r, band, fling, crumble, ast, comet]] of Object.entries(rows)) {
    const p = paramsFor(Number(L));
    assert.equal(p.gap, gap); assert.equal(p.r, r); assert.equal(p.band, band);
    assert.equal(p.fling, fling); assert.equal(p.crumble, crumble);
    assert.ok(Math.abs(p.asteroid - ast) < 1e-9, `ast L${L}`);
    assert.ok(Math.abs(p.comet - comet) < 1e-9, `comet L${L}`);
  }
});

test('params interpolate linearly between rows', () => {
  const p = paramsFor(1);
  assert.equal(p.gap, 262.5); assert.equal(p.r, 68); assert.equal(p.band, 73);
  assert.equal(p.fling, 530); assert.equal(p.crumble, 4.75);
  const q = paramsFor(7);
  assert.ok(Math.abs(q.gap - 350) < 1e-9);
});

test('params clamp past 12 and below 0', () => {
  assert.deepEqual(paramsFor(30), paramsFor(12));
  assert.deepEqual(paramsFor(-4), paramsFor(0));
});

test('rocks begin at level 2', () => {
  assert.equal(paramsFor(0).rock, 0);
  assert.equal(paramsFor(1).rock, 0);
  assert.ok(paramsFor(2).rock > 0);
});

test('catch window never drops below 0.18 s at any level', () => {
  for (let L = 0; L <= 12; L++) {
    const p = paramsFor(L), R = p.r + 22, Rt = p.r + p.band, G = Math.max(p.gap, 2 * p.r + 22 + p.band + 1);
    const w = Math.acos((R - Rt) / G) - Math.acos(Math.min(1, (R + Rt) / G));
    assert.ok(w / 2.6 >= 0.18 - 1e-9, 'L' + L + ' ' + (w / 2.6));
  }
});
