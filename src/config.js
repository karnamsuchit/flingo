// Tuning constants from docs/gdd.md section 4 (starting values; tag [feel] = tune by eye).
export const C = Object.freeze({
  SPARK_R: 8,
  ORBIT_SPEED: 2.6,       // rad/s
  ORBIT_OFFSET: 22,       // orbit radius = planet r + 22
  LOCKOUT: 0.3,           // s, cannot re-catch the planet just left [gate]
  VOID_DIST: 700,         // px from current planet = game over
  OFFSCREEN: 120,         // px beyond the view = game over
  GRAZE: 14,
  STAR_R: 14,
  COMET_W: 16,
  COMET_SPEED: 700,
  COMET_WARN: 0.8,
  COMET_TAIL: 70,
  CRUMBLE_WARN: 1.5,
  LINGER: 4,              // s orbiting before the chain resets
  DT: 1 / 120,            // fixed timestep
  MAX_FRAME: 0.05,        // dt clamp [gate]
  OVER_FREEZE: 0.4,
  OVER_GUARD: 0.35,       // input ignored after death [gate]
  VIEW_W: 1000,
  VIEW_H: 600,
  LEVEL_PX: 500,
  MAX_LEVEL: 12,
  TEACH_PLANETS: 3,
});
