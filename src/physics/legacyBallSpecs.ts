import type { ArchetypePhysicsProfile } from './physicsConfig';
import type { ShatterArchetypeStyle } from '../engine/objectPool';
import { FEATURED_CHARACTER_CONFIGS } from '../lib/characterConfig';

export type LegacyCorePattern =
  | 'chevron_cross'
  | 'saw_teeth'
  | 'rune_rings'
  | 'bio_bubbles'
  | 'cartesian_grid'
  | 'gear_spokes'
  | 'crosshair_reticle'
  | 'fletching_arcs'
  | 'event_horizon'
  | 'crimson_fangs'
  | 'prism_facets'
  | 'roulette_slots'
  | 'frost_hex'
  | 'quantum_swirl'
  | 'hazard_stripes'
  | 'capacitor_plates'
  | 'hex_carrier'
  | 'flame_vortex'
  | 'yin_yang_split'
  | 'alchemy_circle'
  | 'lightning_bolts'
  | 'star_crest'
  | 'chain_links'
  | 'blade_slashes';

export type LegacyOrbitMotif =
  | 'knuckle_studs'
  | 'micro_blades'
  | 'spirit_wisps'
  | 'toxic_orbs'
  | 'axis_ticks'
  | 'cog_satellites'
  | 'rangefinder_pips'
  | 'feather_darts'
  | 'accretion_dots'
  | 'blood_drops'
  | 'mirror_shards'
  | 'gold_chips'
  | 'ice_crystals'
  | 'warp_echoes'
  | 'mine_beacons'
  | 'gravity_weights'
  | 'micro_drones'
  | 'ember_sparks'
  | 'dual_element_orbs'
  | 'celestial_stars'
  | 'kunai_tags'
  | 'slash_crescents'
  | 'mech_fins'
  | 'chain_nodes';

export type LegacyImpactEffectKind =
  | 'knockback_surge'
  | 'spin_whip'
  | 'siphon_drain'
  | 'frost_chill'
  | 'shock_stun'
  | 'counter_deflect'
  | 'gravity_tug'
  | 'ember_burn'
  | 'phase_slip'
  | 'heavy_slam'
  | 'kinetic_burst'
  | 'ricochet_boost';

export type LegacyImpactSound =
  | 'hit'
  | 'slice'
  | 'aura'
  | 'dash'
  | 'poison'
  | 'arrow'
  | 'crit'
  | 'siphon'
  | 'jackpot'
  | 'freeze'
  | 'shatter'
  | 'teleport'
  | 'explosion'
  | 'laser';

export interface LegacyVisualMotifSpec {
  corePattern: LegacyCorePattern;
  orbitMotif: LegacyOrbitMotif;
  accentColor: string;
  secondaryColor: string;
  orbitCount: number;
  orbitSpeedMult: number;
}

export interface LegacyImpactAbilitySpec {
  name: string;
  cooldownSec: number; // Strictly balanced within 2.5s - 3.5s
  effectKind: LegacyImpactEffectKind;
  bonusDamage: number;
  knockbackForce: number;
  selfSpeedMult: number;
  spinImpulse: number;
  healAmount: number;
  slowSec: number;
  stunSec: number;
  phaseSec: number;
  sound: LegacyImpactSound;
  vfxColor: string;
  vfxSecondary: string;
  callout: string;
}

export type LegacyLaunchBurstStyle =
  | 'chevron_snap'
  | 'flame_cone'
  | 'void_collapse'
  | 'arc_snap'
  | 'blade_fan'
  | 'frost_bloom'
  | 'shock_ring'
  | 'rune_ripple'
  | 'gravity_implode'
  | 'venom_burst'
  | 'prism_split'
  | 'star_flare';

export type LegacyImpactTimbreFamily =
  | 'metallic'
  | 'obsidian'
  | 'void'
  | 'electric'
  | 'crystal'
  | 'blade'
  | 'flame'
  | 'arcane'
  | 'kinetic'
  | 'organic';

export type LegacySparkShape = 'streak' | 'diamond' | 'ember' | 'arc' | 'shard' | 'orb';

export type BallPlaystyleTag = 'CURVE' | 'HEAVY' | 'SPEED' | 'CONTROL';

export interface LegacyLaunchSynthSpec {
  waveform: OscillatorType;
  startFreq: number;
  endFreq: number;
  harmonicRatio: number;
  filterType: BiquadFilterType;
  filterFreq: number;
  durationSec: number;
  noiseMix: number;
}

export interface LegacyImpactTimbreSpec {
  family: LegacyImpactTimbreFamily;
  baseFreq: number;
  overtoneRatio: number;
  filterQ: number;
  decaySec: number;
  grindFreqHz: number;
}

export interface LegacyBallSignature {
  launchBurstStyle: LegacyLaunchBurstStyle;
  launchLabel: string;
  launchSynth: LegacyLaunchSynthSpec;
  impactTimbre: LegacyImpactTimbreSpec;
  shatterMaterial: ShatterArchetypeStyle;
  shatterLabel: string;
  sparkShape: LegacySparkShape;
  powerOneLiner: string;
}

export interface LegacyBallSpec {
  id: string;
  physics: ArchetypePhysicsProfile;
  visual: LegacyVisualMotifSpec;
  impactAbility: LegacyImpactAbilitySpec;
  signature: LegacyBallSignature;
}

/** Deterministic string hash for per-ball micro-detuning so every ball's acoustic pitch is unmistakable */
function hashIdToUnit(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function deriveLegacySignature(
  id: string,
  p: {
    mass: number;
    launch: number;
    wall: number;
    magnus: number;
    heat: number;
  },
  visual: LegacyVisualMotifSpec,
  ability: LegacyImpactAbilitySpec
): LegacyBallSignature {
  const jitter = hashIdToUnit(id); // 0..1 unique harmonic detune per ball ID
  const massPitchScale = Math.max(0.76, Math.min(1.26, 1.0 + (1.0 - p.mass) * 0.72));
  const pitchFactor = massPitchScale * (0.94 + jitter * 0.14);

  // 1. Shatter Material + Label + Spark Shape + Impact Timbre Family + Launch Burst Style
  let shatterMaterial: ShatterArchetypeStyle = 'metallic';
  let shatterLabel = 'Metallic Alloy Plates';
  let sparkShape: LegacySparkShape = 'streak';
  let timbreFamily: LegacyImpactTimbreFamily = 'metallic';
  let launchBurstStyle: LegacyLaunchBurstStyle = 'shock_ring';
  let launchLabel = 'Kinetic Shock Ring';

  switch (visual.corePattern) {
    case 'frost_hex':
      shatterMaterial = 'crystal';
      shatterLabel = 'Glacial Ice Crystals';
      sparkShape = 'shard';
      timbreFamily = 'crystal';
      launchBurstStyle = 'frost_bloom';
      launchLabel = 'Cryo Frost Bloom';
      break;
    case 'prism_facets':
      shatterMaterial = 'crystal';
      shatterLabel = 'Refractive Prism Shards';
      sparkShape = 'diamond';
      timbreFamily = 'crystal';
      launchBurstStyle = 'prism_split';
      launchLabel = 'Prismatic Light Split';
      break;
    case 'flame_vortex':
      shatterMaterial = 'ember';
      shatterLabel = 'Burning Magma Slag';
      sparkShape = 'ember';
      timbreFamily = 'flame';
      launchBurstStyle = 'flame_cone';
      launchLabel = 'Blazing Ignition Cone';
      break;
    case 'alchemy_circle':
      shatterMaterial = id === 'alchemist' ? 'stone' : 'ember';
      shatterLabel = id === 'alchemist' ? 'Transmuted Basalt Chunks' : 'Ignited Rune Embers';
      sparkShape = id === 'alchemist' ? 'shard' : 'ember';
      timbreFamily = id === 'alchemist' ? 'obsidian' : 'flame';
      launchBurstStyle = id === 'alchemist' ? 'rune_ripple' : 'flame_cone';
      launchLabel = id === 'alchemist' ? 'Alchemical Glyph Pulse' : 'Ignition Spark Cone';
      break;
    case 'lightning_bolts':
      shatterMaterial = 'plasma';
      shatterLabel = 'Charged Arc Fragments';
      sparkShape = 'arc';
      timbreFamily = 'electric';
      launchBurstStyle = 'arc_snap';
      launchLabel = 'High-Voltage Arc Snap';
      break;
    case 'saw_teeth':
    case 'blade_slashes':
      shatterMaterial = 'blade';
      shatterLabel = 'Tempered Steel Slivers';
      sparkShape = 'streak';
      timbreFamily = 'blade';
      launchBurstStyle = 'blade_fan';
      launchLabel = 'Razor Crescent Fan';
      break;
    case 'event_horizon':
      shatterMaterial = 'arcane';
      shatterLabel = 'Collapsed Singularity Shards';
      sparkShape = 'diamond';
      timbreFamily = 'void';
      launchBurstStyle = 'gravity_implode';
      launchLabel = 'Gravity Well Implosion';
      break;
    case 'quantum_swirl':
      shatterMaterial = id === 'ninjashadow' ? 'plasma' : 'arcane';
      shatterLabel = id === 'ninjashadow' ? 'Spiraling Chakra Shards' : 'Phase Rift Fragments';
      sparkShape = id === 'ninjashadow' ? 'streak' : 'diamond';
      timbreFamily = id === 'ninjashadow' ? 'kinetic' : 'void';
      launchBurstStyle = id === 'ninjashadow' ? 'shock_ring' : 'void_collapse';
      launchLabel = id === 'ninjashadow' ? 'Spiral Vortex Ring' : 'Dimensional Phase Ring';
      break;
    case 'rune_rings':
      shatterMaterial = 'arcane';
      shatterLabel = 'Inscribed Spirit Runes';
      sparkShape = 'orb';
      timbreFamily = 'arcane';
      launchBurstStyle = 'rune_ripple';
      launchLabel = 'Arcane Rune Ripple';
      break;
    case 'bio_bubbles':
    case 'crimson_fangs':
      shatterMaterial = 'organic';
      shatterLabel = visual.corePattern === 'crimson_fangs' ? 'Crystallized Crimson Shards' : 'Elastic Bio-Core Droplets';
      sparkShape = 'orb';
      timbreFamily = 'organic';
      launchBurstStyle = 'venom_burst';
      launchLabel = visual.corePattern === 'crimson_fangs' ? 'Crimson Mist Burst' : 'Bio-Acid Spray Burst';
      break;
    case 'capacitor_plates':
      shatterMaterial = 'stone';
      shatterLabel = 'Tectonic Obsidian Slabs';
      sparkShape = 'shard';
      timbreFamily = 'obsidian';
      launchBurstStyle = 'shock_ring';
      launchLabel = 'Seismic Shockwave Ring';
      break;
    case 'gear_spokes':
    case 'hazard_stripes':
    case 'hex_carrier':
      shatterMaterial = 'metallic';
      shatterLabel = 'Riveted Alloy Armor Plates';
      sparkShape = 'streak';
      timbreFamily = 'metallic';
      launchBurstStyle = visual.corePattern === 'hex_carrier' ? 'chevron_snap' : 'flame_cone';
      launchLabel = visual.corePattern === 'hex_carrier' ? 'Thruster Chevron Snap' : 'Piston Ignition Vent';
      break;
    case 'cartesian_grid':
    case 'crosshair_reticle':
      shatterMaterial = 'metallic';
      shatterLabel = 'Machined Precision Plates';
      sparkShape = 'diamond';
      timbreFamily = 'metallic';
      launchBurstStyle = 'chevron_snap';
      launchLabel = 'Vector Lock Chevrons';
      break;
    case 'fletching_arcs':
      shatterMaterial = 'blade';
      shatterLabel = 'Aerodynamic Carbon Vanes';
      sparkShape = 'streak';
      timbreFamily = 'blade';
      launchBurstStyle = 'blade_fan';
      launchLabel = 'Feathered Arrow Fan';
      break;
    case 'roulette_slots':
      shatterMaterial = 'crystal';
      shatterLabel = 'Gilded Casino Prism Chips';
      sparkShape = 'diamond';
      timbreFamily = 'crystal';
      launchBurstStyle = 'star_flare';
      launchLabel = 'Jackpot Star Flare';
      break;
    case 'star_crest':
      shatterMaterial = p.mass >= 1.15 ? 'stone' : 'plasma';
      shatterLabel = p.mass >= 1.15 ? 'Solar Basalt Monoliths' : 'Radiant Starlight Fragments';
      sparkShape = 'diamond';
      timbreFamily = p.mass >= 1.15 ? 'obsidian' : 'arcane';
      launchBurstStyle = 'star_flare';
      launchLabel = 'Celestial Star Flare';
      break;
    case 'chain_links':
      shatterMaterial = 'metallic';
      shatterLabel = 'Forged Chain Links';
      sparkShape = 'streak';
      timbreFamily = 'metallic';
      launchBurstStyle = 'rune_ripple';
      launchLabel = 'Chain-Whip Ripple';
      break;
    case 'yin_yang_split':
      shatterMaterial = id === 'todoroki' ? 'crystal' : 'plasma';
      shatterLabel = id === 'todoroki' ? 'Dual Frost-Ember Shards' : 'Flowing Energy Fragments';
      sparkShape = 'orb';
      timbreFamily = id === 'todoroki' ? 'crystal' : 'arcane';
      launchBurstStyle = id === 'todoroki' ? 'frost_bloom' : 'prism_split';
      launchLabel = id === 'todoroki' ? 'Dual Thermal Bloom' : 'Harmonic Flow Split';
      break;
    case 'chevron_cross':
    default:
      shatterMaterial = p.mass >= 1.15 ? 'stone' : 'metallic';
      shatterLabel = p.mass >= 1.15 ? 'Reinforced Titan Stone' : 'Brushed Kinetic Plates';
      sparkShape = p.mass >= 1.15 ? 'shard' : 'streak';
      timbreFamily = p.mass >= 1.15 ? 'obsidian' : 'kinetic';
      launchBurstStyle = p.mass >= 1.15 ? 'shock_ring' : 'chevron_snap';
      launchLabel = p.mass >= 1.15 ? 'Titan Shock Ring' : 'Kinetic Drive Chevrons';
      break;
  }

  // 2. Procedural Launch Synth Parameters tuned per timbre family + ball mass/ID pitchFactor
  let launchSynth: LegacyLaunchSynthSpec;
  switch (timbreFamily) {
    case 'crystal':
      launchSynth = {
        waveform: 'sine',
        startFreq: Math.round(980 * pitchFactor),
        endFreq: Math.round(2180 * pitchFactor),
        harmonicRatio: 1.5,
        filterType: 'bandpass',
        filterFreq: Math.round(2600 * pitchFactor),
        durationSec: 0.13,
        noiseMix: 0.08,
      };
      break;
    case 'blade':
      launchSynth = {
        waveform: 'sawtooth',
        startFreq: Math.round(740 * pitchFactor),
        endFreq: Math.round(2480 * pitchFactor),
        harmonicRatio: 1.82,
        filterType: 'highpass',
        filterFreq: Math.round(1450 * pitchFactor),
        durationSec: 0.105,
        noiseMix: 0.12,
      };
      break;
    case 'flame':
      launchSynth = {
        waveform: 'sawtooth',
        startFreq: Math.round(215 * pitchFactor),
        endFreq: Math.round(68 * pitchFactor),
        harmonicRatio: 1.35,
        filterType: 'lowpass',
        filterFreq: Math.round(820 * pitchFactor),
        durationSec: 0.18,
        noiseMix: 0.14,
      };
      break;
    case 'electric':
      launchSynth = {
        waveform: 'square',
        startFreq: Math.round(1920 * pitchFactor),
        endFreq: Math.round(460 * pitchFactor),
        harmonicRatio: 1.41,
        filterType: 'highpass',
        filterFreq: Math.round(1350 * pitchFactor),
        durationSec: 0.095,
        noiseMix: 0.15,
      };
      break;
    case 'obsidian':
      launchSynth = {
        waveform: 'triangle',
        startFreq: Math.round(148 * pitchFactor),
        endFreq: Math.round(44 * pitchFactor),
        harmonicRatio: 1.25,
        filterType: 'lowpass',
        filterFreq: Math.round(480 * pitchFactor),
        durationSec: 0.21,
        noiseMix: 0.11,
      };
      break;
    case 'void':
      launchSynth = {
        waveform: 'triangle',
        startFreq: Math.round(240 * pitchFactor),
        endFreq: Math.round(690 * pitchFactor),
        harmonicRatio: 0.74,
        filterType: 'bandpass',
        filterFreq: Math.round(880 * pitchFactor),
        durationSec: 0.19,
        noiseMix: 0.09,
      };
      break;
    case 'arcane':
      launchSynth = {
        waveform: 'sine',
        startFreq: Math.round(520 * pitchFactor),
        endFreq: Math.round(1240 * pitchFactor),
        harmonicRatio: 1.5,
        filterType: 'bandpass',
        filterFreq: Math.round(1400 * pitchFactor),
        durationSec: 0.16,
        noiseMix: 0.07,
      };
      break;
    case 'organic':
      launchSynth = {
        waveform: 'triangle',
        startFreq: Math.round(310 * pitchFactor),
        endFreq: Math.round(620 * pitchFactor),
        harmonicRatio: 1.18,
        filterType: 'bandpass',
        filterFreq: Math.round(780 * pitchFactor),
        durationSec: 0.14,
        noiseMix: 0.12,
      };
      break;
    case 'metallic':
      launchSynth = {
        waveform: 'square',
        startFreq: Math.round(560 * pitchFactor),
        endFreq: Math.round(1380 * pitchFactor),
        harmonicRatio: 1.62,
        filterType: 'bandpass',
        filterFreq: Math.round(1750 * pitchFactor),
        durationSec: 0.115,
        noiseMix: 0.09,
      };
      break;
    case 'kinetic':
    default:
      launchSynth = {
        waveform: 'triangle',
        startFreq: Math.round(320 * pitchFactor),
        endFreq: Math.round(118 * pitchFactor),
        harmonicRatio: 1.5,
        filterType: 'lowpass',
        filterFreq: Math.round(1150 * pitchFactor),
        durationSec: 0.14,
        noiseMix: 0.09,
      };
      break;
  }

  // 3. Impact Acoustic Timbre (heavy Direct Impacts + Deadlock Clash releases + Dual-Timbre Deadlock grind Hz)
  let impactTimbre: LegacyImpactTimbreSpec;
  switch (timbreFamily) {
    case 'crystal':
      impactTimbre = {
        family: 'crystal',
        baseFreq: Math.round(1420 * pitchFactor),
        overtoneRatio: 1.52,
        filterQ: 4.4,
        decaySec: 0.14,
        grindFreqHz: Math.round(520 * pitchFactor),
      };
      break;
    case 'blade':
      impactTimbre = {
        family: 'blade',
        baseFreq: Math.round(1760 * pitchFactor),
        overtoneRatio: 1.68,
        filterQ: 3.8,
        decaySec: 0.11,
        grindFreqHz: Math.round(440 * pitchFactor),
      };
      break;
    case 'flame':
      impactTimbre = {
        family: 'flame',
        baseFreq: Math.round(205 * pitchFactor),
        overtoneRatio: 1.48,
        filterQ: 2.2,
        decaySec: 0.15,
        grindFreqHz: Math.round(175 * pitchFactor),
      };
      break;
    case 'electric':
      impactTimbre = {
        family: 'electric',
        baseFreq: Math.round(2180 * pitchFactor),
        overtoneRatio: 1.38,
        filterQ: 3.4,
        decaySec: 0.085,
        grindFreqHz: Math.round(610 * pitchFactor),
      };
      break;
    case 'obsidian':
      impactTimbre = {
        family: 'obsidian',
        baseFreq: Math.round(142 * pitchFactor),
        overtoneRatio: 1.32,
        filterQ: 2.0,
        decaySec: 0.165,
        grindFreqHz: Math.round(132 * pitchFactor),
      };
      break;
    case 'void':
      impactTimbre = {
        family: 'void',
        baseFreq: Math.round(310 * pitchFactor),
        overtoneRatio: 0.92,
        filterQ: 4.8,
        decaySec: 0.175,
        grindFreqHz: Math.round(245 * pitchFactor),
      };
      break;
    case 'arcane':
      impactTimbre = {
        family: 'arcane',
        baseFreq: Math.round(660 * pitchFactor),
        overtoneRatio: 1.5,
        filterQ: 4.1,
        decaySec: 0.16,
        grindFreqHz: Math.round(360 * pitchFactor),
      };
      break;
    case 'organic':
      impactTimbre = {
        family: 'organic',
        baseFreq: Math.round(390 * pitchFactor),
        overtoneRatio: 1.24,
        filterQ: 3.0,
        decaySec: 0.135,
        grindFreqHz: Math.round(285 * pitchFactor),
      };
      break;
    case 'metallic':
      impactTimbre = {
        family: 'metallic',
        baseFreq: Math.round(1280 * pitchFactor),
        overtoneRatio: 1.58,
        filterQ: 3.2,
        decaySec: 0.12,
        grindFreqHz: Math.round(395 * pitchFactor),
      };
      break;
    case 'kinetic':
    default:
      impactTimbre = {
        family: 'kinetic',
        baseFreq: Math.round(260 * pitchFactor),
        overtoneRatio: 1.5,
        filterQ: 2.4,
        decaySec: 0.13,
        grindFreqHz: Math.round(215 * pitchFactor),
      };
      break;
  }

  // 4. Concise 1-line impact trigger description for Select-Screen Power Badge
  let powerOneLiner: string;
  switch (ability.effectKind) {
    case 'heavy_slam':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg slam & heavy knockback.`;
      break;
    case 'spin_whip':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg, fierce curve spin & speed surge.`;
      break;
    case 'siphon_drain':
      powerOneLiner = `On hit: drains +${ability.bonusDamage.toFixed(1)} dmg & heals +${ability.healAmount.toFixed(1)} HP.`;
      break;
    case 'frost_chill':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg & chills foe (${ability.slowSec.toFixed(1)}s slow).`;
      break;
    case 'shock_stun':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg & zaps foe (${ability.stunSec.toFixed(2)}s stun).`;
      break;
    case 'counter_deflect':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg counter-deflect & speed burst.`;
      break;
    case 'gravity_tug':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg, twists spin & slows (${ability.slowSec.toFixed(1)}s).`;
      break;
    case 'ember_burn':
      powerOneLiner = ability.slowSec > 0
        ? `On hit: +${ability.bonusDamage.toFixed(1)} sear dmg & corrosive slow (${ability.slowSec.toFixed(1)}s).`
        : `On hit: +${ability.bonusDamage.toFixed(1)} flame dmg & explosive knockback.`;
      break;
    case 'phase_slip':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg, surge & ${ability.phaseSec.toFixed(2)}s phase slip.`;
      break;
    case 'ricochet_boost':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} dmg & sharp ricochet speed boost.`;
      break;
    case 'kinetic_burst':
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} kinetic burst & spin kick.`;
      break;
    case 'knockback_surge':
    default:
      powerOneLiner = `On hit: +${ability.bonusDamage.toFixed(1)} shockwave dmg & high knockback.`;
      break;
  }

  if (id === 'capedbaldy') {
    powerOneLiner = 'Deals 14 DMG. Below 20 HP, enters Angry Stance and deals 9999 DMG.';
  }

  return {
    launchBurstStyle,
    launchLabel,
    launchSynth,
    impactTimbre,
    shatterMaterial,
    shatterLabel,
    sparkShape,
    powerOneLiner,
  };
}

function makeSpec(
  id: string,
  label: string,
  shortTag: string,
  p: {
    mass: number;
    launch: number;
    cap: number;
    drag: number;
    wall: number;
    magnus: number;
    sweep: number;
    spinTx: number;
    staggerRes: number;
    kb: number;
    heat: number;
  },
  visual: LegacyVisualMotifSpec,
  impactAbility: LegacyImpactAbilitySpec
): LegacyBallSpec {
  // Enforce Speed & Mass Trade-off Law:
  // Titans (massMult >= 1.18) have wider turn/aim inertia and cannot exceed 0.98x base speed cap outside Overdrive.
  const isTitan = p.mass >= 1.18;
  const guardedCap = isTitan ? Math.min(0.98, p.cap) : p.cap;
  const guardedSweep = isTitan ? Math.min(0.94, p.sweep) : p.sweep;
  const guardedPhysics = {
    ...p,
    cap: guardedCap,
    sweep: guardedSweep,
  };

  // Enforce Strict Anti-OP Power Budget & CC Caps:
  // - High-burst abilities (>= 5.0 bonus DMG) must carry 3.1s–3.5s cooldowns.
  // - Fast-cycling skills (2.6s–2.8s CD) must stay within 3.6–4.5 bonus DMG.
  // - Sustained ability DPS (bonusDamage / cooldownSec) <= 3.2 DMG/sec.
  // - Hard stun <= 0.32s, Slow <= 1.4s, Siphon heal <= 3.5 HP, Phase <= 1.4s.
  let cooldownSec = Math.max(2.6, Math.min(3.5, impactAbility.cooldownSec));
  let bonusDamage = Math.max(0, Math.min(14.5, impactAbility.bonusDamage));
  if (bonusDamage >= 5.0) {
    cooldownSec = Math.max(3.1, Math.min(3.5, cooldownSec));
  } else if (cooldownSec <= 2.8) {
    cooldownSec = Math.max(2.6, Math.min(2.8, cooldownSec));
    if (bonusDamage > 4.5) {
      bonusDamage = 4.5;
    } else if (bonusDamage > 0 && bonusDamage < 3.6) {
      bonusDamage = 3.6;
    }
  }
  if (bonusDamage / cooldownSec > 3.2) {
    bonusDamage = Number((3.2 * cooldownSec).toFixed(2));
  }
  const guardedAbility: LegacyImpactAbilitySpec = {
    ...impactAbility,
    cooldownSec: Number(cooldownSec.toFixed(2)),
    bonusDamage: Number(bonusDamage.toFixed(2)),
    stunSec: Math.max(0, Math.min(0.32, impactAbility.stunSec)),
    slowSec: Math.max(0, Math.min(1.4, impactAbility.slowSec)),
    healAmount: Math.max(0, Math.min(3.5, impactAbility.healAmount)),
    phaseSec: Math.max(0, Math.min(1.4, impactAbility.phaseSec)),
  };

  const signature = deriveLegacySignature(id, guardedPhysics, visual, guardedAbility);
  return {
    id,
    physics: {
      id,
      label,
      shortTag,
      massMult: guardedPhysics.mass,
      launchSpeedMult: guardedPhysics.launch,
      speedCapMult: guardedPhysics.cap,
      floorFrictionBonus: guardedPhysics.drag,
      wallRestitutionBonus: guardedPhysics.wall,
      magnusMult: guardedPhysics.magnus,
      aimSweepMult: guardedPhysics.sweep,
      spinTransferMult: guardedPhysics.spinTx,
      staggerResistMult: guardedPhysics.staggerRes,
      directKnockbackMult: guardedPhysics.kb,
      kineticHeatMult: guardedPhysics.heat,
    },
    visual,
    impactAbility: guardedAbility,
    signature,
  };
}

/**
 * Complete parity specifications for all 66 legacy balls (every ball outside the 4 featured archetypes).
 * Every ball has a distinct competitive physics profile (targeting 45%–55% win rate parity),
 * a unique rotating 2.5D surface & orbiting visual motif, and a balanced 2.5s–3.5s onBallImpact autonomous power.
 */
const LEGACY_SPEC_LIST: LegacyBallSpec[] = [
  // ======================== ORIGINAL CLASSICS (17) ========================
  makeSpec(
    'standard',
    'Brawler',
    'Brass-Knuckle Core · +10% Sweet-Spot · Kinetic Haymaker',
    { mass: 1.06, launch: 1.01, cap: 1.01, drag: 0.0002, wall: 0.01, magnus: 0.96, sweep: 1.04, spinTx: 1.04, staggerRes: 0.84, kb: 1.08, heat: 1.06 },
    { corePattern: 'chevron_cross', orbitMotif: 'knuckle_studs', accentColor: '#38bdf8', secondaryColor: '#e0f2fe', orbitCount: 4, orbitSpeedMult: 1.0 },
    { name: 'Kinetic Haymaker', cooldownSec: 2.7, effectKind: 'heavy_slam', bonusDamage: 4.5, knockbackForce: 13.0, selfSpeedMult: 1.06, spinImpulse: 5, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'hit', vfxColor: '#38bdf8', vfxSecondary: '#ffffff', callout: 'HAYMAKER!' }
  ),
  makeSpec(
    'quadblade',
    'Knife Master',
    '4 Radial Daggers · Bleed Edge · High Spin Transfer',
    { mass: 0.94, launch: 1.05, cap: 1.06, drag: 0.0005, wall: 0.025, magnus: 1.22, sweep: 1.16, spinTx: 1.48, staggerRes: 1.02, kb: 0.96, heat: 1.12 },
    { corePattern: 'saw_teeth', orbitMotif: 'micro_blades', accentColor: '#cbd5e1', secondaryColor: '#f8fafc', orbitCount: 4, orbitSpeedMult: 1.55 },
    { name: 'Serrated Rend', cooldownSec: 2.6, effectKind: 'spin_whip', bonusDamage: 4.0, knockbackForce: 9.5, selfSpeedMult: 1.10, spinImpulse: 14, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#e2e8f0', vfxSecondary: '#94a3b8', callout: 'SERRATED REND!' }
  ),
  makeSpec(
    'aura',
    'Mystic Aura',
    'Harmonic Mandala · +0.0019 Glide · 1.16x Resonance Pulse',
    { mass: 0.96, launch: 1.01, cap: 1.03, drag: 0.0019, wall: 0.025, magnus: 1.34, sweep: 1.04, spinTx: 1.20, staggerRes: 0.92, kb: 1.16, heat: 1.12 },
    { corePattern: 'rune_rings', orbitMotif: 'spirit_wisps', accentColor: '#c084fc', secondaryColor: '#2dd4bf', orbitCount: 3, orbitSpeedMult: 0.92 },
    { name: 'Resonance Pulse', cooldownSec: 2.7, effectKind: 'knockback_surge', bonusDamage: 4.5, knockbackForce: 13.0, selfSpeedMult: 1.07, spinImpulse: 9, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#2dd4bf', vfxSecondary: '#c084fc', callout: 'RESONANCE PULSE!' }
  ),
  makeSpec(
    'venom',
    'Venom',
    'Bio-Tendril Ridges · Toxic Coat DoT · 50px Acid Puddle',
    { mass: 0.97, launch: 1.01, cap: 1.02, drag: 0.0012, wall: -0.01, magnus: 1.26, sweep: 1.06, spinTx: 1.18, staggerRes: 0.94, kb: 0.97, heat: 1.10 },
    { corePattern: 'bio_bubbles', orbitMotif: 'toxic_orbs', accentColor: '#4ade80', secondaryColor: '#bbf7d0', orbitCount: 3, orbitSpeedMult: 1.12 },
    { name: 'Venomous Rupture', cooldownSec: 2.8, effectKind: 'ember_burn', bonusDamage: 4.4, knockbackForce: 8.8, selfSpeedMult: 1.05, spinImpulse: 7, healAmount: 0, slowSec: 0.85, stunSec: 0, phaseSec: 0, sound: 'poison', vfxColor: '#22c55e', vfxSecondary: '#a3e635', callout: 'VENOMOUS RUPTURE!' }
  ),
  makeSpec(
    'mathgrid',
    'Math Grid',
    'Cartesian Axes · +1.2 Bank DMG · 1-Bank Vector Lock',
    { mass: 1.04, launch: 1.05, cap: 1.06, drag: 0.0009, wall: 0.06, magnus: 0.88, sweep: 1.18, spinTx: 1.26, staggerRes: 0.90, kb: 1.08, heat: 1.18 },
    { corePattern: 'cartesian_grid', orbitMotif: 'axis_ticks', accentColor: '#10b981', secondaryColor: '#a7f3d0', orbitCount: 4, orbitSpeedMult: 0.85 },
    { name: 'Vector Lock', cooldownSec: 2.6, effectKind: 'ricochet_boost', bonusDamage: 4.5, knockbackForce: 12.2, selfSpeedMult: 1.14, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'laser', vfxColor: '#10b981', vfxSecondary: '#ffffff', callout: 'VECTOR LOCK!' }
  ),
  makeSpec(
    'engineer',
    'Engineer',
    'Wrench Gear Halo · +8% Turret Poise · Mini Auto-Turret',
    { mass: 1.10, launch: 0.95, cap: 0.97, drag: -0.0002, wall: 0.015, magnus: 0.90, sweep: 0.96, spinTx: 1.00, staggerRes: 0.78, kb: 1.08, heat: 1.00 },
    { corePattern: 'gear_spokes', orbitMotif: 'cog_satellites', accentColor: '#f59e0b', secondaryColor: '#cbd5e1', orbitCount: 3, orbitSpeedMult: 1.08 },
    { name: 'Overclock Recoil', cooldownSec: 3.3, effectKind: 'knockback_surge', bonusDamage: 4.2, knockbackForce: 12.4, selfSpeedMult: 1.06, spinImpulse: 4, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#f59e0b', vfxSecondary: '#fde047', callout: 'OVERCLOCK RECOIL!' }
  ),
  makeSpec(
    'sniper',
    'Sniper',
    'Rotating Reticle · +15% Sweet-Spot Slug · Recoil Evade',
    { mass: 0.885, launch: 1.095, cap: 1.075, drag: 0.0010, wall: 0.028, magnus: 0.80, sweep: 1.18, spinTx: 0.95, staggerRes: 1.07, kb: 1.025, heat: 1.07 },
    { corePattern: 'crosshair_reticle', orbitMotif: 'rangefinder_pips', accentColor: '#facc15', secondaryColor: '#e2e8f0', orbitCount: 4, orbitSpeedMult: 0.78 },
    { name: 'Point-Blank Recoil', cooldownSec: 3.3, effectKind: 'counter_deflect', bonusDamage: 4.15, knockbackForce: 12.2, selfSpeedMult: 1.10, spinImpulse: 5, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'crit', vfxColor: '#facc15', vfxSecondary: '#ffffff', callout: 'POINT-BLANK!' }
  ),
  makeSpec(
    'bow',
    'Archer',
    'Energy Recurve Bow · Bank-Shot Broadhead · Agile Curve',
    { mass: 0.90, launch: 1.06, cap: 1.05, drag: 0.0013, wall: 0.02, magnus: 1.18, sweep: 1.16, spinTx: 1.12, staggerRes: 1.04, kb: 0.96, heat: 1.10 },
    { corePattern: 'fletching_arcs', orbitMotif: 'feather_darts', accentColor: '#fbbf24', secondaryColor: '#fef3c7', orbitCount: 3, orbitSpeedMult: 1.25 },
    { name: 'Broadhead Pierce', cooldownSec: 2.8, effectKind: 'ricochet_boost', bonusDamage: 3.8, knockbackForce: 10.0, selfSpeedMult: 1.10, spinImpulse: 9, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'arrow', vfxColor: '#fbbf24', vfxSecondary: '#ffffff', callout: 'BROADHEAD!' }
  ),
  makeSpec(
    'blackhole',
    'Black Hole',
    'Accretion Disk · 115px Passive Pull · 95px Tidal Collapse',
    { mass: 1.18, launch: 0.92, cap: 0.95, drag: 0.0008, wall: -0.015, magnus: 1.44, sweep: 0.94, spinTx: 1.28, staggerRes: 0.68, kb: 1.14, heat: 1.04 },
    { corePattern: 'event_horizon', orbitMotif: 'accretion_dots', accentColor: '#a855f7', secondaryColor: '#f59e0b', orbitCount: 4, orbitSpeedMult: 1.35 },
    { name: 'Tidal Collapse', cooldownSec: 3.3, effectKind: 'gravity_tug', bonusDamage: 4.6, knockbackForce: 9.8, selfSpeedMult: 1.04, spinImpulse: 15, healAmount: 0, slowSec: 0.7, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#9333ea', vfxSecondary: '#f59e0b', callout: 'TIDAL COLLAPSE!' }
  ),
  makeSpec(
    'vampire',
    'Vampire',
    'Silver Fangs · +6% Blood Frenzy · Crimson Drain (1.3 HP)',
    { mass: 0.94, launch: 1.03, cap: 1.04, drag: 0.0014, wall: 0.015, magnus: 1.26, sweep: 1.12, spinTx: 1.20, staggerRes: 1.00, kb: 0.95, heat: 1.10 },
    { corePattern: 'crimson_fangs', orbitMotif: 'blood_drops', accentColor: '#f43f5e', secondaryColor: '#fecdd3', orbitCount: 3, orbitSpeedMult: 1.18 },
    { name: 'Crimson Drain', cooldownSec: 3.4, effectKind: 'siphon_drain', bonusDamage: 3.6, knockbackForce: 9.0, selfSpeedMult: 1.05, spinImpulse: 8, healAmount: 1.3, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'siphon', vfxColor: '#f43f5e', vfxSecondary: '#fda4af', callout: 'CRIMSON DRAIN!' }
  ),
  makeSpec(
    'mirror',
    'Mirage',
    'Prism Mirror Facet · +0.06 Rebound · 1.15x Proj Reflect',
    { mass: 0.90, launch: 1.08, cap: 1.09, drag: 0.0018, wall: 0.065, magnus: 1.42, sweep: 1.16, spinTx: 1.38, staggerRes: 1.02, kb: 0.96, heat: 1.20 },
    { corePattern: 'prism_facets', orbitMotif: 'mirror_shards', accentColor: '#67e8f9', secondaryColor: '#f0abfc', orbitCount: 4, orbitSpeedMult: 1.4 },
    { name: 'Prism Refract', cooldownSec: 2.6, effectKind: 'counter_deflect', bonusDamage: 4.3, knockbackForce: 11.8, selfSpeedMult: 1.13, spinImpulse: 13, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.36, sound: 'shatter', vfxColor: '#67e8f9', vfxSecondary: '#f0abfc', callout: 'PRISM REFRACT!' }
  ),
  makeSpec(
    'jackpot',
    'Jackpot',
    '3-Reel LED Ring · Hot Streak Pips · Seeded Triple Seven',
    { mass: 0.96, launch: 1.02, cap: 1.04, drag: 0.0006, wall: 0.055, magnus: 1.14, sweep: 1.12, spinTx: 1.30, staggerRes: 0.98, kb: 1.01, heat: 1.30 },
    { corePattern: 'roulette_slots', orbitMotif: 'gold_chips', accentColor: '#facc15', secondaryColor: '#10b981', orbitCount: 4, orbitSpeedMult: 1.5 },
    { name: 'Triple Seven', cooldownSec: 3.1, effectKind: 'kinetic_burst', bonusDamage: 4.0, knockbackForce: 11.8, selfSpeedMult: 1.09, spinImpulse: 11, healAmount: 1.1, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'jackpot', vfxColor: '#facc15', vfxSecondary: '#10b981', callout: 'TRIPLE SEVEN!' }
  ),
  makeSpec(
    'frost',
    'Frost Nova',
    'Glacial Prism · Crystalline Wall Pulse · Ice Glide',
    { mass: 1.03, launch: 0.99, cap: 1.02, drag: 0.0024, wall: 0.03, magnus: 1.14, sweep: 1.02, spinTx: 1.12, staggerRes: 0.88, kb: 1.02, heat: 1.04 },
    { corePattern: 'frost_hex', orbitMotif: 'ice_crystals', accentColor: '#7dd3fc', secondaryColor: '#e0f2fe', orbitCount: 3, orbitSpeedMult: 0.95 },
    { name: 'Cryo Shatter', cooldownSec: 3.1, effectKind: 'frost_chill', bonusDamage: 4.2, knockbackForce: 10.4, selfSpeedMult: 1.06, spinImpulse: 7, healAmount: 0, slowSec: 1.1, stunSec: 0, phaseSec: 0, sound: 'freeze', vfxColor: '#7dd3fc', vfxSecondary: '#ffffff', callout: 'CRYO SHATTER!' }
  ),
  makeSpec(
    'blink',
    'Blink',
    'Spatial Compass · 78px Warp · Spin-Preserving Phase',
    { mass: 0.90, launch: 1.12, cap: 1.12, drag: 0.0017, wall: 0.045, magnus: 1.38, sweep: 1.24, spinTx: 1.30, staggerRes: 1.00, kb: 0.98, heat: 1.28 },
    { corePattern: 'quantum_swirl', orbitMotif: 'warp_echoes', accentColor: '#e879f9', secondaryColor: '#38bdf8', orbitCount: 3, orbitSpeedMult: 1.6 },
    { name: 'Phase Blink', cooldownSec: 2.6, effectKind: 'phase_slip', bonusDamage: 4.4, knockbackForce: 11.2, selfSpeedMult: 1.14, spinImpulse: 12, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.42, sound: 'teleport', vfxColor: '#38bdf8', vfxSecondary: '#e879f9', callout: 'PHASE BLINK!' }
  ),
  makeSpec(
    'trap',
    'Minefield',
    'Proximity Lights · Self-Blast Immune · 0.45s Armed Mines',
    { mass: 1.15, launch: 0.98, cap: 1.00, drag: -0.0002, wall: 0.025, magnus: 0.94, sweep: 0.98, spinTx: 1.00, staggerRes: 0.72, kb: 1.22, heat: 1.12 },
    { corePattern: 'hazard_stripes', orbitMotif: 'mine_beacons', accentColor: '#fb923c', secondaryColor: '#fef08a', orbitCount: 3, orbitSpeedMult: 0.9 },
    { name: 'Shrapnel Blast', cooldownSec: 2.9, effectKind: 'knockback_surge', bonusDamage: 4.9, knockbackForce: 14.8, selfSpeedMult: 1.08, spinImpulse: 6, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#fb923c', vfxSecondary: '#facc15', callout: 'SHRAPNEL BLAST!' }
  ),
  makeSpec(
    'inertia',
    'Juggernaut',
    'Spiked Kinetic Plow · -30% Bounce Loss · Titan Slam',
    { mass: 1.26, launch: 0.89, cap: 0.92, drag: -0.0006, wall: -0.02, magnus: 0.82, sweep: 0.89, spinTx: 0.88, staggerRes: 0.44, kb: 1.26, heat: 0.96 },
    { corePattern: 'capacitor_plates', orbitMotif: 'gravity_weights', accentColor: '#94a3b8', secondaryColor: '#38bdf8', orbitCount: 4, orbitSpeedMult: 0.72 },
    { name: 'Titan Slam', cooldownSec: 3.3, effectKind: 'heavy_slam', bonusDamage: 5.2, knockbackForce: 15.2, selfSpeedMult: 1.04, spinImpulse: 4, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'hit', vfxColor: '#38bdf8', vfxSecondary: '#e2e8f0', callout: 'TITAN SLAM!' }
  ),
  makeSpec(
    'swarm',
    'Drone Swarm',
    '3 Micro-Drones · Proj Intercept · 3.2 rad/s Homing Lock',
    { mass: 0.96, launch: 1.04, cap: 1.05, drag: 0.0011, wall: 0.03, magnus: 1.18, sweep: 1.15, spinTx: 1.20, staggerRes: 0.98, kb: 0.98, heat: 1.18 },
    { corePattern: 'hex_carrier', orbitMotif: 'micro_drones', accentColor: '#22d3ee', secondaryColor: '#a5f3fc', orbitCount: 3, orbitSpeedMult: 1.42 },
    { name: 'Swarm Lock-On', cooldownSec: 2.7, effectKind: 'kinetic_burst', bonusDamage: 4.1, knockbackForce: 10.5, selfSpeedMult: 1.11, spinImpulse: 9, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'laser', vfxColor: '#22d3ee', vfxSecondary: '#ffffff', callout: 'SWARM LOCK-ON!' }
  ),

  // ======================== FIRE & ICE (5) ========================
  makeSpec(
    'natsu',
    'Natsu',
    'Dragon Flame Scarf · Ember Burn · 1.14x Dragon KB',
    { mass: 1.04, launch: 1.07, cap: 1.08, drag: 0.0001, wall: 0.025, magnus: 0.98, sweep: 1.10, spinTx: 1.08, staggerRes: 0.82, kb: 1.14, heat: 1.36 },
    { corePattern: 'flame_vortex', orbitMotif: 'ember_sparks', accentColor: '#f97316', secondaryColor: '#fde047', orbitCount: 4, orbitSpeedMult: 1.45 },
    { name: 'Dragon Fist', cooldownSec: 2.7, effectKind: 'ember_burn', bonusDamage: 4.8, knockbackForce: 13.4, selfSpeedMult: 1.12, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#f97316', vfxSecondary: '#fde047', callout: 'DRAGON FIST!' }
  ),
  makeSpec(
    'todoroki',
    'Todoroki',
    '50/50 Ice-Fire Core · Thermal Shatter · Balanced Glide',
    { mass: 1.02, launch: 1.03, cap: 1.05, drag: 0.0018, wall: 0.03, magnus: 1.24, sweep: 1.08, spinTx: 1.20, staggerRes: 0.90, kb: 1.06, heat: 1.18 },
    { corePattern: 'yin_yang_split', orbitMotif: 'dual_element_orbs', accentColor: '#38bdf8', secondaryColor: '#f97316', orbitCount: 2, orbitSpeedMult: 1.15 },
    { name: 'Thermal Shock', cooldownSec: 2.7, effectKind: 'frost_chill', bonusDamage: 4.5, knockbackForce: 12.2, selfSpeedMult: 1.10, spinImpulse: 9, healAmount: 0, slowSec: 1.1, stunSec: 0, phaseSec: 0, sound: 'shatter', vfxColor: '#38bdf8', vfxSecondary: '#fb923c', callout: 'THERMAL SHOCK!' }
  ),
  makeSpec(
    'mustang',
    'Roy Mustang',
    'Alchemy Ignition · Spark Line Detonate · 1.15x Snap KB',
    { mass: 0.96, launch: 1.09, cap: 1.08, drag: 0.0007, wall: 0.045, magnus: 1.14, sweep: 1.16, spinTx: 1.16, staggerRes: 0.95, kb: 1.17, heat: 1.26 },
    { corePattern: 'alchemy_circle', orbitMotif: 'ember_sparks', accentColor: '#ef4444', secondaryColor: '#facc15', orbitCount: 3, orbitSpeedMult: 1.28 },
    { name: 'Ignition Snap', cooldownSec: 2.6, effectKind: 'knockback_surge', bonusDamage: 4.5, knockbackForce: 13.8, selfSpeedMult: 1.09, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#ef4444', vfxSecondary: '#fde047', callout: 'IGNITION SNAP!' }
  ),
  makeSpec(
    'esdeath',
    'Esdeath',
    'Orbiting Ice Rapier · Cryo Lance · Frostbite Lock',
    { mass: 1.05, launch: 1.02, cap: 1.04, drag: 0.0022, wall: 0.03, magnus: 1.26, sweep: 1.08, spinTx: 1.20, staggerRes: 0.84, kb: 1.08, heat: 1.12 },
    { corePattern: 'frost_hex', orbitMotif: 'ice_crystals', accentColor: '#38bdf8', secondaryColor: '#bae6fd', orbitCount: 4, orbitSpeedMult: 1.18 },
    { name: 'Cryo Lance', cooldownSec: 3.1, effectKind: 'frost_chill', bonusDamage: 4.6, knockbackForce: 11.4, selfSpeedMult: 1.07, spinImpulse: 10, healAmount: 0, slowSec: 1.2, stunSec: 0, phaseSec: 0, sound: 'freeze', vfxColor: '#38bdf8', vfxSecondary: '#ffffff', callout: 'CRYO LANCE!' }
  ),
  makeSpec(
    'aokiji',
    'Aokiji',
    'Permafrost Glide (+0.0025) · Hex Ice Patch · Heavy Poise',
    { mass: 1.14, launch: 0.99, cap: 1.03, drag: 0.0025, wall: 0.03, magnus: 1.18, sweep: 0.98, spinTx: 1.12, staggerRes: 0.74, kb: 1.14, heat: 1.08 },
    { corePattern: 'frost_hex', orbitMotif: 'ice_crystals', accentColor: '#60a5fa', secondaryColor: '#e0f2fe', orbitCount: 3, orbitSpeedMult: 0.84 },
    { name: 'Glacial Drift', cooldownSec: 2.9, effectKind: 'frost_chill', bonusDamage: 4.8, knockbackForce: 12.2, selfSpeedMult: 1.11, spinImpulse: 8, healAmount: 0, slowSec: 1.2, stunSec: 0, phaseSec: 0, sound: 'freeze', vfxColor: '#60a5fa', vfxSecondary: '#e0f2fe', callout: 'GLACIAL DRIFT!' }
  ),

  // ======================== ASSASSINS & SPEED (5) ========================
  makeSpec(
    'killua',
    'Killua',
    'Yo-Yo Filaments · +15ms Godspeed Parry · 0.24s Zap Stun',
    { mass: 0.90, launch: 1.14, cap: 1.13, drag: 0.0008, wall: 0.06, magnus: 1.14, sweep: 1.24, spinTx: 1.28, staggerRes: 1.02, kb: 1.00, heat: 1.38 },
    { corePattern: 'lightning_bolts', orbitMotif: 'ember_sparks', accentColor: '#38bdf8', secondaryColor: '#e0f2fe', orbitCount: 4, orbitSpeedMult: 1.85 },
    { name: 'Godspeed Zap', cooldownSec: 2.6, effectKind: 'shock_stun', bonusDamage: 4.5, knockbackForce: 11.4, selfSpeedMult: 1.14, spinImpulse: 9, healAmount: 0, slowSec: 0, stunSec: 0.26, phaseSec: 0, sound: 'laser', vfxColor: '#38bdf8', vfxSecondary: '#ffffff', callout: 'GODSPEED ZAP!' }
  ),
  makeSpec(
    'korosensei',
    'Koro-sensei',
    'Mach-20 Chevrons · +0.072 Wall Bounce · 0.35s Phase Slip',
    { mass: 0.89, launch: 1.14, cap: 1.14, drag: 0.0014, wall: 0.072, magnus: 1.32, sweep: 1.25, spinTx: 1.38, staggerRes: 1.02, kb: 0.96, heat: 1.32 },
    { corePattern: 'roulette_slots', orbitMotif: 'warp_echoes', accentColor: '#facc15', secondaryColor: '#fef9c3', orbitCount: 4, orbitSpeedMult: 1.9 },
    { name: 'Mach Slip', cooldownSec: 2.6, effectKind: 'phase_slip', bonusDamage: 4.1, knockbackForce: 10.6, selfSpeedMult: 1.14, spinImpulse: 13, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.42, sound: 'dash', vfxColor: '#facc15', vfxSecondary: '#ffffff', callout: 'MACH SLIP!' }
  ),
  makeSpec(
    'yoruichi',
    'Yoruichi',
    'Shunko Wind Rings · Flash-Step Bank Bonus · 0.22s Surge',
    { mass: 0.91, launch: 1.12, cap: 1.12, drag: 0.0011, wall: 0.055, magnus: 1.24, sweep: 1.22, spinTx: 1.42, staggerRes: 1.00, kb: 1.02, heat: 1.34 },
    { corePattern: 'lightning_bolts', orbitMotif: 'slash_crescents', accentColor: '#c084fc', secondaryColor: '#fde047', orbitCount: 3, orbitSpeedMult: 1.72 },
    { name: 'Shunko Surge', cooldownSec: 2.6, effectKind: 'shock_stun', bonusDamage: 4.5, knockbackForce: 11.8, selfSpeedMult: 1.14, spinImpulse: 11, healAmount: 0, slowSec: 0, stunSec: 0.25, phaseSec: 0, sound: 'dash', vfxColor: '#c084fc', vfxSecondary: '#fde047', callout: 'SHUNKO SURGE!' }
  ),
  makeSpec(
    'minato',
    'Minato',
    '3-Prong Raijin Kunai · Wall Seal · +14% Ricochet Surge',
    { mass: 0.92, launch: 1.13, cap: 1.12, drag: 0.0013, wall: 0.055, magnus: 1.28, sweep: 1.26, spinTx: 1.34, staggerRes: 0.98, kb: 1.04, heat: 1.30 },
    { corePattern: 'star_crest', orbitMotif: 'kunai_tags', accentColor: '#facc15', secondaryColor: '#38bdf8', orbitCount: 3, orbitSpeedMult: 1.65 },
    { name: 'Raijin Spiral', cooldownSec: 2.6, effectKind: 'ricochet_boost', bonusDamage: 4.5, knockbackForce: 12.2, selfSpeedMult: 1.14, spinImpulse: 14, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.32, sound: 'teleport', vfxColor: '#facc15', vfxSecondary: '#38bdf8', callout: 'RAIJIN SPIRAL!' }
  ),
  makeSpec(
    'sonic',
    'Sonic',
    '3 Orbiting Shurikens · 1.54x Spin Whip · Bumper Ricochet',
    { mass: 0.86, launch: 1.13, cap: 1.12, drag: 0.0010, wall: 0.055, magnus: 1.34, sweep: 1.22, spinTx: 1.54, staggerRes: 1.08, kb: 0.94, heat: 1.30 },
    { corePattern: 'saw_teeth', orbitMotif: 'kunai_tags', accentColor: '#a855f7', secondaryColor: '#e2e8f0', orbitCount: 3, orbitSpeedMult: 1.8 },
    { name: 'Shuriken Scatter', cooldownSec: 2.6, effectKind: 'spin_whip', bonusDamage: 3.9, knockbackForce: 10.2, selfSpeedMult: 1.14, spinImpulse: 15, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#a855f7', vfxSecondary: '#ffffff', callout: 'SHURIKEN SCATTER!' }
  ),

  // ======================== MAGIC & SUMMONERS (5) ========================
  makeSpec(
    'megumin',
    'Megumin',
    '36px Crimson Staff · 80px Magic Circle · 0.8s Exhaust Drag',
    { mass: 0.92, launch: 1.01, cap: 1.03, drag: 0.0004, wall: 0.015, magnus: 1.05, sweep: 1.04, spinTx: 1.02, staggerRes: 1.04, kb: 1.24, heat: 1.42 },
    { corePattern: 'alchemy_circle', orbitMotif: 'ember_sparks', accentColor: '#ef4444', secondaryColor: '#facc15', orbitCount: 3, orbitSpeedMult: 1.22 },
    { name: 'Crimson Flare', cooldownSec: 3.4, effectKind: 'knockback_surge', bonusDamage: 5.5, knockbackForce: 15.0, selfSpeedMult: 1.04, spinImpulse: 6, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#ef4444', vfxSecondary: '#facc15', callout: 'CRIMSON FLARE!' }
  ),
  makeSpec(
    'yami',
    'Yami',
    '40px Dark Katana · 95px Dark Pull · Dimension Slash',
    { mass: 1.17, launch: 0.98, cap: 1.01, drag: 0.0006, wall: 0.015, magnus: 1.38, sweep: 0.98, spinTx: 1.30, staggerRes: 0.66, kb: 1.22, heat: 1.14 },
    { corePattern: 'event_horizon', orbitMotif: 'slash_crescents', accentColor: '#7e22ce', secondaryColor: '#e9d5ff', orbitCount: 3, orbitSpeedMult: 1.15 },
    { name: 'Dark Dimension', cooldownSec: 2.9, effectKind: 'gravity_tug', bonusDamage: 4.9, knockbackForce: 13.4, selfSpeedMult: 1.08, spinImpulse: 13, healAmount: 0, slowSec: 0.8, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#7e22ce', vfxSecondary: '#c084fc', callout: 'DARK DIMENSION!' }
  ),
  makeSpec(
    'fushiguro',
    'Fushiguro',
    'Spirit Eyes · +1.2 Wall Pounce · 74px Shadow Bite',
    { mass: 0.96, launch: 1.03, cap: 1.04, drag: 0.0016, wall: 0.02, magnus: 1.32, sweep: 1.10, spinTx: 1.24, staggerRes: 0.96, kb: 0.99, heat: 1.12 },
    { corePattern: 'rune_rings', orbitMotif: 'spirit_wisps', accentColor: '#10b981', secondaryColor: '#e2e8f0', orbitCount: 2, orbitSpeedMult: 1.2 },
    { name: 'Shadow Bite', cooldownSec: 2.9, effectKind: 'gravity_tug', bonusDamage: 4.3, knockbackForce: 10.6, selfSpeedMult: 1.09, spinImpulse: 11, healAmount: 0, slowSec: 0.7, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#10b981', vfxSecondary: '#c7d2fe', callout: 'SHADOW BITE!' }
  ),
  makeSpec(
    'lucy',
    'Lucy',
    '2 Celestial Keys · 3-Bounce CD Chime · Starlight Wave',
    { mass: 0.92, launch: 1.04, cap: 1.05, drag: 0.0018, wall: 0.04, magnus: 1.38, sweep: 1.14, spinTx: 1.24, staggerRes: 1.02, kb: 0.96, heat: 1.16 },
    { corePattern: 'star_crest', orbitMotif: 'celestial_stars', accentColor: '#facc15', secondaryColor: '#38bdf8', orbitCount: 2, orbitSpeedMult: 1.26 },
    { name: 'Starlight Burst', cooldownSec: 2.9, effectKind: 'kinetic_burst', bonusDamage: 4.3, knockbackForce: 11.2, selfSpeedMult: 1.10, spinImpulse: 10, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'jackpot', vfxColor: '#facc15', vfxSecondary: '#e0f2fe', callout: 'STARLIGHT BURST!' }
  ),
  makeSpec(
    'rimuru',
    'Rimuru',
    'Slime Vortex · +0.06 Bounce & -20% DoT · Gluttony Siphon',
    { mass: 0.94, launch: 1.02, cap: 1.04, drag: 0.0020, wall: 0.055, magnus: 1.28, sweep: 1.10, spinTx: 1.26, staggerRes: 0.96, kb: 0.96, heat: 1.10 },
    { corePattern: 'bio_bubbles', orbitMotif: 'spirit_wisps', accentColor: '#38bdf8', secondaryColor: '#bae6fd', orbitCount: 4, orbitSpeedMult: 1.24 },
    { name: 'Gluttony Siphon', cooldownSec: 3.4, effectKind: 'siphon_drain', bonusDamage: 3.6, knockbackForce: 9.6, selfSpeedMult: 1.06, spinImpulse: 8, healAmount: 1.6, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'siphon', vfxColor: '#38bdf8', vfxSecondary: '#7dd3fc', callout: 'GLUTTONY SIPHON!' }
  ),

  // ======================== SNIPERS & GUNNERS (4) ========================
  makeSpec(
    'vash',
    'Vash',
    'Silver Revolver · +1.2 Bank DMG · 2-Bounce Ricochet Snap',
    { mass: 0.92, launch: 1.07, cap: 1.07, drag: 0.0011, wall: 0.065, magnus: 1.08, sweep: 1.18, spinTx: 1.18, staggerRes: 1.00, kb: 1.00, heat: 1.16 },
    { corePattern: 'crosshair_reticle', orbitMotif: 'rangefinder_pips', accentColor: '#ef4444', secondaryColor: '#e2e8f0', orbitCount: 3, orbitSpeedMult: 1.32 },
    { name: 'Ricochet Snap', cooldownSec: 2.8, effectKind: 'ricochet_boost', bonusDamage: 3.8, knockbackForce: 10.6, selfSpeedMult: 1.12, spinImpulse: 9, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'crit', vfxColor: '#facc15', vfxSecondary: '#e2e8f0', callout: 'RICOCHET SNAP!' }
  ),
  makeSpec(
    'deaththekid',
    'Death Kid',
    'Twin Mirror Pistols · +1.2 Dual Symmetry · Parallel Bolts',
    { mass: 0.96, launch: 1.06, cap: 1.06, drag: 0.0010, wall: 0.045, magnus: 1.16, sweep: 1.16, spinTx: 1.26, staggerRes: 0.96, kb: 1.02, heat: 1.18 },
    { corePattern: 'cartesian_grid', orbitMotif: 'axis_ticks', accentColor: '#e2e8f0', secondaryColor: '#38bdf8', orbitCount: 4, orbitSpeedMult: 1.2 },
    { name: 'Symmetry Pulse', cooldownSec: 2.8, effectKind: 'kinetic_burst', bonusDamage: 4.4, knockbackForce: 11.8, selfSpeedMult: 1.10, spinImpulse: 10, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'laser', vfxColor: '#e2e8f0', vfxSecondary: '#38bdf8', callout: 'SYMMETRY PULSE!' }
  ),
  makeSpec(
    'sinon',
    'Sinon',
    '36px Rail Barrel · +1.5 Long-Shot (>260px) · Armor Pierce',
    { mass: 0.90, launch: 1.11, cap: 1.09, drag: 0.0012, wall: 0.025, magnus: 0.82, sweep: 1.16, spinTx: 0.94, staggerRes: 1.04, kb: 1.08, heat: 1.10 },
    { corePattern: 'crosshair_reticle', orbitMotif: 'rangefinder_pips', accentColor: '#22d3ee', secondaryColor: '#a7f3d0', orbitCount: 4, orbitSpeedMult: 0.82 },
    { name: 'Armor Pierce', cooldownSec: 3.2, effectKind: 'counter_deflect', bonusDamage: 4.5, knockbackForce: 13.0, selfSpeedMult: 1.10, spinImpulse: 4, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'crit', vfxColor: '#22d3ee', vfxSecondary: '#ffffff', callout: 'ARMOR PIERCE!' }
  ),
  makeSpec(
    'hawkeye',
    'Hawkeye',
    'Precision Crosshair · Rhythm CD Trim · Staggered Burst',
    { mass: 0.94, launch: 1.08, cap: 1.07, drag: 0.0009, wall: 0.04, magnus: 0.96, sweep: 1.22, spinTx: 1.12, staggerRes: 0.98, kb: 1.04, heat: 1.18 },
    { corePattern: 'crosshair_reticle', orbitMotif: 'feather_darts', accentColor: '#60a5fa', secondaryColor: '#fef08a', orbitCount: 3, orbitSpeedMult: 1.15 },
    { name: 'Pinpoint Burst', cooldownSec: 2.7, effectKind: 'ricochet_boost', bonusDamage: 4.3, knockbackForce: 11.6, selfSpeedMult: 1.14, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'arrow', vfxColor: '#60a5fa', vfxSecondary: '#fef08a', callout: 'PINPOINT BURST!' }
  ),

  // ======================== HEAVY HITTERS (5) ========================
  makeSpec(
    'escanor',
    'Escanor',
    'Golden Rhitta Axe · +12% Noon Scale · High Noon Flare',
    { mass: 1.24, launch: 0.91, cap: 0.95, drag: -0.0004, wall: -0.015, magnus: 0.86, sweep: 0.91, spinTx: 0.92, staggerRes: 0.46, kb: 1.24, heat: 1.28 },
    { corePattern: 'star_crest', orbitMotif: 'ember_sparks', accentColor: '#facc15', secondaryColor: '#f97316', orbitCount: 4, orbitSpeedMult: 0.92 },
    { name: 'High Noon Flare', cooldownSec: 3.5, effectKind: 'ember_burn', bonusDamage: 4.6, knockbackForce: 14.8, selfSpeedMult: 1.06, spinImpulse: 5, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#facc15', vfxSecondary: '#f97316', callout: 'HIGH NOON!' }
  ),
  makeSpec(
    'whitebeard',
    'Whitebeard',
    '42px Bisento · Unshakeable Poise · 92px Quake Tremor',
    { mass: 1.24, launch: 0.89, cap: 0.92, drag: -0.0007, wall: -0.025, magnus: 0.80, sweep: 0.88, spinTx: 0.86, staggerRes: 0.44, kb: 1.22, heat: 0.96 },
    { corePattern: 'capacitor_plates', orbitMotif: 'gravity_weights', accentColor: '#e2e8f0', secondaryColor: '#38bdf8', orbitCount: 4, orbitSpeedMult: 0.75 },
    { name: 'Quake Tremor', cooldownSec: 3.5, effectKind: 'heavy_slam', bonusDamage: 4.9, knockbackForce: 14.4, selfSpeedMult: 1.03, spinImpulse: 4, healAmount: 0, slowSec: 0.45, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#e2e8f0', vfxSecondary: '#38bdf8', callout: 'QUAKE TREMOR!' }
  ),
  makeSpec(
    'kenpachi',
    'Kenpachi',
    'Jagged Cleaver · Bloodlust Scale · 1.22x Spirit Slam',
    { mass: 1.19, launch: 0.96, cap: 0.98, drag: -0.0003, wall: 0.005, magnus: 0.90, sweep: 0.94, spinTx: 1.05, staggerRes: 0.54, kb: 1.22, heat: 1.32 },
    { corePattern: 'blade_slashes', orbitMotif: 'slash_crescents', accentColor: '#facc15', secondaryColor: '#ef4444', orbitCount: 3, orbitSpeedMult: 1.22 },
    { name: 'Spirit Pressure', cooldownSec: 3.1, effectKind: 'heavy_slam', bonusDamage: 5.0, knockbackForce: 14.4, selfSpeedMult: 1.09, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#facc15', vfxSecondary: '#ef4444', callout: 'SPIRIT PRESSURE!' }
  ),
  makeSpec(
    'allmight',
    'All Might',
    'Hero Wind Rings · +12% Rebound Launch · 95px Air-Cannon',
    { mass: 1.22, launch: 0.95, cap: 0.97, drag: -0.0004, wall: 0.01, magnus: 0.88, sweep: 0.95, spinTx: 0.95, staggerRes: 0.48, kb: 1.26, heat: 1.18 },
    { corePattern: 'chevron_cross', orbitMotif: 'knuckle_studs', accentColor: '#facc15', secondaryColor: '#3b82f6', orbitCount: 4, orbitSpeedMult: 1.04 },
    { name: 'Smash Shockwave', cooldownSec: 3.2, effectKind: 'knockback_surge', bonusDamage: 5.1, knockbackForce: 15.4, selfSpeedMult: 1.08, spinImpulse: 5, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#facc15', vfxSecondary: '#3b82f6', callout: 'SMASH SHOCKWAVE!' }
  ),
  makeSpec(
    'broly',
    'Broly',
    'Bio-Lightning Rings · +20% Heat Gain · 74px Energy Dome',
    { mass: 1.23, launch: 0.94, cap: 0.98, drag: -0.0005, wall: 0.025, magnus: 0.92, sweep: 0.94, spinTx: 1.04, staggerRes: 0.46, kb: 1.24, heat: 1.44 },
    { corePattern: 'flame_vortex', orbitMotif: 'toxic_orbs', accentColor: '#4ade80', secondaryColor: '#fef08a', orbitCount: 4, orbitSpeedMult: 1.32 },
    { name: 'Bio-Energy Surge', cooldownSec: 3.1, effectKind: 'kinetic_burst', bonusDamage: 5.0, knockbackForce: 14.6, selfSpeedMult: 1.10, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#4ade80', vfxSecondary: '#fef08a', callout: 'BIO-ENERGY SURGE!' }
  ),

  // ======================== WEIRD & STRATEGIC (5) ========================
  makeSpec(
    'hisoka',
    'Hisoka',
    'Bungee Gum Tether · Spinning Card · Bumper Ricochet',
    { mass: 0.94, launch: 1.04, cap: 1.06, drag: 0.0012, wall: 0.07, magnus: 1.46, sweep: 1.14, spinTx: 1.48, staggerRes: 0.98, kb: 0.98, heat: 1.18 },
    { corePattern: 'prism_facets', orbitMotif: 'gold_chips', accentColor: '#f472b6', secondaryColor: '#fbcfe8', orbitCount: 4, orbitSpeedMult: 1.38 },
    { name: 'Bungee Rebound', cooldownSec: 2.8, effectKind: 'gravity_tug', bonusDamage: 4.1, knockbackForce: 11.4, selfSpeedMult: 1.12, spinImpulse: 15, healAmount: 0, slowSec: 0.55, stunSec: 0, phaseSec: 0, sound: 'dash', vfxColor: '#f472b6', vfxSecondary: '#ffffff', callout: 'BUNGEE REBOUND!' }
  ),
  makeSpec(
    'shikamaru',
    'Shikamaru',
    'Shadow Ribbon · +1.0 Bank Bonus · 1.3s Shadow Snare',
    { mass: 0.99, launch: 1.00, cap: 1.01, drag: 0.0019, wall: 0.025, magnus: 1.30, sweep: 1.16, spinTx: 1.24, staggerRes: 0.92, kb: 1.00, heat: 1.06 },
    { corePattern: 'rune_rings', orbitMotif: 'chain_nodes', accentColor: '#10b981', secondaryColor: '#94a3b8', orbitCount: 3, orbitSpeedMult: 0.88 },
    { name: 'Shadow Snare', cooldownSec: 3.1, effectKind: 'frost_chill', bonusDamage: 4.1, knockbackForce: 9.8, selfSpeedMult: 1.07, spinImpulse: 9, healAmount: 0, slowSec: 1.3, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#10b981', vfxSecondary: '#cbd5e1', callout: 'SHADOW SNARE!' }
  ),
  makeSpec(
    'kurapika',
    'Kurapika',
    'Silver Chain · <40% Scarlet Focus · 96px Judgment Siphon',
    { mass: 0.94, launch: 1.01, cap: 1.02, drag: 0.0011, wall: 0.015, magnus: 1.18, sweep: 1.12, spinTx: 1.24, staggerRes: 0.98, kb: 0.96, heat: 1.08 },
    { corePattern: 'chain_links', orbitMotif: 'chain_nodes', accentColor: '#facc15', secondaryColor: '#ef4444', orbitCount: 4, orbitSpeedMult: 1.25 },
    { name: 'Judgment Siphon', cooldownSec: 3.5, effectKind: 'siphon_drain', bonusDamage: 3.6, knockbackForce: 9.2, selfSpeedMult: 1.04, spinImpulse: 8, healAmount: 0.9, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'siphon', vfxColor: '#ef4444', vfxSecondary: '#facc15', callout: 'JUDGMENT SIPHON!' }
  ),
  makeSpec(
    'shigaraki',
    'Shigaraki',
    'Cracking Decay Core · +0.8 Follow-Up · 48px Decay Patch',
    { mass: 0.96, launch: 1.03, cap: 1.04, drag: 0.0005, wall: 0.01, magnus: 1.28, sweep: 1.08, spinTx: 1.24, staggerRes: 0.96, kb: 1.02, heat: 1.24 },
    { corePattern: 'bio_bubbles', orbitMotif: 'spirit_wisps', accentColor: '#a855f7', secondaryColor: '#cbd5e1', orbitCount: 4, orbitSpeedMult: 1.3 },
    { name: 'Decay Touch', cooldownSec: 3.0, effectKind: 'ember_burn', bonusDamage: 4.7, knockbackForce: 9.8, selfSpeedMult: 1.07, spinImpulse: 8, healAmount: 0, slowSec: 0.85, stunSec: 0, phaseSec: 0, sound: 'poison', vfxColor: '#a855f7', vfxSecondary: '#cbd5e1', callout: 'DECAY TOUCH!' }
  ),
  makeSpec(
    'katakuri',
    'Katakuri',
    'Mochi Coils · 90px Glint & +10% Graze Curve · Future Slip',
    { mass: 1.10, launch: 0.99, cap: 1.02, drag: 0.0012, wall: 0.045, magnus: 1.26, sweep: 1.10, spinTx: 1.36, staggerRes: 0.74, kb: 1.12, heat: 1.12 },
    { corePattern: 'quantum_swirl', orbitMotif: 'knuckle_studs', accentColor: '#f472b6', secondaryColor: '#e2e8f0', orbitCount: 3, orbitSpeedMult: 1.18 },
    { name: 'Future Slip', cooldownSec: 3.0, effectKind: 'phase_slip', bonusDamage: 4.3, knockbackForce: 12.0, selfSpeedMult: 1.10, spinImpulse: 11, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.38, sound: 'teleport', vfxColor: '#f472b6', vfxSecondary: '#ffffff', callout: 'FUTURE SLIP!' }
  ),

  // ======================== MECHA & SCI-FI (5) ========================
  makeSpec(
    'eva01',
    'Eva-01',
    'Amber A.T. Field · -50% Proj Shield · 68px Repulse',
    { mass: 1.16, launch: 0.98, cap: 1.02, drag: 0.0002, wall: 0.02, magnus: 0.96, sweep: 1.02, spinTx: 1.08, staggerRes: 0.66, kb: 1.18, heat: 1.34 },
    { corePattern: 'hex_carrier', orbitMotif: 'mech_fins', accentColor: '#a855f7', secondaryColor: '#4ade80', orbitCount: 3, orbitSpeedMult: 1.14 },
    { name: 'A.T. Field Repulse', cooldownSec: 3.1, effectKind: 'counter_deflect', bonusDamage: 4.7, knockbackForce: 14.0, selfSpeedMult: 1.08, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#fb923c', vfxSecondary: '#a855f7', callout: 'A.T. REPULSE!' }
  ),
  makeSpec(
    'gundam',
    'Gundam',
    'Beam Saber & V-Shield · -1.0 Proj Block · 90px Beam Shot',
    { mass: 1.04, launch: 1.01, cap: 1.03, drag: 0.0009, wall: 0.025, magnus: 1.04, sweep: 1.10, spinTx: 1.10, staggerRes: 0.86, kb: 1.04, heat: 1.10 },
    { corePattern: 'chevron_cross', orbitMotif: 'mech_fins', accentColor: '#38bdf8', secondaryColor: '#f472b6', orbitCount: 4, orbitSpeedMult: 1.24 },
    { name: 'Beam Counter', cooldownSec: 3.2, effectKind: 'kinetic_burst', bonusDamage: 4.1, knockbackForce: 11.4, selfSpeedMult: 1.08, spinImpulse: 7, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'laser', vfxColor: '#f472b6', vfxSecondary: '#38bdf8', callout: 'BEAM COUNTER!' }
  ),
  makeSpec(
    'motoko',
    'Motoko',
    'Hex Camo Mesh · 64px EMP Disrupt · 0.5s CD Delay',
    { mass: 0.91, launch: 1.09, cap: 1.09, drag: 0.0017, wall: 0.035, magnus: 1.32, sweep: 1.22, spinTx: 1.30, staggerRes: 1.02, kb: 0.98, heat: 1.18 },
    { corePattern: 'hex_carrier', orbitMotif: 'warp_echoes', accentColor: '#22d3ee', secondaryColor: '#818cf8', orbitCount: 3, orbitSpeedMult: 1.48 },
    { name: 'Optic Disrupt', cooldownSec: 2.9, effectKind: 'phase_slip', bonusDamage: 4.2, knockbackForce: 10.6, selfSpeedMult: 1.13, spinImpulse: 11, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.35, sound: 'teleport', vfxColor: '#22d3ee', vfxSecondary: '#818cf8', callout: 'OPTIC DISRUPT!' }
  ),
  makeSpec(
    'spike',
    'Spike',
    'Water-Ribbon Flow · +12% Post-Parry Speed · Twin Counter',
    { mass: 0.96, launch: 1.05, cap: 1.06, drag: 0.0015, wall: 0.045, magnus: 1.34, sweep: 1.16, spinTx: 1.46, staggerRes: 0.94, kb: 1.04, heat: 1.16 },
    { corePattern: 'yin_yang_split', orbitMotif: 'slash_crescents', accentColor: '#38bdf8', secondaryColor: '#facc15', orbitCount: 3, orbitSpeedMult: 1.3 },
    { name: 'Jeet Kune Counter', cooldownSec: 2.8, effectKind: 'counter_deflect', bonusDamage: 4.4, knockbackForce: 13.0, selfSpeedMult: 1.12, spinImpulse: 13, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'hit', vfxColor: '#38bdf8', vfxSecondary: '#ffffff', callout: 'JEET KUNE COUNTER!' }
  ),
  makeSpec(
    'edward',
    'Edward',
    'Telemetry Pixels · +0.068 Packet Bounce · 0.22s Glitch Cube',
    { mass: 0.92, launch: 1.09, cap: 1.10, drag: 0.0016, wall: 0.068, magnus: 1.44, sweep: 1.24, spinTx: 1.40, staggerRes: 0.98, kb: 0.98, heat: 1.30 },
    { corePattern: 'cartesian_grid', orbitMotif: 'micro_drones', accentColor: '#fb923c', secondaryColor: '#22d3ee', orbitCount: 2, orbitSpeedMult: 1.65 },
    { name: 'System Glitch', cooldownSec: 2.7, effectKind: 'shock_stun', bonusDamage: 4.3, knockbackForce: 11.4, selfSpeedMult: 1.14, spinImpulse: 12, healAmount: 0, slowSec: 0, stunSec: 0.25, phaseSec: 0.32, sound: 'laser', vfxColor: '#fb923c', vfxSecondary: '#22d3ee', callout: 'SYSTEM GLITCH!' }
  ),

  // ======================== ANIME LEGENDS (15) ========================
  makeSpec(
    'starplatinum',
    'Jotaro',
    'Spectral Gauntlets · +15% Aim Ribbon · 92px Star Finger',
    { mass: 1.10, launch: 0.99, cap: 1.01, drag: 0.0003, wall: 0.015, magnus: 0.96, sweep: 1.08, spinTx: 1.10, staggerRes: 0.70, kb: 1.12, heat: 1.12 },
    { corePattern: 'star_crest', orbitMotif: 'knuckle_studs', accentColor: '#a855f7', secondaryColor: '#fde047', orbitCount: 4, orbitSpeedMult: 1.35 },
    { name: 'Star Finger', cooldownSec: 3.4, effectKind: 'shock_stun', bonusDamage: 4.1, knockbackForce: 12.2, selfSpeedMult: 1.06, spinImpulse: 6, healAmount: 0, slowSec: 0, stunSec: 0.20, phaseSec: 0, sound: 'hit', vfxColor: '#a855f7', vfxSecondary: '#fde047', callout: 'STAR FINGER!' }
  ),
  makeSpec(
    'alchemist',
    'Edward Elric',
    'Automail Blade · Wall Transmute (+8% KB) · Crystal Spikes',
    { mass: 1.06, launch: 1.01, cap: 1.03, drag: 0.0005, wall: 0.05, magnus: 1.08, sweep: 1.12, spinTx: 1.18, staggerRes: 0.82, kb: 1.10, heat: 1.10 },
    { corePattern: 'alchemy_circle', orbitMotif: 'cog_satellites', accentColor: '#facc15', secondaryColor: '#38bdf8', orbitCount: 3, orbitSpeedMult: 1.12 },
    { name: 'Stone Rebound', cooldownSec: 2.9, effectKind: 'ricochet_boost', bonusDamage: 4.4, knockbackForce: 12.6, selfSpeedMult: 1.12, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'shatter', vfxColor: '#facc15', vfxSecondary: '#38bdf8', callout: 'STONE REBOUND!' }
  ),
  makeSpec(
    'shinigaminote',
    'Light Yagami',
    'Crimson Quill · 3-Hit Judgment Mark (+3.0) · 0.3s Slip',
    { mass: 0.90, launch: 1.09, cap: 1.10, drag: 0.0023, wall: 0.05, magnus: 1.50, sweep: 1.20, spinTx: 1.28, staggerRes: 1.00, kb: 0.96, heat: 1.14 },
    { corePattern: 'rune_rings', orbitMotif: 'spirit_wisps', accentColor: '#ef4444', secondaryColor: '#facc15', orbitCount: 3, orbitSpeedMult: 1.02 },
    { name: 'Shinigami Pulse', cooldownSec: 2.9, effectKind: 'phase_slip', bonusDamage: 4.3, knockbackForce: 11.8, selfSpeedMult: 1.14, spinImpulse: 10, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.36, sound: 'aura', vfxColor: '#ef4444', vfxSecondary: '#facc15', callout: 'SHINIGAMI PULSE!' }
  ),
  makeSpec(
    'oneforsmash',
    'Deku',
    'Emerald Veins · Kinetic Gear (+12% Launch) · Full Cowling',
    { mass: 1.02, launch: 1.12, cap: 1.11, drag: 0.0002, wall: 0.035, magnus: 1.04, sweep: 1.14, spinTx: 1.10, staggerRes: 0.86, kb: 1.22, heat: 1.38 },
    { corePattern: 'lightning_bolts', orbitMotif: 'ember_sparks', accentColor: '#22c55e', secondaryColor: '#86efac', orbitCount: 4, orbitSpeedMult: 1.55 },
    { name: 'Full Cowling Burst', cooldownSec: 2.8, effectKind: 'knockback_surge', bonusDamage: 4.9, knockbackForce: 14.4, selfSpeedMult: 1.13, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'explosion', vfxColor: '#22c55e', vfxSecondary: '#ffffff', callout: 'FULL COWLING!' }
  ),
  makeSpec(
    'capedbaldy',
    'Saitama',
    'White Cape Ribbon · 14 Base DMG · <20 HP 9999 Angry Stance',
    { mass: 1.25, launch: 0.90, cap: 0.95, drag: -0.0005, wall: 0.01, magnus: 0.78, sweep: 0.92, spinTx: 0.85, staggerRes: 0.42, kb: 1.28, heat: 1.04 },
    { corePattern: 'chevron_cross', orbitMotif: 'knuckle_studs', accentColor: '#ef4444', secondaryColor: '#facc15', orbitCount: 2, orbitSpeedMult: 0.7 },
    { name: 'Serious Shock', cooldownSec: 3.5, effectKind: 'heavy_slam', bonusDamage: 5.4, knockbackForce: 16.0, selfSpeedMult: 1.05, spinImpulse: 3, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'hit', vfxColor: '#facc15', vfxSecondary: '#ef4444', callout: 'SERIOUS PUNCH!' }
  ),
  makeSpec(
    'limitless',
    'Gojo',
    'Infinity Barrier & Red/Blue Orbs · 14% Cushion · 72px Repulse',
    { mass: 0.96, launch: 1.02, cap: 1.04, drag: 0.0024, wall: 0.03, magnus: 1.46, sweep: 1.14, spinTx: 1.28, staggerRes: 0.92, kb: 1.02, heat: 1.10 },
    { corePattern: 'quantum_swirl', orbitMotif: 'dual_element_orbs', accentColor: '#38bdf8', secondaryColor: '#f43f5e', orbitCount: 2, orbitSpeedMult: 1.35 },
    { name: 'Infinity Repulse', cooldownSec: 3.4, effectKind: 'counter_deflect', bonusDamage: 3.9, knockbackForce: 12.0, selfSpeedMult: 1.05, spinImpulse: 11, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'aura', vfxColor: '#38bdf8', vfxSecondary: '#a855f7', callout: 'INFINITY REPULSE!' }
  ),
  makeSpec(
    'kingofcurses',
    'Sukuna',
    'Slash Crosshairs · Cleave Precision · Triple Rend',
    { mass: 1.07, launch: 1.05, cap: 1.06, drag: 0.0004, wall: 0.025, magnus: 1.14, sweep: 1.12, spinTx: 1.44, staggerRes: 0.78, kb: 1.14, heat: 1.30 },
    { corePattern: 'blade_slashes', orbitMotif: 'slash_crescents', accentColor: '#ef4444', secondaryColor: '#fda4af', orbitCount: 4, orbitSpeedMult: 1.48 },
    { name: 'Cleave Rend', cooldownSec: 2.8, effectKind: 'spin_whip', bonusDamage: 4.8, knockbackForce: 12.2, selfSpeedMult: 1.10, spinImpulse: 14, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#ef4444', vfxSecondary: '#ffffff', callout: 'CLEAVE REND!' }
  ),
  makeSpec(
    'waterbreathing',
    'Tanjiro',
    'Nichirin Blade · Flowing Wall Counter · 360° Water Wheel',
    { mass: 0.99, launch: 1.03, cap: 1.04, drag: 0.0020, wall: 0.03, magnus: 1.36, sweep: 1.10, spinTx: 1.28, staggerRes: 0.90, kb: 1.00, heat: 1.14 },
    { corePattern: 'yin_yang_split', orbitMotif: 'slash_crescents', accentColor: '#38bdf8', secondaryColor: '#e0f2fe', orbitCount: 3, orbitSpeedMult: 1.26 },
    { name: 'Water Wheel', cooldownSec: 2.7, effectKind: 'spin_whip', bonusDamage: 4.2, knockbackForce: 11.0, selfSpeedMult: 1.11, spinImpulse: 14, healAmount: 0, slowSec: 0.65, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#38bdf8', vfxSecondary: '#ffffff', callout: 'WATER WHEEL!' }
  ),
  makeSpec(
    'thunderflash',
    'Zenitsu',
    'Sheathed Lightning Katana · Breath Focus · 0.24s Flash',
    { mass: 0.85, launch: 1.15, cap: 1.14, drag: 0.0007, wall: 0.065, magnus: 1.02, sweep: 1.24, spinTx: 1.18, staggerRes: 1.10, kb: 1.00, heat: 1.42 },
    { corePattern: 'lightning_bolts', orbitMotif: 'ember_sparks', accentColor: '#facc15', secondaryColor: '#ffffff', orbitCount: 3, orbitSpeedMult: 1.95 },
    { name: 'Thunderclap Flash', cooldownSec: 2.9, effectKind: 'shock_stun', bonusDamage: 4.5, knockbackForce: 12.0, selfSpeedMult: 1.14, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0.24, phaseSec: 0, sound: 'dash', vfxColor: '#facc15', vfxSecondary: '#ffffff', callout: 'THUNDERCLAP!' }
  ),
  makeSpec(
    'scoutspinner',
    'Levi',
    'Twin Reverse-Grip Blades · 1.58x Spin · 360° Saw Slash',
    { mass: 0.92, launch: 1.11, cap: 1.11, drag: 0.0012, wall: 0.06, magnus: 1.44, sweep: 1.25, spinTx: 1.58, staggerRes: 0.98, kb: 1.00, heat: 1.30 },
    { corePattern: 'saw_teeth', orbitMotif: 'micro_blades', accentColor: '#34d399', secondaryColor: '#e2e8f0', orbitCount: 4, orbitSpeedMult: 1.82 },
    { name: 'Spinning Slash', cooldownSec: 2.6, effectKind: 'spin_whip', bonusDamage: 4.5, knockbackForce: 11.4, selfSpeedMult: 1.14, spinImpulse: 16, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.28, sound: 'slice', vfxColor: '#34d399', vfxSecondary: '#ffffff', callout: 'SPINNING SLASH!' }
  ),
  makeSpec(
    'rubberpirate',
    'Luffy',
    'Straw Hat Rim · +0.075 Elastic Walls · 86px Gum Recoil',
    { mass: 1.07, launch: 1.05, cap: 1.07, drag: 0.0005, wall: 0.075, magnus: 1.14, sweep: 1.08, spinTx: 1.26, staggerRes: 0.74, kb: 1.18, heat: 1.28 },
    { corePattern: 'chevron_cross', orbitMotif: 'knuckle_studs', accentColor: '#ef4444', secondaryColor: '#facc15', orbitCount: 3, orbitSpeedMult: 1.28 },
    { name: 'Gum-Gum Recoil', cooldownSec: 2.6, effectKind: 'ricochet_boost', bonusDamage: 4.5, knockbackForce: 14.0, selfSpeedMult: 1.14, spinImpulse: 10, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'hit', vfxColor: '#ef4444', vfxSecondary: '#facc15', callout: 'GUM-GUM RECOIL!' }
  ),
  makeSpec(
    'ninjashadow',
    'Naruto',
    'Orbiting Rasengan · Bank Decoy Puff · 64px Drill Spiral',
    { mass: 1.01, launch: 1.08, cap: 1.08, drag: 0.0008, wall: 0.04, magnus: 1.28, sweep: 1.14, spinTx: 1.42, staggerRes: 0.88, kb: 1.10, heat: 1.30 },
    { corePattern: 'quantum_swirl', orbitMotif: 'kunai_tags', accentColor: '#fb923c', secondaryColor: '#38bdf8', orbitCount: 3, orbitSpeedMult: 1.48 },
    { name: 'Rasengan Spiral', cooldownSec: 2.6, effectKind: 'spin_whip', bonusDamage: 4.5, knockbackForce: 13.4, selfSpeedMult: 1.12, spinImpulse: 16, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0.35, sound: 'explosion', vfxColor: '#38bdf8', vfxSecondary: '#fb923c', callout: 'RASENGAN SPIRAL!' }
  ),
  makeSpec(
    'supersaiyan',
    'Goku',
    'Golden Aura Rim · <40% HP Surge · 115px Ki Beam',
    { mass: 1.06, launch: 1.08, cap: 1.09, drag: 0.0006, wall: 0.035, magnus: 1.06, sweep: 1.12, spinTx: 1.14, staggerRes: 0.78, kb: 1.16, heat: 1.40 },
    { corePattern: 'star_crest', orbitMotif: 'ember_sparks', accentColor: '#facc15', secondaryColor: '#38bdf8', orbitCount: 4, orbitSpeedMult: 1.52 },
    { name: 'Ki Surge', cooldownSec: 2.9, effectKind: 'kinetic_burst', bonusDamage: 4.8, knockbackForce: 13.8, selfSpeedMult: 1.14, spinImpulse: 8, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'laser', vfxColor: '#facc15', vfxSecondary: '#38bdf8', callout: 'KI SURGE!' }
  ),
  makeSpec(
    'soulreaper',
    'Ichigo',
    '40px Crescent Cleaver · Hollow Rush (+8%) · Getsuga Wave',
    { mass: 1.01, launch: 1.09, cap: 1.09, drag: 0.0007, wall: 0.04, magnus: 1.14, sweep: 1.18, spinTx: 1.32, staggerRes: 0.88, kb: 1.14, heat: 1.28 },
    { corePattern: 'blade_slashes', orbitMotif: 'slash_crescents', accentColor: '#fb923c', secondaryColor: '#38bdf8', orbitCount: 3, orbitSpeedMult: 1.46 },
    { name: 'Getsuga Cleave', cooldownSec: 2.7, effectKind: 'knockback_surge', bonusDamage: 4.6, knockbackForce: 13.2, selfSpeedMult: 1.12, spinImpulse: 10, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#38bdf8', vfxSecondary: '#fb923c', callout: 'GETSUGA CLEAVE!' }
  ),
  makeSpec(
    'threesword',
    'Zoro',
    '3 Orbiting Katanas (120°) · Santoryu Guard · Deflect Slash',
    { mass: 1.09, launch: 1.02, cap: 1.04, drag: 0.0004, wall: 0.025, magnus: 1.18, sweep: 1.08, spinTx: 1.44, staggerRes: 0.74, kb: 1.16, heat: 1.22 },
    { corePattern: 'blade_slashes', orbitMotif: 'micro_blades', accentColor: '#34d399', secondaryColor: '#a7f3d0', orbitCount: 3, orbitSpeedMult: 1.38 },
    { name: 'Santoryu Parry', cooldownSec: 2.8, effectKind: 'counter_deflect', bonusDamage: 4.6, knockbackForce: 13.0, selfSpeedMult: 1.09, spinImpulse: 14, healAmount: 0, slowSec: 0, stunSec: 0, phaseSec: 0, sound: 'slice', vfxColor: '#34d399', vfxSecondary: '#ffffff', callout: 'SANTORYU PARRY!' }
  ),
];

export const LEGACY_BALL_SPECS: Readonly<Record<string, Readonly<LegacyBallSpec>>> = Object.freeze(
  LEGACY_SPEC_LIST.reduce<Record<string, Readonly<LegacyBallSpec>>>((acc, spec) => {
    acc[spec.id] = Object.freeze(spec);
    return acc;
  }, {})
);

export const LEGACY_ARCHETYPE_PROFILES: Readonly<Record<string, Readonly<ArchetypePhysicsProfile>>> = Object.freeze(
  LEGACY_SPEC_LIST.reduce<Record<string, Readonly<ArchetypePhysicsProfile>>>((acc, spec) => {
    acc[spec.id] = Object.freeze(spec.physics);
    return acc;
  }, {})
);

export const ALL_LEGACY_IDS: readonly string[] = Object.freeze(LEGACY_SPEC_LIST.map((s) => s.id));

export const FEATURED_ROSTER_IDS: readonly string[] = Object.freeze([
  'cyberstriker',
  'moltenbrawler',
  'voidphantom',
  'teslaspark',
]);

export const ALL_ROSTER_IDS: readonly string[] = Object.freeze([
  ...FEATURED_ROSTER_IDS,
  ...ALL_LEGACY_IDS,
]);

export function getLegacyBallSpec(type?: string | null): Readonly<LegacyBallSpec> | undefined {
  if (!type) return undefined;
  return LEGACY_BALL_SPECS[type];
}

export function isLegacyBallType(type?: string | null): boolean {
  return Boolean(type && Object.prototype.hasOwnProperty.call(LEGACY_BALL_SPECS, type));
}

export interface RosterBalanceAuditResult {
  passed: boolean;
  checkedCount: number;
  violations: string[];
}

/**
 * Verifies every legacy ball spec complies with the strict anti-OP power budget,
 * CC hard caps, and titan speed/inertia trade-off law.
 */
export function auditLegacyRosterBalanceCaps(): RosterBalanceAuditResult {
  const violations: string[] = [];
  for (let i = 0; i < LEGACY_SPEC_LIST.length; i++) {
    const spec = LEGACY_SPEC_LIST[i];
    const ab = spec.impactAbility;
    const p = spec.physics;
    if (ab.bonusDamage > 14.5) violations.push(`${spec.id}: bonusDamage ${ab.bonusDamage} > 14.5`);
    if (ab.bonusDamage / Math.max(0.01, ab.cooldownSec) > 3.201) {
      violations.push(`${spec.id}: ability DPS ${(ab.bonusDamage / ab.cooldownSec).toFixed(2)} > 3.2`);
    }
    if (ab.bonusDamage >= 5.0 && (ab.cooldownSec < 3.1 || ab.cooldownSec > 3.5)) {
      violations.push(`${spec.id}: high-burst cooldown ${ab.cooldownSec} not in [3.1, 3.5]`);
    }
    if (ab.cooldownSec <= 2.8 && (ab.cooldownSec < 2.6 || ab.bonusDamage > 4.5)) {
      violations.push(`${spec.id}: fast-cycle ${ab.bonusDamage}/${ab.cooldownSec}s out of budget`);
    }
    if (ab.stunSec > 0.32) violations.push(`${spec.id}: stunSec ${ab.stunSec} > 0.32`);
    if (ab.slowSec > 1.4) violations.push(`${spec.id}: slowSec ${ab.slowSec} > 1.4`);
    if (ab.healAmount > 3.5) violations.push(`${spec.id}: healAmount ${ab.healAmount} > 3.5`);
    if (ab.phaseSec > 1.4) violations.push(`${spec.id}: phaseSec ${ab.phaseSec} > 1.4`);
    if (p.massMult >= 1.18 && p.speedCapMult > 0.98) {
      violations.push(`${spec.id}: titan speedCapMult ${p.speedCapMult} > 0.98`);
    }
  }
  return {
    passed: violations.length === 0,
    checkedCount: LEGACY_SPEC_LIST.length,
    violations,
  };
}

/**
 * Derives a crisp 1-word Playstyle Tag (CURVE / HEAVY / SPEED / CONTROL) directly
 * from a ball's PHYSICS_CONFIG archetype profile.
 */
export function getBallPlaystyleTag(profile: Readonly<ArchetypePhysicsProfile>): BallPlaystyleTag {
  if (profile.massMult >= 1.12 || profile.directKnockbackMult >= 1.18) {
    return 'HEAVY';
  }
  if (profile.launchSpeedMult >= 1.085 || profile.speedCapMult >= 1.09) {
    return 'SPEED';
  }
  if (profile.magnusMult >= 1.24 || profile.spinTransferMult >= 1.38) {
    return 'CURVE';
  }
  return 'CONTROL';
}

/**
 * Computes auto-synced 0..100 visual stat bars directly from a ball's PHYSICS_CONFIG
 * archetype profile so the Selection Screen always reflects live tuning.
 */
export function getBallAutoStats(profile: Readonly<ArchetypePhysicsProfile>): {
  mass: number;
  speed: number;
  power: number;
  curve: number;
  control: number;
} {
  const clampBar = (v: number) => Math.max(18, Math.min(99, Math.round(v)));
  const mass = clampBar(((profile.massMult - 0.84) / 0.44) * 78 + 20);
  const speed = clampBar(((profile.launchSpeedMult + profile.speedCapMult) * 0.5 - 0.85) / 0.30 * 78 + 20);
  const power = clampBar(((profile.massMult * 0.55 + profile.directKnockbackMult * 0.45) - 0.84) / 0.44 * 78 + 20);
  const curve = clampBar(((profile.magnusMult * 0.65 + profile.spinTransferMult * 0.35) - 0.78) / 0.72 * 78 + 20);
  const control = clampBar(
    ((profile.wallRestitutionBonus + 0.03) / 0.11 * 38) +
      ((profile.floorFrictionBonus + 0.0008) / 0.0034 * 32) +
      ((1.15 - profile.staggerResistMult) / 0.75 * 22) +
      10
  );
  return { mass, speed, power, curve, control };
}

export interface BallPowerBadgeInfo {
  powerName: string;
  powerOneLiner: string;
  cooldownSec: number;
  playstyleTag: BallPlaystyleTag;
  accentColor: string;
  secondaryColor: string;
}

/**
 * Unified Select-Screen Power & Feel Badge metadata for ALL 70 balls (4 featured + 66 legacy).
 */
export function getBallPowerBadgeInfo(
  id: string,
  profile: Readonly<ArchetypePhysicsProfile>
): BallPowerBadgeInfo {
  const playstyleTag = getBallPlaystyleTag(profile);
  const legacy = LEGACY_BALL_SPECS[id];
  if (legacy) {
    return {
      powerName: legacy.impactAbility.name,
      powerOneLiner: legacy.signature.powerOneLiner,
      cooldownSec: legacy.impactAbility.cooldownSec,
      playstyleTag,
      accentColor: legacy.visual.accentColor,
      secondaryColor: legacy.visual.secondaryColor,
    };
  }
  const featured = FEATURED_CHARACTER_CONFIGS[id as keyof typeof FEATURED_CHARACTER_CONFIGS];
  if (featured) {
    const oneLiners: Record<string, string> = {
      cyberstriker: 'On hit: crescent shockwave slice pushes foe & boosts speed.',
      moltenbrawler: 'On hit: erupts burning lava puddle that slows & sears foes.',
      voidphantom: 'Periodic / on clash: Phase Shift slips through walls & balls.',
      teslaspark: 'On hit: arcs Chain Lightning that stuns the target for 0.3s.',
    };
    return {
      powerName: featured.ability.name,
      powerOneLiner: oneLiners[id] || featured.ability.summary,
      cooldownSec: featured.ability.cooldownSeconds,
      playstyleTag,
      accentColor: featured.visuals.primaryColor,
      secondaryColor: featured.visuals.secondaryColor,
    };
  }
  return {
    powerName: 'Kinetic Impact',
    powerOneLiner: 'On hit: delivers balanced knockback & momentum burst.',
    cooldownSec: 2.8,
    playstyleTag,
    accentColor: '#38bdf8',
    secondaryColor: '#ffffff',
  };
}

export type TrailVisualStyle =
  | 'scan_dash'
  | 'ember_ribbon'
  | 'ghost_ring'
  | 'micro_arc'
  | 'crystal_prism'
  | 'blade_streak'
  | 'arcane_sigil'
  | 'venom_drop'
  | 'stone_wake'
  | 'kinetic_ribbon';

export interface BallMaterialAudioMeta {
  accentColor: string;
  secondaryColor: string;
  grindFreqHz: number;
  sparkShape: LegacySparkShape;
  shatterMaterial: ShatterArchetypeStyle;
  frictionTint: string;
  trailStyle: TrailVisualStyle;
}

function mapLegacyTrailStyle(spec: Readonly<LegacyBallSpec>): TrailVisualStyle {
  const mat = spec.signature.shatterMaterial;
  const fam = spec.signature.impactTimbre.family;
  if (mat === 'crystal' || fam === 'crystal') return 'crystal_prism';
  if (mat === 'blade' || fam === 'blade') return 'blade_streak';
  if (mat === 'ember' || fam === 'flame') return 'ember_ribbon';
  if (mat === 'plasma' || fam === 'electric') return 'micro_arc';
  if (mat === 'arcane' || fam === 'arcane') return 'arcane_sigil';
  if (mat === 'organic' || fam === 'organic') return 'venom_drop';
  if (mat === 'stone' || fam === 'obsidian') return 'stone_wake';
  if (fam === 'void') return 'ghost_ring';
  if (mat === 'metallic' || fam === 'metallic') return 'scan_dash';
  return 'kinetic_ribbon';
}

/**
 * Returns unified material, Deadlock grind frequency, trail style, and friction/shatter metadata for ANY ball ID (all 70 balls).
 */
export function getBallMaterialAudioMeta(id?: string | null): BallMaterialAudioMeta {
  if (id === 'cyberstriker') {
    return {
      accentColor: '#22d3ee',
      secondaryColor: '#e879f9',
      grindFreqHz: 465,
      sparkShape: 'streak',
      shatterMaterial: 'cyberstriker',
      frictionTint: '#22d3ee',
      trailStyle: 'scan_dash',
    };
  }
  if (id === 'moltenbrawler') {
    return {
      accentColor: '#f97316',
      secondaryColor: '#fde047',
      grindFreqHz: 148,
      sparkShape: 'ember',
      shatterMaterial: 'moltenbrawler',
      frictionTint: '#f97316',
      trailStyle: 'ember_ribbon',
    };
  }
  if (id === 'voidphantom') {
    return {
      accentColor: '#c084fc',
      secondaryColor: '#f5d0fe',
      grindFreqHz: 238,
      sparkShape: 'diamond',
      shatterMaterial: 'voidphantom',
      frictionTint: '#c084fc',
      trailStyle: 'ghost_ring',
    };
  }
  if (id === 'teslaspark') {
    return {
      accentColor: '#38bdf8',
      secondaryColor: '#fde047',
      grindFreqHz: 590,
      sparkShape: 'arc',
      shatterMaterial: 'teslaspark',
      frictionTint: '#fde047',
      trailStyle: 'micro_arc',
    };
  }
  const legacy = id ? LEGACY_BALL_SPECS[id] : undefined;
  if (legacy) {
    return {
      accentColor: legacy.visual.accentColor,
      secondaryColor: legacy.visual.secondaryColor,
      grindFreqHz: legacy.signature.impactTimbre.grindFreqHz,
      sparkShape: legacy.signature.sparkShape,
      shatterMaterial: legacy.signature.shatterMaterial,
      frictionTint: legacy.visual.accentColor,
      trailStyle: mapLegacyTrailStyle(legacy),
    };
  }
  return {
    accentColor: '#38bdf8',
    secondaryColor: '#ffffff',
    grindFreqHz: 260,
    sparkShape: 'streak',
    shatterMaterial: 'default',
    frictionTint: '#fde047',
    trailStyle: 'kinetic_ribbon',
  };
}

/**
 * Zero-allocation rotating surface motif drawn inside the ball's clipped local space
 * (rotated by ball.rotationAngle, underneath the stationary top-left 2.5D specular sheen).
 */
export function drawLegacyBallSurfaceMotif(
  ctx: CanvasRenderingContext2D,
  radius: number,
  spec: Readonly<LegacyBallSpec>,
  lowQuality: boolean
): void {
  const { corePattern, accentColor, secondaryColor } = spec.visual;
  const r = radius;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (corePattern) {
    case 'chevron_cross': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(r * 0.24, -r * 0.18);
        ctx.lineTo(r * 0.52, 0);
        ctx.lineTo(r * 0.24, r * 0.18);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'saw_teeth': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 2.0;
      const teeth = lowQuality ? 6 : 8;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a1 = (i * Math.PI * 2) / teeth;
        const a2 = a1 + Math.PI / teeth;
        ctx.moveTo(Math.cos(a1) * r * 0.44, Math.sin(a1) * r * 0.44);
        ctx.lineTo(Math.cos(a2) * r * 0.78, Math.sin(a2) * r * 0.78);
      }
      ctx.stroke();
      break;
    }
    case 'rune_rings': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.13, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'bio_bubbles': {
      ctx.fillStyle = secondaryColor;
      ctx.globalAlpha = 0.34;
      const count = lowQuality ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const a = (i * Math.PI * 2) / count + 0.4;
        const dist = r * (i % 2 === 0 ? 0.52 : 0.32);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r * (i % 2 === 0 ? 0.14 : 0.1), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cartesian_grid': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.38;
      ctx.lineWidth = 1.5;
      const step = r * 0.36;
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, -step);
      ctx.lineTo(r * 0.75, -step);
      ctx.moveTo(-r * 0.75, step);
      ctx.lineTo(r * 0.75, step);
      ctx.moveTo(-step, -r * 0.75);
      ctx.lineTo(-step, r * 0.75);
      ctx.moveTo(step, -r * 0.75);
      ctx.lineTo(step, r * 0.75);
      ctx.stroke();
      break;
    }
    case 'gear_spokes': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.44;
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
        ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
        ctx.stroke();
      }
      break;
    }
    case 'crosshair_reticle': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
      ctx.moveTo(-r * 0.82, 0);
      ctx.lineTo(-r * 0.3, 0);
      ctx.moveTo(r * 0.3, 0);
      ctx.lineTo(r * 0.82, 0);
      ctx.moveTo(0, -r * 0.82);
      ctx.lineTo(0, -r * 0.3);
      ctx.moveTo(0, r * 0.3);
      ctx.lineTo(0, r * 0.82);
      ctx.stroke();
      break;
    }
    case 'fletching_arcs': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.46;
      ctx.lineWidth = 2.0;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.64, a - 0.32, a + 0.32);
        ctx.stroke();
      }
      break;
    }
    case 'event_horizon': {
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.6, a, a + 1.45);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'crimson_fangs': {
      ctx.fillStyle = secondaryColor;
      ctx.globalAlpha = 0.42;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI * 0.25;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(r * 0.32, -r * 0.1);
        ctx.lineTo(r * 0.72, 0);
        ctx.lineTo(r * 0.32, r * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'prism_facets': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * r * 0.66;
        const py = Math.sin(a) * r * 0.66;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'roulette_slots': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.46;
      ctx.lineWidth = 2.0;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.46);
        ctx.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
        ctx.stroke();
      }
      break;
    }
    case 'frost_hex': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r * 0.68, Math.sin(a) * -r * 0.68);
        ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
        ctx.stroke();
      }
      break;
    }
    case 'quantum_swirl': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 2.1;
      for (let arm = 0; arm < 2; arm++) {
        const offset = arm * Math.PI;
        ctx.beginPath();
        ctx.arc(Math.cos(offset) * r * 0.18, Math.sin(offset) * r * 0.18, r * 0.46, offset, offset + Math.PI * 0.95);
        ctx.stroke();
      }
      break;
    }
    case 'hazard_stripes': {
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.44)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.34);
      ctx.lineTo(r * 0.34, r * 0.72);
      ctx.moveTo(-r * 0.34, -r * 0.72);
      ctx.lineTo(r * 0.72, r * 0.34);
      ctx.stroke();
      break;
    }
    case 'capacitor_plates': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.46;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, -0.65, 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, Math.PI - 0.65, Math.PI + 0.65);
      ctx.stroke();
      break;
    }
    case 'hex_carrier': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const px = Math.cos(a) * r * 0.58;
        const py = Math.sin(a) * r * 0.58;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'flame_vortex': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 2.3;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14, r * 0.54, a, a + 1.05);
        ctx.stroke();
      }
      break;
    }
    case 'yin_yang_split': {
      ctx.fillStyle = secondaryColor;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.76);
      ctx.lineTo(0, r * 0.76);
      ctx.stroke();
      break;
    }
    case 'alchemy_circle': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 - Math.PI * 0.5;
        const px = Math.cos(a) * r * 0.62;
        const py = Math.sin(a) * r * 0.62;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'lightning_bolts': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.56;
      ctx.lineWidth = 2.0;
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI);
        ctx.beginPath();
        ctx.moveTo(r * 0.18, -r * 0.12);
        ctx.lineTo(r * 0.46, r * 0.08);
        ctx.lineTo(r * 0.38, r * 0.18);
        ctx.lineTo(r * 0.72, -r * 0.04);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'star_crest': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r * 0.68 : r * 0.34;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'chain_links': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(r * 0.52, 0, r * 0.18, r * 0.09, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'blade_slashes': {
      ctx.strokeStyle = secondaryColor;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.56, -r * 0.28);
      ctx.lineTo(r * 0.56, r * 0.16);
      ctx.moveTo(-r * 0.46, r * 0.24);
      ctx.lineTo(r * 0.48, -r * 0.32);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Zero-allocation sleek orbiting perimeter motif drawn around legacy balls so spin
 * and archetype identity read immediately at full speed. Automatically freezes idle
 * rotation under prefersReducedMotion and simplifies gracefully under Adaptive Low Quality.
 */
export function drawLegacyBallOrbitMotif(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  rotationAngle: number,
  roundElapsed: number,
  spec: Readonly<LegacyBallSpec>,
  prefersReducedMotion: boolean,
  lowQuality: boolean,
  colorblindSafe: boolean
): void {
  const { orbitMotif, accentColor, secondaryColor, orbitCount, orbitSpeedMult } = spec.visual;
  const count = lowQuality ? Math.max(2, Math.min(2, orbitCount)) : orbitCount;
  const orbitR = radius + 6.5;
  // Blend physical rotationAngle with subtle idle orbital drift (frozen when prefersReducedMotion is active)
  const baseAngle = prefersReducedMotion
    ? rotationAngle * 0.35
    : rotationAngle * 0.72 + roundElapsed * 1.45 * orbitSpeedMult;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < count; i++) {
    const a = baseAngle + (i * Math.PI * 2) / count;
    const ox = Math.cos(a) * orbitR;
    const oy = Math.sin(a) * orbitR;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(a);

    if (colorblindSafe) {
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 2.4;
    }

    switch (orbitMotif) {
      case 'micro_blades':
      case 'kunai_tags':
      case 'feather_darts': {
        ctx.fillStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.moveTo(6.2, 0);
        ctx.lineTo(-3.2, -3.1);
        ctx.lineTo(-1.2, 0);
        ctx.lineTo(-3.2, 3.1);
        ctx.closePath();
        ctx.fill();
        if (colorblindSafe) ctx.stroke();
        break;
      }
      case 'slash_crescents':
      case 'mech_fins': {
        ctx.strokeStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.84;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(-5.5, 0, 7.2, -0.78, 0.78);
        ctx.stroke();
        break;
      }
      case 'ice_crystals':
      case 'mirror_shards':
      case 'celestial_stars': {
        ctx.fillStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.moveTo(5.0, 0);
        ctx.lineTo(0, 3.2);
        ctx.lineTo(-5.0, 0);
        ctx.lineTo(0, -3.2);
        ctx.closePath();
        ctx.fill();
        if (colorblindSafe) ctx.stroke();
        break;
      }
      case 'knuckle_studs':
      case 'gravity_weights':
      case 'cog_satellites':
      case 'mine_beacons': {
        ctx.fillStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.roundRect(-3.4, -2.8, 6.8, 5.6, 1.8);
        ctx.fill();
        if (colorblindSafe) ctx.stroke();
        break;
      }
      case 'axis_ticks':
      case 'rangefinder_pips': {
        ctx.strokeStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-2.5, -3.5);
        ctx.lineTo(2.5, 0);
        ctx.lineTo(-2.5, 3.5);
        ctx.stroke();
        break;
      }
      case 'chain_nodes':
      case 'micro_drones': {
        ctx.strokeStyle = accentColor;
        ctx.fillStyle = secondaryColor;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.2, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      default: {
        // spirit_wisps, toxic_orbs, accretion_dots, blood_drops, gold_chips, warp_echoes, ember_sparks, dual_element_orbs
        ctx.fillStyle = i % 2 === 0 ? accentColor : secondaryColor;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
        ctx.fill();
        if (!lowQuality) {
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.arc(0.6, -0.6, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }

    ctx.restore();
  }

  ctx.restore();
}
