import test from 'node:test';
import assert from 'node:assert/strict';
import { audio, NAMES } from '../src/audio.js';

test('audio stub exposes every game event and never throws', () => {
  assert.deepEqual([...NAMES].sort(), ['catch', 'combo', 'crumble', 'fling', 'gameover', 'graze', 'hit', 'star']);
  for (const n of NAMES) audio.play(n, { chain: 3 });
  audio.play('unknown');
  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  audio.setMuted(false);
  audio.unlock();
});
