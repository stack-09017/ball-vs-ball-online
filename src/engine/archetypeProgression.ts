import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';

/**
 * Local-persisted Favorite Ball Pinning & Archetype Mastery Wins tracking.
 * Strictly client-side via safeStorage (try/catch localStorage with memory fallback).
 */

const FAVORITES_STORAGE_KEY = 'bvb_favorite_archetypes_v1';
const WINS_STORAGE_KEY = 'bvb_archetype_wins_v1';
const CLEARED_ROSTER_STORAGE_KEY = 'bvb_roster_cleared_v1';

export type MasteryTier = 'none' | 'bronze' | 'silver' | 'gold';

export interface ArchetypeMasteryInfo {
  tier: MasteryTier;
  wins: number;
  label: string;
  shortLabel: string;
  nextThreshold: number | null;
}

export interface RosterDiscoverySummary {
  clearedCount: number;
  totalCount: number;
  clearedSet: ReadonlySet<string>;
}

export function loadClearedArchetypeIds(): string[] {
  try {
    const raw = safeStorageGetItem(CLEARED_ROSTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = 0; i < parsed.length; i++) {
      const id = parsed[i];
      if (typeof id === 'string' && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveClearedArchetypeIds(ids: string[]): void {
  try {
    safeStorageSetItem(CLEARED_ROSTER_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore serialization errors
  }
}

export function loadFavoriteBallIds(): string[] {
  try {
    const raw = safeStorageGetItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = 0; i < parsed.length; i++) {
      const id = parsed[i];
      if (typeof id === 'string' && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveFavoriteBallIds(ids: string[]): void {
  try {
    safeStorageSetItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore serialization errors
  }
}

export function toggleFavoriteBallId(ballId: string): string[] {
  const current = loadFavoriteBallIds();
  const exists = current.includes(ballId);
  const next = exists ? current.filter((id) => id !== ballId) : [ballId, ...current];
  saveFavoriteBallIds(next);
  return next;
}

export function loadArchetypeWins(): Record<string, number> {
  try {
    const raw = safeStorageGetItem(WINS_STORAGE_KEY);
    const clean: Record<string, number> = {};
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
          const n = typeof val === 'number' ? val : Number(val);
          if (typeof key === 'string' && key.length > 0 && Number.isFinite(n) && n > 0) {
            clean[key] = Math.floor(n);
          }
        }
      }
    }
    const clearedList = loadClearedArchetypeIds();
    for (let i = 0; i < clearedList.length; i++) {
      const cid = clearedList[i];
      if (!clean[cid] || clean[cid] < 1) {
        clean[cid] = 1;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveArchetypeWins(winsMap: Record<string, number>): void {
  try {
    safeStorageSetItem(WINS_STORAGE_KEY, JSON.stringify(winsMap));
    const clearedIds = Object.entries(winsMap)
      .filter(([, count]) => typeof count === 'number' && count > 0)
      .map(([id]) => id);
    saveClearedArchetypeIds(clearedIds);
  } catch {
    // Ignore serialization errors
  }
}

export function recordArchetypeWin(ballId: string): Record<string, number> {
  if (!ballId) return loadArchetypeWins();
  const current = loadArchetypeWins();
  const nextCount = (current[ballId] || 0) + 1;
  const next: Record<string, number> = {
    ...current,
    [ballId]: nextCount,
  };
  saveArchetypeWins(next);
  return next;
}

export function hasClearedArchetype(
  ballId: string,
  winsMap: Record<string, number> | undefined
): boolean {
  if (!ballId || !winsMap) return false;
  return (winsMap[ballId] ?? 0) >= 1;
}

export function getRosterDiscoverySummary(
  rosterIds: readonly string[],
  winsMap: Record<string, number> | undefined
): RosterDiscoverySummary {
  const clearedSet = new Set<string>();
  for (let i = 0; i < rosterIds.length; i++) {
    const id = rosterIds[i];
    if (hasClearedArchetype(id, winsMap)) {
      clearedSet.add(id);
    }
  }
  return {
    clearedCount: clearedSet.size,
    totalCount: rosterIds.length,
    clearedSet,
  };
}

export interface ArchetypeMasteryMilestoneProgress {
  tier: MasteryTier;
  wins: number;
  label: string;
  shortLabel: string;
  prevThreshold: number;
  nextThreshold: number | null;
  nextTierLabel: string;
  progressPct: number;
  progressText: string;
  justCrossedThreshold: boolean;
}

export function getArchetypeMasteryInfo(winsInput: number | undefined): ArchetypeMasteryInfo {
  const wins = typeof winsInput === 'number' && Number.isFinite(winsInput) && winsInput > 0
    ? Math.floor(winsInput)
    : 0;

  if (wins >= 25) {
    return {
      tier: 'gold',
      wins,
      label: 'Gold Mastery',
      shortLabel: 'GOLD',
      nextThreshold: null,
    };
  }
  if (wins >= 10) {
    return {
      tier: 'silver',
      wins,
      label: 'Silver Mastery',
      shortLabel: 'SILVER',
      nextThreshold: 25,
    };
  }
  if (wins >= 3) {
    return {
      tier: 'bronze',
      wins,
      label: 'Bronze Mastery',
      shortLabel: 'BRONZE',
      nextThreshold: 10,
    };
  }
  return {
    tier: 'none',
    wins,
    label: 'Unranked',
    shortLabel: '',
    nextThreshold: 3,
  };
}

export function getArchetypeMasteryMilestoneProgress(
  winsInput: number | undefined,
  didWinMatch: boolean = false
): ArchetypeMasteryMilestoneProgress {
  const info = getArchetypeMasteryInfo(winsInput);
  const { wins, tier, label, shortLabel, nextThreshold } = info;
  const justCrossedThreshold = Boolean(
    didWinMatch && (wins === 3 || wins === 10 || wins === 25)
  );

  if (tier === 'gold' || nextThreshold === null) {
    return {
      tier: 'gold',
      wins,
      label,
      shortLabel: 'MAX GOLD',
      prevThreshold: 25,
      nextThreshold: null,
      nextTierLabel: 'MAX GOLD',
      progressPct: 100,
      progressText: `MAX GOLD · ${wins} wins`,
      justCrossedThreshold,
    };
  }

  const prevThreshold = tier === 'silver' ? 10 : tier === 'bronze' ? 3 : 0;
  const nextTierLabel =
    nextThreshold === 25
      ? 'Gold Mastery'
      : nextThreshold === 10
        ? 'Silver Mastery'
        : 'Bronze Mastery';
  const progressPct = Math.max(
    4,
    Math.min(100, Math.round((wins / Math.max(1, nextThreshold)) * 100))
  );

  return {
    tier,
    wins,
    label,
    shortLabel,
    prevThreshold,
    nextThreshold,
    nextTierLabel,
    progressPct,
    progressText: `${wins} / ${nextThreshold} wins → ${nextTierLabel}`,
    justCrossedThreshold,
  };
}

export function sortBallsWithFavoritesFirst<T extends { id: string }>(
  balls: T[],
  favoriteIds: string[]
): T[] {
  if (!favoriteIds || favoriteIds.length === 0) return balls;
  const favSet = new Set(favoriteIds);
  const pinned: T[] = [];
  const rest: T[] = [];
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (favSet.has(b.id)) {
      pinned.push(b);
    } else {
      rest.push(b);
    }
  }
  return pinned.length > 0 ? [...pinned, ...rest] : balls;
}
