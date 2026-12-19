import test from 'node:test';
import assert from 'node:assert/strict';
import { createPool, createSlots, createHitStop, leadStep, popScale, popBase, easeOutBack, trailLength, trailWidth, shakeMag, paletteAt, quantLevel } from '../src/fx.js';

test('pool never exceeds its cap', () => {
  const p = createPool(10);
  p.burst(0, 0, 100, 50, 1, 2, 0, 0);
  assert.equal(p.n, 10);
  assert.equal(p.spawn(0, 0, 0, 0, 1, 1, 0, 0), -1);
});
test('pool expires particles and swap-removes cleanly', () => {
  const p = createPool(8);
  p.spawn(0, 0, 0, 0, 0.1, 1, 0, 0); p.spawn(5, 5, 0, 0, 1, 1, 0, 0); p.spawn(6, 6, 0, 0, 0.1, 1, 0, 0);
  p.update(0.2);
  assert.equal(p.n, 1);
  assert.equal(p.x[0], 5);
});
test('pool update moves with drag', () => {
  const p = createPool(2); p.spawn(0, 0, 100, 0, 1, 1, 0, 0);
  p.update(0.1, 0);
  assert.ok(Math.abs(p.x[0] - 10) < 1e-4);
  p.update(0.1, 5);
  assert.ok(p.vx[0] < 100);
});
test('burst honours countScale (reduced motion thins bursts)', () => {
  const p = createPool(100); p.burst(0, 0, 20, 50, 1, 2, 0, 0, Math.random, 0.5);
  assert.equal(p.n, 10);
});
test('slots cap and recycle', () => {
  const s = createSlots(2, () => ({ t: 0 }));
  const a = s.acquire(), b = s.acquire();
  assert.ok(a && b); assert.equal(s.acquire(), null);
  a.active = false; assert.equal(s.acquire(), a); assert.equal(s.count(), 2);
});
test('hit-stop slows then releases; longer trigger wins', () => {
  const h = createHitStop();
  assert.equal(h.step(0.016), 1);
  h.trigger(0.075, 0.1);
  assert.equal(h.step(0.016), 0.1);
  h.trigger(0.01, 0.5); assert.equal(h.scale, 0.1);
  for (let i = 0; i < 6; i++) h.step(0.016);
  assert.equal(h.step(0.016), 1);
});
test('camera lead eases toward velocity direction and back to zero', () => {
  const l = { x: 0, y: 0 };
  for (let i = 0; i < 120; i++) leadStep(l, 520, 0, 1 / 60);
  assert.ok(l.x > 100 && l.x <= 140 && Math.abs(l.y) < 1e-9);
  for (let i = 0; i < 240; i++) leadStep(l, 0, 0, 1 / 60);
  assert.ok(Math.abs(l.x) < 0.5);
});
test('camera lead is capped and smooth (no jump in one frame)', () => {
  const l = { x: 0, y: 0 }; leadStep(l, 5000, 0, 1 / 60);
  assert.ok(l.x < 10);
});
test('combo pop grows with multiplier and overshoots', () => {
  assert.ok(popBase(8) > popBase(2) && popBase(2) > popBase(1));
  assert.ok(popBase(99) <= 2.2);
  assert.ok(easeOutBack(0.7) > 1);
  assert.equal(easeOutBack(1), 1);
  assert.ok(Math.abs(popScale(0.2, 4) - popBase(4)) < 1e-9);
  assert.ok(popScale(0, 4) < popBase(4));
});
test('trail stretches with speed', () => {
  assert.ok(trailLength(600) > trailLength(240));
  assert.equal(trailLength(0), 8); assert.equal(trailLength(9999), 44);
  assert.ok(trailWidth(600) > trailWidth(100));
});
test('shake decays and is zero when disabled', () => {
  assert.equal(shakeMag(8, 0.2, 0.4, true), 4);
  assert.equal(shakeMag(8, 0.2, 0.4, false), 0);
  assert.equal(shakeMag(8, 0, 0.4, true), 0);
});
test('palette shifts with level and quantizes', () => {
  assert.notEqual(paletteAt(0).top, paletteAt(12).top);
  assert.equal(paletteAt(3.1).q, paletteAt(3.05).q);
  assert.equal(quantLevel(99), 12);
  assert.equal(paletteAt(0).hueShift, 0);
});
