// Formulas from docs/gdd.md section 5. Chain is incremented BEFORE a catch is scored.
export const STAR_POINTS = 10;
export const multiplier = (chain) => Math.min(8, 1 + Math.floor(chain / 2));
export const catchPoints = (chain) => 100 * multiplier(chain);
export const grazePoints = (chain) => 50 * multiplier(chain);
export const distancePoints = (forwardPx) => Math.max(0, Math.floor(forwardPx / 10));

export const createCombo = () => ({ chain: 0, linger: 0 });
export function comboCatch(c) { c.chain += 1; c.linger = 0; return c.chain; }
export function comboFling(c) { c.linger = 0; }
// Returns true if the chain was reset by lingering (> 4 s orbiting, GDD rule 6).
export function comboTick(c, dt, orbiting) {
  if (!orbiting) return false;
  c.linger += dt;
  if (c.linger > 4 && c.chain > 0) { c.chain = 0; return true; }
  return false;
}
