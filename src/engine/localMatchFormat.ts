import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';

/**
 * Local-only match format preference for Local Solo & Local 2P.
 * Strictly isolated from Ranked/Online matchmaking rules (which always use 3 hearts).
 */
export type LocalMatchFormatId = 'bo1' | 'bo3' | 'bo5' | 'endless';

export interface LocalMatchFormatSpec {
  id: LocalMatchFormatId;
  label: string;
  shortLabel: string;
  targetWins: 1 | 2 | 3 | null;
  description: string;
}

export const LOCAL_MATCH_FORMAT_SPECS: readonly LocalMatchFormatSpec[] = Object.freeze([
  Object.freeze({
    id: 'bo1',
    label: 'First to 1',
    shortLabel: 'BO1',
    targetWins: 1,
    description: 'Single-round sudden clash — first KO wins the match',
  }),
  Object.freeze({
    id: 'bo3',
    label: 'Best of 3',
    shortLabel: 'BO3',
    targetWins: 2,
    description: 'First to 2 round wins takes the series',
  }),
  Object.freeze({
    id: 'bo5',
    label: 'Best of 5',
    shortLabel: 'BO5',
    targetWins: 3,
    description: 'First to 3 round wins — classic arcade tournament set',
  }),
  Object.freeze({
    id: 'endless',
    label: 'Endless',
    shortLabel: 'ENDLESS',
    targetWins: null,
    description: 'Continuous rounds with live win tally until you exit',
  }),
]);

const STORAGE_KEY = 'bvb_local_match_format_v1';

export function isLocalMatchFormatId(value: unknown): value is LocalMatchFormatId {
  return value === 'bo1' || value === 'bo3' || value === 'bo5' || value === 'endless';
}

export function getLocalFormatSpec(fmt: LocalMatchFormatId): LocalMatchFormatSpec {
  for (let i = 0; i < LOCAL_MATCH_FORMAT_SPECS.length; i++) {
    if (LOCAL_MATCH_FORMAT_SPECS[i].id === fmt) {
      return LOCAL_MATCH_FORMAT_SPECS[i];
    }
  }
  return LOCAL_MATCH_FORMAT_SPECS[1]; // Best of 3 default
}

export function loadLocalMatchFormat(): LocalMatchFormatId {
  try {
    const raw = safeStorageGetItem(STORAGE_KEY);
    if (isLocalMatchFormatId(raw)) {
      return raw;
    }
    return 'bo3';
  } catch {
    return 'bo3';
  }
}

export function saveLocalMatchFormat(fmt: LocalMatchFormatId): void {
  try {
    if (isLocalMatchFormatId(fmt)) {
      safeStorageSetItem(STORAGE_KEY, fmt);
    }
  } catch {
    // Ignore storage write errors
  }
}
