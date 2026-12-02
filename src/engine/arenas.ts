export type ArenaId =
  | 'cyber_grid'
  | 'volcanic_core'
  | 'cryo_vault'
  | 'abyssal_tide'
  | 'neon_pinball'
  | 'gravity_well'
  | 'solar_foundry'
  | 'toxic_reactor'
  | 'zero_g_void'
  | 'hyper_arena';

export interface ArenaConfig {
  id: ArenaId;
  name: string;
  shortTag: string;
  paletteLabel: string;
  bonusTitle: string;
  bonusDescription: string;
  primaryColor: string;
  secondaryColor: string;
  floorBg: string;
  floorBgAlt: string;
  outerBg: string;
  borderOuter: string;
  borderInner: string;
  borderHighlight: string;
  hasCenterFeature?: boolean;
  isLowFriction?: boolean;
  speedScaleMult?: number;
  floorFrictionOverride?: number;
  waterRipples?: boolean;
  launchSpeedMult?: number;
  highSpeedDamageMult?: number;
  bumperBounceMult?: number;
  centerPullStrength?: number;
  wallBurnDamageMult?: number;
  wallRestitutionBonus?: number;
  cooldownRateMult?: number;
  magnusCurveMult?: number;
  clashSurgeMult?: number;
  overdriveDelaySec?: number;
}

export const ARENAS: readonly ArenaConfig[] = [
  {
    id: 'cyber_grid',
    name: 'Cyber Grid',
    shortTag: 'CYBER',
    paletteLabel: 'Electric Cyan',
    bonusTitle: '+10% Launch Speed',
    bonusDescription: 'Open neon hex floor with corner chevrons & sweeping scan-wave. +10% launch velocity.',
    primaryColor: '#38BDF8',
    secondaryColor: '#0EA5E9',
    floorBg: '#070C18',
    floorBgAlt: '#0B1426',
    outerBg: '#04070E',
    borderOuter: '#0F2544',
    borderInner: '#38BDF8',
    borderHighlight: '#7DF9FF',
    hasCenterFeature: false,
    launchSpeedMult: 1.1,
  },
  {
    id: 'volcanic_core',
    name: 'Volcanic Core',
    shortTag: 'MAGMA',
    paletteLabel: 'Crimson / Magma',
    bonusTitle: '+15% High-Speed DMG',
    bonusDescription: 'Magma perimeter glow, corner fissures & rising embers. +15% high-speed hit DMG.',
    primaryColor: '#F43F5E',
    secondaryColor: '#F97316',
    floorBg: '#12080A',
    floorBgAlt: '#1E0D0F',
    outerBg: '#090405',
    borderOuter: '#451214',
    borderInner: '#F43F5E',
    borderHighlight: '#FB923C',
    hasCenterFeature: false,
    highSpeedDamageMult: 1.15,
  },
  {
    id: 'cryo_vault',
    name: 'Frostbite Tundra',
    shortTag: 'SNOW',
    paletteLabel: 'Frost / Ice Blue',
    bonusTitle: 'Tactical Snow (-12% Spd)',
    bonusDescription: 'Deep frosted floor, crystalline cracks & snow drift. 0.88x slower pace & heavier drag.',
    primaryColor: '#7DD3FC',
    secondaryColor: '#E0F2FE',
    floorBg: '#0E1A2B',
    floorBgAlt: '#15273E',
    outerBg: '#070E18',
    borderOuter: '#1E4E6E',
    borderInner: '#93C5FD',
    borderHighlight: '#E0F2FE',
    hasCenterFeature: false,
    isLowFriction: false,
    speedScaleMult: 0.88,
    launchSpeedMult: 0.88,
    floorFrictionOverride: 0.9948,
  },
  {
    id: 'abyssal_tide',
    name: 'Abyssal Tide',
    shortTag: 'WATER',
    paletteLabel: 'Oceanic Slate / Teal',
    bonusTitle: 'Hydro Glide',
    bonusDescription: 'Smooth oceanic floor with caustic waves & splash ripples. Ultra-low friction & fluid curves.',
    primaryColor: '#22D3EE',
    secondaryColor: '#2DD4BF',
    floorBg: '#071A24',
    floorBgAlt: '#0C2838',
    outerBg: '#030D13',
    borderOuter: '#0E4A5C',
    borderInner: '#22D3EE',
    borderHighlight: '#99F6E4',
    hasCenterFeature: false,
    isLowFriction: false,
    floorFrictionOverride: 0.9994,
    magnusCurveMult: 1.12,
    waterRipples: true,
  },
  {
    id: 'neon_pinball',
    name: 'Neon Pinball',
    shortTag: 'PINBALL',
    paletteLabel: 'Violet / Magenta',
    bonusTitle: 'Super Bumpers (+25%)',
    bonusDescription: '4 glowing arcade bumpers framing an open center lane. +25% bounce velocity off bumpers.',
    primaryColor: '#C084FC',
    secondaryColor: '#22D3EE',
    floorBg: '#0E091A',
    floorBgAlt: '#17102B',
    outerBg: '#07040E',
    borderOuter: '#3B1963',
    borderInner: '#C084FC',
    borderHighlight: '#F9A8D4',
    hasCenterFeature: true,
    bumperBounceMult: 1.25,
  },
  {
    id: 'gravity_well',
    name: 'Gravity Well',
    shortTag: 'ORBIT',
    paletteLabel: 'Deep Indigo / Gold',
    bonusTitle: 'Center Pull',
    bonusDescription: 'Orbital core & inward-drifting dust in center. Gentle gravitational pull curves trajectories.',
    primaryColor: '#818CF8',
    secondaryColor: '#FACC15',
    floorBg: '#090A1A',
    floorBgAlt: '#11142D',
    outerBg: '#050610',
    borderOuter: '#27295E',
    borderInner: '#818CF8',
    borderHighlight: '#FDE047',
    hasCenterFeature: true,
    centerPullStrength: 0.16,
  },
  {
    id: 'solar_foundry',
    name: 'Solar Foundry',
    shortTag: 'FOUNDRY',
    paletteLabel: 'Amber / Bronze',
    bonusTitle: 'Wall Burn (+20% Bank)',
    bonusDescription: 'Heated hazard stripes on all 4 walls flash on contact. Bank shots deal +20% DMG.',
    primaryColor: '#F59E0B',
    secondaryColor: '#D97706',
    floorBg: '#120E08',
    floorBgAlt: '#1E170D',
    outerBg: '#090704',
    borderOuter: '#452A0A',
    borderInner: '#F59E0B',
    borderHighlight: '#FCD34D',
    hasCenterFeature: false,
    wallBurnDamageMult: 1.2,
  },
  {
    id: 'toxic_reactor',
    name: 'Toxic Reactor',
    shortTag: 'TOXIC',
    paletteLabel: 'Acid Emerald / Slate',
    bonusTitle: 'Rapid Charge',
    bonusDescription: 'Bubbling emerald rim vents & bouncy walls. +35% faster ability & dash recharge.',
    primaryColor: '#10B981',
    secondaryColor: '#34D399',
    floorBg: '#071310',
    floorBgAlt: '#0D211B',
    outerBg: '#040A08',
    borderOuter: '#113A2E',
    borderInner: '#10B981',
    borderHighlight: '#6EE7B7',
    hasCenterFeature: false,
    cooldownRateMult: 1.35,
    wallRestitutionBonus: 0.04,
  },
  {
    id: 'zero_g_void',
    name: 'Zero-G Void',
    shortTag: 'VOID',
    paletteLabel: 'Obsidian / Starlight',
    bonusTitle: '+25% Curve Spin',
    bonusDescription: 'Open multi-depth starfield & crisp vector borders. +25% stronger curveball lift.',
    primaryColor: '#E2E8F0',
    secondaryColor: '#94A3B8',
    floorBg: '#06080E',
    floorBgAlt: '#0B101C',
    outerBg: '#030408',
    borderOuter: '#1E293B',
    borderInner: '#E2E8F0',
    borderHighlight: '#FFFFFF',
    hasCenterFeature: false,
    magnusCurveMult: 1.25,
  },
  {
    id: 'hyper_arena',
    name: 'Hyper Arena',
    shortTag: 'HYPER',
    paletteLabel: 'Cyan vs. Crimson',
    bonusTitle: 'Overdrive (15s)',
    bonusDescription: 'Dual-tone stadium lighting & flat center clash ring. +10% speed & DMG after 15s.',
    primaryColor: '#00E5FF',
    secondaryColor: '#FF3D5A',
    floorBg: '#0A0D18',
    floorBgAlt: '#131627',
    outerBg: '#05060C',
    borderOuter: '#272940',
    borderInner: '#00E5FF',
    borderHighlight: '#FF5A75',
    hasCenterFeature: false,
    overdriveDelaySec: 15,
  },
] as const;

const ARENA_MAP: Record<string, ArenaConfig> = Object.fromEntries(
  ARENAS.map((arena) => [arena.id, arena])
);

export function isCustomArenaId(arenaId: string | null | undefined): arenaId is ArenaId {
  return Boolean(arenaId && Object.prototype.hasOwnProperty.call(ARENA_MAP, arenaId));
}

export function getArenaConfig(arenaId: string | null | undefined): ArenaConfig | null {
  if (!arenaId) return null;
  if (Object.prototype.hasOwnProperty.call(ARENA_MAP, arenaId)) {
    return ARENA_MAP[arenaId];
  }
  const normalized = arenaId.trim().toLowerCase();
  if (normalized === 'lava') return ARENA_MAP.volcanic_core;
  if (normalized === 'space' || normalized === 'void') return ARENA_MAP.zero_g_void;
  if (normalized === 'snow' || normalized === 'frost') return ARENA_MAP.cryo_vault;
  if (normalized === 'water' || normalized === 'thunder_dome') return ARENA_MAP.abyssal_tide;
  return null;
}

export function resolveAuthoritativeArenaConfig(
  arenaId: string | null | undefined
): ArenaConfig | null {
  if (typeof arenaId !== 'string') return null;
  const trimmed = arenaId.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'default' || lower === 'random') return null;
  return getArenaConfig(trimmed);
}

export function arenaHasCenterFeature(arenaId: string | null | undefined): boolean {
  const cfg = getArenaConfig(arenaId);
  if (cfg) return Boolean(cfg.hasCenterFeature);
  return true;
}

export function resolveArenaBadgeInfo(arenaId: string | null | undefined): ArenaConfig {
  const matched = getArenaConfig(arenaId);
  if (matched) return matched;
  if (arenaId === 'Ice') return ARENA_MAP.cryo_vault;
  return ARENA_MAP.cyber_grid;
}

export function pickRandomArena(excludeId?: string | null): ArenaConfig {
  const candidates = excludeId ? ARENAS.filter((a) => a.id !== excludeId) : ARENAS;
  const pool = candidates.length > 0 ? candidates : ARENAS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function pickDeterministicArenaForSeed(seed: string): ArenaConfig {
  const clean = seed.trim();
  if (!clean) return pickRandomArena();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % ARENAS.length;
  return ARENAS[index] ?? ARENAS[0];
}

