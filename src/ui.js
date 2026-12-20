// Title, HUD, pause and game-over screens drawn on the canvas in CSS pixels. Also button hit-testing.
import { multiplier } from './scoring.js';
import { C } from './config.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const BTN = 44;

export function layoutButtons(w) {
  return { pause: { x: w - 108, y: 36, w: BTN, h: BTN }, mute: { x: w - 56, y: 36, w: BTN, h: BTN } };
}
export function hitButton(w, x, y, state) {
  const b = layoutButtons(w);
  const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  if (inside(b.mute)) return 'mute';
  if (state === 'play' && inside(b.pause)) return 'pause';
  return null;
}

function text(ctx, s, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function glowText(ctx, s, x, y, size, color) {
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 24; text(ctx, s, x, y, size, color); ctx.restore();
}
function iconButton(ctx, r, draw) {
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255,255,255,0.85)'; draw(r.x + r.w / 2, r.y + r.h / 2);
}
function drawButtons(ctx, w, game, muted, showPause) {
  const b = layoutButtons(w);
  if (showPause) iconButton(ctx, b.pause, (cx, cy) => { ctx.fillRect(cx - 7, cy - 8, 5, 16); ctx.fillRect(cx + 2, cy - 8, 5, 16); });
  iconButton(ctx, b.mute, (cx, cy) => {
    ctx.beginPath(); ctx.moveTo(cx - 9, cy - 4); ctx.lineTo(cx - 4, cy - 4); ctx.lineTo(cx + 2, cy - 9); ctx.lineTo(cx + 2, cy + 9); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx - 9, cy + 4); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 2; ctx.beginPath();
    if (muted) { ctx.moveTo(cx + 6, cy - 5); ctx.lineTo(cx + 12, cy + 5); ctx.moveTo(cx + 12, cy - 5); ctx.lineTo(cx + 6, cy + 5); }
    else { ctx.arc(cx + 2, cy, 8, -0.9, 0.9); }
    ctx.stroke();
  });
}

// Gold 'NEW BEST!' with a pop-in and orbiting sparkles. Reduced motion: static text, no animation.
export function newBestPop(t) { // scale over time: overshoot then settle at 1; 0 before t=0
  if (t <= 0) return 0;
  const k = Math.min(1, t / 0.45);
  const c1 = 1.70158, m = k - 1; // easeOutBack
  return 1 + (c1 + 1) * m * m * m + c1 * m * m;
}
function drawNewBest(ctx, x, y, t, reduced) {
  const s = reduced ? 1 : Math.max(0.01, newBestPop(t));
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  glowText(ctx, 'NEW BEST!', 0, 0, 30, '#ffd95a');
  if (!reduced) {
    ctx.fillStyle = '#fff3b0';
    for (let i = 0; i < 8; i++) {
      const a = t * 1.6 + (i / 8) * Math.PI * 2, r = 82 + 8 * Math.sin(t * 5 + i);
      const px = Math.cos(a) * r * 1.3, py = Math.sin(a) * r * 0.32 - 10, sz = 2.5 + 1.5 * Math.sin(t * 7 + i * 2);
      ctx.beginPath(); ctx.arc(px, py, Math.max(1, sz), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
function drawShield(ctx, x, y, shield, game) {
  const pulse = game.pulseT > 0 && !game.reduced ? 1 + 0.6 * Math.sin((game.pulseT / 0.6) * Math.PI) : 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(pulse, pulse);
  ctx.lineWidth = 2; ctx.strokeStyle = shield ? '#8fe3ff' : 'rgba(255,255,255,0.3)';
  ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.stroke();
  if (shield) { ctx.fillStyle = '#8fe3ff'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

export function drawUI(ctx, game, w, h, now) {
  ctx.textBaseline = 'alphabetic';
  const muted = game.muted;
  const small = Math.min(w, h) < 520;
  if (game.state === 'title') {
    glowText(ctx, 'FLINGO', w / 2, h * 0.2, small ? 54 : 84, '#ffe9a8');
    text(ctx, 'Tap to let go. Catch the next planet.', w / 2, h * 0.2 + (small ? 30 : 44), small ? 15 : 20, 'rgba(255,255,255,0.85)', 'center', 'normal');
    const pulse = 0.65 + 0.35 * Math.sin(now * 4);
    text(ctx, 'TAP / SPACE to play', w / 2, h * 0.86, small ? 22 : 30, `rgba(255,255,255,${pulse})`);
    text(ctx, 'BEST ' + game.best, w / 2, h * 0.86 + 32, 16, 'rgba(255,255,255,0.6)');
    text(ctx, 'R: reverse spin   V: shake on/off   M: mute', w / 2, h - 14, 13, 'rgba(255,255,255,0.45)', 'center', 'normal');
    drawButtons(ctx, w, game, muted, false);
    return;
  }
  const sim = game.sim, chain = sim.combo.chain, mult = multiplier(chain);
  // score top-center
  text(ctx, String(game.score), w / 2, 52, small ? 36 : 46, '#fff');
  // multiplier and chain pips top-left
  text(ctx, 'x' + mult, 16, 48, 34, mult > 1 ? '#ffd95a' : 'rgba(255,255,255,0.7)', 'left');
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i < chain ? '#ffd95a' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(22 + i * 14, 66, 4, 0, Math.PI * 2); ctx.fill();
  }
  if (chain > 0 && sim.spark.mode === 'orbit') { // linger timer: the chain breaks when this empties
    const left = Math.max(0, 1 - sim.combo.linger / C.LINGER);
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(16, 78, 190, 4);
    ctx.fillStyle = left < 0.3 ? '#ff7a7a' : '#8fd6ff'; ctx.fillRect(16, 78, 190 * left, 4);
  }
  drawShield(ctx, w / 2, small ? 70 : 76, sim.shield, game);
  if (game.windT > 0 && game.state === 'play') glowText(ctx, 'Second wind!', w / 2, h * 0.3, small ? 34 : 46, '#8fe3ff');
  text(ctx, 'BEST ' + game.best, w - 16, 24, 14, 'rgba(255,255,255,0.55)', 'right');
  drawButtons(ctx, w, game, muted, game.state === 'play');

  if (game.paused) {
    ctx.fillStyle = 'rgba(3,5,15,0.65)'; ctx.fillRect(0, 0, w, h);
    glowText(ctx, 'PAUSED', w / 2, h / 2 - 10, 56, '#fff');
    text(ctx, 'tap to resume', w / 2, h / 2 + 30, 22, 'rgba(255,255,255,0.8)', 'center', 'normal');
  }
  if (game.state === 'over' && game.overT >= C.OVER_FREEZE) {
    ctx.fillStyle = 'rgba(3,5,15,0.72)'; ctx.fillRect(0, 0, w, h);
    const y = h / 2 - 70;
    text(ctx, 'GAME OVER', w / 2, y, small ? 34 : 44, '#ff8a80');
    glowText(ctx, String(game.score), w / 2, y + 66, small ? 64 : 84, '#fff');
    const st = game.sim && game.sim.stats ? game.sim.stats : { caught: 0, bestChain: 0 };
    if (game.newBest) drawNewBest(ctx, w / 2, y + 108, game.overT - C.OVER_FREEZE, game.reduced);
    else text(ctx, 'BEST ' + game.best, w / 2, y + 102, 22, 'rgba(255,255,255,0.7)');
    text(ctx, st.caught + (st.caught === 1 ? ' planet caught' : ' planets caught') + '  |  longest chain ' + st.bestChain, w / 2, y + 136, small ? 15 : 18, 'rgba(255,255,255,0.85)', 'center', 'normal');
    text(ctx, 'seed ' + game.seed, w / 2, y + 160, 14, 'rgba(255,255,255,0.45)', 'center', 'normal');
    if (game.friendlyOver) { const fs = small ? 13 : 17; text(ctx, 'Almost! Let go when the dotted line', w / 2, y + 184, fs, 'rgba(255,233,168,0.9)', 'center', 'normal'); text(ctx, 'points at the next planet.', w / 2, y + 184 + fs + 4, fs, 'rgba(255,233,168,0.9)', 'center', 'normal'); }
    text(ctx, 'TAP to retry', w / 2, y + 232, 28, `rgba(255,255,255,${0.65 + 0.35 * Math.sin(now * 5)})`);
  }
}
