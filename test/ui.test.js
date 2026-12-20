import test from 'node:test';
import assert from 'node:assert/strict';
import { newBestPop } from '../src/ui.js';

test('NEW BEST pop: hidden before start, overshoots, settles at exactly 1', () => {
  assert.equal(newBestPop(-1), 0);
  assert.equal(newBestPop(0), 0);
  let peak = 0;
  for (let t = 0.01; t < 0.45; t += 0.01) peak = Math.max(peak, newBestPop(t));
  assert.ok(peak > 1.05 && peak < 1.3, 'overshoot ' + peak);
  assert.equal(newBestPop(0.45), 1);
  assert.equal(newBestPop(5), 1);
});
