// Pure feel helpers: particle pool, slot pools, hit-stop, camera lead, palette, easing. No DOM, unit tested.
// Everything here is preallocated or allocation-free per call so the render hot path stays GC-quiet.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// Ease out with overshoot: 0 -> 1 with a small bounce past 1 (pop-in feel).
export function easeOutBack(t, s = 1.70158) {
  const u = clamp(t, 0, 1) - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

// Combo pop-in scale: bigger chains pop bigger (x1 -> 1.0 base, x8 -> 2.2 base), 0.2 s overshoot.
export function popBase(mult) { return clamp(1 + 0.17 * (Math.max(1, mult) - 1), 1, 2.2); }
export function popScale(t, mult, dur = 0.2) { return popBase(mult) * (0.3 + 0.7 * easeOutBack(t / dur)); }

// Trail: more samples and thicker head as the spark speeds up (orbit ~240 px/s, fling 520-680).
export function speedNorm(speed, top = 700) { return clamp(speed / top, 0, 1); }
export function trailLength(speed, min = 8, max = 44) { return Math.round(lerp(min, max, speedNorm(speed))); }
export function trailWidth(speed, min = 5, max = 9) { return lerp(min, max, speedNorm(speed)); }

// Shake magnitude with linear decay; reduced motion or toggle off gives exactly 0.
export function shakeMag(mag, t, dur, enabled = true) {
  if (!enabled || t <= 0 || dur <= 0) return 0;
  return mag * Math.min(1, t / dur);
}

// Pool of fixed slots with an active flag; acquire() returns null when full (cap, never grows).
export function createSlots(max, make) {
  const items = [];
  for (let i = 0; i < max; i++) { const o = make(); o.active = false; items.push(o); }
  return {
    items,
    acquire() { for (let i = 0; i < max; i++) if (!items[i].active) { items[i].active = true; return items[i]; } return null; },
    clear() { for (let i = 0; i < max; i++) items[i].active = false; },
    count() { let c = 0; for (let i = 0; i < max; i++) if (items[i].active) c++; return c; },
  };
}

// Struct-of-arrays particle pool. kind 0 = additive glow dot, 1 = rotating fragment. col indexes a render-side table.
export function createPool(max) {
  const P = {
    max, n: 0,
    x: new Float32Array(max), y: new Float32Array(max), vx: new Float32Array(max), vy: new Float32Array(max),
    life: new Float32Array(max), span: new Float32Array(max), size: new Float32Array(max),
    rot: new Float32Array(max), vr: new Float32Array(max), kind: new Uint8Array(max), col: new Uint8Array(max),
    spawn(x, y, vx, vy, life, size, kind, col, vr = 0) {
      if (P.n >= max) return -1;
      const i = P.n++;
      P.x[i] = x; P.y[i] = y; P.vx[i] = vx; P.vy[i] = vy; P.life[i] = life; P.span[i] = life;
      P.size[i] = size; P.kind[i] = kind; P.col[i] = col; P.rot[i] = 0; P.vr[i] = vr;
      return i;
    },
    // Radial burst. rnd injected for tests; countScale thins bursts under reduced motion.
    burst(x, y, n, speed, life, size, kind, col, rnd = Math.random, countScale = 1) {
      const c = Math.max(0, Math.round(n * countScale));
      for (let k = 0; k < c; k++) {
        const a = rnd() * TAU, v = speed * (0.3 + rnd() * 0.7);
        const i = P.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, life * (0.6 + rnd() * 0.4), size * (0.6 + rnd()), kind, col, (rnd() - 0.5) * 12);
        if (i < 0) break;
      }
    },
    update(dt, drag = 2.5, gravity = 0) {
      const f = Math.exp(-drag * dt);
      let i = 0;
      while (i < P.n) {
        P.life[i] -= dt;
        if (P.life[i] <= 0) { // swap-remove: order is irrelevant
          const l = --P.n;
          if (i !== l) {
            P.x[i] = P.x[l]; P.y[i] = P.y[l]; P.vx[i] = P.vx[l]; P.vy[i] = P.vy[l]; P.life[i] = P.life[l]; P.span[i] = P.span[l];
            P.size[i] = P.size[l]; P.rot[i] = P.rot[l]; P.vr[i] = P.vr[l]; P.kind[i] = P.kind[l]; P.col[i] = P.col[l];
          }
          continue;
        }
        P.vx[i] *= f; P.vy[i] = P.vy[i] * f + gravity * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.rot[i] += P.vr[i] * dt;
        i++;
      }
    },
    clear() { P.n = 0; },
  };
  return P;
}

// Hit-stop: trigger(seconds, scale) slows time for a short window; step(realDt) returns the time scale.
export function createHitStop() {
  const H = {
    left: 0, scale: 1,
    trigger(sec, scale = 0.12) { if (sec > H.left) { H.left = sec; H.scale = scale; } },
    step(dt) { if (H.left > 0) { H.left -= dt; return H.scale; } return 1; },
    clear() { H.left = 0; },
  };
  return H;
}

// Camera lead: smoothly offsets the view ahead of the spark's velocity; eases back to 0 in orbit.
export function leadStep(lead, vx, vy, dt, max = 140, gain = 0.22, rate = 3.2) {
  const sp = Math.hypot(vx, vy);
  const m = sp > 1 ? Math.min(max, sp * gain) / sp : 0;
  const k = 1 - Math.exp(-rate * dt);
  lead.x += (vx * m - lead.x) * k;
  lead.y += (vy * m - lead.y) * k;
  return lead;
}

// Palette by level: cool indigo at 0 drifting through violet to a warm magenta/amber dusk at 12.
export const quantLevel = (level) => Math.round(clamp(level, 0, 12) * 4) / 4;
export function paletteAt(level) {
  const q = quantLevel(level), u = q / 12;
  const hue = lerp(228, 330, u);
  return {
    q, hueShift: Math.round(lerp(0, 70, u)),
    top: `hsl(${hue.toFixed(0)},55%,${lerp(8, 13, u).toFixed(1)}%)`,
    bot: `hsl(${(hue - 18).toFixed(0)},60%,${lerp(3.5, 6, u).toFixed(1)}%)`,
    star: `hsl(${(hue - 30).toFixed(0)},60%,88%)`,
  };
}

// Parallax layers (far -> near): factor of camera motion, star size, alpha, stars per cell, twinkle speed.
export const STAR_LAYERS = Object.freeze([
  { f: 0.04, size: 0.9, a: 0.30, n: 4, tw: 0.6 },
  { f: 0.10, size: 1.3, a: 0.45, n: 3, tw: 0.9 },
  { f: 0.22, size: 1.8, a: 0.65, n: 2, tw: 1.3 },
  { f: 0.42, size: 2.6, a: 0.85, n: 1, tw: 1.8 },
]);
