// Pure geometry and rules helpers. No DOM, no state; units are px and seconds.
import { C } from './config.js';

export const orbitPos = (cx, cy, angle, R) => ({ x: cx + Math.cos(angle) * R, y: cy + Math.sin(angle) * R });
export const advanceAngle = (angle, dir, dt) => angle + dir * C.ORBIT_SPEED * dt;
export const tangentVel = (angle, dir, speed) => ({ vx: -Math.sin(angle) * dir * speed, vy: Math.cos(angle) * dir * speed });
// +1 when angle increases along the velocity (clockwise on a y-down canvas), else -1.
export const orbitDir = (cx, cy, x, y, vx, vy) => ((x - cx) * vy - (y - cy) * vx >= 0 ? 1 : -1);

// Nearest-center ringed planet whose gravity ring contains (x,y). The source planet is locked out while lockLeft > 0.
export function findCatch(x, y, planets, srcId, lockLeft) {
  let best = null, bestD = Infinity;
  for (const p of planets) {
    if (!p || !p.ring || p.gone) continue;
    if (p.id === srcId && lockLeft > 0) continue;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= p.r + p.band && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

export function grazeState(x, y, rock) {
  const clear = Math.hypot(x - rock.x, y - rock.y) - rock.r - C.SPARK_R;
  if (clear <= 0) return 'hit';
  return clear <= C.GRAZE ? 'graze' : 'none';
}

export const circleHit = (x, y, c) => Math.hypot(x - c.x, y - c.y) <= c.r + C.SPARK_R;

export function pointSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export const capsuleHit = (x, y, head, tail, halfW) =>
  pointSegDist(x, y, tail.x, tail.y, head.x, head.y) <= halfW + C.SPARK_R;

export function crumbleState(age, time) {
  if (time == null) return { left: Infinity, warning: false, t: 0, done: false };
  const left = time - age;
  const warning = left <= C.CRUMBLE_WARN && left > 0;
  return { left, warning, t: warning ? 1 - left / C.CRUMBLE_WARN : 0, done: left <= 0 };
}

export function isVoid(x, y, planet, view) {
  if (Math.hypot(x - planet.x, y - planet.y) > C.VOID_DIST) return true;
  if (!view) return false;
  const m = C.OFFSCREEN;
  return x < view.left - m || x > view.right + m || y < view.top - m || y > view.bottom + m;
}

// First t >= 0 where the ray (unit d) enters the circle; 0 if it starts inside; null if it never does.
export function rayCircleEntry(px, py, dx, dy, cx, cy, R) {
  const fx = px - cx, fy = py - cy;
  const c = fx * fx + fy * fy - R * R;
  if (c <= 0) return 0;
  const b = fx * dx + fy * dy;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}
