/**
 * Local 4-Player Pass-and-Play "Mini-Tournament" Bracket State Machine & Custom Local Player Nicknames.
 * Runs a clean 3-match elimination bracket (Semifinal A -> Semifinal B -> Grand Final)
 * on a single device using the existing Local 2P / Solo / CPU match engine.
 */
import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';
import { isCustomArenaId } from './arenas';

export const LOCAL_PLAYER_NAMES_STORAGE_KEY = 'ballvsball_local_player_names_v1';

export const DEFAULT_LOCAL_PLAYER_NAMES: readonly [string, string, string, string] = Object.freeze([
  'P1',
  'P2',
  'P3',
  'P4',
]);

export type LocalPlayerNameTuple = [string, string, string, string];

/**
 * Plain-text sanitizes a local player nickname while typing (max 12 chars, strips control/HTML tag chars).
 */
export function sanitizeLocalPlayerNameInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>`]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 12);
}

/**
 * Resolves a display-ready local player name (max 12 chars, plain-text sanitized, defaulting cleanly to P1/P2/P3/P4).
 */
export function resolveLocalPlayerName(
  raw: unknown,
  slotIndex: 0 | 1 | 2 | 3 = 0
): string {
  const cleaned = sanitizeLocalPlayerNameInput(raw).trim();
  if (!cleaned) {
    return DEFAULT_LOCAL_PLAYER_NAMES[slotIndex] || `P${slotIndex + 1}`;
  }
  return cleaned;
}

export function loadLocalPlayerNames(): LocalPlayerNameTuple {
  try {
    const raw = safeStorageGetItem(LOCAL_PLAYER_NAMES_STORAGE_KEY);
    if (!raw) {
      return [...DEFAULT_LOCAL_PLAYER_NAMES] as LocalPlayerNameTuple;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [...DEFAULT_LOCAL_PLAYER_NAMES] as LocalPlayerNameTuple;
    }
    return [
      resolveLocalPlayerName(parsed[0], 0),
      resolveLocalPlayerName(parsed[1], 1),
      resolveLocalPlayerName(parsed[2], 2),
      resolveLocalPlayerName(parsed[3], 3),
    ];
  } catch {
    return [...DEFAULT_LOCAL_PLAYER_NAMES] as LocalPlayerNameTuple;
  }
}

export function saveLocalPlayerNames(
  names: readonly [string?, string?, string?, string?]
): LocalPlayerNameTuple {
  const sanitized: LocalPlayerNameTuple = [
    resolveLocalPlayerName(names[0], 0),
    resolveLocalPlayerName(names[1], 1),
    resolveLocalPlayerName(names[2], 2),
    resolveLocalPlayerName(names[3], 3),
  ];
  try {
    safeStorageSetItem(LOCAL_PLAYER_NAMES_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage write errors
  }
  return sanitized;
}

export type TournamentControllerType = 'human' | 'cpu';

export interface TournamentSlot {
  index: 0 | 1 | 2 | 3;
  name: string;
  controller: TournamentControllerType;
  ballId: string;
}

export type TournamentMatchStageIndex = 0 | 1 | 2; // 0 = Semifinal A, 1 = Semifinal B, 2 = Grand Final

export type TournamentPhase = 'setup' | 'in_match' | 'between_matches' | 'champion';

export interface TournamentMatchScore {
  p1Score: number;
  p2Score: number;
  winnerSlotIndex: number;
}

export interface TournamentBracketState {
  phase: TournamentPhase;
  slots: [TournamentSlot, TournamentSlot, TournamentSlot, TournamentSlot];
  currentMatchIndex: TournamentMatchStageIndex;
  semiAWinnerSlot: number | null;
  semiBWinnerSlot: number | null;
  championSlot: number | null;
  matchResults: [
    TournamentMatchScore | null,
    TournamentMatchScore | null,
    TournamentMatchScore | null,
  ];
}

export function createInitialTournamentBracket(
  eligibleBallIds: readonly string[],
  defaultP1BallId: string = 'cyberstriker',
  customNames?: readonly [string?, string?, string?, string?]
): TournamentBracketState {
  const pool = eligibleBallIds.length > 0 ? eligibleBallIds : ['cyberstriker', 'moltenbrawler', 'voidphantom', 'teslaspark'];
  const pickAt = (idx: number, fallback: string): string => pool[idx % pool.length] || fallback;
  const b0 = pool.includes(defaultP1BallId) ? defaultP1BallId : pickAt(0, 'cyberstriker');
  const b1 = pickAt(1, 'moltenbrawler') === b0 ? pickAt(2, 'moltenbrawler') : pickAt(1, 'moltenbrawler');
  const b2 = pickAt(2, 'voidphantom');
  const b3 = pickAt(3, 'teslaspark');
  const persistedNames = customNames ?? loadLocalPlayerNames();

  return {
    phase: 'setup',
    slots: [
      { index: 0, name: resolveLocalPlayerName(persistedNames[0], 0), controller: 'human', ballId: b0 },
      { index: 1, name: resolveLocalPlayerName(persistedNames[1], 1), controller: 'human', ballId: b1 },
      { index: 2, name: resolveLocalPlayerName(persistedNames[2], 2), controller: 'cpu', ballId: b2 },
      { index: 3, name: resolveLocalPlayerName(persistedNames[3], 3), controller: 'cpu', ballId: b3 },
    ],
    currentMatchIndex: 0,
    semiAWinnerSlot: null,
    semiBWinnerSlot: null,
    championSlot: null,
    matchResults: [null, null, null],
  };
}

export function getTournamentStageTitle(matchIndex: TournamentMatchStageIndex): {
  title: string;
  shortBadge: string;
} {
  if (matchIndex === 0) {
    return { title: 'Semifinal A · Bout 1 of 3', shortBadge: 'SEMIFINAL A' };
  }
  if (matchIndex === 1) {
    return { title: 'Semifinal B · Bout 2 of 3', shortBadge: 'SEMIFINAL B' };
  }
  return { title: 'Grand Final · Championship Bout', shortBadge: 'GRAND FINAL' };
}

export function getTournamentMatchParticipants(
  state: TournamentBracketState,
  matchIndex: TournamentMatchStageIndex = state.currentMatchIndex
): {
  p1Slot: TournamentSlot;
  p2Slot: TournamentSlot;
  stageTitle: string;
  shortBadge: string;
} {
  const { title, shortBadge } = getTournamentStageTitle(matchIndex);
  if (matchIndex === 0) {
    return {
      p1Slot: state.slots[0],
      p2Slot: state.slots[1],
      stageTitle: title,
      shortBadge,
    };
  }
  if (matchIndex === 1) {
    return {
      p1Slot: state.slots[2],
      p2Slot: state.slots[3],
      stageTitle: title,
      shortBadge,
    };
  }
  const sA = state.semiAWinnerSlot !== null ? state.slots[state.semiAWinnerSlot] : state.slots[0];
  const sB = state.semiBWinnerSlot !== null ? state.slots[state.semiBWinnerSlot] : state.slots[2];
  return {
    p1Slot: sA,
    p2Slot: sB,
    stageTitle: title,
    shortBadge,
  };
}

export function recordTournamentMatchResult(
  state: TournamentBracketState,
  winnerSide: 'p1' | 'p2',
  p1Score: number,
  p2Score: number
): TournamentBracketState {
  const { p1Slot, p2Slot } = getTournamentMatchParticipants(state, state.currentMatchIndex);
  const winningSlot = winnerSide === 'p1' ? p1Slot : p2Slot;
  const nextResults: [
    TournamentMatchScore | null,
    TournamentMatchScore | null,
    TournamentMatchScore | null,
  ] = [...state.matchResults] as [
    TournamentMatchScore | null,
    TournamentMatchScore | null,
    TournamentMatchScore | null,
  ];
  nextResults[state.currentMatchIndex] = {
    p1Score,
    p2Score,
    winnerSlotIndex: winningSlot.index,
  };

  if (state.currentMatchIndex === 0) {
    return {
      ...state,
      phase: 'between_matches',
      semiAWinnerSlot: winningSlot.index,
      currentMatchIndex: 1,
      matchResults: nextResults,
    };
  }
  if (state.currentMatchIndex === 1) {
    return {
      ...state,
      phase: 'between_matches',
      semiBWinnerSlot: winningSlot.index,
      currentMatchIndex: 2,
      matchResults: nextResults,
    };
  }
  return {
    ...state,
    phase: 'champion',
    championSlot: winningSlot.index,
    matchResults: nextResults,
  };
}

/**
 * Local 2P "Head-to-Head" Rivalry Counter (persisted in safe localStorage).
 * Tracks all-time win counts between any pair of sanitized local player nicknames
 * (e.g., "P1 5 — 4 P2" or "Ali 3 — 2 Zain") and maps wins accurately even after Swap Sides.
 */
export const LOCAL_2P_RIVALRY_STORAGE_KEY = 'ballvsball_local2p_rivalry_v1';

export interface LocalRivalryRecord {
  p1Name: string;
  p2Name: string;
  p1Wins: number;
  p2Wins: number;
  totalMatches: number;
}

interface StoredRivalryEntry {
  winsA: number;
  winsB: number;
}

type StoredRivalryMap = Record<string, StoredRivalryEntry>;

function loadRivalryMap(): StoredRivalryMap {
  try {
    const raw = safeStorageGetItem(LOCAL_2P_RIVALRY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as StoredRivalryMap;
  } catch {
    return {};
  }
}

function saveRivalryMap(map: StoredRivalryMap): void {
  try {
    safeStorageSetItem(LOCAL_2P_RIVALRY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

function resolveCanonicalRivalryKey(rawP1Name: unknown, rawP2Name: unknown): {
  key: string;
  p1Display: string;
  p2Display: string;
  p1IsCanonicalA: boolean;
} {
  const p1Display = resolveLocalPlayerName(rawP1Name, 0);
  const p2Display = resolveLocalPlayerName(rawP2Name, 1);
  const norm1 = p1Display.toLowerCase();
  const norm2 = p2Display.toLowerCase();
  if (norm1 === norm2) {
    return {
      key: `${norm1}::__mirror__`,
      p1Display,
      p2Display,
      p1IsCanonicalA: true,
    };
  }
  const p1IsCanonicalA = norm1 < norm2;
  const key = p1IsCanonicalA ? `${norm1}::${norm2}` : `${norm2}::${norm1}`;
  return {
    key,
    p1Display,
    p2Display,
    p1IsCanonicalA,
  };
}

export function getLocalRivalryRecord(
  rawP1Name: unknown,
  rawP2Name: unknown
): LocalRivalryRecord {
  const { key, p1Display, p2Display, p1IsCanonicalA } = resolveCanonicalRivalryKey(
    rawP1Name,
    rawP2Name
  );
  const map = loadRivalryMap();
  const entry = map[key];
  const winsA =
    entry && typeof entry.winsA === 'number' && Number.isFinite(entry.winsA)
      ? Math.max(0, Math.floor(entry.winsA))
      : 0;
  const winsB =
    entry && typeof entry.winsB === 'number' && Number.isFinite(entry.winsB)
      ? Math.max(0, Math.floor(entry.winsB))
      : 0;
  const p1Wins = p1IsCanonicalA ? winsA : winsB;
  const p2Wins = p1IsCanonicalA ? winsB : winsA;
  return {
    p1Name: p1Display,
    p2Name: p2Display,
    p1Wins,
    p2Wins,
    totalMatches: p1Wins + p2Wins,
  };
}

export function recordLocalRivalryWin(
  rawP1Name: unknown,
  rawP2Name: unknown,
  winnerSide: 'p1' | 'p2'
): LocalRivalryRecord {
  const { key, p1Display, p2Display, p1IsCanonicalA } = resolveCanonicalRivalryKey(
    rawP1Name,
    rawP2Name
  );
  const map = loadRivalryMap();
  const prev = map[key] || { winsA: 0, winsB: 0 };
  const prevA =
    typeof prev.winsA === 'number' && Number.isFinite(prev.winsA)
      ? Math.max(0, Math.floor(prev.winsA))
      : 0;
  const prevB =
    typeof prev.winsB === 'number' && Number.isFinite(prev.winsB)
      ? Math.max(0, Math.floor(prev.winsB))
      : 0;
  const incrementA = (winnerSide === 'p1' && p1IsCanonicalA) || (winnerSide === 'p2' && !p1IsCanonicalA);
  const nextA = incrementA ? prevA + 1 : prevA;
  const nextB = incrementA ? prevB : prevB + 1;
  map[key] = { winsA: nextA, winsB: nextB };
  saveRivalryMap(map);
  const p1Wins = p1IsCanonicalA ? nextA : nextB;
  const p2Wins = p1IsCanonicalA ? nextB : nextA;
  return {
    p1Name: p1Display,
    p2Name: p2Display,
    p1Wins,
    p2Wins,
    totalMatches: p1Wins + p2Wins,
  };
}

export function resetLocalRivalryRecord(
  rawP1Name: unknown,
  rawP2Name: unknown
): LocalRivalryRecord {
  const { key, p1Display, p2Display } = resolveCanonicalRivalryKey(rawP1Name, rawP2Name);
  const map = loadRivalryMap();
  delete map[key];
  saveRivalryMap(map);
  return {
    p1Name: p1Display,
    p2Name: p2Display,
    p1Wins: 0,
    p2Wins: 0,
    totalMatches: 0,
  };
}

/**
 * "Auto-Rotate Arena on Rematch" Toggle (Local Solo & Local 2P, persisted in safe localStorage).
 */
export const AUTO_ROTATE_ARENA_STORAGE_KEY = 'ballvsball_auto_rotate_arena_v1';

export function loadAutoRotateArenaPref(): boolean {
  try {
    return safeStorageGetItem(AUTO_ROTATE_ARENA_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveAutoRotateArenaPref(enabled: boolean): boolean {
  try {
    safeStorageSetItem(AUTO_ROTATE_ARENA_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
  return enabled;
}

export function pickNextRotatedArenaLayout(
  currentLayout: number | 'auto' | string | null | undefined,
  totalLayouts: number = 5
): number {
  const count = Math.max(2, Math.floor(totalLayouts));
  if (typeof currentLayout === 'number' && Number.isFinite(currentLayout) && currentLayout >= 0) {
    return (Math.floor(currentLayout) + 1) % count;
  }
  return Math.floor(Math.random() * count);
}

/**
 * Frictionless Room-Code Input Sanitizer & 1-Click Invite Link Builder.
 * Strictly alphanumeric-sanitized, auto-trimmed, and uppercase-normalized (max 24 chars).
 */
export function sanitizeRoomCodeInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 24);
}

export function buildRoomInviteUrl(rawRoomCode: unknown): string {
  const code = sanitizeRoomCodeInput(rawRoomCode);
  if (typeof window === 'undefined') {
    return code ? `?room=${encodeURIComponent(code)}` : '';
  }
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    if (code) {
      url.searchParams.set('room', code);
    }
    return url.toString();
  } catch {
    const base = `${window.location.origin}${window.location.pathname}`;
    return code ? `${base}?room=${encodeURIComponent(code)}` : base;
  }
}

/**
 * 1-Click "Quick Resume" Pill on Title Screen (persisted in safe localStorage).
 * Remembers the player's most recently played local setup (mode, archetype ID, arena preset, and AI tier)
 * and silently validates that the saved ball ID and arena preset still exist before rendering.
 */
export const QUICK_RESUME_STORAGE_KEY = 'ballvsball_quick_resume_v1';

export type QuickResumeModeId = 'vs_bot' | 'local2p' | 'gauntlet' | 'drills' | 'cpu_vs_cpu';
export type QuickResumeArenaPreset = string;
export type QuickResumeAiTier = 'casual' | 'tactical' | 'ace';

export interface QuickResumeLocalSetup {
  mode: QuickResumeModeId;
  ballId: string;
  p2BallId?: string;
  arenaPreset: QuickResumeArenaPreset;
  arenaLayout: number | 'auto';
  aiTier: QuickResumeAiTier;
  updatedAt: number;
}

const VALID_QUICK_RESUME_MODES: ReadonlySet<string> = new Set([
  'vs_bot',
  'local2p',
  'gauntlet',
  'drills',
  'cpu_vs_cpu',
]);
const VALID_QUICK_RESUME_ARENAS: ReadonlySet<string> = new Set(['Default', 'Road', 'Ice']);
const isValidQuickResumeArena = (arenaId: unknown): arenaId is string =>
  typeof arenaId === 'string' &&
  (VALID_QUICK_RESUME_ARENAS.has(arenaId) || isCustomArenaId(arenaId));
const VALID_QUICK_RESUME_TIERS: ReadonlySet<string> = new Set(['casual', 'tactical', 'ace']);

export function loadQuickResumeSetup(
  validBallIds: readonly string[]
): QuickResumeLocalSetup | null {
  try {
    if (!validBallIds || validBallIds.length === 0) return null;
    const raw = safeStorageGetItem(QUICK_RESUME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuickResumeLocalSetup> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const validSet = new Set(validBallIds);
    const ballId = typeof parsed.ballId === 'string' ? parsed.ballId.trim() : '';
    if (!ballId || !validSet.has(ballId)) return null;

    const arenaPreset = isValidQuickResumeArena(parsed.arenaPreset)
      ? (parsed.arenaPreset as QuickResumeArenaPreset)
      : null;
    if (!arenaPreset) return null;

    const mode =
      typeof parsed.mode === 'string' && VALID_QUICK_RESUME_MODES.has(parsed.mode)
        ? (parsed.mode as QuickResumeModeId)
        : 'vs_bot';

    const aiTier =
      typeof parsed.aiTier === 'string' && VALID_QUICK_RESUME_TIERS.has(parsed.aiTier)
        ? (parsed.aiTier as QuickResumeAiTier)
        : 'tactical';

    const p2BallId =
      typeof parsed.p2BallId === 'string' && validSet.has(parsed.p2BallId.trim())
        ? parsed.p2BallId.trim()
        : undefined;

    const arenaLayout: number | 'auto' =
      typeof parsed.arenaLayout === 'number' &&
      Number.isFinite(parsed.arenaLayout) &&
      parsed.arenaLayout >= 0 &&
      parsed.arenaLayout <= 12
        ? Math.floor(parsed.arenaLayout)
        : 'auto';

    return {
      mode,
      ballId,
      p2BallId,
      arenaPreset,
      arenaLayout,
      aiTier,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveQuickResumeSetup(
  input: Omit<QuickResumeLocalSetup, 'updatedAt'>
): QuickResumeLocalSetup {
  const clean: QuickResumeLocalSetup = {
    mode: VALID_QUICK_RESUME_MODES.has(input.mode) ? input.mode : 'vs_bot',
    ballId: String(input.ballId || 'standard').trim(),
    p2BallId: input.p2BallId ? String(input.p2BallId).trim() : undefined,
    arenaPreset: isValidQuickResumeArena(input.arenaPreset) ? input.arenaPreset : 'Default',
    arenaLayout:
      typeof input.arenaLayout === 'number' && Number.isFinite(input.arenaLayout)
        ? Math.max(0, Math.floor(input.arenaLayout))
        : 'auto',
    aiTier: VALID_QUICK_RESUME_TIERS.has(input.aiTier) ? input.aiTier : 'tactical',
    updatedAt: Date.now(),
  };
  try {
    safeStorageSetItem(QUICK_RESUME_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors
  }
  return clean;
}

export function formatQuickResumeModeLabel(setup: QuickResumeLocalSetup): string {
  const tierName =
    setup.aiTier === 'casual' ? 'Chill' : setup.aiTier === 'ace' ? 'Apex' : 'Rival';
  switch (setup.mode) {
    case 'vs_bot':
      return `vs Bot (${tierName})`;
    case 'local2p':
      return 'Local 2P';
    case 'gauntlet':
      return 'Gauntlet';
    case 'drills':
      return 'Skill Drills';
    case 'cpu_vs_cpu':
      return 'CPU vs CPU';
    default:
      return 'Local Solo';
  }
}


