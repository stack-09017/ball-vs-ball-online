/**
 * Centralized Ball Physics & Core Gameplay Tuning Configuration.
 * Single source of truth for fixed-timestep simulation, velocity caps,
 * friction curves, rounded arena corners, wall restitution, oblique spin transfer,
 * Magnus curveballs, near-miss graze thresholds, hit-stop, stagger,
 * online smooth reconciliation, anti-stuck/anti-stall failsafes, and chaos caps.
 *
 * Runtime-mutable so the toggleable Live Physics Tuning Overlay (Shift+D / ?debug=1)
 * and Ball Lab Sandbox can adjust parameters in real time without rebuilding.
 */
import { ALL_ROSTER_IDS, LEGACY_ARCHETYPE_PROFILES } from './legacyBallSpecs';
import { safeStorageGetItem, safeStorageSetItem } from '../engine/safeStorage';

export interface PhysicsConfig {
  // 1. Fixed-Timestep Simulation (Frame-Rate Independence across 60Hz / 120Hz / 144Hz / Mobile)
  FIXED_HZ: number;
  FIXED_DT: number;
  FIXED_STEP_SCALE: number;
  MAX_DELTA_TIME: number;
  MAX_FIXED_STEPS_PER_FRAME: number;

  // 2. Core Speed, Momentum & Floor Drag Curve
  NORMAL_BASE_SPEED: number;
  NORMAL_MIN_SPEED: number;
  TRAIL_MIN_SPEED: number;
  TRAIL_MAX_SPEED: number;
  BASE_FLOOR_FRICTION: number;
  ICE_FLOOR_FRICTION: number;
  ROAD_FLOOR_FRICTION: number;
  AERO_DRAG_COEFFICIENT: number;

  // 3. Elasticity, Rounded Arena Corners & Wall Restitution
  ARENA_CORNER_RADIUS: number;
  BASE_WALL_RESTITUTION: number;
  ICE_WALL_RESTITUTION: number;
  PHASE3_WALL_RESTITUTION: number;
  OVERDRIVE_WALL_RESTITUTION: number;
  WALL_TANGENTIAL_FRICTION: number;
  ICE_WALL_TANGENTIAL_FRICTION: number;
  COLLISION_RESTITUTION_DEFAULT: number;

  // 4. Adaptive CCD Substepping
  MIN_SUBSTEPS: number;
  MAX_SUBSTEPS: number;
  MAX_DISPLACEMENT_PER_SUBSTEP: number;

  // 5. Launch Phase, Sweet Spot & Kinetic Escalation
  PERFECT_LAUNCH_BONUS: number;
  SWEET_SPOT_HALF_ANGLE_RAD: number;
  KINETIC_HEAT_PER_CLASH: number;
  KINETIC_MAX_SPEED_BOOST: number;
  KINETIC_MIN_SPEED_BOOST: number;
  KINETIC_BALL_RESTITUTION_BOOST: number;
  KINETIC_WALL_RESTITUTION_BOOST: number;

  // 6. Hit-Stop (Freeze Frame) & Stagger Thresholds
  HITSTOP_SPEED_THRESHOLD: number;
  HITSTOP_MIN_SEC: number;
  HITSTOP_MAX_SEC: number;
  HITSTOP_COOLDOWN_SEC: number;
  STAGGER_SPEED_THRESHOLD: number;
  STAGGER_HEAVY_SPEED_THRESHOLD: number;
  STAGGER_FRICTION: number;
  STAGGER_DURATION_SEC: number;

  // 7. Spin Dynamics (Magnus Effect Curveballs & Oblique Tangential Spin Transfer)
  MAGNUS_COEFFICIENT: number;
  SPIN_DRAG_PER_STEP: number;
  MAX_LAUNCH_SPIN: number;
  SHIFT_LAUNCH_SPIN: number;
  SPIN_TRANSFER_RATIO: number;
  SPIN_TANGENTIAL_KICK: number;
  BALL_SURFACE_FRICTION: number;

  // 8. Near-Miss "Graze" Sparks (High-Speed Tension)
  GRAZE_MARGIN_PX: number;
  GRAZE_MIN_REL_SPEED: number;
  GRAZE_COOLDOWN_SEC: number;
  GRAZE_MOMENTUM_BOOST: number;
  GRAZE_HEAT_BONUS: number;

  // 9. Deadlock Clash (Head-to-Head Grinding)
  DEADLOCK_MIN_BALL_SPEED: number;
  DEADLOCK_MIN_CLOSING_SPEED: number;
  DEADLOCK_HEADON_DOT_THRESHOLD: number;
  DEADLOCK_NORMAL_ALIGN_THRESHOLD: number;
  DEADLOCK_EXIT_SPEED_MULT: number;
  DEADLOCK_COOLDOWN_SEC: number;

  // 10. Online Smooth State Reconciliation
  ONLINE_SNAP_DESYNC_PX: number;
  ONLINE_BLEND_RATE: number;
  ONLINE_EXTRAPOLATION_MAX_SEC: number;

  // 11. Anti-Stuck & Anti-Stall Failsafes
  WEDGE_SEPARATION_SPEED: number;
  STALL_SPEED_THRESHOLD: number;
  STALL_TRIGGER_SECONDS: number;
  ARENA_PULSE_SPEED: number;
  ARENA_PULSE_COOLDOWN_SEC: number;

  // 12. Persistent Micro-Debris & Visual Chaos Caps
  MICRO_DEBRIS_FLOOR_FRICTION: number;
  MICRO_DEBRIS_MAX_COUNT: number;
  MAX_ACTIVE_PARTICLES: number;
  MAX_ACTIVE_SHOCKWAVES: number;
  MAX_ACTIVE_IMPACT_FLASHES: number;
  MAX_ACTIVE_SUCTION_PARTICLES: number;
  MAX_ACTIVE_SHATTER_SHARDS: number;
  MAX_ACTIVE_GRAZE_ARCS: number;
  MAX_ACTIVE_IMPACT_CALLOUTS: number;
  MAX_SCREEN_SHAKE_PX: number;

  // 13. Velocity-Based Damage Math & Fairness Caps
  DAMAGE_BASE_MULT: number;
  DAMAGE_KINETIC_HEAT_SCALE: number;
  DAMAGE_PERFECT_LAUNCH_SCALE: number;
  DAMAGE_STAGGER_CRIT_MULT: number;
  DAMAGE_SINGLE_HIT_CAP: number;
  DAMAGE_SUDDEN_DEATH_HIT_CAP: number;
  DAMAGE_EXECUTE_HP_RATIO: number;
  DAMAGE_MIN_CLOSING_SPEED: number;

  // 14. Sudden Death Arena Contraction (Guaranteed Climax)
  SUDDEN_DEATH_START_SEC: number;
  SUDDEN_DEATH_SHRINK_RATE_PX_PER_SEC: number;
  SUDDEN_DEATH_MIN_ARENA_SIZE: number;
  SUDDEN_DEATH_PULSE_INTERVAL_SEC: number;

  // 15. Launch Input Forgiveness & Spring-Damped Camera
  SWEET_SPOT_FORGIVENESS_SEC: number;
  CAMERA_ZOOM_STIFFNESS: number;
  CAMERA_ZOOM_DAMPING: number;
  CAMERA_PAN_STIFFNESS: number;
  CAMERA_PAN_DAMPING: number;
  CAMERA_SHAKE_STIFFNESS: number;
  CAMERA_SHAKE_DAMPING: number;
  CAMERA_MAX_ZOOM: number;
  SUDDEN_DEATH_CAMERA_MAX_ZOOM: number;

  // 16. Direct vs. Glancing Hit Differentiation & Rounded-Corner Velocity Conservation
  GLANCING_NORMAL_RATIO_THRESHOLD: number;
  GLANCING_EXTRA_SPIN_KICK: number;
  CORNER_CARVE_SHALLOW_RATIO: number;

  // 17. Launch Shot Clock, Bank-Shot Geometry Bonus & Autonomous Impact Trigger Cooldowns
  LAUNCH_SHOT_CLOCK_SEC: number;
  BANK_SHOT_BONUS: number;
  IMPACT_ABILITY_MIN_COOLDOWN_SEC: number;
  IMPACT_ABILITY_MAX_COOLDOWN_SEC: number;

  // 18. Strict Anti-OP Power Budget, CC Diminishing Returns, Speed/Mass Trade-Off & Weapon Caps
  MAX_SUSTAINED_ABILITY_DPS: number;
  ABILITY_DPS_WINDOW_SEC: number;
  HIGH_BURST_DAMAGE_THRESHOLD: number;
  HIGH_BURST_MIN_COOLDOWN_SEC: number;
  HIGH_BURST_MAX_COOLDOWN_SEC: number;
  FAST_CYCLE_MIN_COOLDOWN_SEC: number;
  FAST_CYCLE_MAX_COOLDOWN_SEC: number;
  FAST_CYCLE_MIN_DAMAGE: number;
  FAST_CYCLE_MAX_DAMAGE: number;
  STUN_MAX_DURATION_SEC: number;
  STUN_DR_WINDOW_SEC: number;
  STUN_DR_SECOND_MULT: number;
  STUN_IMMUNITY_DURATION_SEC: number;
  SLOW_MIN_SPEED_FLOOR: number;
  SLOW_MAX_DURATION_SEC: number;
  SLOW_REAPPLY_COOLDOWN_SEC: number;
  SIPHON_MAX_DAMAGE_RATIO: number;
  SIPHON_MAX_HEAL_PER_PROC: number;
  PHASE_MAX_DURATION_SEC: number;
  PHASE_REMATERIALIZE_TELEGRAPH_SEC: number;
  LIGHT_MASS_THRESHOLD: number;
  HEAVY_MASS_THRESHOLD: number;
  LIGHT_VS_HEAVY_EXTRA_KNOCKBACK: number;
  TITAN_BASE_SPEED_CAP_MULT: number;
  MAX_ACTIVE_PROJECTILES_PER_BALL: number;
  MAX_ACTIVE_ZONES_PER_BALL: number;
  ENTITY_CAP_FADE_SEC: number;
  WEAPON_CLASH_MICRO_HITSTOP_MS: number;
}

/**
 * Balanced per-archetype physical feel modifiers so each ball genuinely handles
 * differently on the arena floor (mass, drag, Magnus curve, wall bounce, sweep feel,
 * spin transfer, stagger resistance, knockback impulse, and Kinetic Escalation rate).
 */
export interface ArchetypePhysicsProfile {
  id: string;
  label: string;
  shortTag: string;
  massMult: number;
  launchSpeedMult: number;
  speedCapMult: number;
  floorFrictionBonus: number;
  wallRestitutionBonus: number;
  magnusMult: number;
  aimSweepMult: number;
  spinTransferMult: number;
  staggerResistMult: number;
  directKnockbackMult: number;
  kineticHeatMult: number;
}

export const DEFAULT_ARCHETYPE_PROFILES: Readonly<Record<string, Readonly<ArchetypePhysicsProfile>>> = Object.freeze({
  ...LEGACY_ARCHETYPE_PROFILES,
  cyberstriker: Object.freeze({
    id: 'cyberstriker',
    label: 'Cyber-Striker',
    shortTag: 'Precision Blade · Fast Sweep · 1.52x Spin Transfer',
    massMult: 1.0,
    launchSpeedMult: 1.04,
    speedCapMult: 1.06,
    floorFrictionBonus: 0,
    wallRestitutionBonus: 0,
    magnusMult: 1.08,
    aimSweepMult: 1.24,
    spinTransferMult: 1.52,
    staggerResistMult: 1.0,
    directKnockbackMult: 1.0,
    kineticHeatMult: 1.05,
  }),
  moltenbrawler: Object.freeze({
    id: 'moltenbrawler',
    label: 'Molten Brawler',
    shortTag: '1.25x Mass · 0.42x Stagger · 1.24x Direct KB',
    massMult: 1.25,
    launchSpeedMult: 0.90,
    speedCapMult: 0.92,
    floorFrictionBonus: -0.0005,
    wallRestitutionBonus: -0.02,
    magnusMult: 0.85,
    aimSweepMult: 0.92,
    spinTransferMult: 0.90,
    staggerResistMult: 0.42,
    directKnockbackMult: 1.24,
    kineticHeatMult: 0.95,
  }),
  voidphantom: Object.freeze({
    id: 'voidphantom',
    label: 'Void Phantom',
    shortTag: 'Low Drag Glide · 1.45x Magnus Curve · 0.88x Light',
    massMult: 0.88,
    launchSpeedMult: 1.03,
    speedCapMult: 1.04,
    floorFrictionBonus: 0.0020,
    wallRestitutionBonus: 0.01,
    magnusMult: 1.45,
    aimSweepMult: 1.06,
    spinTransferMult: 1.15,
    staggerResistMult: 1.05,
    directKnockbackMult: 0.94,
    kineticHeatMult: 1.0,
  }),
  teslaspark: Object.freeze({
    id: 'teslaspark',
    label: 'Tesla Spark',
    shortTag: '1.12x Launch/Cap · +0.06 Wall Bounce · 1.40x Heat',
    massMult: 0.86,
    launchSpeedMult: 1.12,
    speedCapMult: 1.12,
    floorFrictionBonus: 0.0005,
    wallRestitutionBonus: 0.06,
    magnusMult: 1.05,
    aimSweepMult: 1.12,
    spinTransferMult: 1.10,
    staggerResistMult: 1.08,
    directKnockbackMult: 0.96,
    kineticHeatMult: 1.40,
  }),
  default: Object.freeze({
    id: 'default',
    label: 'Standard',
    shortTag: 'Balanced Physics',
    massMult: 1.0,
    launchSpeedMult: 1.0,
    speedCapMult: 1.0,
    floorFrictionBonus: 0,
    wallRestitutionBonus: 0,
    magnusMult: 1.0,
    aimSweepMult: 1.0,
    spinTransferMult: 1.0,
    staggerResistMult: 1.0,
    directKnockbackMult: 1.0,
    kineticHeatMult: 1.0,
  }),
});

export const DEFAULT_PHYSICS_CONFIG: Readonly<PhysicsConfig> = Object.freeze({
  // 1. Fixed-Timestep Simulation
  FIXED_HZ: 120,
  FIXED_DT: 1 / 120,
  FIXED_STEP_SCALE: 0.5, // Velocity units calibrated to 60Hz (FIXED_DT * 60 = 0.5)
  MAX_DELTA_TIME: 0.05, // 50ms clamp prevents tab-switch teleporting through walls
  MAX_FIXED_STEPS_PER_FRAME: 4, // Strict max 4 catch-up physics ticks per frame prevents stutter/tab-switch explosions

  // 2. Core Speed, Momentum & Floor Drag Curve (~17% slower deliberate tactical pacing)
  NORMAL_BASE_SPEED: 12.4,
  NORMAL_MIN_SPEED: 4.1,
  TRAIL_MIN_SPEED: 6.0,
  TRAIL_MAX_SPEED: 16.9,
  BASE_FLOOR_FRICTION: 0.9964,
  ICE_FLOOR_FRICTION: 0.9993,
  ROAD_FLOOR_FRICTION: 0.9942,
  AERO_DRAG_COEFFICIENT: 0.014,

  // 3. Elasticity, Rounded Arena Corners & Wall Restitution
  ARENA_CORNER_RADIUS: 58,
  BASE_WALL_RESTITUTION: 0.92,
  ICE_WALL_RESTITUTION: 0.96,
  PHASE3_WALL_RESTITUTION: 1.12,
  OVERDRIVE_WALL_RESTITUTION: 1.18,
  WALL_TANGENTIAL_FRICTION: 0.985,
  ICE_WALL_TANGENTIAL_FRICTION: 0.9995,
  COLLISION_RESTITUTION_DEFAULT: 0.96,

  // 4. Adaptive CCD Substepping
  MIN_SUBSTEPS: 3,
  MAX_SUBSTEPS: 10,
  MAX_DISPLACEMENT_PER_SUBSTEP: 7.5,

  // 5. Launch Phase, Sweet Spot & Kinetic Escalation
  PERFECT_LAUNCH_BONUS: 0.15,
  SWEET_SPOT_HALF_ANGLE_RAD: 0.105,
  KINETIC_HEAT_PER_CLASH: 0.08,
  KINETIC_MAX_SPEED_BOOST: 0.48,
  KINETIC_MIN_SPEED_BOOST: 0.35,
  KINETIC_BALL_RESTITUTION_BOOST: 0.14,
  KINETIC_WALL_RESTITUTION_BOOST: 0.09,

  // 6. Hit-Stop (Freeze Frame) & Stagger Thresholds
  HITSTOP_SPEED_THRESHOLD: 9.5,
  HITSTOP_MIN_SEC: 0.025,
  HITSTOP_MAX_SEC: 0.120,
  HITSTOP_COOLDOWN_SEC: 0.24,
  STAGGER_SPEED_THRESHOLD: 10.9,
  STAGGER_HEAVY_SPEED_THRESHOLD: 14.4,
  STAGGER_FRICTION: 0.955,
  STAGGER_DURATION_SEC: 1.5,

  // 7. Spin Dynamics (Magnus Effect Curveballs & Oblique Tangential Spin Transfer)
  MAGNUS_COEFFICIENT: 0.00088,
  SPIN_DRAG_PER_STEP: 0.992,
  MAX_LAUNCH_SPIN: 26.0,
  SHIFT_LAUNCH_SPIN: 24.0,
  SPIN_TRANSFER_RATIO: 0.34,
  SPIN_TANGENTIAL_KICK: 0.12,
  BALL_SURFACE_FRICTION: 0.22,

  // 8. Near-Miss "Graze" Sparks (strictly visual/audio — zero physics or damage changes)
  GRAZE_MARGIN_PX: 18,
  GRAZE_MIN_REL_SPEED: 10.9,
  GRAZE_COOLDOWN_SEC: 0.6,
  GRAZE_MOMENTUM_BOOST: 1.0,
  GRAZE_HEAT_BONUS: 0,

  // 9. Deadlock Clash
  DEADLOCK_MIN_BALL_SPEED: 7.2,
  DEADLOCK_MIN_CLOSING_SPEED: 14.4,
  DEADLOCK_HEADON_DOT_THRESHOLD: -0.985,
  DEADLOCK_NORMAL_ALIGN_THRESHOLD: 0.92,
  DEADLOCK_EXIT_SPEED_MULT: 1.5,
  DEADLOCK_COOLDOWN_SEC: 0.72,

  // 10. Online Smooth State Reconciliation
  ONLINE_SNAP_DESYNC_PX: 145,
  ONLINE_BLEND_RATE: 14.5,
  ONLINE_EXTRAPOLATION_MAX_SEC: 0.055,

  // 11. Anti-Stuck & Anti-Stall Failsafes
  WEDGE_SEPARATION_SPEED: 8.2,
  STALL_SPEED_THRESHOLD: 3.4,
  STALL_TRIGGER_SECONDS: 0.85,
  ARENA_PULSE_SPEED: 9.4,
  ARENA_PULSE_COOLDOWN_SEC: 2.2,

  // 12. Persistent Micro-Debris & Visual Chaos Caps
  MICRO_DEBRIS_FLOOR_FRICTION: 0.9,
  MICRO_DEBRIS_MAX_COUNT: 20,
  MAX_ACTIVE_PARTICLES: 650,
  MAX_ACTIVE_SHOCKWAVES: 28,
  MAX_ACTIVE_IMPACT_FLASHES: 18,
  MAX_ACTIVE_SUCTION_PARTICLES: 64,
  MAX_ACTIVE_SHATTER_SHARDS: 36,
  MAX_ACTIVE_GRAZE_ARCS: 12,
  MAX_ACTIVE_IMPACT_CALLOUTS: 24,
  MAX_SCREEN_SHAKE_PX: 13.5,

  // 13. Velocity-Based Damage Math & Fairness Caps
  DAMAGE_BASE_MULT: 1.62,
  DAMAGE_KINETIC_HEAT_SCALE: 0.45,
  DAMAGE_PERFECT_LAUNCH_SCALE: 0.15,
  DAMAGE_STAGGER_CRIT_MULT: 1.25,
  DAMAGE_SINGLE_HIT_CAP: 14.5,
  DAMAGE_SUDDEN_DEATH_HIT_CAP: 24.0,
  DAMAGE_EXECUTE_HP_RATIO: 0.28,
  DAMAGE_MIN_CLOSING_SPEED: 1.2,

  // 14. Sudden Death Arena Contraction (Guaranteed Climax — scaled to 744px arena)
  SUDDEN_DEATH_START_SEC: 20.0,
  SUDDEN_DEATH_SHRINK_RATE_PX_PER_SEC: 16.5,
  SUDDEN_DEATH_MIN_ARENA_SIZE: 324,
  SUDDEN_DEATH_PULSE_INTERVAL_SEC: 1.35,

  // 15. Launch Input Forgiveness & Spring-Damped Camera
  SWEET_SPOT_FORGIVENESS_SEC: 0.032,
  CAMERA_ZOOM_STIFFNESS: 42,
  CAMERA_ZOOM_DAMPING: 11.5,
  CAMERA_PAN_STIFFNESS: 36,
  CAMERA_PAN_DAMPING: 10.5,
  CAMERA_SHAKE_STIFFNESS: 260,
  CAMERA_SHAKE_DAMPING: 20,
  CAMERA_MAX_ZOOM: 1.18,
  SUDDEN_DEATH_CAMERA_MAX_ZOOM: 1.16,

  // 16. Direct vs. Glancing Hit Differentiation & Rounded-Corner Velocity Conservation
  GLANCING_NORMAL_RATIO_THRESHOLD: 0.56,
  GLANCING_EXTRA_SPIN_KICK: 1.45,
  CORNER_CARVE_SHALLOW_RATIO: 0.68,

  // 17. Launch Shot Clock, Bank-Shot Geometry Bonus & Autonomous Impact Trigger Cooldowns
  LAUNCH_SHOT_CLOCK_SEC: 5.0,
  BANK_SHOT_BONUS: 0.15,
  IMPACT_ABILITY_MIN_COOLDOWN_SEC: 2.6,
  IMPACT_ABILITY_MAX_COOLDOWN_SEC: 3.5,

  // 18. Strict Anti-OP Power Budget, CC Diminishing Returns, Speed/Mass Trade-Off & Weapon Caps
  MAX_SUSTAINED_ABILITY_DPS: 3.2,
  ABILITY_DPS_WINDOW_SEC: 10.0,
  HIGH_BURST_DAMAGE_THRESHOLD: 5.0,
  HIGH_BURST_MIN_COOLDOWN_SEC: 3.1,
  HIGH_BURST_MAX_COOLDOWN_SEC: 3.5,
  FAST_CYCLE_MIN_COOLDOWN_SEC: 2.6,
  FAST_CYCLE_MAX_COOLDOWN_SEC: 2.8,
  FAST_CYCLE_MIN_DAMAGE: 3.6,
  FAST_CYCLE_MAX_DAMAGE: 4.5,
  STUN_MAX_DURATION_SEC: 0.32,
  STUN_DR_WINDOW_SEC: 4.0,
  STUN_DR_SECOND_MULT: 0.5,
  STUN_IMMUNITY_DURATION_SEC: 1.5,
  SLOW_MIN_SPEED_FLOOR: 0.55,
  SLOW_MAX_DURATION_SEC: 1.4,
  SLOW_REAPPLY_COOLDOWN_SEC: 2.5,
  SIPHON_MAX_DAMAGE_RATIO: 0.45,
  SIPHON_MAX_HEAL_PER_PROC: 3.5,
  PHASE_MAX_DURATION_SEC: 1.4,
  PHASE_REMATERIALIZE_TELEGRAPH_SEC: 0.25,
  LIGHT_MASS_THRESHOLD: 0.90,
  HEAVY_MASS_THRESHOLD: 1.18,
  LIGHT_VS_HEAVY_EXTRA_KNOCKBACK: 1.10,
  TITAN_BASE_SPEED_CAP_MULT: 0.98,
  MAX_ACTIVE_PROJECTILES_PER_BALL: 3,
  MAX_ACTIVE_ZONES_PER_BALL: 2,
  ENTITY_CAP_FADE_SEC: 0.12,
  WEAPON_CLASH_MICRO_HITSTOP_MS: 18,
});

export const PHYSICS_CONFIG: PhysicsConfig = { ...DEFAULT_PHYSICS_CONFIG };

export const ARCHETYPE_PHYSICS_PROFILES: Record<string, ArchetypePhysicsProfile> = Object.keys(
  DEFAULT_ARCHETYPE_PROFILES
).reduce<Record<string, ArchetypePhysicsProfile>>((acc, key) => {
  acc[key] = { ...DEFAULT_ARCHETYPE_PROFILES[key] };
  return acc;
}, {});

export function getArchetypePhysicsProfile(type?: string | null): ArchetypePhysicsProfile {
  if (type && Object.prototype.hasOwnProperty.call(ARCHETYPE_PHYSICS_PROFILES, type)) {
    return ARCHETYPE_PHYSICS_PROFILES[type];
  }
  return ARCHETYPE_PHYSICS_PROFILES.default;
}

export function resetPhysicsConfig(): PhysicsConfig {
  Object.assign(PHYSICS_CONFIG, DEFAULT_PHYSICS_CONFIG);
  for (const key of Object.keys(DEFAULT_ARCHETYPE_PROFILES)) {
    ARCHETYPE_PHYSICS_PROFILES[key] = { ...DEFAULT_ARCHETYPE_PROFILES[key] };
  }
  return PHYSICS_CONFIG;
}

export function getPhysicsConfigSnapshot(): PhysicsConfig {
  return { ...PHYSICS_CONFIG };
}

// ============================================================================
// ONE-CLICK PHYSICS PRESETS (A/B FEEL TESTING IN BALL LAB & TUNER OVERLAY)
// ============================================================================

export type PhysicsPresetId = 'balanced' | 'heavy_brawler' | 'hyper_pinball' | 'custom';

export interface PhysicsPresetDefinition {
  id: Exclude<PhysicsPresetId, 'custom'>;
  label: string;
  shortLabel: string;
  emoji: string;
  tagline: string;
  overrides: Partial<PhysicsConfig>;
}

export const CUSTOM_PHYSICS_PRESET_STORAGE_KEY = 'bvb_custom_physics_preset_v1';

export const PHYSICS_PRESETS: Readonly<
  Record<Exclude<PhysicsPresetId, 'custom'>, Readonly<PhysicsPresetDefinition>>
> = Object.freeze({
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced Competitive',
    shortLabel: 'Balanced',
    emoji: '⚖️',
    tagline: 'Default competitive tuning · Crisp momentum & bank shots',
    overrides: Object.freeze({}),
  }),
  heavy_brawler: Object.freeze({
    id: 'heavy_brawler',
    label: 'Heavy Brawler',
    shortLabel: 'Heavy Brawler',
    emoji: '🔨',
    tagline: 'Heavier hits · Stronger hitstop & knockback · Higher floor friction',
    overrides: Object.freeze({
      NORMAL_BASE_SPEED: 13.9,
      NORMAL_MIN_SPEED: 4.5,
      BASE_FLOOR_FRICTION: 0.9946,
      AERO_DRAG_COEFFICIENT: 0.0175,
      BASE_WALL_RESTITUTION: 0.89,
      COLLISION_RESTITUTION_DEFAULT: 1.04,
      HITSTOP_SPEED_THRESHOLD: 9.9,
      HITSTOP_MIN_SEC: 0.072,
      HITSTOP_MAX_SEC: 0.125,
      STAGGER_SPEED_THRESHOLD: 11.6,
      STAGGER_HEAVY_SPEED_THRESHOLD: 15.5,
      STAGGER_DURATION_SEC: 1.75,
      DAMAGE_BASE_MULT: 1.72,
      DAMAGE_SINGLE_HIT_CAP: 14.5,
      DAMAGE_SUDDEN_DEATH_HIT_CAP: 24.0,
      MAX_SCREEN_SHAKE_PX: 15.5,
    }),
  }),
  hyper_pinball: Object.freeze({
    id: 'hyper_pinball',
    label: 'Hyper Pinball',
    shortLabel: 'Hyper Pinball',
    emoji: '⚡',
    tagline: 'High launch speed · Elastic walls · Strong Magnus curve & spin transfer · Low drag',
    overrides: Object.freeze({
      NORMAL_BASE_SPEED: 17.2,
      NORMAL_MIN_SPEED: 6.2,
      BASE_FLOOR_FRICTION: 0.9988,
      AERO_DRAG_COEFFICIENT: 0.0085,
      BASE_WALL_RESTITUTION: 1.03,
      COLLISION_RESTITUTION_DEFAULT: 1.03,
      MAGNUS_COEFFICIENT: 0.00138,
      SPIN_TRANSFER_RATIO: 0.52,
      SPIN_TANGENTIAL_KICK: 0.18,
      KINETIC_HEAT_PER_CLASH: 0.11,
      KINETIC_MAX_SPEED_BOOST: 0.58,
      BANK_SHOT_BONUS: 0.22,
    }),
  }),
});

export const PHYSICS_PRESET_LIST: ReadonlyArray<Readonly<PhysicsPresetDefinition>> = Object.freeze([
  PHYSICS_PRESETS.balanced,
  PHYSICS_PRESETS.heavy_brawler,
  PHYSICS_PRESETS.hyper_pinball,
]);

export function loadCustomPhysicsPreset(): Partial<PhysicsConfig> | null {
  try {
    const raw = safeStorageGetItem(CUSTOM_PHYSICS_PRESET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const sanitized: Partial<PhysicsConfig> = {};
    for (const key of Object.keys(DEFAULT_PHYSICS_CONFIG) as Array<keyof PhysicsConfig>) {
      const val = (parsed as Record<string, unknown>)[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        sanitized[key] = val;
      }
    }
    return Object.keys(sanitized).length > 0 ? sanitized : null;
  } catch {
    return null;
  }
}

export function hasCustomPhysicsPreset(): boolean {
  return loadCustomPhysicsPreset() !== null;
}

export function saveCustomPhysicsPreset(sourceConfig: PhysicsConfig = PHYSICS_CONFIG): PhysicsConfig {
  try {
    const snapshot: Partial<PhysicsConfig> = {};
    for (const key of Object.keys(DEFAULT_PHYSICS_CONFIG) as Array<keyof PhysicsConfig>) {
      const val = sourceConfig[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        snapshot[key] = val;
      }
    }
    safeStorageSetItem(CUSTOM_PHYSICS_PRESET_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore serialization errors
  }
  return getPhysicsConfigSnapshot();
}

export interface PhysicsConfigExportValidation {
  valid: boolean;
  errors: string[];
  rosterCount: number;
  expectedRosterCount: number;
  code: string;
}

/**
 * Validates the live PHYSICS_CONFIG & full 70-ball ARCHETYPE_PHYSICS_PROFILES roster
 * (zero NaN / non-finite / invalid negative values, every featured + legacy ball ID present)
 * and formats a clean, paste-ready TypeScript block for locking Ball Lab tuning into code.
 */
export function validateAndFormatPhysicsConfigExport(): PhysicsConfigExportValidation {
  const errors: string[] = [];
  const cfgSnap = getPhysicsConfigSnapshot();

  for (const key of Object.keys(DEFAULT_PHYSICS_CONFIG) as Array<keyof PhysicsConfig>) {
    const val = cfgSnap[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors.push(`PHYSICS_CONFIG.${key} is non-finite (${String(val)})`);
    } else if (val < 0) {
      errors.push(`PHYSICS_CONFIG.${key} is negative (${val})`);
    }
  }

  const positiveProfileFields: ReadonlyArray<keyof ArchetypePhysicsProfile> = [
    'massMult',
    'launchSpeedMult',
    'speedCapMult',
    'magnusMult',
    'aimSweepMult',
    'spinTransferMult',
    'staggerResistMult',
    'directKnockbackMult',
    'kineticHeatMult',
  ];

  let presentRosterCount = 0;
  const exportedProfiles: Record<string, ArchetypePhysicsProfile> = {};

  for (const id of ALL_ROSTER_IDS) {
    const profile = ARCHETYPE_PHYSICS_PROFILES[id];
    if (!profile) {
      errors.push(`Missing archetype profile for ball ID "${id}"`);
      continue;
    }
    presentRosterCount += 1;
    exportedProfiles[id] = { ...profile };
    for (const field of positiveProfileFields) {
      const v = profile[field];
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
        errors.push(`Profile "${id}".${field} invalid (${String(v)})`);
      }
    }
    if (
      typeof profile.wallRestitutionBonus !== 'number' ||
      !Number.isFinite(profile.wallRestitutionBonus) ||
      profile.wallRestitutionBonus < -0.5 ||
      profile.wallRestitutionBonus > 0.5
    ) {
      errors.push(`Profile "${id}".wallRestitutionBonus out of range (${String(profile.wallRestitutionBonus)})`);
    }
    if (
      typeof profile.floorFrictionBonus !== 'number' ||
      !Number.isFinite(profile.floorFrictionBonus) ||
      profile.floorFrictionBonus < -0.05 ||
      profile.floorFrictionBonus > 0.05
    ) {
      errors.push(`Profile "${id}".floorFrictionBonus out of range (${String(profile.floorFrictionBonus)})`);
    }
  }

  const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : Number(n.toFixed(6)).toString());
  const cfgLines = (Object.keys(DEFAULT_PHYSICS_CONFIG) as Array<keyof PhysicsConfig>).map(
    (k) => `  ${k}: ${fmtNum(cfgSnap[k])},`
  );
  const profileLines = ALL_ROSTER_IDS.filter((id) => Boolean(exportedProfiles[id])).map((id) => {
    const p = exportedProfiles[id];
    return `  ${JSON.stringify(id)}: { label: ${JSON.stringify(p.label)}, shortTag: ${JSON.stringify(p.shortTag)}, massMult: ${fmtNum(p.massMult)}, launchSpeedMult: ${fmtNum(p.launchSpeedMult)}, speedCapMult: ${fmtNum(p.speedCapMult)}, floorFrictionBonus: ${fmtNum(p.floorFrictionBonus)}, wallRestitutionBonus: ${fmtNum(p.wallRestitutionBonus)}, magnusMult: ${fmtNum(p.magnusMult)}, aimSweepMult: ${fmtNum(p.aimSweepMult)}, spinTransferMult: ${fmtNum(p.spinTransferMult)}, staggerResistMult: ${fmtNum(p.staggerResistMult)}, directKnockbackMult: ${fmtNum(p.directKnockbackMult)}, kineticHeatMult: ${fmtNum(p.kineticHeatMult)} },`;
  });

  const code = [
    `// Exported from Ball Lab — Validated ${presentRosterCount}/${ALL_ROSTER_IDS.length} roster balls (zero NaN/negative violations)`,
    `export const PHYSICS_CONFIG_EXPORT = {`,
    ...cfgLines,
    `} as const;`,
    ``,
    `export const ARCHETYPE_PHYSICS_PROFILES_EXPORT = {`,
    ...profileLines,
    `} as const;`,
  ].join('\n');

  return {
    valid: errors.length === 0,
    errors,
    rosterCount: presentRosterCount,
    expectedRosterCount: ALL_ROSTER_IDS.length,
    code,
  };
}

export function applyPhysicsPreset(presetId: PhysicsPresetId): PhysicsConfig {
  Object.assign(PHYSICS_CONFIG, DEFAULT_PHYSICS_CONFIG);
  for (const key of Object.keys(DEFAULT_ARCHETYPE_PROFILES)) {
    ARCHETYPE_PHYSICS_PROFILES[key] = { ...DEFAULT_ARCHETYPE_PROFILES[key] };
  }

  if (presetId === 'custom') {
    const customOverrides = loadCustomPhysicsPreset();
    if (customOverrides) {
      Object.assign(PHYSICS_CONFIG, customOverrides);
    }
    return getPhysicsConfigSnapshot();
  }

  const preset = PHYSICS_PRESETS[presetId] ?? PHYSICS_PRESETS.balanced;
  Object.assign(PHYSICS_CONFIG, preset.overrides);

  if (presetId === 'heavy_brawler') {
    ARCHETYPE_PHYSICS_PROFILES.moltenbrawler = {
      ...DEFAULT_ARCHETYPE_PROFILES.moltenbrawler,
      directKnockbackMult: 1.36,
      staggerResistMult: 0.35,
    };
  } else if (presetId === 'hyper_pinball') {
    ARCHETYPE_PHYSICS_PROFILES.cyberstriker = {
      ...DEFAULT_ARCHETYPE_PROFILES.cyberstriker,
      spinTransferMult: 1.68,
    };
    ARCHETYPE_PHYSICS_PROFILES.voidphantom = {
      ...DEFAULT_ARCHETYPE_PROFILES.voidphantom,
      magnusMult: 1.62,
    };
    ARCHETYPE_PHYSICS_PROFILES.teslaspark = {
      ...DEFAULT_ARCHETYPE_PROFILES.teslaspark,
      wallRestitutionBonus: 0.085,
    };
  }

  return getPhysicsConfigSnapshot();
}

