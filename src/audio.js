// WebAudio synthesis for Flingo. Every sound and the music bed are generated at runtime; no asset files.
// Contract (game.js and main.js call these):
//   play(name, info, level?)  gameplay event. info may carry chain/mult; level (number) overrides it. Never throws.
//   unlock()                  call inside a user gesture (game.press). The only place the AudioContext is created (iOS).
//   setScene(state, paused)   call every frame. Music bed plays in title/play, ducks when paused, stops on over.
//   setMuted(m) / isMuted() / toggleMute()  mute persists in localStorage 'flingo.muted' ('1' = muted).
//   debugStatus()             plain snapshot for tests.
export const NAMES = ['fling', 'catch', 'graze', 'star', 'crack', 'crumble', 'hit', 'gameover', 'combo', 'rescue', 'refill', 'flip'];

const MUTE_KEY = 'flingo.muted';
const MASTER_LEVEL = 0.5;   // headroom before the compressor
const MUSIC_LEVEL = 0.6;    // music bus when the bed is on
const MAX_VOICES = 32;      // skip new sounds beyond this many live nodes
const PAD_PEAK = 0.03;
const ARP_PEAK = 0.05;
const BEAT = 60 / 88;       // music tempo
const STEP = BEAT / 2;      // eighth notes
const CHORD_STEPS = 8;
const LOOKAHEAD = 0.6;      // seconds of music scheduled ahead
const STAR_RESET_GAP = 3;   // seconds without a star before the star climb restarts
const CRACK_GAP = 0.8;      // min seconds between crack cues (crack lasts ~0.66 s, so cracks never overlap)
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];
const CHORDS = [
  { pad: [110, 130.81, 164.81], arp: [220, 261.63, 329.63, 440] },   // Am
  { pad: [87.31, 110, 130.81], arp: [174.61, 220, 261.63, 349.23] },  // F
  { pad: [130.81, 164.81, 196], arp: [261.63, 329.63, 392, 523.25] }, // C
  { pad: [98, 123.47, 146.83], arp: [196, 246.94, 293.66, 392] },     // G
];
const PENT = [0, 2, 4, 7, 9];

// Pure helpers (exported for tests).
// Pentatonic ladder above C4. Each step is a higher note in the major pentatonic scale.
export function pentatonicHz(step) {
  const s = Math.max(0, Math.floor(step));
  const semis = PENT[s % 5] + 12 * Math.floor(s / 5);
  return 261.63 * Math.pow(2, semis / 12);
}

// Combo level: explicit level wins; a numeric second argument is a level; else info.chain, then info.mult.
export function comboLevel(info, level) {
  if (typeof level === 'number' && Number.isFinite(level)) return level;
  if (typeof info === 'number' && Number.isFinite(info)) return info;
  if (info && typeof info === 'object') {
    if (Number.isFinite(info.chain)) return info.chain;
    if (Number.isFinite(info.mult)) return info.mult;
  }
  return 0;
}

function storage() { try { return globalThis.localStorage || null; } catch { return null; } }
function readMuted() { try { return storage()?.getItem(MUTE_KEY) === '1'; } catch { return false; } }
function writeMuted(m) { try { storage()?.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* storage missing or full */ } }

let muted = readMuted();
let ctx = null, master = null, sfxBus = null, musicBus = null, comp = null, noiseBuf = null;
let active = 0;
let musicOn = false;
let timer = null;
let nextStepT = 0, stepIndex = 0;
let scene = { state: 'title', paused: false };
let starCount = 0, lastStarT = -Infinity;
let listening = false;
let lastCrackT = -Infinity;
let lastFlipT = -Infinity;
const FLIP_GAP = 0.12;

function ensureContext() {
  if (ctx) return ctx;
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  try {
    const c = new Ctor();
    const cp = c.createDynamicsCompressor();
    cp.threshold.value = -10; cp.knee.value = 6; cp.ratio.value = 12;
    cp.attack.value = 0.003; cp.release.value = 0.25;
    const m = c.createGain(); m.gain.value = muted ? 0 : MASTER_LEVEL;
    const sfx = c.createGain(); sfx.gain.value = 1;
    const mus = c.createGain(); mus.gain.value = 0;
    sfx.connect(m); mus.connect(m);
    m.connect(cp); cp.connect(c.destination);
    ctx = c; comp = cp; master = m; sfxBus = sfx; musicBus = mus;
  } catch {
    ctx = null;
    return null;
  }
  return ctx;
}

function listen() {
  if (listening) return;
  listening = true;
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && ctx && ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
    });
  }
  // M key is handled once, by input.js -> main.js toggleMute (which also persists the choice).
}
listen();

function wantMusic() { return !scene.paused && (scene.state === 'title' || scene.state === 'play'); }

function setMusicOn(want) {
  if (!ctx || want === musicOn) return;
  musicOn = want;
  const now = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setTargetAtTime(want ? MUSIC_LEVEL : 0, now, want ? 0.8 : 0.25);
  if (want) startTimer();
}

function applyMute() {
  if (!ctx) return;
  master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.03);
}

// Synthesis helpers. All times are absolute AudioContext times.
function voice(node) {
  active++;
  node.onended = () => { active = Math.max(0, active - 1); };
}

function shape(g, at, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function tone({ at, f, f2, type = 'sine', peak = 0.2, attack = 0.005, decay = 0.2, bus = null }) {
  const c = ctx;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, at);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, at + attack + decay);
  const g = c.createGain();
  shape(g, at, peak, attack, decay);
  osc.connect(g); g.connect(bus || sfxBus);
  osc.start(at); osc.stop(at + attack + decay + 0.05);
  voice(osc);
}

function noiseBuffer() {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.5);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function noise({ at, type = 'bandpass', f1, f2, q = 1, peak = 0.2, attack = 0.005, decay = 0.15 }) {
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer();
  const flt = c.createBiquadFilter();
  flt.type = type;
  flt.Q.setValueAtTime(q, at);
  flt.frequency.setValueAtTime(f1, at);
  if (f2) flt.frequency.exponentialRampToValueAtTime(f2, at + attack + decay);
  const g = c.createGain();
  shape(g, at, peak, attack, decay);
  src.connect(flt); flt.connect(g); g.connect(sfxBus);
  src.start(at, Math.random() * 0.3);
  src.stop(at + attack + decay + 0.05);
  voice(src);
}

// Music bed: soft sine pads under a triangle arpeggio, Am-F-C-G at 88 BPM.
function padChord(chord, at, dur) {
  for (const f of chord.pad) {
    const c = ctx;
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, at);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, at);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(PAD_PEAK, at + 1.5);
    g.gain.setValueAtTime(PAD_PEAK, at + dur - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 1.0);
    osc.connect(lp); lp.connect(g); g.connect(musicBus);
    osc.start(at); osc.stop(at + dur + 1.1);
    voice(osc);
  }
}

function arpNote(f, at) {
  const c = ctx;
  const osc = c.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(f, at);
  const g = c.createGain();
  shape(g, at, ARP_PEAK, 0.02, STEP * 1.2);
  osc.connect(g); g.connect(musicBus);
  osc.start(at); osc.stop(at + 0.02 + STEP * 1.2 + 0.05);
  voice(osc);
}

function musicStep(at, i) {
  const chord = CHORDS[Math.floor(i / CHORD_STEPS) % CHORDS.length];
  const pos = i % CHORD_STEPS;
  if (pos === 0) padChord(chord, at, CHORD_STEPS * STEP);
  arpNote(chord.arp[ARP_PATTERN[pos]], at);
}

function scheduleMusic() {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (!musicOn) { nextStepT = now + 0.05; return; }
  if (nextStepT < now) nextStepT = now + 0.05;
  while (nextStepT < now + LOOKAHEAD) {
    musicStep(nextStepT, stepIndex++);
    nextStepT += STEP;
  }
}

function startTimer() {
  if (timer !== null || typeof setInterval !== 'function') return;
  timer = setInterval(scheduleMusic, 120);
  timer?.unref?.();
}

function playNow(name, info, level) {
  const now = ctx.currentTime;
  const lv = comboLevel(info, level);
  switch (name) {
    case 'fling':
      noise({ at: now, f1: 300, f2: 1800, q: 0.8, peak: 0.12, decay: 0.22 });
      tone({ at: now, f: 260, f2: 520, peak: 0.08, decay: 0.18 });
      break;
    case 'catch': {
      const step = 2 + Math.min(Math.max(lv, 0), 10);   // pitch climbs with the chain
      const f = pentatonicHz(step);
      tone({ at: now, f, f2: f * 1.25, type: 'triangle', peak: 0.22, decay: 0.22 });
      tone({ at: now, f: pentatonicHz(step + 5), peak: 0.06, decay: 0.25 });
      break;
    }
    case 'graze':
      tone({ at: now, f: 1600, f2: 2100, type: 'triangle', peak: 0.08, decay: 0.05 });
      break;
    case 'star': {
      if (now - lastStarT > STAR_RESET_GAP) starCount = 0;
      lastStarT = now;
      const f = pentatonicHz(5 + Math.min(starCount, 9));  // climbs the pentatonic scale, holds at the top
      starCount++;
      tone({ at: now, f, peak: 0.18, decay: 0.35 });
      tone({ at: now, f: f * 2, peak: 0.07, decay: 0.5 });
      break;
    }
    case 'crack': {
      // planet cracking before it breaks: five short bandpassed snaps at irregular offsets, plus a low creak. ~0.66 s.
      [[0, 2400], [0.11, 3100], [0.19, 1900], [0.33, 2800], [0.52, 3500]].forEach(([t, f]) =>
        noise({ at: now + t, type: 'bandpass', f1: f, q: 2.5, peak: 0.2, attack: 0.002, decay: 0.035 }));
      tone({ at: now + 0.04, f: 150, f2: 95, type: 'sine', peak: 0.1, attack: 0.12, decay: 0.45 });
      break;
    }
    case 'flip': // soft double tick, quiet: a light reversing click
      tone({ at: now, f: 900, f2: 700, type: 'triangle', peak: 0.06, decay: 0.04 });
      tone({ at: now + 0.045, f: 1200, f2: 1000, type: 'triangle', peak: 0.05, decay: 0.05 });
      break;
    case 'crumble':
      noise({ at: now, type: 'lowpass', f1: 900, f2: 120, q: 0.7, peak: 0.35, attack: 0.02, decay: 0.7 });
      tone({ at: now, f: 90, f2: 45, peak: 0.3, decay: 0.6 });
      break;
    case 'hit':
      tone({ at: now, f: 180, f2: 45, peak: 0.4, decay: 0.35 });
      noise({ at: now, type: 'lowpass', f1: 1200, f2: 200, q: 0.7, peak: 0.25, decay: 0.25 });
      break;
    case 'gameover':
      setMusicOn(false);
      starCount = 0;
      [7, 5, 2].forEach((s, i) => tone({ at: now + i * 0.18, f: pentatonicHz(s), type: 'triangle', peak: 0.22, decay: 0.5 }));
      break;
    case 'combo': {
      const step = 2 + Math.min(Math.max(lv, 0), 10);
      tone({ at: now, f: pentatonicHz(step), type: 'triangle', peak: 0.18, decay: 0.2 });
      tone({ at: now + 0.06, f: pentatonicHz(step + 2), type: 'triangle', peak: 0.18, decay: 0.2 });
      break;
    }
    case 'rescue': {
      // second wind: soft rising swell (0.6 s, matches the ease back into orbit), distinct from the catch ping
      tone({ at: now, f: 196, f2: 392, type: 'sine', peak: 0.2, attack: 0.15, decay: 0.55 });
      tone({ at: now + 0.08, f: 294, f2: 588, type: 'triangle', peak: 0.1, attack: 0.15, decay: 0.55 });
      noise({ at: now, f1: 400, f2: 2400, q: 0.6, peak: 0.05, attack: 0.2, decay: 0.45 });
      break;
    }
    case 'refill':
      // shield recharged: two quick high blips
      tone({ at: now, f: 1320, peak: 0.12, decay: 0.07 });
      tone({ at: now + 0.08, f: 1760, peak: 0.12, decay: 0.12 });
      break;
    default:
      break;
  }
}

export const audio = {
  play(name, info, level) {
    try {
      if (!NAMES.includes(name) || !ctx || muted) return;
      if (active > MAX_VOICES) return;
      if (name === 'crack') {
        const t = ctx.currentTime;
        if (t - lastCrackT < CRACK_GAP) return;
        lastCrackT = t;
      }
      if (name === 'flip') {
        const t = ctx.currentTime;
        if (t - lastFlipT < FLIP_GAP) return;
        lastFlipT = t;
      }
      playNow(name, info, level);
    } catch { /* audio must never break gameplay */ }
  },
  unlock() {
    try {
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') c.resume?.()?.catch?.(() => {});
      setMusicOn(wantMusic());
    } catch { /* ignore */ }
  },
  setScene(state, paused) {
    scene = { state, paused: !!paused };
    if (state === 'title') starCount = 0;
    try { setMusicOn(wantMusic()); } catch { /* ignore */ }
  },
  setMuted(m) {
    muted = !!m;
    writeMuted(muted);
    try { applyMute(); } catch { /* ignore */ }
  },
  toggleMute() { audio.setMuted(!muted); },
  isMuted() { return muted; },
  debugStatus() {
    return { hasContext: !!ctx, state: ctx ? ctx.state : null, musicOn, muted, voices: active };
  },
};
