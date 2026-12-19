// Pure simulation of one run: spark, world, combo, score, camera. Fixed dt in, events out. No DOM.
import { C } from './config.js';
import { createWorld, asteroidPos, cometState } from './world.js';
import { levelFor, paramsFor } from './difficulty.js';
import { createCombo, comboCatch, comboFling, comboTick, multiplier, catchPoints, grazePoints,
  STAR_POINTS, distancePoints } from './scoring.js';
import { orbitPos, advanceAngle, tangentVel, orbitDir, findCatch, grazeState, circleHit,
  capsuleHit, crumbleState, isVoid } from './physics.js';

const START_ANGLE = -Math.PI / 2 - 1.2;
const EASE_SPEED = 400; // px/s the spark settles onto its orbit radius after a catch

export function createSim({ seed, view }) {
  const world = createWorld(seed);
  world.ensure(8);
  const p0 = world.planets[0], R = p0.r + C.ORBIT_OFFSET;
  const q = orbitPos(p0.x, p0.y, START_ANGLE, R);
  const sim = {
    seed, world, view: { w: view.w, h: view.h }, time: 0, dead: false, deathReason: null,
    spark: { x: q.x, y: q.y, vx: 0, vy: 0, mode: 'orbit', angle: START_ANGLE, dir: 1, orbitR: R, planetId: 0, lock: 0 },
    combo: createCombo(), bonus: 0, forward: 0, level: 0, camBias: 0.4, camera: { x: 0, y: 0 },
  };
  p0.caught = true;
  snapCamera(sim);
  return sim;
}

export const scoreOf = (sim) => sim.bonus + distancePoints(sim.forward);
export function setView(sim, w, h) { sim.view.w = w; sim.view.h = h; }
export function viewRect(sim) {
  const hw = sim.view.w / 2, hh = sim.view.h / 2;
  return { left: sim.camera.x - hw, right: sim.camera.x + hw, top: sim.camera.y - hh, bottom: sim.camera.y + hh };
}
const camTarget = (sim) => {
  const p = sim.world.planets[sim.spark.planetId];
  const n = sim.world.planets[sim.spark.planetId + 1];
  const lean = n ? (sim.camBias ?? 0.4) * (n.y - p.y) : 0; // keep the next planet on screen
  return { x: p.x + 0.15 * sim.view.w, y: p.y + lean }; // current planet sits ~35% across the screen
};
function snapCamera(sim) { const t = camTarget(sim); sim.camera.x = t.x; sim.camera.y = t.y; }

function kill(sim, reason, ev) {
  sim.dead = true; sim.deathReason = reason;
  ev.push({ type: 'hit', x: sim.spark.x, y: sim.spark.y, reason });
}

function doFling(sim, ev, forced) {
  const s = sim.spark, v = tangentVel(s.angle, s.dir, paramsFor(sim.level).fling);
  s.vx = v.vx; s.vy = v.vy; s.mode = 'fling'; s.lock = C.LOCKOUT;
  comboFling(sim.combo);
  if (!forced) ev.push({ type: 'fling', x: s.x, y: s.y });
}

function doCatch(sim, planet, ev) {
  const s = sim.spark, w = sim.world;
  s.dir = orbitDir(planet.x, planet.y, s.x, s.y, s.vx, s.vy);
  s.angle = Math.atan2(s.y - planet.y, s.x - planet.x);
  s.orbitR = Math.hypot(s.x - planet.x, s.y - planet.y);
  s.mode = 'orbit'; s.planetId = planet.id; s.vx = s.vy = 0; s.lock = 0;
  sim.combo.linger = 0;
  const e = { type: 'catch', x: planet.x, y: planet.y, id: planet.id, chain: sim.combo.chain, mult: multiplier(sim.combo.chain), points: 0 };
  if (!planet.caught) {
    planet.caught = true;
    const before = multiplier(sim.combo.chain);
    comboCatch(sim.combo);
    e.chain = sim.combo.chain; e.mult = multiplier(sim.combo.chain);
    e.points = catchPoints(sim.combo.chain);
    sim.bonus += e.points;
    ev.push(e);
    if (e.mult > before) ev.push({ type: 'combo', x: planet.x, y: planet.y, mult: e.mult, chain: e.chain });
  } else ev.push(e);
  w.ensure(planet.id + 6);
  w.discardBefore(planet.id - 3);
  const next = w.gaps[planet.id + 1];
  if (next && next.comet && next.comet.fireAt == null) next.comet.fireAt = sim.time + next.comet.delay;
}

export function stepSim(sim, dt, press) {
  const ev = [];
  if (sim.dead) return ev;
  const s = sim.spark, w = sim.world;
  sim.time += dt;
  if (s.lock > 0) s.lock = Math.max(0, s.lock - dt);
  sim.level = levelFor(sim.forward);

  if (s.mode === 'orbit') w.planets[s.planetId].age += dt;
  // player fling first, so a same-frame crumble ejection never double-flings
  if (press && s.mode === 'orbit') doFling(sim, ev, false);

  if (s.mode === 'orbit') {
    const planet = w.planets[s.planetId];
    s.angle = advanceAngle(s.angle, s.dir, dt);
    const target = planet.r + C.ORBIT_OFFSET;
    s.orbitR += Math.sign(target - s.orbitR) * Math.min(Math.abs(target - s.orbitR), EASE_SPEED * dt);
    const q = orbitPos(planet.x, planet.y, s.angle, s.orbitR);
    s.x = q.x; s.y = q.y;
    if (comboTick(sim.combo, dt, true)) ev.push({ type: 'chainlost', x: s.x, y: s.y });
    if (crumbleState(planet.age, planet.crumble).done && !planet.gone) {
      planet.gone = true;
      ev.push({ type: 'crumble', x: planet.x, y: planet.y, r: planet.r });
      doFling(sim, ev, true);
    }
  } else {
    s.x += s.vx * dt; s.y += s.vy * dt;
  }
  // a planet that crumbled while the spark was already flying away still shatters
  const cur = w.planets[s.planetId];
  if (cur && s.mode === 'fling' && !cur.gone && crumbleState(cur.age, cur.crumble).done) {
    cur.gone = true; ev.push({ type: 'crumble', x: cur.x, y: cur.y, r: cur.r });
  }

  if (s.x - w.startX > sim.forward) sim.forward = s.x - w.startX;
  sim.level = levelFor(sim.forward);

  if (s.mode === 'fling') {
    const near = [];
    for (let i = Math.max(0, s.planetId - 2); i <= s.planetId + 3; i++) if (w.planets[i]) near.push(w.planets[i]);
    const hit = findCatch(s.x, s.y, near, s.planetId, s.lock);
    if (hit) doCatch(sim, hit, ev);
  }

  const mult = multiplier(sim.combo.chain);
  for (let g = Math.max(1, s.planetId - 1); g <= s.planetId + 2; g++) {
    const gap = w.gaps[g];
    if (!gap) continue;
    for (const st of gap.stars) {
      if (!st.got && Math.hypot(s.x - st.x, s.y - st.y) <= C.STAR_R + C.SPARK_R) {
        st.got = true; sim.bonus += STAR_POINTS; ev.push({ type: 'star', x: st.x, y: st.y });
      }
    }
    for (const r of gap.rocks) {
      const st = grazeState(s.x, s.y, r);
      if (st === 'hit') { kill(sim, 'rock', ev); return ev; }
      if (st === 'graze' && !r.grazed) {
        r.grazed = true; const pts = grazePoints(sim.combo.chain); sim.bonus += pts;
        ev.push({ type: 'graze', x: s.x, y: s.y, points: pts, mult });
      }
    }
    if (gap.asteroid) {
      const a = asteroidPos(gap.asteroid, sim.time);
      if (circleHit(s.x, s.y, { x: a.x, y: a.y, r: gap.asteroid.r })) { kill(sim, 'asteroid', ev); return ev; }
    }
    if (gap.comet) {
      const c = cometState(gap.comet, sim.time);
      if (c.phase === 'fly' && capsuleHit(s.x, s.y, c.head, c.tail, C.COMET_W / 2)) { kill(sim, 'comet', ev); return ev; }
    }
  }

  const cp = w.planets[s.planetId];
  if (isVoid(s.x, s.y, cp, viewRect(sim))) { kill(sim, 'void', ev); return ev; }

  const t = camTarget(sim), k = 1 - Math.exp(-4 * dt);
  sim.camera.x += (t.x - sim.camera.x) * k;
  sim.camera.y += (t.y - sim.camera.y) * k;
  return ev;
}
