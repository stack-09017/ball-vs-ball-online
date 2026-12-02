import {
  safeStorageGetItem,
  safeStorageRemoveItem,
  safeStorageSetItem,
} from './safeStorage';
import {
  loadRecentMatchHistory,
  saveRecentMatchHistory,
  type RecentMatchEntry,
  type RecentMatchHistoryState,
} from './matchHistory';
import {
  loadPersonalBests,
  savePersonalBests,
  type PersonalBests,
} from '../physics/personalBests';
import {
  loadArchetypeWins,
  loadFavoriteBallIds,
  saveArchetypeWins,
  saveFavoriteBallIds,
} from './archetypeProgression';
import {
  loadComfortPrefs,
  sanitizeComfortPrefsInput,
  saveComfortPrefs,
  type ComfortPreferences,
} from './comfortPrefs';
import {
  isLocalMatchFormatId,
  loadLocalMatchFormat,
  saveLocalMatchFormat,
  type LocalMatchFormatId,
} from './localMatchFormat';

/**
 * Local Career Stats & 1-Click Backup/Restore utility.
 * Stored strictly client-side via safeStorage with strict schema sanitization.
 */

export interface BallCareerRecord {
  matches: number;
  wins: number;
}

export interface LocalCareerStats {
  totalMatches: number;
  totalWins: number;
  deadlockClashesWon: number;
  bestGauntletStreak: number;
  bestGauntletBallId: string | null;
  ballStats: Record<string, BallCareerRecord>;
}

export interface CareerBallHighlight {
  id: string;
  name: string;
  emoji: string;
  matches: number;
  wins: number;
  winRatePct: number;
}

export interface CareerSummaryView {
  totalMatches: number;
  totalWins: number;
  winRatePct: number;
  mostPlayedBall: CareerBallHighlight | null;
  highestWinRateBall: CareerBallHighlight | null;
  peakSpeedKmh: number;
  bestBankChain: number;
  deadlockClashesWon: number;
  bestWinStreak: number;
  bestGauntletStreak: number;
  bestGauntletBall: { id: string; name: string; emoji: string } | null;
}

const CAREER_STATS_KEY = 'bvb_career_stats_v1';
const MATCH_HISTORY_KEY = 'bvb_recent_matches_v1';
const PERSONAL_BESTS_KEY = 'bvb_personal_bests_v1';
const ARCHETYPE_WINS_KEY = 'bvb_archetype_wins_v1';
const FAVORITES_KEY = 'bvb_favorite_archetypes_v1';
const SAVE_PREFIX = 'bvb1:';

const EMPTY_CAREER: LocalCareerStats = {
  totalMatches: 0,
  totalWins: 0,
  deadlockClashesWon: 0,
  bestGauntletStreak: 0,
  bestGauntletBallId: null,
  ballStats: {},
};

function sanitizeNonNegInt(val: unknown, maxVal = 1_000_000): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(maxVal, Math.floor(n));
}

export function sanitizeCareerStats(input: unknown): LocalCareerStats {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...EMPTY_CAREER, ballStats: {} };
  }
  const obj = input as Partial<LocalCareerStats>;
  const ballStats: Record<string, BallCareerRecord> = {};
  if (obj.ballStats && typeof obj.ballStats === 'object' && !Array.isArray(obj.ballStats)) {
    const entries = Object.entries(obj.ballStats as Record<string, unknown>);
    for (let i = 0; i < Math.min(200, entries.length); i++) {
      const [ballId, recRaw] = entries[i];
      if (!ballId || typeof ballId !== 'string' || ballId.length > 48) continue;
      if (!recRaw || typeof recRaw !== 'object' || Array.isArray(recRaw)) continue;
      const rec = recRaw as Partial<BallCareerRecord>;
      const matches = sanitizeNonNegInt(rec.matches);
      const wins = Math.min(matches, sanitizeNonNegInt(rec.wins));
      if (matches > 0) {
        ballStats[ballId] = { matches, wins };
      }
    }
  }
  const totalMatches = sanitizeNonNegInt(obj.totalMatches);
  const totalWins = Math.min(totalMatches, sanitizeNonNegInt(obj.totalWins));
  const deadlockClashesWon = sanitizeNonNegInt(obj.deadlockClashesWon);
  const bestGauntletStreak = sanitizeNonNegInt(obj.bestGauntletStreak, 100_000);
  const bestGauntletBallId =
    bestGauntletStreak > 0 &&
    typeof obj.bestGauntletBallId === 'string' &&
    obj.bestGauntletBallId.trim().length > 0
      ? obj.bestGauntletBallId.trim().slice(0, 48)
      : null;
  return {
    totalMatches,
    totalWins,
    deadlockClashesWon,
    bestGauntletStreak,
    bestGauntletBallId,
    ballStats,
  };
}

export function loadCareerStats(): LocalCareerStats {
  try {
    const raw = safeStorageGetItem(CAREER_STATS_KEY);
    if (!raw) return { ...EMPTY_CAREER, ballStats: {} };
    return sanitizeCareerStats(JSON.parse(raw));
  } catch {
    return { ...EMPTY_CAREER, ballStats: {} };
  }
}

export function saveCareerStats(stats: LocalCareerStats): void {
  try {
    safeStorageSetItem(CAREER_STATS_KEY, JSON.stringify(sanitizeCareerStats(stats)));
  } catch {
    // Ignore storage serialization errors
  }
}

export function recordCareerMatchResult(params: {
  archetypeId: string;
  won: boolean;
  deadlocksWon?: number;
}): LocalCareerStats {
  const current = loadCareerStats();
  const ballId = (params.archetypeId || 'standard').slice(0, 48);
  const prevBall = current.ballStats[ballId] ?? { matches: 0, wins: 0 };
  const nextBallStats: Record<string, BallCareerRecord> = {
    ...current.ballStats,
    [ballId]: {
      matches: prevBall.matches + 1,
      wins: prevBall.wins + (params.won ? 1 : 0),
    },
  };
  const next: LocalCareerStats = {
    totalMatches: current.totalMatches + 1,
    totalWins: current.totalWins + (params.won ? 1 : 0),
    deadlockClashesWon:
      current.deadlockClashesWon + sanitizeNonNegInt(params.deadlocksWon ?? 0, 10_000),
    bestGauntletStreak: current.bestGauntletStreak,
    bestGauntletBallId: current.bestGauntletBallId,
    ballStats: nextBallStats,
  };
  saveCareerStats(next);
  return next;
}

export function recordGauntletBest(
  streak: number,
  ballId: string
): { stats: LocalCareerStats; isNewBest: boolean } {
  const cleanStreak = sanitizeNonNegInt(streak, 100_000);
  const current = loadCareerStats();
  if (cleanStreak <= current.bestGauntletStreak || cleanStreak <= 0) {
    return { stats: current, isNewBest: false };
  }
  const cleanBallId = (ballId || 'standard').slice(0, 48);
  const next: LocalCareerStats = {
    ...current,
    bestGauntletStreak: cleanStreak,
    bestGauntletBallId: cleanBallId,
  };
  saveCareerStats(next);
  return { stats: next, isNewBest: true };
}

export function computeCareerSummary(
  stats: LocalCareerStats,
  history: RecentMatchHistoryState,
  personalBests: PersonalBests,
  resolveBallInfo: (ballId: string) => { name: string; emoji: string }
): CareerSummaryView {
  const winRatePct =
    stats.totalMatches > 0 ? Math.round((stats.totalWins / stats.totalMatches) * 100) : 0;

  let mostPlayedBall: CareerBallHighlight | null = null;
  let highestWinRateBall: CareerBallHighlight | null = null;
  let bestRateWithMinSample: CareerBallHighlight | null = null;

  for (const [id, rec] of Object.entries(stats.ballStats)) {
    if (!rec || rec.matches <= 0) continue;
    const info = resolveBallInfo(id);
    const rate = Math.round((rec.wins / rec.matches) * 100);
    const item: CareerBallHighlight = {
      id,
      name: info.name,
      emoji: info.emoji,
      matches: rec.matches,
      wins: rec.wins,
      winRatePct: rate,
    };

    if (
      !mostPlayedBall ||
      item.matches > mostPlayedBall.matches ||
      (item.matches === mostPlayedBall.matches && item.wins > mostPlayedBall.wins)
    ) {
      mostPlayedBall = item;
    }

    if (item.matches >= 2) {
      if (
        !bestRateWithMinSample ||
        item.winRatePct > bestRateWithMinSample.winRatePct ||
        (item.winRatePct === bestRateWithMinSample.winRatePct &&
          item.matches > bestRateWithMinSample.matches)
      ) {
        bestRateWithMinSample = item;
      }
    }

    if (
      !highestWinRateBall ||
      item.winRatePct > highestWinRateBall.winRatePct ||
      (item.winRatePct === highestWinRateBall.winRatePct &&
        item.wins > highestWinRateBall.wins)
    ) {
      highestWinRateBall = item;
    }
  }

  const bestGauntletBall =
    stats.bestGauntletStreak > 0 && stats.bestGauntletBallId
      ? {
          id: stats.bestGauntletBallId,
          ...resolveBallInfo(stats.bestGauntletBallId),
        }
      : null;

  return {
    totalMatches: stats.totalMatches,
    totalWins: stats.totalWins,
    winRatePct,
    mostPlayedBall,
    highestWinRateBall: bestRateWithMinSample ?? highestWinRateBall,
    peakSpeedKmh: personalBests.peakSpeedKmh,
    bestBankChain: personalBests.bestBankChain,
    deadlockClashesWon: stats.deadlockClashesWon,
    bestWinStreak: history.bestWinStreak,
    bestGauntletStreak: stats.bestGauntletStreak,
    bestGauntletBall,
  };
}

export function resetAllLocalProgression(): {
  careerStats: LocalCareerStats;
  matchHistory: RecentMatchHistoryState;
  personalBests: PersonalBests;
  archetypeWins: Record<string, number>;
  favoriteBalls: string[];
} {
  safeStorageRemoveItem(CAREER_STATS_KEY);
  safeStorageRemoveItem(MATCH_HISTORY_KEY);
  safeStorageRemoveItem(PERSONAL_BESTS_KEY);
  safeStorageRemoveItem(ARCHETYPE_WINS_KEY);
  safeStorageRemoveItem(FAVORITES_KEY);
  return {
    careerStats: { ...EMPTY_CAREER, ballStats: {} },
    matchHistory: { matches: [], winStreak: 0, bestWinStreak: 0 },
    personalBests: { peakSpeedKmh: 0, bestBankChain: 0, bestHitStreak: 0 },
    archetypeWins: {},
    favoriteBalls: [],
  };
}

interface ProfileBackupPayloadV1 {
  v: 1;
  careerStats: LocalCareerStats;
  matchHistory: RecentMatchHistoryState;
  personalBests: PersonalBests;
  archetypeWins: Record<string, number>;
  favoriteBalls: string[];
  comfortPrefs: ComfortPreferences;
  localMatchFormat: LocalMatchFormatId;
}

function toUtf8Base64(text: string): string {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
  return btoa(unescape(encodeURIComponent(text)));
}

function fromUtf8Base64(b64: string): string {
  const bin = atob(b64);
  if (typeof TextDecoder !== 'undefined') {
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return decodeURIComponent(escape(bin));
}

export function exportLocalProfileSave(): string {
  const payload: ProfileBackupPayloadV1 = {
    v: 1,
    careerStats: loadCareerStats(),
    matchHistory: loadRecentMatchHistory(),
    personalBests: loadPersonalBests(),
    archetypeWins: loadArchetypeWins(),
    favoriteBalls: loadFavoriteBallIds(),
    comfortPrefs: loadComfortPrefs(),
    localMatchFormat: loadLocalMatchFormat(),
  };
  return `${SAVE_PREFIX}${toUtf8Base64(JSON.stringify(payload))}`;
}

export interface ProfileImportResult {
  ok: boolean;
  error?: string;
  state?: {
    careerStats: LocalCareerStats;
    matchHistory: RecentMatchHistoryState;
    personalBests: PersonalBests;
    archetypeWins: Record<string, number>;
    favoriteBalls: string[];
    comfortPrefs: ComfortPreferences;
    localMatchFormat: LocalMatchFormatId;
  };
}

function sanitizeMatchHistoryInput(input: unknown): RecentMatchHistoryState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { matches: [], winStreak: 0, bestWinStreak: 0 };
  }
  const obj = input as Partial<RecentMatchHistoryState>;
  const rawList = Array.isArray(obj.matches) ? obj.matches : [];
  const matches: RecentMatchEntry[] = [];
  for (let i = 0; i < Math.min(10, rawList.length); i++) {
    const m = rawList[i] as Partial<RecentMatchEntry> | null;
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    matches.push({
      id: typeof m.id === 'string' && m.id ? m.id.slice(0, 48) : `imp-${i}-${Date.now()}`,
      archetypeId: typeof m.archetypeId === 'string' ? m.archetypeId.slice(0, 48) : 'standard',
      archetypeName: typeof m.archetypeName === 'string' ? m.archetypeName.slice(0, 48) : 'Fighter',
      archetypeEmoji: typeof m.archetypeEmoji === 'string' ? m.archetypeEmoji.slice(0, 8) : '⚡',
      opponentId: typeof m.opponentId === 'string' ? m.opponentId.slice(0, 48) : 'standard',
      opponentName: typeof m.opponentName === 'string' ? m.opponentName.slice(0, 48) : 'Opponent',
      opponentEmoji: typeof m.opponentEmoji === 'string' ? m.opponentEmoji.slice(0, 8) : '🔥',
      won: Boolean(m.won),
      peakSpeedKmh: sanitizeNonNegInt(m.peakSpeedKmh, 50_000),
      scoreLabel: typeof m.scoreLabel === 'string' ? m.scoreLabel.slice(0, 20) : '0-0',
      modeLabel:
        m.modeLabel === 'Online' || m.modeLabel === 'Local 2P' || m.modeLabel === 'Solo'
          ? m.modeLabel
          : 'Solo',
      timestamp: sanitizeNonNegInt(m.timestamp, Number.MAX_SAFE_INTEGER),
    });
  }
  const winStreak = sanitizeNonNegInt(obj.winStreak, 100_000);
  const bestWinStreak = Math.max(winStreak, sanitizeNonNegInt(obj.bestWinStreak, 100_000));
  return { matches, winStreak, bestWinStreak };
}

export function importLocalProfileSave(rawInput: string): ProfileImportResult {
  try {
    const trimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
    if (!trimmed || trimmed.length > 100_000) {
      return { ok: false, error: 'Paste a valid Ball VS Ball save string first.' };
    }
    const jsonStr = trimmed.startsWith(SAVE_PREFIX)
      ? fromUtf8Base64(trimmed.slice(SAVE_PREFIX.length))
      : trimmed;
    const parsed = JSON.parse(jsonStr) as Partial<ProfileBackupPayloadV1> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Unrecognized save format.' };
    }
    if (parsed.v !== 1) {
      return { ok: false, error: 'Unsupported save version.' };
    }
    if (!('careerStats' in parsed) && !('personalBests' in parsed) && !('matchHistory' in parsed)) {
      return { ok: false, error: 'Save string is missing profile records.' };
    }

    const careerStats = sanitizeCareerStats(parsed.careerStats);
    const matchHistory = sanitizeMatchHistoryInput(parsed.matchHistory);
    const pbRaw = (parsed.personalBests ?? {}) as Partial<PersonalBests>;
    const personalBests: PersonalBests = {
      peakSpeedKmh: sanitizeNonNegInt(pbRaw.peakSpeedKmh, 100_000),
      bestBankChain: sanitizeNonNegInt(pbRaw.bestBankChain, 10_000),
      bestHitStreak: sanitizeNonNegInt(pbRaw.bestHitStreak, 10_000),
    };

    const winsClean: Record<string, number> = {};
    if (
      parsed.archetypeWins &&
      typeof parsed.archetypeWins === 'object' &&
      !Array.isArray(parsed.archetypeWins)
    ) {
      for (const [k, v] of Object.entries(parsed.archetypeWins).slice(0, 200)) {
        if (typeof k === 'string' && k.length > 0 && k.length <= 48) {
          const n = sanitizeNonNegInt(v, 1_000_000);
          if (n > 0) winsClean[k] = n;
        }
      }
    }

    const favClean: string[] = [];
    const favSeen = new Set<string>();
    if (Array.isArray(parsed.favoriteBalls)) {
      for (let i = 0; i < Math.min(200, parsed.favoriteBalls.length); i++) {
        const id = parsed.favoriteBalls[i];
        if (typeof id === 'string' && id.length > 0 && id.length <= 48 && !favSeen.has(id)) {
          favSeen.add(id);
          favClean.push(id);
        }
      }
    }

    const comfortPrefs = sanitizeComfortPrefsInput(parsed.comfortPrefs);
    const localMatchFormat: LocalMatchFormatId = isLocalMatchFormatId(parsed.localMatchFormat)
      ? parsed.localMatchFormat
      : loadLocalMatchFormat();

    saveCareerStats(careerStats);
    saveRecentMatchHistory(matchHistory);
    savePersonalBests(personalBests);
    saveArchetypeWins(winsClean);
    saveFavoriteBallIds(favClean);
    saveComfortPrefs(comfortPrefs);
    saveLocalMatchFormat(localMatchFormat);

    return {
      ok: true,
      state: {
        careerStats,
        matchHistory,
        personalBests,
        archetypeWins: winsClean,
        favoriteBalls: favClean,
        comfortPrefs,
        localMatchFormat,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Invalid or corrupted save string. No local data was modified.',
    };
  }
}
