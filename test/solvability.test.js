// Solvability fuzz: every generated step must be escapable and the world must not trap the player.
// Diagnosed 2026-12-20 after the owner report "planets sometimes spawn so it is impossible to move".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, reachableAngles } from '../src/world.js';
import { createSim, stepSim } from '../src/sim.js';
import { levelFor } from '../src/difficulty.js';
import { C } from '../src/config.js';

const TWO = 2 * Math.PI, STEP = TWO / 72, SEEDS = 5000, PLANETS = 36;
const ESCAPE_MARGIN = 0.15; // s a crumbling planet must still have after the launch window opens

// Longest run of adjacent valid launch samples, and the longest stretch of orbit with no valid sample.
function windows(list) {
  const idx = new Set(list.map((e) => Math.round(e.th / STEP) % 72));
  let run = 0, gap = 0, cur = 0, curGap = 0;
  for (let k = 0; k < 144; k++) {
    if (idx.has(k % 72)) { cur++; curGap = 0; } else { curGap++; cur = 0; }
    run = Math.max(run, Math.min(cur, 72)); gap = Math.max(gap, Math.min(curGap, 72));
  }
  return { run, gap: gap + 1 };
}

test('fuzz: every step has a contiguous launch window in both directions, and a crumbling planet leaves time to use it', () => {
  const worst = { run: 99, wait: 0 };
  for (let seed = 0; seed < SEEDS; seed++) {
    const w = createWorld(seed); w.ensure(PLANETS);
    for (let i = 1; i < PLANETS; i++) {
      const a = w.planets[i - 1], b = w.planets[i], g = w.gaps[i];
      for (const dir of [1, -1]) {
        const { run, gap } = windows(reachableAngles(a, b, dir, g.rocks));
        const wait = (gap * STEP) / C.ORBIT_SPEED; // worst-case time from catch to the window opening
        worst.run = Math.min(worst.run, run); worst.wait = Math.max(worst.wait, wait);
        const where = `seed ${seed} gap ${i} dir ${dir} level ${levelFor(a.x)}`;
        assert.ok(run >= 6, `launch window too narrow (${run} samples): ${where}`);
        assert.ok(wait + ESCAPE_MARGIN <= (a.crumble ?? Infinity), `no time to escape (${wait.toFixed(2)} s vs crumble ${a.crumble}): ${where}`);
      }
    }
  }
  assert.ok(worst.run >= 6 && worst.wait > 0);
});

test('fuzz: no planet overlaps or traps another planet orbit, ring or the start', () => {
  for (let seed = 0; seed < SEEDS; seed++) {
    const w = createWorld(seed); w.ensure(PLANETS);
    for (let i = 1; i < PLANETS; i++) for (let j = Math.max(0, i - 4); j < i; j++) {
      const p = w.planets[j], b = w.planets[i], d = Math.hypot(p.x - b.x, p.y - b.y);
      assert.ok(d >= p.r + C.ORBIT_OFFSET + b.r + b.band && d >= b.r + C.ORBIT_OFFSET + p.r + p.band, `seed ${seed} planets ${j}/${i} d=${d.toFixed(0)}`);
    }
  }
});

// Perfect-aim bot (aims at the middle of the widest launch window) with timed hazards removed:
// proves that nothing in the generated geometry (rocks, rings, crumble, void) stops a run.
test('perfect-aim bot clears 30 planets on 90 seeds in several view sizes', () => {
  const views = [{ w: 1000, h: 600 }, { w: 1000, h: 2051 }, { w: 2133, h: 600 }];
  const norm = (x) => { x %= TWO; return x < 0 ? x + TWO : x; };
  for (let seed = 0; seed < 90; seed++) {
    const sim = createSim({ seed, view: views[seed % 3] });
    let target = null, last = -1;
    for (let step = 0; step < 120 * 400 && !sim.dead && sim.spark.planetId < 30; step++) {
      const s = sim.spark, w = sim.world; let press = false;
      for (let g = Math.max(1, s.planetId - 1); g <= s.planetId + 3; g++) if (w.gaps[g]) { w.gaps[g].asteroid = null; w.gaps[g].comet = null; }
      if (s.mode === 'orbit') {
        if (s.planetId !== last) {
          last = s.planetId;
          const list = reachableAngles(w.planets[last], w.planets[last + 1], s.dir, w.gaps[last + 1].rocks);
          const set = new Set(list.map((e) => Math.round(e.th / STEP) % 72));
          let bt = null, bl = -1;
          for (const e of list) {
            const k = Math.round(e.th / STEP) % 72; let l = 0;
            while (l < 8 && set.has((k + l + 1) % 72) && set.has((k - l - 1 + 72) % 72)) l++;
            if (l > bl) { bl = l; bt = e.th; }
          }
          target = bt;
        }
        const d = norm(s.angle - target);
        press = Math.min(d, TWO - d) < C.ORBIT_SPEED * C.DT && Math.abs(s.orbitR - (w.planets[last].r + C.ORBIT_OFFSET)) < 1;
      }
      stepSim(sim, C.DT, press);
    }
    assert.ok(!sim.dead && sim.spark.planetId >= 30, `seed ${seed} view ${JSON.stringify(sim.view)} died ${sim.deathReason} at planet ${sim.spark.planetId}`);
  }
});
