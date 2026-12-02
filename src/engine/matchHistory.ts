import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';

/**
 * Local-persisted Recent Matches & Win Streak progression stored strictly via safeStorage
 * (localStorage with in-memory fallback) with zero backend or WebSocket dependencies.
 */

export interface RecentMatchEntry {
  id: string;
  archetypeId: string;
  archetypeName: string;
  archetypeEmoji: string;
  opponentId: string;
  opponentName: string;
  opponentEmoji: string;
  won: boolean;
  peakSpeedKmh: number;
  scoreLabel: string;
  modeLabel: 'Solo' | 'Local 2P' | 'Online' | 'Gauntlet' | '4P Bracket';
  timestamp: number;
}

export interface RecentMatchHistoryState {
  matches: RecentMatchEntry[];
  winStreak: number;
  bestWinStreak: number;
}

const STORAGE_KEY = 'bvb_recent_matches_v1';
const MAX_RECENT_MATCHES = 10;

const EMPTY_HISTORY: RecentMatchHistoryState = {
  matches: [],
  winStreak: 0,
  bestWinStreak: 0,
};

function sanitizeInt(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function loadRecentMatchHistory(): RecentMatchHistoryState {
  try {
    const raw = safeStorageGetItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_HISTORY, matches: [] };
    const parsed = JSON.parse(raw) as Partial<RecentMatchHistoryState> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...EMPTY_HISTORY, matches: [] };
    }
    const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];
    const matches: RecentMatchEntry[] = [];
    for (let i = 0; i < Math.min(MAX_RECENT_MATCHES, rawMatches.length); i++) {
      const m = rawMatches[i] as Partial<RecentMatchEntry> | null;
      if (!m || typeof m !== 'object') continue;
      matches.push({
        id: typeof m.id === 'string' && m.id ? m.id : `m-${i}-${Date.now()}`,
        archetypeId: typeof m.archetypeId === 'string' ? m.archetypeId : 'standard',
        archetypeName: typeof m.archetypeName === 'string' ? m.archetypeName : 'Fighter',
        archetypeEmoji: typeof m.archetypeEmoji === 'string' ? m.archetypeEmoji : '⚡',
        opponentId: typeof m.opponentId === 'string' ? m.opponentId : 'standard',
        opponentName: typeof m.opponentName === 'string' ? m.opponentName : 'Opponent',
        opponentEmoji: typeof m.opponentEmoji === 'string' ? m.opponentEmoji : '🔥',
        won: Boolean(m.won),
        peakSpeedKmh: sanitizeInt(m.peakSpeedKmh),
        scoreLabel: typeof m.scoreLabel === 'string' ? m.scoreLabel : '0-0',
        modeLabel:
          m.modeLabel === 'Online' ||
          m.modeLabel === 'Local 2P' ||
          m.modeLabel === 'Solo' ||
          m.modeLabel === 'Gauntlet' ||
          m.modeLabel === '4P Bracket'
            ? m.modeLabel
            : 'Solo',
        timestamp: sanitizeInt(m.timestamp),
      });
    }
    const winStreak = sanitizeInt(parsed.winStreak);
    const bestWinStreak = Math.max(winStreak, sanitizeInt(parsed.bestWinStreak));
    return { matches, winStreak, bestWinStreak };
  } catch {
    return { ...EMPTY_HISTORY, matches: [] };
  }
}

export function saveRecentMatchHistory(state: RecentMatchHistoryState): void {
  try {
    safeStorageSetItem(
      STORAGE_KEY,
      JSON.stringify({
        matches: state.matches.slice(0, MAX_RECENT_MATCHES),
        winStreak: sanitizeInt(state.winStreak),
        bestWinStreak: sanitizeInt(state.bestWinStreak),
      })
    );
  } catch {
    // Ignore storage serialization errors
  }
}

export function recordCompletedMatch(
  entry: Omit<RecentMatchEntry, 'id' | 'timestamp'>
): RecentMatchHistoryState {
  const current = loadRecentMatchHistory();
  const nextEntry: RecentMatchEntry = {
    ...entry,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    peakSpeedKmh: sanitizeInt(entry.peakSpeedKmh),
  };
  const nextMatches = [nextEntry, ...current.matches].slice(0, MAX_RECENT_MATCHES);
  const nextStreak = entry.won ? current.winStreak + 1 : 0;
  const nextBest = Math.max(current.bestWinStreak, nextStreak);
  const nextState: RecentMatchHistoryState = {
    matches: nextMatches,
    winStreak: nextStreak,
    bestWinStreak: nextBest,
  };
  saveRecentMatchHistory(nextState);
  return nextState;
}
