import type { HighScoreLedger, RunRecord, RunState } from './types';

const STORAGE_KEY = 'deadmans21_ledger_v1';

const EMPTY_LEDGER: HighScoreLedger = {
  bestCycle: 0,
  bestPeakChips: 0,
  bestPayout: 0,
  bestMultiplier: 1,
  totalRuns: 0,
  recentRuns: [],
};

export function loadLedger(): HighScoreLedger {
  if (typeof window === 'undefined') return EMPTY_LEDGER;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_LEDGER;
    const parsed = JSON.parse(raw) as Partial<HighScoreLedger>;
    return {
      bestCycle: typeof parsed.bestCycle === 'number' ? parsed.bestCycle : 0,
      bestPeakChips: typeof parsed.bestPeakChips === 'number' ? parsed.bestPeakChips : 0,
      bestPayout: typeof parsed.bestPayout === 'number' ? parsed.bestPayout : 0,
      bestMultiplier: typeof parsed.bestMultiplier === 'number' ? parsed.bestMultiplier : 1,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, 5) : [],
    };
  } catch {
    return EMPTY_LEDGER;
  }
}

export function recordRunToLedger(run: RunState): HighScoreLedger {
  const current = loadLedger();
  const entry: RunRecord = {
    id: `run_${Date.now()}`,
    seed: run.runSeed,
    cycle: run.cycle,
    peakChips: run.stats.peakChips,
    biggestPayout: run.stats.biggestPayout,
    highestMultiplier: run.stats.highestMultiplier,
    handsWon: run.stats.handsWon,
    timestamp: Date.now(),
  };

  const next: HighScoreLedger = {
    bestCycle: Math.max(current.bestCycle, run.cycle),
    bestPeakChips: Math.max(current.bestPeakChips, run.stats.peakChips),
    bestPayout: Math.max(current.bestPayout, run.stats.biggestPayout),
    bestMultiplier: Math.max(current.bestMultiplier, run.stats.highestMultiplier),
    totalRuns: current.totalRuns + 1,
    recentRuns: [entry, ...current.recentRuns].slice(0, 5),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  return next;
}
