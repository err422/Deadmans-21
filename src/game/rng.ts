export type RngFn = () => number;

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generates a compact, readable 6-character basement ledger seed (e.g. K7M-42Q). */
export function generateSeedCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    if (i === 3) out += '-';
    out += SEED_ALPHABET[Math.floor(Math.random() * SEED_ALPHABET.length)];
  }
  return out;
}

/** Sanitizes manual seed input into uppercase alphanumeric characters with optional dash. */
export function normalizeSeedCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (!cleaned) return generateSeedCode();
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
  }
  return cleaned;
}

/** Deterministic FNV-1a 32-bit hash for seed strings. */
export function seedToUint32(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 0x9e3779b9;
}

/**
 * Stateful mulberry32 deterministic generator returning both a callable `next()`
 * and `getState()` so pure reducers can persist the exact PRNG cursor on RunState.
 */
export function createStatefulRng(initialState: number): {
  next: RngFn;
  getState: () => number;
} {
  let state = initialState >>> 0;
  const next: RngFn = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    getState: () => state,
  };
}

/** Convenience one-liner for deterministic seeded tests and run setup. */
export function createSeededRng(seed: string): RngFn {
  return createStatefulRng(seedToUint32(seed)).next;
}
