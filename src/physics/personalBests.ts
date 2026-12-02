import { safeStorageGetItem, safeStorageSetItem } from '../engine/safeStorage';

/**
 * Client-side Personal Best records stored strictly via safeStorage (localStorage + in-memory fallback).
 * Tracks all-time Peak Ball Speed (KM/H), Longest Ricochet Bank Chain,
 * and Highest Unanswered Hit Streak with zero backend schema dependencies.
 */

export interface PersonalBests {
  peakSpeedKmh: number;
  bestBankChain: number;
  bestHitStreak: number;
}

export interface PersonalBestFlags {
  peakSpeed: boolean;
  bankChain: boolean;
  hitStreak: boolean;
}

export interface PersonalBestEvalResult {
  records: PersonalBests;
  broken: PersonalBestFlags;
  anyBroken: boolean;
}

const STORAGE_KEY = 'bvb_personal_bests_v1';

const EMPTY_BESTS: PersonalBests = {
  peakSpeedKmh: 0,
  bestBankChain: 0,
  bestHitStreak: 0,
};

function sanitizeNonNegInt(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

export function loadPersonalBests(): PersonalBests {
  try {
    const raw = safeStorageGetItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_BESTS };
    const parsed = JSON.parse(raw) as Partial<PersonalBests> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...EMPTY_BESTS };
    }
    return {
      peakSpeedKmh: sanitizeNonNegInt(parsed.peakSpeedKmh),
      bestBankChain: sanitizeNonNegInt(parsed.bestBankChain),
      bestHitStreak: sanitizeNonNegInt(parsed.bestHitStreak),
    };
  } catch {
    return { ...EMPTY_BESTS };
  }
}

export function savePersonalBests(records: PersonalBests): void {
  try {
    safeStorageSetItem(
      STORAGE_KEY,
      JSON.stringify({
        peakSpeedKmh: sanitizeNonNegInt(records.peakSpeedKmh),
        bestBankChain: sanitizeNonNegInt(records.bestBankChain),
        bestHitStreak: sanitizeNonNegInt(records.bestHitStreak),
      })
    );
  } catch {
    // Ignore serialization errors
  }
}

/**
 * Evaluates candidate round/match stats against persisted personal bests.
 * Only flags NEW BEST when a meaningful positive value strictly beats the stored record.
 */
export function evaluateAndSavePersonalBests(candidate: {
  peakSpeedKmh?: number;
  bestBankChain?: number;
  bestHitStreak?: number;
}): PersonalBestEvalResult {
  const current = loadPersonalBests();
  const candSpeed = sanitizeNonNegInt(candidate.peakSpeedKmh);
  const candBank = sanitizeNonNegInt(candidate.bestBankChain);
  const candStreak = sanitizeNonNegInt(candidate.bestHitStreak);

  // Require reasonable thresholds so first idle tick doesn't spam false records
  const brokenSpeed = candSpeed >= 40 && candSpeed > current.peakSpeedKmh;
  const brokenBank = candBank >= 1 && candBank > current.bestBankChain;
  const brokenStreak = candStreak >= 2 && candStreak > current.bestHitStreak;

  const next: PersonalBests = {
    peakSpeedKmh: brokenSpeed ? candSpeed : current.peakSpeedKmh,
    bestBankChain: brokenBank ? candBank : current.bestBankChain,
    bestHitStreak: brokenStreak ? candStreak : current.bestHitStreak,
  };

  const anyBroken = brokenSpeed || brokenBank || brokenStreak;
  if (anyBroken) {
    savePersonalBests(next);
  }

  return {
    records: next,
    broken: {
      peakSpeed: brokenSpeed,
      bankChain: brokenBank,
      hitStreak: brokenStreak,
    },
    anyBroken,
  };
}
