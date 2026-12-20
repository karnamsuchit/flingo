import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDeduper, keyAction } from '../src/input.js';

test('dedupe drops a second press within 50 ms (touch + click double fire)', () => {
  const d = makeDeduper(50);
  assert.equal(d(1000), true);
  assert.equal(d(1030), false);
  assert.equal(d(1051), true);
  assert.equal(d(1100), false);
  assert.equal(d(1200), true);
});

test('keyAction maps Space to press, P/Esc to pause, ignores repeats and others', () => {
  assert.equal(keyAction({ code: 'Space', repeat: false }), 'press');
  assert.equal(keyAction({ code: 'Space', repeat: true }), null);
  assert.equal(keyAction({ code: 'KeyP', repeat: false }), 'pause');
  assert.equal(keyAction({ code: 'Escape', repeat: false }), 'pause');
  assert.equal(keyAction({ code: 'KeyA', repeat: false }), null);
});

test('keyAction maps KeyM to mute', () => {
  assert.equal(keyAction({ code: 'KeyM', repeat: false }), 'mute');
  assert.equal(keyAction({ code: 'KeyM', repeat: true }), null);
});

test('keyAction accepts e.key m/M, ignores modified chords', () => {
  assert.equal(keyAction({ key: 'm', repeat: false }), 'mute');
  assert.equal(keyAction({ key: 'M', repeat: false }), 'mute');
  assert.equal(keyAction({ code: 'KeyM', ctrlKey: true, repeat: false }), null);
  assert.equal(keyAction({ code: 'KeyM', metaKey: true, repeat: false }), null);
});

test('keyAction maps KeyR to reverse, ignores repeats, arrows and chords', () => {
  assert.equal(keyAction({ code: 'KeyR', repeat: false }), 'reverse');
  assert.equal(keyAction({ key: 'r', repeat: false }), 'reverse');
  assert.equal(keyAction({ code: 'KeyR', repeat: true }), null);
  assert.equal(keyAction({ code: 'KeyR', ctrlKey: true, repeat: false }), null);
  assert.equal(keyAction({ code: 'ArrowLeft', repeat: false }), null);
  assert.equal(keyAction({ code: 'ArrowRight', repeat: false }), null);
});
