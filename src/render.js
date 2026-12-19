// Canvas renderer: procedural art only. Reads game state, never changes it (except consuming game.fx).
import { C } from './config.js';
import { asteroidPos, cometState } from './world.js';
import { crumbleState } from './physics.js';
import { drawUI } from './ui.js';

const TAU = Math.PI * 2;
const hash = (a, b, c) => {
  let x = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const LAYERS = [{ f: 0.08, size: 1.1, a: 0.35, n: 3 }, { f: 0.2, size: 1.6, a: 0.55, n: 2 }, { f: 0.4, size: 2.2, a: 0.8, n: 1 }];
const CELL = 260;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const R = {
    dpr: 1, w: 1000, h: 600, scale: 1, view: { w: 1000, h: 600 },
    particles: [], popups: [], pulses: [], trail: [], trailSim: null,
    shake: { t: 0, dur: 0.1, mag: 0 }, flash: { t: 0, color: '255,60,60' }, kick: { x: 0, y: 0 },
    last: 0,
  };

  R.resize = function resize() {
    R.dpr = Math.min(window.devicePixelRatio || 1, 3);
    R.w = Math.max(1, window.innerWidth); R.h = Math.max(1, window.innerHeight);
    canvas.width = Math.round(R.w * R.dpr); canvas.height = Math.round(R.h * R.dpr);
    canvas.style.width = R.w + 'px'; canvas.style.height = R.h + 'px';
    R.scale = Math.min(R.w / C.VIEW_W, R.h / C.VIEW_H);
    R.view = { w: R.w / R.scale, h: R.h / R.scale };
    return R.view;
  };

  const burst = (x, y, n, color, speed, life = 0.6, size = 3) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      R.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life * (0.6 + Math.random() * 0.4), color, size: size * (0.6 + Math.random()) });
    }
  };
  const popup = (x, y, text, color, big = 1) => R.popups.push({ x, y, text, color, t: 0, big });
  const doShake = (mag, dur) => { R.shake = { t: dur, dur, mag }; };

  R.consume = function consume(events) {
    for (const e of events) {
      switch (e.type) {
        case 'fling': burst(e.x, e.y, 8, '255,240,200', 120, 0.35, 2); break;
        case 'catch':
          R.pulses.push({ x: e.x, y: e.y, t: 0, r0: 80 });
          burst(e.x, e.y, 18, '140,220,255', 220, 0.6);
          doShake(4, 0.12);
          if (e.points) popup(e.x, e.y - 110, '+' + e.points, '200,240,255');
          break;
        case 'combo': popup(e.x, e.y - 150, 'x' + e.mult, '255,210,90', 1.6); break;
        case 'graze': burst(e.x, e.y, 10, '255,255,255', 160, 0.3, 2); R.flash = { t: 0.12, color: '255,255,255', a: 0.15 }; popup(e.x, e.y - 30, 'GRAZE +' + e.points, '255,255,255'); break;
        case 'star': burst(e.x, e.y, 10, '255,220,90', 140, 0.5, 2.5); popup(e.x, e.y - 20, '+10', '255,225,110'); break;
        case 'crumble': burst(e.x, e.y, 30, '190,170,150', 260, 0.9, 5); doShake(6, 0.3); break;
        case 'chainlost': popup(e.x, e.y - 30, 'chain lost', '255,140,140'); break;
        case 'hit': burst(e.x, e.y, 46, '255,90,80', 340, 0.9, 4); doShake(8, 0.4); R.flash = { t: 0.25, color: '255,40,40', a: 0.35 }; break;
        default: break;
      }
    }
  };

  function drawStarfield(cam) {
    for (const L of LAYERS) {
      const ox = cam.x * L.f, oy = cam.y * L.f;
      const x0 = Math.floor((ox - R.view.w / 2) / CELL), x1 = Math.floor((ox + R.view.w / 2) / CELL);
      const y0 = Math.floor((oy - R.view.h / 2) / CELL), y1 = Math.floor((oy + R.view.h / 2) / CELL);
      ctx.fillStyle = '#fff';
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = 0; k < L.n * 3; k++) {
        const px = (i + hash(i, j, k * 2)) * CELL - ox, py = (j + hash(i, j, k * 2 + 1)) * CELL - oy;
        ctx.globalAlpha = L.a * (0.5 + 0.5 * hash(i, j, k + 99));
        const s = L.size * (0.6 + hash(i, j, k + 7)) * R.scale;
        ctx.fillRect(px * R.scale + R.w / 2, py * R.scale + R.h / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPlanet(p, t, current) {
    const cs = crumbleState(p.age, p.crumble);
    const ratio = p.crumble ? p.age / p.crumble : 0;
    let x = p.x, y = p.y, sc = 1;
    if (cs.warning) { x += Math.sin(t * 70) * 3 * cs.t; y += Math.cos(t * 83) * 3 * cs.t; sc = 1 - 0.18 * cs.t; }
    const r = p.r * sc, hue = (p.id * 47 + 200) % 360;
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
    ctx.shadowColor = `hsl(${hue},80%,60%)`; ctx.shadowBlur = 24;
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // faint crumble tell: cracks grow as the planet ages
    const tell = p.crumble ? Math.max(0, Math.min(1, (ratio - 0.3) / 0.7)) : 0;
    if (tell > 0) {
      ctx.strokeStyle = `rgba(20,10,10,${0.15 + 0.5 * tell})`; ctx.lineWidth = 2; ctx.beginPath();
      for (let k = 0; k < 4; k++) { const a = hash(p.id, k, 3) * TAU; ctx.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25); ctx.lineTo(x + Math.cos(a + 0.3) * r * 0.95, y + Math.sin(a + 0.3) * r * 0.95); }
      ctx.stroke();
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
      ctx.fillStyle = '#fff'; ctx.shadowColor = '#ffa050'; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(s.head.x, s.head.y, C.COMET_W / 2, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    }
  }

  function drawStar(s, t) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(t * 1.5 + s.x); ctx.fillStyle = '#ffd95a'; ctx.shadowColor = '#ffd95a'; ctx.shadowBlur = 14;
    ctx.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? 5 : 11, a = (k / 10) * TAU; k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(rr, 0); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawSpark(sim) {
    const s = sim.spark;
    for (let i = 1; i < R.trail.length; i++) {
      const a = i / R.trail.length;
      ctx.strokeStyle = `rgba(255,220,140,${a * 0.7})`; ctx.lineWidth = 1 + a * 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(R.trail[i - 1].x, R.trail[i - 1].y); ctx.lineTo(R.trail[i].x, R.trail[i].y); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 30);
    g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(0.3, 'rgba(255,200,100,0.35)'); g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, 30, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, C.SPARK_R * 0.8, 0, TAU); ctx.fill();
  }

  R.draw = function draw(game, now) {
    const dt = Math.min(0.05, Math.max(0, now - R.last)); R.last = now;
    R.consume(game.fx.splice(0));
    const sim = game.sim;
    if (R.trailSim !== sim) { R.trail = []; R.trailSim = sim; R.particles = []; R.popups = []; R.pulses = []; }
    if (game.state !== 'over' && !game.paused) { R.trail.push({ x: sim.spark.x, y: sim.spark.y }); if (R.trail.length > 24) R.trail.shift(); }
    // particles/popups
    for (const p of R.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; p.life -= dt; }
    R.particles = R.particles.filter((p) => p.life > 0);
    for (const p of R.popups) p.t += dt; R.popups = R.popups.filter((p) => p.t < 1.1);
    for (const p of R.pulses) p.t += dt; R.pulses = R.pulses.filter((p) => p.t < 0.5);
    if (R.shake.t > 0) R.shake.t -= dt;
    if (R.flash.t > 0) R.flash.t -= dt;

    const cam = sim.camera, sk = R.shake.t > 0 ? R.shake.mag * (R.shake.t / R.shake.dur) : 0;
    const shx = (Math.random() - 0.5) * 2 * sk, shy = (Math.random() - 0.5) * 2 * sk;
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, R.h); bg.addColorStop(0, '#0a0d24'); bg.addColorStop(1, '#04050e');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, R.w, R.h);
    drawStarfield(cam);

    ctx.setTransform(R.dpr * R.scale, 0, 0, R.dpr * R.scale, R.dpr * (R.w / 2 - cam.x * R.scale + shx), R.dpr * (R.h / 2 - cam.y * R.scale + shy));
    const w = sim.world, cur = sim.spark.planetId, t = sim.time;
    // tutorial hint: dotted tangent from the spark while on the first planet
    if (sim.spark.mode === 'orbit' && cur === 0 && game.state !== 'over') {
      const vx = -Math.sin(sim.spark.angle) * sim.spark.dir, vy = Math.cos(sim.spark.angle) * sim.spark.dir;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.setLineDash([2, 10]); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sim.spark.x, sim.spark.y); ctx.lineTo(sim.spark.x + vx * 360, sim.spark.y + vy * 360); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
    }
    for (let i = Math.max(0, cur - 3); i <= cur + 6; i++) {
      const p = w.planets[i]; if (p && !p.gone) drawPlanet(p, t, i === cur);
      const gap = w.gaps[i];
      if (gap) {
        for (const r of gap.rocks) drawRock(r, t, sim.spark);
        for (const st of gap.stars) if (!st.got) drawStar(st, t);
        if (gap.comet) drawComet(gap.comet, t);
        if (gap.asteroid) drawAsteroid(gap.asteroid, asteroidPos(gap.asteroid, t), t);
      }
    }
    for (const p of R.pulses) { ctx.strokeStyle = `rgba(160,230,255,${1 - p.t / 0.5})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r0 + p.t * 260, 0, TAU); ctx.stroke(); }
    if (game.state !== 'over' || game.overT < 0.05) drawSpark(sim);
    for (const p of R.particles) { ctx.fillStyle = `rgba(${p.color},${Math.max(0, p.life / p.max)})`; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    for (const p of R.popups) {
      const k = Math.min(1, p.t / 0.2), sc = (0.4 + 0.6 * k) * p.big;
      ctx.save(); ctx.translate(p.x, p.y - p.t * 40); ctx.scale(sc, sc); ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.t - 0.6) / 0.5);
      ctx.fillStyle = `rgb(${p.color})`; ctx.font = 'bold 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.text, 0, 0); ctx.restore();
    }

    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    if (R.flash.t > 0) { ctx.fillStyle = `rgba(${R.flash.color},${(R.flash.a || 0.3) * (R.flash.t / 0.25)})`; ctx.fillRect(0, 0, R.w, R.h); }
    drawUI(ctx, game, R.w, R.h, now);
  };
  return R;
}
