// Canvas renderer: procedural art only. Reads game state, never changes it (except consuming game.fx).
// Feel layer (trail, glow, bursts, shake, hit-stop, camera lead, palette) lives here and in fx.js.
// Perf rules: fixed pools (no growth), additive sprites instead of shadowBlur, no per-frame allocation in particle/trail/star loops.
import { C } from './config.js';
import { asteroidPos, cometState } from './world.js';
import { crumbleState } from './physics.js';
import { drawUI } from './ui.js';
import {
  TAU, clamp, createPool, createSlots, createHitStop, leadStep, popScale, trailLength, trailWidth,
  shakeMag, paletteAt, STAR_LAYERS,
} from './fx.js';

const hash = (a, b, c) => {
  let x = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const CELL = 260;
const TRAIL_MAX = 48;
const FONT = 'bold 26px system-ui, sans-serif';
// particle colour table: [r,g,b]; index used by fx pool `col`
const COLS = [[255, 240, 200], [140, 220, 255], [255, 220, 90], [255, 255, 255], [255, 90, 80], [190, 170, 150], [255, 170, 80]];
const WARM = 0, CYAN = 1, GOLD = 2, WHITE = 3, RED = 4, DUST = 5, EMBER = 6;
const FRAG_STYLE = COLS.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`);

function makeSprite(size, stops) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'), r = size / 2, grad = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return cv;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let shakeOn = true;
  try { shakeOn = localStorage.getItem('flingo.shake') !== '0'; } catch { /* default on */ }

  const R = {
    dpr: 1, w: 1000, h: 600, scale: 1, view: { w: 1000, h: 600 },
    reduced: !!(mq && mq.matches),
    shake: { t: 0, dur: 0.1, mag: 0 }, flash: { t: 0, a: 0, color: '255,60,60' },
    lowQ: false, last: 0, trailSim: null, palLevel: 0, drawMs: 0, stats: { particles: 0 },
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { R.reduced = e.matches; });

  const pool = createPool(520);
  const rings = createSlots(12, () => ({ x: 0, y: 0, t: 0, dur: 0.5, r0: 0, r1: 0, w: 3, style: '#fff', a: 1 }));
  const pops = createSlots(14, () => ({ x: 0, y: 0, t: 0, text: '', style: '#fff', mult: 1, rise: 40 }));
  const stop = createHitStop();
  const lead = { x: 0, y: 0 };
  const trail = { x: new Float32Array(TRAIL_MAX), y: new Float32Array(TRAIL_MAX), head: 0, count: 0, acc: 0 };
  const sprites = COLS.map((c) => makeSprite(64, [[0, `rgba(${c[0]},${c[1]},${c[2]},1)`], [0.25, `rgba(${c[0]},${c[1]},${c[2]},0.45)`], [1, `rgba(${c[0]},${c[1]},${c[2]},0)`]]));
  const hueSprites = new Array(12);
  const hueSprite = (hue) => {
    const k = Math.round((((hue % 360) + 360) % 360) / 30) % 12;
    return hueSprites[k] || (hueSprites[k] = makeSprite(64, [[0, `hsla(${k * 30},85%,65%,0.55)`], [0.4, `hsla(${k * 30},85%,60%,0.18)`], [1, `hsla(${k * 30},85%,60%,0)`]]));
  };
  let pal = paletteAt(0), bgGrad = null, bgKey = '', vignette = null;

  const motionOK = () => !R.reduced;
  const shakeEnabled = () => shakeOn && !R.reduced;
  R.setShake = (on) => { shakeOn = !!on; try { localStorage.setItem('flingo.shake', on ? '1' : '0'); } catch { /* ignore */ } };
  R.shakeEnabled = shakeEnabled;
  R.toggleShake = () => { R.setShake(!shakeOn); return shakeOn; };
  // Called by main with the real frame dt; returns the factor to scale simulation time by (hit-stop).
  R.timeScale = (dt) => stop.step(dt);

  R.resize = function resize() {
    R.dpr = Math.min(window.devicePixelRatio || 1, 3);
    R.w = Math.max(1, window.innerWidth); R.h = Math.max(1, window.innerHeight);
    canvas.width = Math.round(R.w * R.dpr); canvas.height = Math.round(R.h * R.dpr);
    canvas.style.width = R.w + 'px'; canvas.style.height = R.h + 'px';
    R.scale = Math.min(R.w / C.VIEW_W, R.h / C.VIEW_H);
    R.view = { w: R.w / R.scale, h: R.h / R.scale };
    bgKey = '';
    // vignette: tiny elliptical radial gradient stretched over the screen once per resize
    vignette = document.createElement('canvas'); vignette.width = 160; vignette.height = 90;
    const g = vignette.getContext('2d'), grad = g.createRadialGradient(80, 45, 28, 80, 45, 100);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,8,0.55)');
    g.fillStyle = grad; g.fillRect(0, 0, 160, 90);
    return R.view;
  };

  // ---------- effect spawners ----------
  const cnt = () => (R.reduced ? 0.5 : 1) * (R.lowQ ? 0.5 : 1);
  const ring = (x, y, r0, r1, dur, w, col, a = 1) => {
    const o = rings.acquire(); if (!o) return;
    o.x = x; o.y = y; o.t = 0; o.dur = dur; o.r0 = r0; o.r1 = r1; o.w = w; o.style = FRAG_STYLE[col]; o.a = a;
  };
  const popup = (x, y, text, style, mult = 1, rise = 40) => {
    const o = pops.acquire(); if (!o) return;
    o.x = x; o.y = y; o.t = 0; o.text = text; o.style = style; o.mult = mult; o.rise = rise;
  };
  const doShake = (mag, dur) => { if (shakeEnabled() && mag >= R.shake.mag * (R.shake.t / R.shake.dur || 0)) { R.shake.t = dur; R.shake.dur = dur; R.shake.mag = mag; } };
  const doFlash = (a, dur, color) => { if (R.reduced) return; R.flash.t = dur; R.flash.dur = dur; R.flash.a = a; R.flash.color = color; };
  const sparkle = (x, y, n, speed, life, size, col) => pool.burst(x, y, n, speed, life, size, 0, col, Math.random, cnt());
  const chunks = (x, y, n, speed, life, size, col) => pool.burst(x, y, n, speed, life, size, 1, col, Math.random, cnt());

  R.consume = function consume(events) {
    for (const e of events) {
      switch (e.type) {
        case 'fling': sparkle(e.x, e.y, 8, 140, 0.35, 5, WARM); ring(e.x, e.y, 6, 40, 0.22, 2, WARM, 0.6); break;
        case 'catch':
          ring(e.x, e.y, 80, 80 + 260 * 0.5, 0.5, 3, CYAN);
          ring(e.x, e.y, 60, 60 + 150, 0.32, 5, WHITE, 0.7);
          sparkle(e.x, e.y, 22, 240, 0.65, 7, CYAN); sparkle(e.x, e.y, 8, 120, 0.5, 9, WARM);
          doShake(4, 0.12);
          if (e.points) popup(e.x, e.y - 110, '+' + e.points, 'rgb(200,240,255)', Math.max(1, e.mult || 1) > 1 ? 1.15 : 1);
          break;
        case 'secondwind':
          ring(e.x, e.y, 80, 340, 0.6, 4, CYAN); sparkle(e.x, e.y, 26, 260, 0.7, 7, CYAN); doFlash(0.15, 0.2, '143,227,255');
          break;
        case 'shieldrefill':
          ring(e.x, e.y, 60, 200, 0.4, 3, CYAN, 0.8); sparkle(e.x, e.y, 10, 150, 0.5, 6, WHITE);
          break;
        case 'combo':
          popup(e.x, e.y - 150, 'x' + e.mult, 'rgb(255,210,90)', 1.6 * (e.mult || 2) / 2 + 0.2, 55);
          sparkle(e.x, e.y - 130, 6 + 2 * (e.mult || 2), 200, 0.6, 7, GOLD);
          break;
        case 'graze':
          sparkle(e.x, e.y, 18, 200, 0.4, 6, WHITE); sparkle(e.x, e.y, 6, 90, 0.5, 14, GOLD);
          ring(e.x, e.y, 6, 46, 0.25, 2, WHITE, 0.8);
          if (motionOK()) stop.trigger(0.075, 0.12); // hit-stop, 75 ms inside the 60-90 ms window
          doFlash(0.12, 0.12, '255,255,255');
          popup(e.x, e.y - 30, 'GRAZE +' + e.points, 'rgb(255,255,255)');
          break;
        case 'star':
          sparkle(e.x, e.y, 14, 170, 0.55, 6, GOLD); sparkle(e.x, e.y, 4, 60, 0.45, 16, WHITE);
          ring(e.x, e.y, 4, 34, 0.3, 2, GOLD, 0.8);
          popup(e.x, e.y - 20, '+10', 'rgb(255,225,110)', 1, 50);
          break;
        case 'crumble':
          chunks(e.x, e.y, 16, 280, 1.0, 9, DUST); sparkle(e.x, e.y, 22, 200, 0.8, 9, DUST); sparkle(e.x, e.y, 8, 140, 0.5, 8, EMBER);
          ring(e.x, e.y, (e.r || 60) * 0.6, (e.r || 60) * 2.2, 0.45, 4, DUST, 0.6);
          doShake(6, 0.3);
          break;
        case 'chainlost': popup(e.x, e.y - 30, 'chain lost', 'rgb(255,140,140)'); break;
        case 'hit':
          // game-over spark explosion
          sparkle(e.x, e.y, 70, 420, 1.0, 8, WARM); sparkle(e.x, e.y, 30, 300, 0.9, 9, RED); sparkle(e.x, e.y, 16, 180, 0.8, 14, WHITE);
          chunks(e.x, e.y, 18, 360, 0.9, 5, EMBER);
          ring(e.x, e.y, 8, 190, 0.5, 5, WHITE, 0.9); ring(e.x, e.y, 8, 320, 0.8, 3, RED, 0.7);
          doShake(8, 0.4); doFlash(0.35, 0.25, '255,40,40');
          break;
        case 'gameover': ring(e.x || 0, e.y || 0, 0, 0, 0.01, 1, WHITE, 0); break; // no-op marker (UI handles the screen)
        default: break;
      }
    }
  };

  // ---------- background ----------
  function drawBackground() {
    const key = pal.q + ':' + R.h;
    if (key !== bgKey) { bgKey = key; bgGrad = ctx.createLinearGradient(0, 0, 0, R.h); bgGrad.addColorStop(0, pal.top); bgGrad.addColorStop(1, pal.bot); }
    ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, R.w, R.h);
  }

  function drawStarfield(cx, cy, now) {
    const tw = motionOK() ? now : 0;
    for (let li = 0; li < STAR_LAYERS.length; li++) {
      const L = STAR_LAYERS[li];
      const ox = cx * L.f, oy = cy * L.f;
      const x0 = Math.floor((ox - R.view.w / 2) / CELL), x1 = Math.floor((ox + R.view.w / 2) / CELL);
      const y0 = Math.floor((oy - R.view.h / 2) / CELL), y1 = Math.floor((oy + R.view.h / 2) / CELL);
      ctx.fillStyle = li < 2 ? pal.star : '#fff';
      const per = R.lowQ && li < 2 ? L.n : L.n * 2, lt = 0.8 + 0.2 * Math.sin(tw * L.tw); // layer-wide twinkle: no per-star trig
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = 0; k < per; k++) {
        const px = (i + hash(i, j, k * 2)) * CELL - ox, py = (j + hash(i, j, k * 2 + 1)) * CELL - oy;
        const h = hash(i, j, k + 99); // brightness and size share one hash: bigger stars are brighter (depth cue)
        ctx.globalAlpha = L.a * (0.5 + 0.5 * h) * lt;
        const s = L.size * (0.6 + h) * R.scale;
        ctx.fillRect(px * R.scale + R.w / 2, py * R.scale + R.h / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }

  // additive sprite helper
  function glow(img, x, y, rad, a) { ctx.globalAlpha = a; ctx.drawImage(img, x - rad, y - rad, rad * 2, rad * 2); }

  // ---------- world objects ----------
  function drawPlanet(p, t, current) {
    const cs = crumbleState(p.age, p.crumble);
    const ratio = p.crumble ? p.age / p.crumble : 0;
    let x = p.x, y = p.y, sc = 1;
    if (cs.warning && motionOK()) { x += Math.sin(t * 70) * 3 * cs.t; y += Math.cos(t * 83) * 3 * cs.t; sc = 1 - 0.18 * cs.t; } else if (cs.warning) sc = 1 - 0.18 * cs.t;
    const r = p.r * sc, hue = (p.id * 47 + 200 + pal.hueShift) % 360;
    // soft additive halo (replaces shadowBlur: much cheaper on phones)
    ctx.globalCompositeOperation = 'lighter'; if (!R.lowQ) glow(hueSprite(hue), x, y, r * 1.8, 1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // gravity ring
    const pulse = 0.5 + 0.5 * Math.sin(t * 2 + p.id);
    ctx.save();
    ctx.strokeStyle = `hsla(${hue},80%,70%,${0.22 + 0.12 * pulse})`; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 12; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + p.band, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    if (current) { ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + C.ORBIT_OFFSET, 0, TAU); ctx.stroke(); }
    // body
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    const sat = 70 - 30 * Math.max(0, ratio - 0.5);
    g.addColorStop(0, `hsl(${hue},${sat}%,72%)`); g.addColorStop(1, `hsl(${hue},${sat}%,28%)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // cracks grow and glow as the planet ages toward crumbling
    const tell = p.crumble ? clamp((ratio - 0.3) / 0.7, 0, 1) : 0;
    if (tell > 0) {
      const n = 3 + Math.floor(tell * 4);
      for (let pass = 0; pass < 2; pass++) {
        if (pass === 1 && !cs.warning) break;
        ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
        ctx.strokeStyle = pass ? 'rgb(255,150,70)' : 'rgb(20,10,10)';
        ctx.globalAlpha = pass ? 0.35 + 0.5 * cs.t : 0.2 + 0.6 * tell;
        ctx.lineWidth = pass ? 3 : 2; ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const ext = clamp(tell * 1.3 - k * 0.08, 0.15, 1), a0 = hash(p.id, k, 3) * TAU;
          let px = x + Math.cos(a0) * r * 0.12, py = y + Math.sin(a0) * r * 0.12;
          ctx.moveTo(px, py);
          for (let s = 1; s <= 3; s++) {
            const a = a0 + (hash(p.id, k * 5 + s, 4) - 0.5) * 0.7, rr = r * (0.12 + 0.85 * ext * (s / 3));
            px = x + Math.cos(a) * rr; py = y + Math.sin(a) * rr; ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    // equatorial ring band for character
    ctx.strokeStyle = `hsla(${hue},60%,85%,0.35)`; ctx.lineWidth = 3; ctx.beginPath();
    ctx.ellipse(x, y, r * 1.35, r * 0.32, -0.4 + hash(p.id, 1, 1) * 0.8, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawRock(r, t, spark) {
    const d = Math.hypot(spark.x - r.x, spark.y - r.y) - r.r;
    if (d < 140) { ctx.strokeStyle = `rgba(255,255,255,${0.12 + 0.1 * Math.sin(t * 6)})`; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(r.x, r.y, r.r + C.SPARK_R + C.GRAZE, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    const g = ctx.createRadialGradient(r.x - r.r * 0.4, r.y - r.r * 0.4, 2, r.x, r.y, r.r);
    g.addColorStop(0, '#8a8478'); g.addColorStop(1, '#2c2a30');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let k = 0; k < 3; k++) { const a = hash(Math.round(r.x), k, 5) * TAU, rr = r.r * 0.55 * hash(k, 2, 9); ctx.beginPath(); ctx.arc(r.x + Math.cos(a) * rr, r.y + Math.sin(a) * rr, r.r * 0.14, 0, TAU); ctx.fill(); }
  }

  function drawAsteroid(a, pos, t) {
    const seed = Math.round(a.bx) + Math.round(a.by);
    ctx.save(); ctx.translate(pos.x, pos.y); ctx.rotate(t * 0.6 + seed);
    ctx.beginPath();
    for (let k = 0; k < 9; k++) { const rr = a.r * (0.7 + 0.45 * hash(seed, k, 4)); const an = (k / 9) * TAU; k ? ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : ctx.moveTo(rr, 0); }
    ctx.closePath(); ctx.fillStyle = '#5a4f4a'; ctx.strokeStyle = '#e0a070'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); ctx.restore();
  }

  function drawComet(c, t) {
    const s = cometState(c, t);
    if (s.phase === 'warn') {
      ctx.strokeStyle = `rgba(255,70,70,${0.3 + 0.4 * Math.abs(Math.sin(t * 18))})`; ctx.lineWidth = C.COMET_W; ctx.setLineDash([24, 16]);
      ctx.beginPath(); ctx.moveTo(c.px - c.dx * 800, c.py - c.dy * 800); ctx.lineTo(c.px + c.dx * 800, c.py + c.dy * 800); ctx.stroke(); ctx.setLineDash([]);
    } else if (s.phase === 'fly') {
      const g = ctx.createLinearGradient(s.tail.x, s.tail.y, s.head.x, s.head.y);
      g.addColorStop(0, 'rgba(255,120,60,0)'); g.addColorStop(1, 'rgba(255,230,180,0.95)');
      ctx.strokeStyle = g; ctx.lineWidth = C.COMET_W; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.tail.x, s.tail.y); ctx.lineTo(s.head.x, s.head.y); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.globalCompositeOperation = 'lighter'; glow(sprites[EMBER], s.head.x, s.head.y, 34, 1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.head.x, s.head.y, C.COMET_W / 2, 0, TAU); ctx.fill();
    }
  }

  function drawStar(s, t) {
    ctx.globalCompositeOperation = 'lighter'; glow(sprites[GOLD], s.x, s.y, 26, 0.7 + 0.2 * Math.sin(t * 4 + s.x)); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(t * 1.5 + s.x); ctx.fillStyle = '#ffd95a';
    ctx.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? 5 : 11, a = (k / 10) * TAU; k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(rr, 0); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // Spark trail: ring buffer, visible length and head width stretch with speed; drawn additive in two passes.
  function drawSpark(sim, speed) {
    const s = sim.spark, n = Math.min(trail.count, trailLength(speed));
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const wHead = trailWidth(speed), G = 8, per = Math.max(1, Math.ceil((n - 1) / G)); // batch segments: <=8 strokes per pass
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? 'rgb(255,245,215)' : 'rgb(255,170,70)';
      for (let g0 = 1; g0 < n; g0 += per) {
        const u = (g0 + per / 2) / n; // 0 tail -> 1 head
        ctx.globalAlpha = (pass ? 0.8 : 0.34) * u * u;
        ctx.lineWidth = (pass ? 0.45 : 1) * (1 + (wHead - 1) * u);
        ctx.beginPath();
        const gEnd = Math.min(n - 1, g0 + per); // overlap one point so groups join
        for (let i = g0 - 1; i <= gEnd; i++) {
          const ii = ((trail.head - n + i) % TRAIL_MAX + TRAIL_MAX) % TRAIL_MAX;
          if (i === g0 - 1) ctx.moveTo(trail.x[ii], trail.y[ii]); else ctx.lineTo(trail.x[ii], trail.y[ii]);
        }
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
    const pulse = 1 + (motionOK() ? 0.08 * Math.sin(sim.time * 14) : 0), sn = speedGlow(speed);
    glow(sprites[WARM], s.x, s.y, 34 * pulse * (1 + 0.25 * sn), 0.9);
    glow(sprites[EMBER], s.x, s.y, 56 * (1 + 0.3 * sn), 0.35);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, C.SPARK_R * 0.8, 0, TAU); ctx.fill();
  }
  const speedGlow = (sp) => clamp(sp / 700, 0, 1);

  R.draw = function draw(game, now) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const dt = Math.min(0.05, Math.max(0, now - R.last)); R.last = now;
    const sim = game.sim;
    if (R.trailSim !== sim) {
      R.trailSim = sim; pool.clear(); rings.clear(); pops.clear(); stop.clear(); trail.count = 0; trail.head = 0; trail.acc = 0;
      lead.x = lead.y = 0; R.shake.t = 0; R.flash.t = 0; R.palLevel = sim.level || 0;
    }
    R.consume(game.fx.splice(0));
    const sp = sim.spark, speed = sp.mode === 'orbit' ? C.ORBIT_SPEED * sp.orbitR : Math.hypot(sp.vx, sp.vy);

    // palette follows level smoothly
    R.palLevel += ((sim.level || 0) - R.palLevel) * Math.min(1, dt * 0.8);
    const q = paletteAt(R.palLevel); if (q.q !== pal.q) pal = q;

    // trail sampling (time based so length is frame-rate independent)
    if (game.state !== 'over' && !game.paused) {
      trail.acc += dt;
      if (trail.acc >= 1 / 90 || trail.count === 0) {
        trail.acc = 0;
        trail.x[trail.head % TRAIL_MAX] = sp.x; trail.y[trail.head % TRAIL_MAX] = sp.y; trail.head = (trail.head + 1) % (TRAIL_MAX * 1000);
        if (trail.count < TRAIL_MAX) trail.count++;
      }
    }
    // camera lead: smoothly look ahead of a flying spark
    if (motionOK() && game.state === 'play' && !game.paused) leadStep(lead, sp.mode === 'fling' ? sp.vx : 0, sp.mode === 'fling' ? sp.vy : 0, dt);
    else leadStep(lead, 0, 0, dt);

    pool.update(dt, 2.2, 0);
    for (let i = 0; i < pops.items.length; i++) { const o = pops.items[i]; if (o.active) { o.t += dt; if (o.t >= 1.1) o.active = false; } }
    for (let i = 0; i < rings.items.length; i++) { const o = rings.items[i]; if (o.active) { o.t += dt; if (o.t >= o.dur) o.active = false; } }
    if (R.shake.t > 0) R.shake.t -= dt;
    if (R.flash.t > 0) R.flash.t -= dt;

    const cam = sim.camera, cx = cam.x + lead.x, cy = cam.y + lead.y;
    const sk = shakeMag(R.shake.mag, R.shake.t, R.shake.dur, shakeEnabled());
    const shx = sk ? (Math.random() - 0.5) * 2 * sk : 0, shy = sk ? (Math.random() - 0.5) * 2 * sk : 0;
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    drawBackground();
    drawStarfield(cx, cy, now);

    ctx.setTransform(R.dpr * R.scale, 0, 0, R.dpr * R.scale, R.dpr * (R.w / 2 - cx * R.scale + shx), R.dpr * (R.h / 2 - cy * R.scale + shy));
    const w = sim.world, cur = sp.planetId, tm = sim.time;
    // tutorial hint: dotted tangent from the spark on the teaching planets (0-2)
    if (sp.mode === 'orbit' && cur < C.TEACH_PLANETS && game.state !== 'over') {
      const vx = -Math.sin(sp.angle) * sp.dir, vy = Math.cos(sp.angle) * sp.dir;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.setLineDash([2, 10]); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(sp.x + vx * 360, sp.y + vy * 360); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
    }
    for (let i = Math.max(0, cur - 3); i <= cur + 6; i++) {
      const p = w.planets[i]; if (p && !p.gone) drawPlanet(p, tm, i === cur);
      const gap = w.gaps[i];
      if (gap) {
        for (const r of gap.rocks) drawRock(r, tm, sp);
        for (const st of gap.stars) if (!st.got) drawStar(st, tm);
        if (gap.comet) drawComet(gap.comet, tm);
        if (gap.asteroid) drawAsteroid(gap.asteroid, asteroidPos(gap.asteroid, tm), tm);
      }
    }
    // shock rings (additive)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < rings.items.length; i++) {
      const o = rings.items[i]; if (!o.active) continue;
      const u = o.t / o.dur, e = 1 - (1 - u) * (1 - u);
      ctx.globalAlpha = o.a * (1 - u); ctx.strokeStyle = o.style; ctx.lineWidth = o.w * (1 - u * 0.6);
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r0 + (o.r1 - o.r0) * e, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (game.state !== 'over' || game.overT < 0.05) drawSpark(sim, speed);
    // particles: fragments first (opaque), then additive glow dots
    for (let i = 0; i < pool.n; i++) {
      if (pool.kind[i] !== 1) continue;
      const a = Math.max(0, pool.life[i] / pool.span[i]), sz = pool.size[i];
      ctx.globalAlpha = Math.min(1, a * 1.6); ctx.fillStyle = FRAG_STYLE[pool.col[i]];
      ctx.save(); ctx.translate(pool.x[i], pool.y[i]); ctx.rotate(pool.rot[i]); ctx.fillRect(-sz / 2, -sz * 0.35, sz, sz * 0.7); ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < pool.n; i++) {
      if (pool.kind[i] !== 0) continue;
      const a = pool.life[i] / pool.span[i], rad = pool.size[i] * (0.6 + 0.8 * a);
      glow(sprites[pool.col[i]], pool.x[i], pool.y[i], rad * 2, a);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // popups (pop in with overshoot; size scales with chain multiplier)
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,20,0.55)'; ctx.lineWidth = 5;
    for (let i = 0; i < pops.items.length; i++) {
      const p = pops.items[i]; if (!p.active) continue;
      const sc = p.mult === 1 ? popScale(p.t, 1) : popScale(p.t, 1) * p.mult;
      ctx.save(); ctx.translate(p.x, p.y - p.t * p.rise); ctx.scale(sc, sc);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.t - 0.6) / 0.5);
      ctx.strokeText(p.text, 0, 0); ctx.fillStyle = p.style; ctx.fillText(p.text, 0, 0); ctx.restore();
    }
    ctx.globalAlpha = 1;

    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    if (vignette) ctx.drawImage(vignette, 0, 0, R.w, R.h);
    if (R.flash.t > 0 && !R.reduced) { ctx.fillStyle = `rgba(${R.flash.color},${R.flash.a * (R.flash.t / (R.flash.dur || 0.25))})`; ctx.fillRect(0, 0, R.w, R.h); }
    drawUI(ctx, game, R.w, R.h, now);
    R.stats.particles = pool.n;
    if (t0) { // adaptive quality: halve particle counts, halos and far stars when drawing gets slow (phones)
      R.drawMs += (performance.now() - t0 - R.drawMs) * 0.05;
      if (!R.lowQ && R.drawMs > 6) R.lowQ = true; else if (R.lowQ && R.drawMs < 3.5) R.lowQ = false;
    }
  };
  return R;
}
