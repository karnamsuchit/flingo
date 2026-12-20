import test from 'node:test';
import assert from 'node:assert/strict';
import { audio, NAMES, pentatonicHz, comboLevel } from '../src/audio.js';

// Test order matters inside this file: the first tests run with no AudioContext present (node),
// then a fake AudioContext is installed for the unlock and music tests.

test('audio exposes every game event and never throws without WebAudio', () => {
  assert.deepEqual([...NAMES].sort(), ['catch', 'combo', 'crack', 'crumble', 'fling', 'flip', 'gameover', 'graze', 'hit', 'refill', 'rescue', 'star']);
  for (const n of NAMES) audio.play(n, { chain: 3 });
  audio.play('unknown');
  audio.play('catch', 4);
  audio.setScene('play', false);
  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  audio.setMuted(false);
  audio.unlock();
  assert.equal(audio.debugStatus().hasContext, false);
});

test('pentatonic ladder only uses major pentatonic intervals and climbs', () => {
  const allowed = new Set([0, 2, 4, 7, 9]);
  assert.ok(Math.abs(pentatonicHz(0) - 261.63) < 0.01);
  let prev = 0;
  for (let s = 0; s <= 20; s++) {
    const f = pentatonicHz(s);
    assert.ok(f > prev, `step ${s} must be higher than step ${s - 1}`);
    prev = f;
    const semis = Math.round(12 * Math.log2(f / 261.63));
    assert.ok(allowed.has(((semis % 12) + 12) % 12), `step ${s} is off the scale`);
  }
  assert.ok(Math.abs(pentatonicHz(5) / pentatonicHz(0) - 2) < 1e-9, 'five steps is one octave');
});

test('comboLevel reads an explicit level, a numeric arg, then chain, then mult, else 0', () => {
  assert.equal(comboLevel({ chain: 2, mult: 1 }, 5), 5);
  assert.equal(comboLevel(7), 7);
  assert.equal(comboLevel({ chain: 4, mult: 3 }), 4);
  assert.equal(comboLevel({ mult: 3 }), 3);
  assert.equal(comboLevel(undefined), 0);
  assert.equal(comboLevel(null), 0);
  assert.equal(comboLevel({}), 0);
});

// Fake WebAudio: just enough surface for the graph this module builds.
function param(v = 0) {
  const p = { value: v };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) p[m] = () => p;
  return p;
}
function fakeNode(extra = {}) {
  return { connect() {}, disconnect() {}, start() {}, stop() {}, ...extra };
}
class FakeAudioContext {
  constructor() {
    FakeAudioContext.count++;
    FakeAudioContext.last = this;
    this.state = 'suspended';
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.destination = fakeNode();
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() { return fakeNode({ gain: param(1) }); }
  createDynamicsCompressor() {
    return fakeNode({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
  }
  createOscillator() { return fakeNode({ type: 'sine', frequency: param() }); }
  createBiquadFilter() { return fakeNode({ type: 'lowpass', frequency: param(), Q: param() }); }
  createBufferSource() { return fakeNode({ buffer: null }); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
}
FakeAudioContext.count = 0;

test('AudioContext is created only on the first unlock (user gesture) and resumes', () => {
  globalThis.AudioContext = FakeAudioContext;
  try {
    audio.play('catch', { chain: 1 });  // before unlock: no context, no throw
    assert.equal(FakeAudioContext.count, 0);
    assert.equal(audio.debugStatus().hasContext, false);
    audio.unlock();
    assert.equal(FakeAudioContext.count, 1);
    assert.equal(FakeAudioContext.last.state, 'running');
    audio.unlock();
    assert.equal(FakeAudioContext.count, 1, 'a second unlock must not create another context');
  } finally {
    delete globalThis.AudioContext;
  }
});

test('crack cue is rate-limited: a burst of warnings does not stack', async () => {
  globalThis.AudioContext = FakeAudioContext;
  try {
    const fresh = await import('../src/audio.js?crack=1');  // fresh module: zero live voices
    fresh.audio.unlock();
    const c = FakeAudioContext.last;
    c.currentTime = 5;
    fresh.audio.play('crack');
    const v1 = fresh.audio.debugStatus().voices;
    assert.ok(v1 > 0, 'the first crack sounds');
    c.currentTime = 5.2;
    fresh.audio.play('crack'); fresh.audio.play('crack');
    assert.equal(fresh.audio.debugStatus().voices, v1, 'cracks inside the gap are dropped');
    c.currentTime = 6;
    fresh.audio.play('crack');
    assert.ok(fresh.audio.debugStatus().voices > v1, 'a crack after the gap plays');
  } finally {
    delete globalThis.AudioContext;
  }
});

test('music starts on unlock, ducks on pause, stops on gameover and returns on restart', () => {
  globalThis.AudioContext = FakeAudioContext;
  try {
    audio.unlock();
    assert.equal(audio.debugStatus().musicOn, true, 'title music starts on unlock');
    audio.setScene('play', true);
    assert.equal(audio.debugStatus().musicOn, false, 'paused ducks the bed');
    audio.setScene('play', false);
    assert.equal(audio.debugStatus().musicOn, true);
    audio.play('gameover');
    assert.equal(audio.debugStatus().musicOn, false, 'gameover stops the bed');
    audio.setScene('over', false);
    assert.equal(audio.debugStatus().musicOn, false);
    audio.setScene('play', false);
    assert.equal(audio.debugStatus().musicOn, true, 'restart brings the bed back');
  } finally {
    delete globalThis.AudioContext;
  }
});

test('play with a live context schedules sounds for every event without throwing', () => {
  globalThis.AudioContext = FakeAudioContext;
  try {
    audio.unlock();
    for (let i = 0; i < 50; i++) for (const n of NAMES) audio.play(n, { chain: i % 12, mult: 1 }, i % 9);
    assert.ok(audio.debugStatus().voices <= 40, 'voice count stays bounded');
  } finally {
    delete globalThis.AudioContext;
  }
});

test('mute persists in localStorage and survives a reload, with storage errors swallowed', async () => {
  const store = new Map();
  const fake = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  try {
    audio.setMuted(true);
    assert.equal(store.get('flingo.muted'), '1');
    const fresh = await import('../src/audio.js?reload=1');
    assert.equal(fresh.audio.isMuted(), true, 'reload reads the saved mute');
    fresh.audio.toggleMute();
    assert.equal(store.get('flingo.muted'), '0');
    assert.equal(fresh.audio.isMuted(), false);
  } finally {
    delete globalThis.localStorage;
  }

  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: broken, configurable: true, writable: true });
  try {
    assert.doesNotThrow(() => audio.setMuted(true));
    assert.equal(audio.isMuted(), true);
    audio.setMuted(false);
  } finally {
    delete globalThis.localStorage;
  }
});

test('flip cue is rate-limited', async () => {
  globalThis.AudioContext = FakeAudioContext;
  try {
    const fresh = await import('../src/audio.js?flip=1');
    fresh.audio.unlock();
    const c = FakeAudioContext.last;
    c.currentTime = 5;
    fresh.audio.play('flip');
    const v1 = fresh.audio.debugStatus().voices;
    assert.ok(v1 > 0);
    c.currentTime = 5.03;
    fresh.audio.play('flip'); fresh.audio.play('flip');
    assert.equal(fresh.audio.debugStatus().voices, v1, 'mashing is dropped');
    c.currentTime = 5.5;
    fresh.audio.play('flip');
    assert.ok(fresh.audio.debugStatus().voices > v1);
  } finally {
    delete globalThis.AudioContext;
  }
});
