import test from 'node:test';
import assert from 'node:assert/strict';
import { multiplier, catchPoints, grazePoints, STAR_POINTS, distancePoints,
  createCombo, comboCatch, comboTick, comboFling } from '../src/scoring.js';

test('multiplier for chain 0..10 and cap x8', () => {
  const got = Array.from({ length: 11 }, (_, i) => multiplier(i));
  assert.deepEqual(got, [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  assert.equal(multiplier(14), 8);
  assert.equal(multiplier(15), 8);
  assert.equal(multiplier(500), 8);
});

test('point formulas', () => {
  assert.equal(catchPoints(0), 100);
  assert.equal(catchPoints(4), 300);
  assert.equal(grazePoints(2), 100);
  assert.equal(grazePoints(30), 400);
  assert.equal(STAR_POINTS, 10);
  assert.equal(distancePoints(0), 0);
  assert.equal(distancePoints(99), 9);
  assert.equal(distancePoints(1000), 100);
  assert.equal(distancePoints(-30), 0);
});

test('combo: catch increments chain', () => {
  const c = createCombo();
  comboCatch(c); comboCatch(c);
  assert.equal(c.chain, 2);
});

test('combo: orbiting more than 4 s resets chain, exactly 4 s does not', () => {
  const c = createCombo();
  comboCatch(c); comboCatch(c);
  assert.equal(comboTick(c, 4.0, true), false);
  assert.equal(c.chain, 2);
  assert.equal(comboTick(c, 0.01, true), true);
  assert.equal(c.chain, 0);
});

test('combo: not orbiting does not accumulate; fling and catch reset the timer', () => {
  const c = createCombo();
  comboCatch(c);
  comboTick(c, 3, true);
  comboFling(c);
  comboTick(c, 3, true);
  assert.equal(c.chain, 1);
  comboTick(c, 10, false);
  assert.equal(c.chain, 1);
  comboFling(c);
  comboTick(c, 3.5, true);
  comboCatch(c);
  comboTick(c, 3.5, true);
  assert.equal(c.chain, 2);
});
