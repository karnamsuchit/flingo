import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, parseSeed, randomSeed } from '../src/rng.js';

test('same seed gives the same sequence', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
});

test('different seeds differ', () => {
  const a = createRng(1), b = createRng(2);
  const same = Array.from({ length: 10 }, () => a.next() === b.next()).every(Boolean);
  assert.equal(same, false);
});

test('next is in [0,1) and roughly uniform', () => {
  const r = createRng(7);
  let sum = 0;
  for (let i = 0; i < 5000; i++) { const v = r.next(); assert.ok(v >= 0 && v < 1); sum += v; }
  assert.ok(Math.abs(sum / 5000 - 0.5) < 0.03);
});

test('float, int, chance, sign, pick respect bounds', () => {
  const r = createRng(9);
  for (let i = 0; i < 500; i++) {
    const f = r.float(-3, 5); assert.ok(f >= -3 && f < 5);
    const n = r.int(2, 4); assert.ok([2, 3, 4].includes(n));
    assert.ok([-1, 1].includes(r.sign()));
    assert.ok(['a', 'b'].includes(r.pick(['a', 'b'])));
  }
  assert.equal(createRng(1).chance(0), false);
  assert.equal(createRng(1).chance(1), true);
});

test('parseSeed accepts uint32 decimal strings only', () => {
  assert.equal(parseSeed('123'), 123);
  assert.equal(parseSeed('0'), 0);
  assert.equal(parseSeed('4294967295'), 4294967295);
  for (const bad of ['abc', '', null, undefined, '-5', '4294967296', '1.5', '12abc'])
    assert.equal(parseSeed(bad), null, String(bad));
});

test('randomSeed returns a uint32 from an injectable source', () => {
  assert.equal(randomSeed(() => 0), 0);
  const s = randomSeed(() => 0.999999);
  assert.ok(Number.isInteger(s) && s >= 0 && s <= 4294967295);
});
