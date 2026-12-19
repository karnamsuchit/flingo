// Audio hook. Stub only: another agent replaces the bodies with WebAudio synthesis.
// Contract: play(name, info) is called from game.js for each gameplay event; it must never throw.
//   fling, catch (info.chain, info.mult), graze, star, crumble, hit, gameover, combo (info.mult)
// unlock() is called on the first user input (browsers need a gesture before audio can start).
export const NAMES = ['fling', 'catch', 'graze', 'star', 'crumble', 'hit', 'gameover', 'combo'];

let muted = false;

export const audio = {
  play(name, info) { /* no-op until synth lands */ },
  unlock() { /* create/resume AudioContext here */ },
  setMuted(m) { muted = !!m; },
  isMuted() { return muted; },
};
