// Mulberry32 seeded RNG. Same seed -> same sequence.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    float: (a, b) => a + next() * (b - a),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

// Decimal uint32 string -> number, anything else -> null (caller falls back to random).
export function parseSeed(str) {
  if (typeof str !== 'string' || !/^\d{1,10}$/.test(str)) return null;
  const n = Number(str);
  return n <= 4294967295 ? n : null;
}

export function randomSeed(source = Math.random) {
  return Math.floor(source() * 4294967296) >>> 0;
}
