// Seeded procedural world. Planet i is generated from planet i-1 plus the RNG stream, strictly in order,
// so the same seed always gives the same world no matter how it is requested.
import { C } from './config.js';
import { createRng } from './rng.js';
import { levelFor, paramsFor } from './difficulty.js';
import { rayCircleEntry, pointSegDist, orbitPos, tangentVel } from './physics.js';

const DEG = Math.PI / 180;
const SAMPLES = 72;
const MIN_PATHS = 6;
const MAX_HEADING = 40 * DEG;

// Tangent launch angles (from the orbit around `from`) that reach `to`'s ring without touching a rock.
export function reachableAngles(from, to, dir, rocks = []) {
  const R = from.r + C.ORBIT_OFFSET, ring = to.r + to.band, out = [];
  for (let k = 0; k < SAMPLES; k++) {
    const th = (k / SAMPLES) * Math.PI * 2;
    const p = orbitPos(from.x, from.y, th, R);
    const { vx, vy } = tangentVel(th, dir, 1);
    const t = rayCircleEntry(p.x, p.y, vx, vy, to.x, to.y, ring);
    if (t === null || t > C.VOID_DIST - R) continue;
    const ex = p.x + vx * t, ey = p.y + vy * t;
    if (rocks.some((r) => pointSegDist(r.x, r.y, p.x, p.y, ex, ey) <= r.r + C.SPARK_R)) continue;
    out.push({ th, p, v: { x: vx, y: vy }, t, miss: pointSegDist(to.x, to.y, p.x, p.y, p.x + vx * (t + ring), p.y + vy * (t + ring)) });
  }
  return out;
}
// The launch that aims best at the planet centre; used for stars and as the nominal path.
export const bestAim = (list) => list.reduce((b, c) => (!b || c.miss < b.miss ? c : b), null);
export const reachable = (from, to, dir, rocks) => reachableAngles(from, to, dir, rocks).length;

export function asteroidPos(a, t) {
  const s = a.amp * Math.sin(a.omega * t + a.phase);
  return { x: a.bx + a.ax * s, y: a.by + a.ay * s };
}

// Comet: idle -> warn (0.8 s streak) -> fly (crosses its pass point 1 s after firing) -> done.
export function cometState(c, t) {
  if (c.fireAt == null || t < c.fireAt - C.COMET_WARN) return { phase: 'idle' };
  if (t < c.fireAt) return { phase: 'warn' };
  const u = t - c.fireAt - 1.0;
  if (u > 1.0) return { phase: 'done' };
  const s = u * C.COMET_SPEED;
  const head = { x: c.px + c.dx * s, y: c.py + c.dy * s };
  const tail = { x: head.x - c.dx * C.COMET_TAIL, y: head.y - c.dy * C.COMET_TAIL };
  return { phase: 'fly', head, tail };
}

// Sliding window over an append-only list addressed by absolute index. Dropped indexes read as undefined
// and their storage is freed, so memory stays bounded; view.length is the number of LIVE entries.
export function windowed() {
  let base = 0; const live = [];
  const view = new Proxy(live, {
    get(t, k, r) { if (typeof k === 'string' && /^\d+$/.test(k)) return t[Number(k) - base]; return Reflect.get(t, k, r); },
  });
  return {
    view, push: (x) => { live.push(x); },
    count: () => base + live.length,
    dropBefore(i) { const n = Math.min(i, base + live.length) - base; if (n > 0) { live.splice(0, n); base += n; } },
  };
}

export function createWorld(seed) {
  const rng = createRng(seed);
  const planetWin = windowed(), gapWin = windowed();
  const world = { seed, startX: 0, planets: planetWin.view, gaps: gapWin.view, get count() { return planetWin.count(); } };
  gapWin.push(null);
  let rockSeen = false;

  planetWin.push({ id: 0, x: 0, y: 0, r: 70, band: 80, ring: true, crumble: null, age: 0, gone: false, caught: false, heading: 0 });

  function makeGap(i, prev, teach, p) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const heading = teach ? 0 : Math.max(-MAX_HEADING, Math.min(MAX_HEADING, prev.heading + rng.float(-35 * DEG, 35 * DEG)));
      const r = teach ? 70 : Math.max(40, Math.min(90, p.r * rng.float(0.85, 1.1)));
      let gap = teach ? 245 : p.gap * rng.float(0.85, 1.15);
      gap = Math.max(gap, prev.r + r + C.ORBIT_OFFSET + Math.max(prev.band, p.band) + 1); // orbit must clear the next ring
      const planet = {
        id: i, x: prev.x + Math.cos(heading) * gap, y: prev.y + Math.sin(heading) * gap, r, band: p.band, ring: true,
        crumble: teach ? null : p.crumble, age: 0, gone: false, caught: false, heading,
      };
      const side = teach ? 1 : rng.sign();
      const wantRock = !teach && p.rock > 0 && (!rockSeen || rng.chance(p.rock));
      const rocks = [];
      if (wantRock) {
        const base = pathOf(prev, planet, side, []);
        if (base) {
          const rr = rng.float(24, 38);
          const m = along(base, 0.55);
          // push the rock to the outer side of the path so it never sits between the planets
          const mx = (prev.x + planet.x) / 2, my = (prev.y + planet.y) / 2;
          let ox = m.x - mx, oy = m.y - my; const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
          const off = rr + C.SPARK_R + rng.float(3, 22);
          rocks.push({ id: `rock${i}`, x: m.x + ox * off, y: m.y + oy * off, r: rr, ring: false, kind: 'rock', grazed: false });
        }
      }
      if (rocks.some((r) => !clearOfOrbits(prev, planet, r.x, r.y, r.r))) continue;
      const ok = [1, -1].every((d) => reachable(prev, planet, d, rocks) >= MIN_PATHS);
      if (!ok) continue;
      if (rocks.length) rockSeen = true;
      return { planet, gap: buildGap(prev, planet, side, rocks, teach, p) };
    }
    // fallback: plain straight gap with no extras
    const planet = { id: i, x: prev.x + p.gap + prev.r, y: prev.y, r: 70, band: p.band, ring: true, crumble: teach ? null : p.crumble, age: 0, gone: false, caught: false, heading: 0 };
    return { planet, gap: { stars: [], rocks: [], asteroid: null, comet: null } };
  }

  // True when a circle (x,y,rad) stays outside both orbit circles, so an orbiting spark is never ambushed.
  function clearOfOrbits(a, b, x, y, rad) {
    return [a, b].every((p) => Math.hypot(x - p.x, y - p.y) >= p.r + C.ORBIT_OFFSET + rad + C.SPARK_R + 3);
  }
  function pathOf(from, to, side, rocks) {
    return bestAim(reachableAngles(from, to, side, rocks));
  }
  const along = (path, f) => ({ x: path.p.x + path.v.x * path.t * f, y: path.p.y + path.v.y * path.t * f, v: path.v });

  function buildGap(from, to, side, rocks, teach, p) {
    const path = pathOf(from, to, side, rocks);
    const gap = { stars: [], rocks, asteroid: null, comet: null };
    if (!path) return gap;
    const n = Math.min(rng.int(3, 5), Math.max(1, Math.floor((path.t * 0.6) / 28) + 1)); // keep stars ~28 px apart
    for (let k = 0; k < n; k++) {
      const f = 0.25 + (0.6 * k) / Math.max(1, n - 1);
      const q = along(path, f);
      if (rocks.some((r) => Math.hypot(q.x - r.x, q.y - r.y) < r.r + C.STAR_R + 6)) continue;
      gap.stars.push({ x: q.x, y: q.y, got: false });
    }
    const wantAst = rng.chance(p.asteroid), wantComet = rng.chance(p.comet);
    if (!teach && wantAst) {
      const q = along(path, rng.float(0.4, 0.7)); let amp = rng.float(50, 90);
      const speed = rng.float(30, 90), o = rng.float(-25, 25), phase = rng.float(0, 6.28), ar = rng.float(12, 22);
      const nx = -q.v.y, ny = q.v.x, bx = q.x + nx * o, by = q.y + ny * o;
      const sweepClear = (m) => { for (let k = -12; k <= 12; k++) if (!clearOfOrbits(from, to, bx + nx * m * k / 12, by + ny * m * k / 12, ar)) return false; return true; };
      while (amp > 15 && !sweepClear(amp)) amp *= 0.8; // shrink the swing until it never reaches an orbit
      if (sweepClear(amp)) gap.asteroid = { bx, by, ax: nx, ay: ny, amp, omega: speed / amp, phase, r: ar };
    }
    if (!teach && wantComet) {
      const q = along(path, 0.5), a = Math.atan2(q.v.y, q.v.x) + Math.PI / 2 * rng.sign() + rng.float(-30, 30) * DEG;
      gap.comet = { px: q.x, py: q.y, dx: Math.cos(a), dy: Math.sin(a), delay: rng.float(0.8, 2.2), fireAt: null };
    }
    return gap;
  }

  world.ensure = (n) => {
    while (world.count <= n) {
      const i = world.count;
      const prev = world.planets[i - 1];
      const p = paramsFor(levelFor(prev.x - world.startX));
      const { planet, gap } = makeGap(i, prev, i < C.TEACH_PLANETS, p);
      planetWin.push(planet);
      gapWin.push(gap);
    }
  };
  world.discardBefore = (i) => { planetWin.dropBefore(i); gapWin.dropBefore(i); };
  return world;
}
