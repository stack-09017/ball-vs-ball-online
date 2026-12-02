import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';

/**
 * Local-persisted player comfort & accessibility preferences.
 * Stored in safeStorage (localStorage with in-memory fallback) under a stable versioned key.
 */
export type ScreenShakeLevel = 'full' | 'reduced' | 'off';
export type AudioMixMode = 'full' | 'impacts' | 'muted';
export type ComfortPresetId = 'arcade' | 'competitive' | 'accessible' | 'custom';
export type ArenaVisualThemeId =
  | 'neon_grid'
  | 'obsidian_forge'
  | 'arctic_lab'
  | 'pro_contrast';

export interface ArenaThemePalette {
  id: ArenaVisualThemeId;
  label: string;
  shortLabel: string;
  description: string;
  swatch: string;
  outerBg: string;
  floorFill: string;
  gridStroke: string;
  gridStrokeContrast: string;
  accentCourtStroke: string;
  accentCourtContrast: string;
  bezelOuter: string;
  bezelInner: string;
  bezelHighlight: string;
  minimalGrid: boolean;
}

export const ARENA_THEME_PALETTES: Readonly<Record<ArenaVisualThemeId, ArenaThemePalette>> =
  Object.freeze({
    neon_grid: Object.freeze({
      id: 'neon_grid',
      label: 'Neon Grid',
      shortLabel: 'Neon',
      description: 'Crisp dark cyber arena with electric cyan grid & containment trim',
      swatch: '#38bdf8',
      outerBg: '#020617',
      floorFill: '#0b1224',
      gridStroke: 'rgba(56, 189, 248, 0.085)',
      gridStrokeContrast: 'rgba(125, 211, 252, 0.16)',
      accentCourtStroke: 'rgba(56, 189, 248, 0.16)',
      accentCourtContrast: 'rgba(125, 211, 252, 0.28)',
      bezelOuter: '#0f172a',
      bezelInner: '#38bdf8',
      bezelHighlight: 'rgba(56, 189, 248, 0.28)',
      minimalGrid: false,
    }),
    obsidian_forge: Object.freeze({
      id: 'obsidian_forge',
      label: 'Obsidian Forge',
      shortLabel: 'Forge',
      description: 'Deep charcoal slate floor with warm ember-tinted bezel accents',
      swatch: '#fb923c',
      outerBg: '#090707',
      floorFill: '#141112',
      gridStroke: 'rgba(251, 146, 60, 0.08)',
      gridStrokeContrast: 'rgba(253, 186, 116, 0.15)',
      accentCourtStroke: 'rgba(249, 115, 22, 0.18)',
      accentCourtContrast: 'rgba(251, 146, 60, 0.30)',
      bezelOuter: '#1c1512',
      bezelInner: '#fb923c',
      bezelHighlight: 'rgba(251, 146, 60, 0.30)',
      minimalGrid: false,
    }),
    arctic_lab: Object.freeze({
      id: 'arctic_lab',
      label: 'Arctic Lab',
      shortLabel: 'Arctic',
      description: 'Cool midnight blue-slate floor with crisp ice-white grid lines',
      swatch: '#bae6fd',
      outerBg: '#040d1a',
      floorFill: '#0d1b2e',
      gridStroke: 'rgba(224, 242, 254, 0.095)',
      gridStrokeContrast: 'rgba(240, 249, 255, 0.18)',
      accentCourtStroke: 'rgba(186, 230, 253, 0.22)',
      accentCourtContrast: 'rgba(224, 242, 254, 0.34)',
      bezelOuter: '#10243d',
      bezelInner: '#bae6fd',
      bezelHighlight: 'rgba(224, 242, 254, 0.28)',
      minimalGrid: false,
    }),
    pro_contrast: Object.freeze({
      id: 'pro_contrast',
      label: 'Pro Contrast',
      shortLabel: 'Pro',
      description: 'Ultra-clean matte dark floor with minimal grid noise for competitive focus',
      swatch: '#cbd5e1',
      outerBg: '#050608',
      floorFill: '#101216',
      gridStroke: 'rgba(148, 163, 184, 0.032)',
      gridStrokeContrast: 'rgba(226, 232, 240, 0.09)',
      accentCourtStroke: 'rgba(226, 232, 240, 0.09)',
      accentCourtContrast: 'rgba(248, 250, 252, 0.20)',
      bezelOuter: '#181b20',
      bezelInner: '#94a3b8',
      bezelHighlight: 'rgba(226, 232, 240, 0.16)',
      minimalGrid: true,
    }),
  });

export const ARENA_VISUAL_THEMES: readonly ArenaThemePalette[] = Object.freeze([
  ARENA_THEME_PALETTES.neon_grid,
  ARENA_THEME_PALETTES.obsidian_forge,
  ARENA_THEME_PALETTES.arctic_lab,
  ARENA_THEME_PALETTES.pro_contrast,
]);

export function isArenaVisualThemeId(value: unknown): value is ArenaVisualThemeId {
  return (
    value === 'neon_grid' ||
    value === 'obsidian_forge' ||
    value === 'arctic_lab' ||
    value === 'pro_contrast'
  );
}

export function getArenaThemePalette(themeId: ArenaVisualThemeId | undefined): ArenaThemePalette {
  if (themeId && isArenaVisualThemeId(themeId)) {
    return ARENA_THEME_PALETTES[themeId];
  }
  return ARENA_THEME_PALETTES.neon_grid;
}

export interface ComfortPreferences {
  volume: number; // 0.0 - 1.0
  muted: boolean;
  audioMix: AudioMixMode;
  ballVoicesEnabled: boolean;
  screenShake: ScreenShakeLevel;
  highContrastOutlines: boolean;
  colorblindSafe: boolean;
  autoQuality: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  arenaTheme: ArenaVisualThemeId;
  cleanHud?: boolean;
  batterySaver?: boolean;
  preset?: ComfortPresetId;
}

const STORAGE_KEY = 'ballvsball_comfort_prefs_v1';

export const DEFAULT_COMFORT_PREFS: Readonly<ComfortPreferences> = Object.freeze({
  volume: 0.8,
  muted: false,
  audioMix: 'full',
  ballVoicesEnabled: true,
  screenShake: 'full',
  highContrastOutlines: false,
  colorblindSafe: false,
  autoQuality: true,
  hapticsEnabled: true,
  reducedMotion: false,
  arenaTheme: 'neon_grid',
  cleanHud: false,
  batterySaver: false,
  preset: 'arcade',
});

export function detectOsReducedMotionBool(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function detectOsReducedMotionDefault(): ScreenShakeLevel {
  return detectOsReducedMotionBool() ? 'reduced' : 'full';
}

export function inferComfortPreset(prefs: ComfortPreferences): ComfortPresetId {
  if (
    !prefs.muted &&
    prefs.audioMix === 'full' &&
    prefs.screenShake === 'full' &&
    !prefs.highContrastOutlines &&
    !prefs.colorblindSafe &&
    !prefs.reducedMotion
  ) {
    return 'arcade';
  }
  if (
    !prefs.muted &&
    prefs.audioMix === 'impacts' &&
    prefs.screenShake === 'reduced' &&
    prefs.highContrastOutlines &&
    !prefs.colorblindSafe &&
    !prefs.reducedMotion
  ) {
    return 'competitive';
  }
  if (
    prefs.colorblindSafe &&
    prefs.reducedMotion &&
    prefs.highContrastOutlines &&
    (prefs.screenShake === 'off' || prefs.screenShake === 'reduced')
  ) {
    return 'accessible';
  }
  return 'custom';
}

export function applyComfortPreset(
  current: ComfortPreferences,
  preset: Exclude<ComfortPresetId, 'custom'>
): ComfortPreferences {
  const restoredVolume = current.volume <= 0.01 ? 0.8 : current.volume;
  if (preset === 'arcade') {
    return {
      ...current,
      volume: restoredVolume,
      muted: false,
      audioMix: 'full',
      screenShake: 'full',
      highContrastOutlines: false,
      colorblindSafe: false,
      autoQuality: true,
      reducedMotion: false,
      preset: 'arcade',
    };
  }
  if (preset === 'competitive') {
    return {
      ...current,
      volume: restoredVolume,
      muted: false,
      audioMix: 'impacts',
      screenShake: 'reduced',
      highContrastOutlines: true,
      colorblindSafe: false,
      autoQuality: true,
      reducedMotion: false,
      preset: 'competitive',
    };
  }
  return {
    ...current,
    volume: restoredVolume,
    muted: false,
    audioMix: current.audioMix === 'muted' ? 'full' : current.audioMix,
    screenShake: 'off',
    highContrastOutlines: true,
    colorblindSafe: true,
    autoQuality: true,
    reducedMotion: true,
    preset: 'accessible',
  };
}

export function sanitizeComfortPrefsInput(
  parsed: Partial<ComfortPreferences> | null | undefined,
  osReducedFallback?: boolean
): ComfortPreferences {
  const osReduced = typeof osReducedFallback === 'boolean' ? osReducedFallback : detectOsReducedMotionBool();
  const safeObj = parsed && typeof parsed === 'object' ? parsed : {};
  const volume =
    typeof safeObj.volume === 'number' && Number.isFinite(safeObj.volume)
      ? Math.max(0, Math.min(1, safeObj.volume))
      : DEFAULT_COMFORT_PREFS.volume;
  const rawMuted =
    typeof safeObj.muted === 'boolean' ? safeObj.muted : DEFAULT_COMFORT_PREFS.muted;
  const audioMix: AudioMixMode =
    safeObj.audioMix === 'full' || safeObj.audioMix === 'impacts' || safeObj.audioMix === 'muted'
      ? safeObj.audioMix
      : rawMuted
        ? 'muted'
        : 'full';
  const muted = audioMix === 'muted' ? true : rawMuted && safeObj.audioMix === undefined;
  const screenShake: ScreenShakeLevel =
    safeObj.screenShake === 'full' ||
    safeObj.screenShake === 'reduced' ||
    safeObj.screenShake === 'off'
      ? safeObj.screenShake
      : osReduced
        ? 'reduced'
        : DEFAULT_COMFORT_PREFS.screenShake;
  const highContrastOutlines =
    typeof safeObj.highContrastOutlines === 'boolean'
      ? safeObj.highContrastOutlines
      : DEFAULT_COMFORT_PREFS.highContrastOutlines;
  const colorblindSafe =
    typeof safeObj.colorblindSafe === 'boolean'
      ? safeObj.colorblindSafe
      : DEFAULT_COMFORT_PREFS.colorblindSafe;
  const autoQuality =
    typeof safeObj.autoQuality === 'boolean'
      ? safeObj.autoQuality
      : DEFAULT_COMFORT_PREFS.autoQuality;
  const hapticsEnabled =
    typeof safeObj.hapticsEnabled === 'boolean'
      ? safeObj.hapticsEnabled
      : DEFAULT_COMFORT_PREFS.hapticsEnabled;
  const reducedMotion =
    typeof safeObj.reducedMotion === 'boolean' ? safeObj.reducedMotion : osReduced;
  const arenaTheme: ArenaVisualThemeId = isArenaVisualThemeId(safeObj.arenaTheme)
    ? safeObj.arenaTheme
    : DEFAULT_COMFORT_PREFS.arenaTheme;
  const ballVoicesEnabled: boolean =
    typeof safeObj.ballVoicesEnabled === 'boolean'
      ? safeObj.ballVoicesEnabled
      : DEFAULT_COMFORT_PREFS.ballVoicesEnabled;
  const cleanHud: boolean =
    typeof safeObj.cleanHud === 'boolean' ? safeObj.cleanHud : false;
  const batterySaver: boolean =
    typeof safeObj.batterySaver === 'boolean' ? safeObj.batterySaver : false;

  const clean: ComfortPreferences = {
    volume,
    muted,
    audioMix: muted ? 'muted' : audioMix,
    ballVoicesEnabled,
    screenShake,
    highContrastOutlines,
    colorblindSafe,
    autoQuality,
    hapticsEnabled,
    reducedMotion,
    arenaTheme,
    cleanHud,
    batterySaver,
  };
  clean.preset = inferComfortPreset(clean);
  return clean;
}

export function loadComfortPrefs(): ComfortPreferences {
  const osReduced = detectOsReducedMotionBool();
  const osDefaultShake: ScreenShakeLevel = osReduced ? 'reduced' : 'full';
  try {
    const raw = safeStorageGetItem(STORAGE_KEY);
    if (!raw) {
      const initial: ComfortPreferences = {
        ...DEFAULT_COMFORT_PREFS,
        screenShake: osDefaultShake,
        reducedMotion: osReduced,
      };
      initial.preset = inferComfortPreset(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<ComfortPreferences> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const fallback: ComfortPreferences = {
        ...DEFAULT_COMFORT_PREFS,
        screenShake: osDefaultShake,
        reducedMotion: osReduced,
      };
      fallback.preset = inferComfortPreset(fallback);
      return fallback;
    }
    return sanitizeComfortPrefsInput(parsed, osReduced);
  } catch {
    const fallback: ComfortPreferences = {
      ...DEFAULT_COMFORT_PREFS,
      screenShake: osDefaultShake,
      reducedMotion: osReduced,
    };
    fallback.preset = inferComfortPreset(fallback);
    return fallback;
  }
}

export function saveComfortPrefs(prefs: ComfortPreferences): void {
  try {
    safeStorageSetItem(
      STORAGE_KEY,
      JSON.stringify({
        ...prefs,
        preset: inferComfortPreset(prefs),
      })
    );
  } catch {
    // Ignore storage serialization errors
  }
}

/**
 * Safely restores default audio/visual/comfort preferences without touching
 * Career Stats, Mastery Badges, Favorites, or Win Streaks.
 */
export function resetComfortPrefsToDefault(): ComfortPreferences {
  const osReduced = detectOsReducedMotionBool();
  const osDefaultShake: ScreenShakeLevel = osReduced ? 'reduced' : 'full';
  const fresh: ComfortPreferences = {
    ...DEFAULT_COMFORT_PREFS,
    screenShake: osDefaultShake,
    reducedMotion: osReduced,
  };
  fresh.preset = inferComfortPreset(fresh);
  saveComfortPrefs(fresh);
  return fresh;
}

export function getShakeMultiplier(level: ScreenShakeLevel): number {
  if (level === 'off') return 0;
  if (level === 'reduced') return 0.35;
  return 1.0;
}

export function cycleScreenShakeLevel(level: ScreenShakeLevel): ScreenShakeLevel {
  if (level === 'full') return 'reduced';
  if (level === 'reduced') return 'off';
  return 'full';
}

export function cycleAudioMixMode(mode: AudioMixMode): AudioMixMode {
  if (mode === 'full') return 'impacts';
  if (mode === 'impacts') return 'muted';
  return 'full';
}
