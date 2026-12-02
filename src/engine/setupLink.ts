import { ArenaVisualThemeId, isArenaVisualThemeId } from './comfortPrefs';

export type ShareableArenaChoice = 'Default' | 'Road' | 'Ice';
export type ShareableArenaLayout = number | 'auto';

export interface ParsedSetupParams {
  ballId?: string;
  arenaChoice?: ShareableArenaChoice;
  arenaTheme?: ArenaVisualThemeId;
  arenaLayout?: ShareableArenaLayout;
}

const VALID_ARENA_CHOICES = new Set<ShareableArenaChoice>(['Default', 'Road', 'Ice']);

export function parseSetupQueryParams(
  search: string,
  validBallIds: ReadonlySet<string>,
  lockedBallIds?: ReadonlySet<string>
): ParsedSetupParams {
  if (!search || typeof search !== 'string') return {};
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const result: ParsedSetupParams = {};

    const rawBall = params.get('ball')?.trim();
    if (rawBall && validBallIds.has(rawBall) && (!lockedBallIds || !lockedBallIds.has(rawBall))) {
      result.ballId = rawBall;
    }

    const rawArena = params.get('arena')?.trim() as ShareableArenaChoice | undefined;
    if (rawArena && VALID_ARENA_CHOICES.has(rawArena)) {
      result.arenaChoice = rawArena;
    }

    const rawTheme = params.get('theme')?.trim();
    if (rawTheme && isArenaVisualThemeId(rawTheme)) {
      result.arenaTheme = rawTheme;
    }

    const rawLayout = params.get('layout')?.trim();
    if (rawLayout === 'auto') {
      result.arenaLayout = 'auto';
    } else if (rawLayout !== undefined && rawLayout !== '') {
      const parsed = Number(rawLayout);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 4) {
        result.arenaLayout = parsed;
      }
    }

    return result;
  } catch {
    return {};
  }
}

export interface ShareableSetupInput {
  ballId?: string | null;
  arenaChoice?: string | null;
  arenaTheme?: ArenaVisualThemeId | null;
  arenaLayout?: number | 'auto' | null;
}

export function buildShareableSetupUrl(input: ShareableSetupInput): string {
  const baseOrigin =
    typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}`
      : '/';

  const params = new URLSearchParams();
  if (input.ballId && input.ballId.trim()) {
    params.set('ball', input.ballId.trim());
  }
  if (input.arenaChoice && VALID_ARENA_CHOICES.has(input.arenaChoice as ShareableArenaChoice)) {
    params.set('arena', input.arenaChoice);
  }
  if (input.arenaTheme && isArenaVisualThemeId(input.arenaTheme)) {
    params.set('theme', input.arenaTheme);
  }
  if (input.arenaLayout === 'auto') {
    params.set('layout', 'auto');
  } else if (
    typeof input.arenaLayout === 'number' &&
    Number.isInteger(input.arenaLayout) &&
    input.arenaLayout >= 0 &&
    input.arenaLayout <= 4
  ) {
    params.set('layout', String(input.arenaLayout));
  }

  const query = params.toString();
  return query ? `${baseOrigin}?${query}` : baseOrigin;
}
