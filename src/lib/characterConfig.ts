export type FeaturedCharacterId =
  | 'cyberstriker'
  | 'moltenbrawler'
  | 'voidphantom'
  | 'teslaspark';

export type CharacterPropType =
  | 'katana'
  | 'volcanic_debris'
  | 'scythe'
  | 'tesla_coil';

export type CharacterAuraStyle =
  | 'neon_rings'
  | 'heat_shimmer'
  | 'abyss_phase'
  | 'plasma_arcs';

export type CharacterTrailStyle =
  | 'chromatic_aberration'
  | 'rock_fragments'
  | 'ghost_fade'
  | 'electric_twitch';

export interface CharacterVisualConfig {
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
  ringColors: [string, string];
  propType: CharacterPropType;
  propLabel: string;
  auraStyle: CharacterAuraStyle;
  trailStyle: CharacterTrailStyle;
  hitEffectColor: string;
}

export interface CharacterPhysicsConfig {
  baseMass: number;
  massMult: number;
  launchSpeedMult: number;
  speedMultiplier: number;
  speedLabel: string;
  massLabel: string;
  restitution: number;
  twitchDashInterval: number | null;
  twitchMaxJitterDeg?: number;
}

export interface CharacterPassiveConfig {
  name: string;
  summary: string;
  maxStacks?: number;
  stackBonusDamage?: number;
  stackMaxBonusDamage?: number;
  stackDecaySec?: number;
  incomingKnockbackReduction?: number;
  headOnDamageAbsorb?: number;
  headOnCooldownSec?: number;
  ambushBonusDamage?: number;
  ambushWindowSec?: number;
  dischargeBonusDamage?: number;
}

export interface CharacterAbilityConfig {
  name: string;
  cooldownSeconds: number;
  durationSeconds: number;
  damage: number;
  maxDamage?: number;
  knockbackForce: number;
  slowFactor: number;
  stunDuration: number;
  speedSurgeMult?: number;
  slashArcRadiusPx?: number;
  slashArcDeg?: number;
  katanaLengthPx?: number;
  puddleRadiusPx?: number;
  puddleMaxActive?: number;
  puddleDotPerSec?: number;
  puddleDotTickIntervalSec?: number;
  fractureRingRadiusPx?: number;
  phaseAlpha?: number;
  phaseExitTelegraphSec?: number;
  riftPortalDurationSec?: number;
  reentrySweepDeg?: number;
  scytheLengthPx?: number;
  maxArcRangePx?: number;
  stage1TelegraphSec: number;
  stage2ActiveSec: number;
  stage3RecoverySec: number;
  summary: string;
  libraryDescription: string;
}

export interface CharacterStatsConfig {
  speed: number;
  power: number;
  ability: number;
}

export interface CharacterSoundscapeConfig {
  attackProfile: string;
  abilityProfile: string;
  wallBounceProfile: string;
  impactProfile: string;
}

export interface CharacterConfig {
  id: FeaturedCharacterId;
  name: string;
  codename: string;
  badge: string;
  archetype: 'Cyber' | 'Fire' | 'Void' | 'Lightning';
  emoji: string;
  description: string;
  stats: CharacterStatsConfig;
  visuals: CharacterVisualConfig;
  physics: CharacterPhysicsConfig;
  passive: CharacterPassiveConfig;
  ability: CharacterAbilityConfig;
  soundscape: CharacterSoundscapeConfig;
}

export const FEATURED_CHARACTER_CONFIGS: Record<FeaturedCharacterId, CharacterConfig> = {
  cyberstriker: {
    id: 'cyberstriker',
    name: 'The Cyber-Striker',
    codename: 'Precision Blade Duelist',
    badge: 'Precision Blade • Edge Momentum & Cyber Slash',
    archetype: 'Cyber',
    emoji: '⚔️',
    description:
      'Sleek matte-obsidian core with glowing cyan circuit seams and a 34px orbiting Digital Katana. Builds Edge Momentum stacks on glancing/spin hits and unleashes a 135° Cyber Slash crescent with a +12% Speed Surge.',
    stats: {
      speed: 86,
      power: 80,
      ability: 89,
    },
    visuals: {
      primaryColor: '#22d3ee',
      secondaryColor: '#e879f9',
      glowColor: '#06b6d4',
      ringColors: ['#22d3ee', '#e879f9'],
      propType: 'katana',
      propLabel: 'Orbiting Digital Katana (34px)',
      auraStyle: 'neon_rings',
      trailStyle: 'chromatic_aberration',
      hitEffectColor: '#e879f9',
    },
    physics: {
      baseMass: 32,
      massMult: 1.0,
      launchSpeedMult: 1.04,
      speedMultiplier: 1.06,
      speedLabel: '1.04x Launch · 1.06x Cap · 1.52x Spin Transfer',
      massLabel: '32 kg (1.00x Balanced Duelist)',
      restitution: 0.96,
      twitchDashInterval: null,
    },
    passive: {
      name: 'Edge Momentum',
      summary:
        'Glancing or spin-curved hits grant +1 Precision Stack (max 3, decays after 3.5s). Each stack adds +0.8 Cyber Slash DMG (cap +2.4). Hard stuns reset stacks.',
      maxStacks: 3,
      stackBonusDamage: 0.8,
      stackMaxBonusDamage: 2.4,
      stackDecaySec: 3.5,
    },
    ability: {
      name: 'Cyber Slash',
      cooldownSeconds: 2.5,
      durationSeconds: 1.4,
      damage: 6.5,
      maxDamage: 8.9,
      knockbackForce: 14.5,
      slowFactor: 1.0,
      stunDuration: 0,
      speedSurgeMult: 1.12,
      slashArcRadiusPx: 62,
      slashArcDeg: 135,
      katanaLengthPx: 34,
      stage1TelegraphSec: 0.1,
      stage2ActiveSec: 0.18,
      stage3RecoverySec: 0.14,
      summary:
        '2.5s CD · Sweeps a 135° crescent (62px) for 6.5 base DMG (+0.8 per stack, max 8.9), 14.5 knockback, and +12% Speed Surge for 1.4s.',
      libraryDescription:
        'Sleek matte-obsidian core lined with glowing #22D3EE cyan circuit seams and a 34px orbiting Digital Katana with a #E879F9 magenta mono-edge sheen. Passive Edge Momentum builds up to 3 Precision Stacks (+0.8 slash DMG each, max +2.4, 3.5s decay; reset by hard stuns) on glancing or spin-curved hits. Cyber Slash (2.5s CD) snaps into a 100ms sheath glint before sweeping a 135° vector crescent (6.5–8.9 DMG, 14.5 KB, +12% Speed Surge for 1.4s). Excels in Cyber Grid (+10% launch & extended scanlines) and Zero-G Void.',
    },
    soundscape: {
      attackProfile: 'Sharp laser hum + crisp cyber-katana slice',
      abilityProfile: 'High-frequency harmonic slash chime',
      wallBounceProfile: 'Electric neon zap',
      impactProfile: 'Digital katana resonance + kinetic thud',
    },
  },

  moltenbrawler: {
    id: 'moltenbrawler',
    name: 'The Molten Brawler',
    codename: 'Armored Area-Denial Juggernaut',
    badge: 'Armored Juggernaut • Tempered Crust & Magma Eruption',
    archetype: 'Fire',
    emoji: '🌋',
    description:
      'Cracked volcanic-basalt sphere with incandescent magma veins and twin Obsidian Gauntlet Plates. Tempered Crust cuts incoming knockback by 22% and absorbs 1.2 head-on DMG, while Magma Eruption deploys cooled-crust lava pools.',
    stats: {
      speed: 58,
      power: 96,
      ability: 86,
    },
    visuals: {
      primaryColor: '#ea580c',
      secondaryColor: '#facc15',
      glowColor: '#dc2626',
      ringColors: ['#ea580c', '#facc15'],
      propType: 'volcanic_debris',
      propLabel: 'Obsidian Gauntlet Plates',
      auraStyle: 'heat_shimmer',
      trailStyle: 'rock_fragments',
      hitEffectColor: '#fb923c',
    },
    physics: {
      baseMass: 40,
      massMult: 1.25,
      launchSpeedMult: 0.9,
      speedMultiplier: 0.92,
      speedLabel: '0.90x Launch · 0.92x Cap · 0.42x Stagger Resist',
      massLabel: '40 kg (1.25x Heavy Juggernaut · -22% KB)',
      restitution: 0.91,
      twitchDashInterval: null,
    },
    passive: {
      name: 'Tempered Crust',
      summary:
        'Heavy basalt armor reduces incoming knockback by 22% and absorbs 1.2 DMG on direct head-on clashes (1.8s CD), flashing gauntlets white-hot with basalt chips.',
      incomingKnockbackReduction: 0.22,
      headOnDamageAbsorb: 1.2,
      headOnCooldownSec: 1.8,
    },
    ability: {
      name: 'Magma Eruption',
      cooldownSeconds: 3.2,
      durationSeconds: 4.8,
      damage: 4.5,
      knockbackForce: 12.4,
      slowFactor: 0.58,
      stunDuration: 0,
      puddleRadiusPx: 58,
      puddleMaxActive: 2,
      puddleDotPerSec: 1.8,
      puddleDotTickIntervalSec: 0.5,
      fractureRingRadiusPx: 68,
      stage1TelegraphSec: 0.14,
      stage2ActiveSec: 0.22,
      stage3RecoverySec: 0.16,
      summary:
        '3.2s CD · 4.5 DMG impact burst + 58px cooled-crust Lava Puddle (4.8s, max 2 active, 1.8 DMG/s in 0.5s ticks, 0.58x slow floor).',
      libraryDescription:
        'Cracked volcanic-basalt sphere pulsing with incandescent magma veins and twin rotating Obsidian Gauntlet Plates. Passive Tempered Crust cuts incoming knockback by 22% and absorbs 1.2 DMG on direct head-on clashes (1.8s CD). Magma Eruption (3.2s CD) compresses 10% for 140ms before erupting a 68px fracture ring (4.5 DMG burst) and dropping a 58px cooled-crust Lava Puddle lasting 4.8s (max 2 active, 1.8 DMG/s capped at 0.5s ticks, 0.58x slow floor). Gains +15% smash power in Volcanic Core; puddles evaporate 35% faster in Abyssal Tide and cool 15% faster in Cryo Vault.',
    },
    soundscape: {
      attackProfile: 'Deep tectonic magma thud + low rumble',
      abilityProfile: 'Bubbling volcanic eruption surge',
      wallBounceProfile: 'Heavy basalt rumble + steam vent',
      impactProfile: 'Crushing obsidian thud + hissing steam burst',
    },
  },

  voidphantom: {
    id: 'voidphantom',
    name: 'The Void Phantom',
    codename: 'Spectral Phase Assassin',
    badge: 'Spectral Assassin • Rift Drift & Phase Shift',
    archetype: 'Void',
    emoji: '💀',
    description:
      'Hollow deep-indigo obsidian core ringed by a violet event horizon and a 38px orbiting Spectral Scythe. Phase Shift turns intangible for 1.4s to warp across arena walls and finish with a 160° re-entry scythe cleave.',
    stats: {
      speed: 82,
      power: 75,
      ability: 94,
    },
    visuals: {
      primaryColor: '#7e22ce',
      secondaryColor: '#c084fc',
      glowColor: '#4c1d95',
      ringColors: ['#7e22ce', '#c084fc'],
      propType: 'scythe',
      propLabel: 'Orbiting Spectral Scythe (38px)',
      auraStyle: 'abyss_phase',
      trailStyle: 'ghost_fade',
      hitEffectColor: '#c084fc',
    },
    physics: {
      baseMass: 28,
      massMult: 0.88,
      launchSpeedMult: 1.03,
      speedMultiplier: 1.04,
      speedLabel: '1.03x Launch · 1.04x Cap · 1.45x Magnus Curve',
      massLabel: '28 kg (0.88x Light Spectral Frame)',
      restitution: 0.97,
      twitchDashInterval: null,
    },
    passive: {
      name: 'Rift Drift',
      summary:
        'Low drag (+0.0020) and 1.45x Magnus spin curve tightly around obstacles; after wall-warping during Phase Shift, the next collision within 1.6s deals +1.8 bonus Ambush DMG.',
      ambushBonusDamage: 1.8,
      ambushWindowSec: 1.6,
    },
    ability: {
      name: 'Phase Shift',
      cooldownSeconds: 4.8,
      durationSeconds: 1.4,
      damage: 7.5,
      knockbackForce: 10.5,
      slowFactor: 1.0,
      stunDuration: 0,
      phaseAlpha: 0.42,
      phaseExitTelegraphSec: 0.25,
      riftPortalDurationSec: 0.28,
      reentrySweepDeg: 160,
      scytheLengthPx: 38,
      stage1TelegraphSec: 0.11,
      stage2ActiveSec: 1.4,
      stage3RecoverySec: 0.15,
      summary:
        '4.8s CD · 1.4s intangible phase (0.42 alpha) passing through enemies, bumpers, gravity pull & walls, ending with a 0.25s telegraph into a 160° 7.5 DMG Re-entry Scythe Sweep.',
      libraryDescription:
        'Hollow deep-indigo obsidian core encircled by a violet event horizon and a 38px translucent Spectral Scythe. Passive Rift Drift pairs low floor drag with 1.45x Magnus curve and empowers the next collision within 1.6s of a wall-warp with +1.8 Ambush DMG. Phase Shift (4.8s CD) splits into a 110ms twin silhouette telegraph before turning 0.42-alpha intangible for 1.4s—bypassing enemy balls, Neon Pinball bumpers, and Gravity Well pull, leaving 280ms circular rift portals on wall-warps, telegraphing solid re-entry for 0.25s, and cleaving a 160° violet crescent for 7.5 DMG.',
    },
    soundscape: {
      attackProfile: 'Eerie echoing whisper + spectral scythe cleave',
      abilityProfile: 'Sub-bass dimensional swoosh + phasing hum',
      wallBounceProfile: 'Hollow ghostly echo / portal phase hum',
      impactProfile: 'Resonant abyss chime',
    },
  },

  teslaspark: {
    id: 'teslaspark',
    name: 'The Tesla Spark',
    codename: 'High-Voltage Ricochet Disruptor',
    badge: 'Ricochet Disruptor • Static Capacitor & Chain Lightning',
    archetype: 'Lightning',
    emoji: '⚡',
    description:
      'Brushed-steel dynamo core housing a crackling electric plasma sphere topped by a dual-prong Tesla Coil Arc Crown. Wall bounces charge Static Capacitor Volts (+1.5 DMG at 3 Volts), while Chain Lightning snaps a 185px arc with a 0.28s stun.',
    stats: {
      speed: 95,
      power: 74,
      ability: 91,
    },
    visuals: {
      primaryColor: '#38bdf8',
      secondaryColor: '#facc15',
      glowColor: '#0284c7',
      ringColors: ['#38bdf8', '#facc15'],
      propType: 'tesla_coil',
      propLabel: 'Dual-Prong Tesla Coil Arc Crown',
      auraStyle: 'plasma_arcs',
      trailStyle: 'electric_twitch',
      hitEffectColor: '#facc15',
    },
    physics: {
      baseMass: 28,
      massMult: 0.86,
      launchSpeedMult: 1.12,
      speedMultiplier: 1.12,
      speedLabel: '1.12x Launch · 1.12x Cap · +0.06 Wall Bounce',
      massLabel: '28 kg (0.86x Ultra-Light Dynamo)',
      restitution: 1.0,
      twitchDashInterval: 2.2,
      twitchMaxJitterDeg: 8,
    },
    passive: {
      name: 'Static Capacitor',
      summary:
        'Each wall bounce charges +1 Volt (max 3 golden orbiting arc dots). At 3 Volts, the next hit discharges +1.5 bonus electric DMG and resets Volts to 0.',
      maxStacks: 3,
      dischargeBonusDamage: 1.5,
    },
    ability: {
      name: 'Chain Lightning',
      cooldownSeconds: 2.8,
      durationSeconds: 0.28,
      damage: 5.0,
      knockbackForce: 10.5,
      slowFactor: 1.0,
      stunDuration: 0.28,
      maxArcRangePx: 185,
      stage1TelegraphSec: 0.1,
      stage2ActiveSec: 0.18,
      stage3RecoverySec: 0.14,
      summary:
        '2.8s CD · Fires a 185px segmented lightning bolt for 5.0 Arc DMG and a 0.28s static-cage stun (obeys DR), plus subtle <=8° micro-twitch dashes every 2.2s.',
      libraryDescription:
        'Brushed-steel dynamo core housing a #38BDF8/#FACC15 plasma sphere crowned by a dual-prong Tesla Coil Arc Crown that crackles faster with speed. Passive Static Capacitor charges +1 Volt per wall bounce (max 3 golden dots), discharging +1.5 bonus electric DMG on the next hit at 3 Volts. Chain Lightning (2.8s CD) flares both prongs for 100ms before snapping a 185px segmented lightning bolt (5.0 DMG, 0.28s stun with DR & static-cage hexagon, visual arcs to nearby bumpers) alongside subtle <=8° course twitches every 2.2s. Dominates Neon Pinball, Toxic Reactor, and conducts water ripples in Abyssal Tide.',
    },
    soundscape: {
      attackProfile: 'High-voltage electrical crackle + static snap',
      abilityProfile: 'High-pitched Chain Lightning arc zap',
      wallBounceProfile: 'Sharp electrostatic spark snap',
      impactProfile: 'Rapid plasma discharge crackle',
    },
  },
};

export const FEATURED_CHARACTER_LIST: CharacterConfig[] = Object.values(
  FEATURED_CHARACTER_CONFIGS
);

export function getFeaturedCharacterConfig(
  id: string
): CharacterConfig | undefined {
  return FEATURED_CHARACTER_CONFIGS[id as FeaturedCharacterId];
}
