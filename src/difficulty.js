import { C } from './config.js';

// Rows from docs/gdd.md section 6: [L, gap, r, band, fling, crumble, asteroid, comet]
const ROWS = [
  [0, 220, 70, 55, 520, 5.0, 0, 0],
  [2, 260, 66, 50, 540, 4.5, 0.10, 0],
  [4, 310, 60, 45, 570, 4.0, 0.20, 0],
  [6, 360, 54, 40, 600, 3.5, 0.25, 0.10],
  [9, 420, 48, 36, 640, 3.0, 0.30, 0.15],
  [12, 480, 42, 32, 680, 2.6, 0.35, 0.20],
];
const ROCK_CHANCE = 0.4; // design value: chance a gap holds a rock once L >= 2

export function levelFor(forwardPx) {
  return Math.max(0, Math.min(C.MAX_LEVEL, Math.floor(forwardPx / C.LEVEL_PX)));
}

export function paramsFor(level) {
  const L = Math.max(0, Math.min(C.MAX_LEVEL, level));
  let i = 0;
  while (i < ROWS.length - 2 && L > ROWS[i + 1][0]) i++;
  const a = ROWS[i], b = ROWS[i + 1];
  const t = (L - a[0]) / (b[0] - a[0]);
  const m = (k) => a[k] + (b[k] - a[k]) * t;
  return {
    L, gap: m(1), r: m(2), band: m(3), fling: m(4), crumble: m(5),
    asteroid: m(6), comet: m(7), rock: L >= 2 ? ROCK_CHANCE : 0,
  };
}
