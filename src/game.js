// Game state machine: title -> play (-> paused) -> over -> play. Pure: storage, audio and rand are injected.
import { C } from './config.js';
import { createSim, stepSim, reverseSpin, scoreOf, setView } from './sim.js';
import { parseSeed, randomSeed } from './rng.js';

const KEY = 'flingo.best';

export function loadBest(storage) {
  try {
    const v = storage.getItem(KEY);
    return typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : 0;
  } catch { return 0; }
}
const DKEY = 'flingo.deaths';
function loadDeaths(storage) {
  try { const v = storage.getItem(DKEY); return typeof v === 'string' && /^\d{1,6}$/.test(v) ? Number(v) : 0; } catch { return 0; }
}
function saveBest(storage, n) { try { storage.setItem(KEY, String(n)); } catch { /* play without saving */ } }

export function createGame({ storage = null, view, audio = null, seedParam = null, rand = Math.random }) {
  const fixed = parseSeed(seedParam);
  const g = {
    state: 'title', paused: false, sim: null, best: 0, windT: 0, pulseT: 0, reduced: false, deaths: 0, friendlyOver: false, newBest: false, overT: 0, gameoverSent: false,
    view: { w: view.w, h: view.h }, fx: [], seed: 0, _acc: 0, _press: false,
    get score() { return g.sim ? scoreOf(g.sim) : 0; },

    init() {
      g.best = loadBest(storage); g.deaths = loadDeaths(storage); g.friendlyOver = false;
      g.state = 'title'; g.paused = false; g.newBest = false; g.overT = 0; g.gameoverSent = false;
      g._acc = 0; g._press = false; g.fx = []; g.windT = 0; g.pulseT = 0;
      newSim();
    },
    setReducedMotion(r) { g.reduced = !!r; if (g.sim) g.sim.camBias = g.reduced ? 0.25 : 0.4; },
    setView(w, h) { const changed = w !== g.view.w || h !== g.view.h; if (changed) g.pause(); g.view.w = w; g.view.h = h; if (g.sim) setView(g.sim, w, h); },
    press() {
      if (audio && audio.unlock) audio.unlock();
      if (g.state === 'title') startRun();
      else if (g.state === 'play') { if (g.paused) g.resume(); else g._press = true; }
      else if (g.state === 'over' && g.overT >= C.OVER_GUARD) startRun();
    },
    reverse() { // R key / on-screen button: only while orbiting in an active run; spent charge is a silent no-op
      if (g.state !== 'play' || g.paused || g.sim.dead) return;
      emit(reverseSpin(g.sim));
    },
    canReverse() { return g.state === 'play' && !g.paused && !g.sim.dead && g.sim.spark.mode === 'orbit' && g.sim.reverseCharge >= 1; },
    pause() { if (g.state === 'play') g.paused = true; },
    resume() { if (g.paused) { g.paused = false; g._acc = 0; } },
    togglePause() { if (g.paused) g.resume(); else g.pause(); },
    advance(frameSeconds) {
      const dt = Math.min(Math.max(frameSeconds, 0), C.MAX_FRAME);
      g.windT = Math.max(0, g.windT - dt); g.pulseT = Math.max(0, g.pulseT - dt);
      if (g.state === 'over') { overTick(dt); return; }
      if (g.paused) return;
      g._acc += dt;
      while (g._acc >= C.DT) {
        g._acc -= C.DT;
        const press = g._press; g._press = false;
        emit(stepSim(g.sim, C.DT, g.state === 'play' && press));
        if (g.sim.dead) { die(); break; }
      }
    },
  };

  function newSim() {
    g.seed = fixed ?? randomSeed(rand);
    g.sim = createSim({ seed: g.seed, view: g.view });
    if (g.reduced) g.sim.camBias = 0.25;
  }
  function startRun() { newSim(); g.state = 'play'; g.paused = false; g.newBest = false; g.overT = 0; g.gameoverSent = false; g._acc = 0; g._press = false; g.windT = 0; g.pulseT = 0; }
  function die() {
    g.state = 'over'; g.overT = 0; g._press = false;
    g.deaths += 1; g.friendlyOver = g.deaths <= 3;
    try { storage.setItem(DKEY, String(g.deaths)); } catch { /* play without saving */ }
    const s = scoreOf(g.sim);
    g.newBest = s > g.best;
    if (g.newBest) { g.best = s; saveBest(storage, s); }
  }
  function overTick(dt) {
    g.overT += dt;
    if (!g.gameoverSent && g.overT >= C.OVER_FREEZE) { g.gameoverSent = true; emit([{ type: 'gameover' }]); }
  }
  function emit(events) {
    for (const e of events) {
      g.fx.push(e);
      if (e.type === 'secondwind') g.windT = 1.5;
      if (e.type === 'shieldrefill') g.pulseT = 0.6;
      if (audio && e.type === 'secondwind') { audio.play('rescue', e); continue; }
      if (audio && e.type === 'shieldrefill') { audio.play('refill', e); continue; }
      if (audio && audio.NAMES && audio.NAMES.includes(e.type)) audio.play(e.type, e);
      else if (audio && !audio.NAMES && e.type !== 'chainlost') audio.play(e.type, e);
    }
  }

  g.init();
  return g;
}
