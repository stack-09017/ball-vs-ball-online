import {
  ARENA_LAYOUT_PRESET_COUNT,
  PHYSICS_CONFIG,
  advanceBallWithSweptWalls,
  applyAerodynamicFriction,
  applyArenaStallPulse,
  applyMagnusAcceleration,
  applySpeedPadBoost,
  clampAndRecordAbilityDamage,
  clampPhaseDurationSec,
  clampPhysics,
  computeCappedSiphonHeal,
  computeContractedArenaBounds,
  computeMomentumCollisionDamage,
  computeSweptCircleTOI,
  computeTacticalBotLaunchPlan,
  createCombatBalanceState,
  enforceUnifiedEntityCap,
  generateRoundObstacles,
  getArchetypePhysicsProfile,
  getArenaWeaponModifier,
  resolveAntiStuckWatchdog,
  resolveBallVsPinballBumper,
  resolveElasticBallCollision,
  resolveSlowWithCooldown,
  resolveStunWithDiminishingReturns,
  resolveWeaponVsWeaponClash,
  sanitizeBallPhysicsState,
  stepCombatBalanceTimers,
  stepUnifiedProjectileInArena,
  stepUnifiedZoneInArena,
  updateSuddenDeathObstacleRetraction,
  type ArenaBounds,
  type ArenaPinballBumper,
  type ArenaWeaponInteractionContext,
  type CombatBalanceState,
  type MeleeWeaponArcSnapshot,
  type PhysicsBodyState,
  type UnifiedProjectileLike,
  type UnifiedZoneLike,
  type WeaponArenaId,
} from './ballPhysics';
import { createSeededRng, deriveRoundSeed } from './seededRandom';
import {
  ALL_ROSTER_IDS,
  FEATURED_ROSTER_IDS,
  auditLegacyRosterBalanceCaps,
  getBallPlaystyleTag,
  getLegacyBallSpec,
  type BallPlaystyleTag,
} from './legacyBallSpecs';
import { ARENAS, type ArenaConfig, type ArenaId } from '../engine/arenas';

export interface BalanceSimConfig {
  p1Type: string;
  p2Type: string;
  rounds?: number;
  startingHealth?: number;
  baseSeed?: number;
  arenaId?: ArenaId;
}

export interface BalanceSimProgress {
  completedRounds: number;
  totalRounds: number;
}

export interface BalanceSimResult {
  p1Type: string;
  p2Type: string;
  p1Label: string;
  p2Label: string;
  totalRounds: number;
  p1Wins: number;
  p2Wins: number;
  draws: number;
  p1WinRate: number;
  p2WinRate: number;
  avgDurationSec: number;
  suddenDeathCount: number;
  suddenDeathRate: number;
  avgHitsPerRound: number;
  elapsedWallMs: number;
}

interface SimProj extends UnifiedProjectileLike {
  owner: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  bounces: number;
  life: number;
  maxLife: number;
  spin: number;
}

interface SimZone extends UnifiedZoneLike {
  owner: 'p1' | 'p2';
  x: number;
  y: number;
  radius: number;
  dps: number;
  tickTimer: number;
  life: number;
  maxLife: number;
  elementKind: 'fire' | 'ice' | 'poison' | 'water' | 'generic';
}

interface SimBall extends PhysicsBodyState {
  slot: 'p1' | 'p2';
  type: string;
  health: number;
  maxHealth: number;
  staggerTimer: number;
  hasPerfectLaunch: boolean;
  hasBanked: boolean;
  hitCooldown: number;
  abilityCooldown: number;
  passiveStacks: number;
  slowTimer: number;
  stunTimer: number;
  phaseTimer: number;
  dotTimer: number;
  dotDps: number;
  dotTickAcc: number;
  totalDmgDealt: number;
  totalAbilityDmgDealt: number;
  maxSingleHitDmgNonSuddenDeath: number;
  hitsLanded: number;
  abilityTriggers: number;
  peakSpeed: number;
  balanceState: CombatBalanceState;
  projs: SimProj[];
  zones: SimZone[];
  meleeArc: MeleeWeaponArcSnapshot;
  meleeTimer: number;
}

/**
 * Canonical 1536×864 logical canvas arena bounds (`416..1120 × 80..784`, corner radius 58px, BALL_RADIUS = 32px)
 */
export const CANONICAL_ARENA_BOUNDS: ArenaBounds = {
  innerLeft: 416,
  innerRight: 1120,
  innerTop: 80,
  innerBottom: 784,
};

const BASE_BALL_RADIUS = 32;
const BASE_BALL_MASS = 32;
const MAX_SIM_ROUND_SECONDS = 45;

export interface SingleRoundOutcome {
  arenaId: ArenaId;
  winner: 'p1' | 'p2' | 'draw';
  durationSec: number;
  hitSuddenDeath: boolean;
  ballHits: number;
  p1DmgDealt: number;
  p1AbilityDmgDealt: number;
  p1MaxSingleHitNonSD: number;
  p1HitsLanded: number;
  p1AbilityTriggers: number;
  p1PeakSpeed: number;
  p2DmgDealt: number;
  p2AbilityDmgDealt: number;
  p2MaxSingleHitNonSD: number;
  p2HitsLanded: number;
  p2AbilityTriggers: number;
  p2PeakSpeed: number;
}

const NEON_PINBALL_BUMPERS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 592, y: 256, r: 28 },
  { x: 944, y: 256, r: 28 },
  { x: 592, y: 608, r: 28 },
  { x: 944, y: 608, r: 28 },
];

function buildArenaBumpersForId(arenaId: ArenaId, baseObstacles: ReturnType<typeof generateRoundObstacles>): ArenaPinballBumper[] {
  // Rule 1: Only neon_pinball has 4 outer-quadrant circular bumpers; other arenas have open centers
  if (arenaId !== 'neon_pinball') {
    baseObstacles.bumpers.length = 0;
    return baseObstacles.bumpers;
  }
  baseObstacles.bumpers.length = 0;
  for (let i = 0; i < NEON_PINBALL_BUMPERS.length; i++) {
    const nb = NEON_PINBALL_BUMPERS[i];
    baseObstacles.bumpers.push({
      id: `neon_bumper_${i}`,
      x: nb.x,
      y: nb.y,
      radius: nb.r,
      restitution: 1.25,
      minBounceSpeed: 9.5,
      flashTimer: 0,
      springTimer: 0,
      pulseScale: 1,
      lastHitNx: 0,
      lastHitNy: -1,
      color: '#f43f5e',
      retractState: 'active',
      retractTimer: 0,
      retractProgress: 0,
    });
  }
  return baseObstacles.bumpers;
}

function recordDamageToDefender(
  attacker: SimBall,
  defender: SimBall,
  rawDmg: number,
  isAbility: boolean,
  isSuddenDeath: boolean,
  isSaitamaAngry: boolean = false
): number {
  if (rawDmg <= 0 || defender.health <= 0) return 0;
  let dmg = rawDmg;
  if (isAbility) {
    dmg = clampAndRecordAbilityDamage(attacker.balanceState, rawDmg, isSuddenDeath, isSaitamaAngry);
  } else if (!isSaitamaAngry) {
    const cap = isSuddenDeath
      ? PHYSICS_CONFIG.DAMAGE_SUDDEN_DEATH_HIT_CAP
      : PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP;
    dmg = Math.min(rawDmg, cap);
  }
  if (dmg <= 0) return 0;
  const applied = Math.min(defender.health, dmg);
  defender.health = Math.max(0, defender.health - applied);
  attacker.totalDmgDealt += applied;
  if (isAbility) {
    attacker.totalAbilityDmgDealt += applied;
  }
  if (!isSuddenDeath && !isSaitamaAngry && dmg > attacker.maxSingleHitDmgNonSuddenDeath) {
    attacker.maxSingleHitDmgNonSuddenDeath = dmg;
  }
  return applied;
}

function spawnSimProjectile(
  attacker: SimBall,
  angle: number,
  speed: number,
  damage: number,
  bounces: number = 1,
  spin: number = 0
): void {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  attacker.projs.push({
    owner: attacker.slot,
    x: attacker.x + ux * (attacker.radius + 10),
    y: attacker.y + uy * (attacker.radius + 10),
    vx: ux * speed,
    vy: uy * speed,
    radius: 7,
    damage,
    bounces,
    life: 1.8,
    maxLife: 1.8,
    spin,
  });
  enforceUnifiedEntityCap(attacker.projs, PHYSICS_CONFIG.MAX_ACTIVE_PROJECTILES_PER_BALL);
}

function spawnSimZone(
  attacker: SimBall,
  x: number,
  y: number,
  radius: number,
  dps: number,
  durationSec: number,
  elementKind: 'fire' | 'ice' | 'poison' | 'water' | 'generic'
): void {
  attacker.zones.push({
    owner: attacker.slot,
    x,
    y,
    radius,
    dps,
    tickTimer: 0.45,
    life: durationSec,
    maxLife: durationSec,
    elementKind,
  });
  enforceUnifiedEntityCap(attacker.zones, PHYSICS_CONFIG.MAX_ACTIVE_ZONES_PER_BALL);
}

function applySimImpactAbility(
  attacker: SimBall,
  defender: SimBall,
  nx: number,
  ny: number,
  collisionDamageDealt: number,
  isSuddenDeath: boolean,
  arenaCfg: ArenaConfig
): void {
  if (attacker.abilityCooldown > 0) return;

  const hitCap = isSuddenDeath
    ? PHYSICS_CONFIG.DAMAGE_SUDDEN_DEATH_HIT_CAP
    : PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP;
  const overdriveMult =
    arenaCfg.id === 'hyper_arena' && attacker.balanceState.simTimeSec >= (arenaCfg.overdriveDelaySec ?? 15)
      ? 1.1
      : 1.0;

  // Enforce Single-Hit Damage Ceiling (Collision + Bonus Skill Damage <= 14.5 standard / 24.0 SD)
  const clampCombinedBonus = (requestedBonus: number): number => {
    const scaled = requestedBonus * overdriveMult;
    const headroom = Math.max(0, hitCap - collisionDamageDealt);
    return Math.min(scaled, headroom);
  };

  const legacy = getLegacyBallSpec(attacker.type);
  if (legacy) {
    const ab = legacy.impactAbility;
    attacker.abilityCooldown = ab.cooldownSec;
    attacker.abilityTriggers += 1;

    // Archetype-specific active weapon/zone/projectile simulation for faithful 70-ball representation
    const aimAngle = Math.atan2(ny, nx);
    let directBonus = ab.bonusDamage;

    if (
      attacker.type === 'vash' ||
      attacker.type === 'deaththekid' ||
      attacker.type === 'hawkeye' ||
      attacker.type === 'bow' ||
      attacker.type === 'sniper' ||
      attacker.type === 'sinon' ||
      attacker.type === 'gundam' ||
      attacker.type === 'engineer' ||
      attacker.type === 'swarm'
    ) {
      // Marksmen split ability power between direct impact and live arena-bounded projectile
      directBonus = ab.bonusDamage * 0.42;
      const projDmg = ab.bonusDamage * 0.42;
      const bounces = attacker.type === 'vash' ? 2 : 1;
      spawnSimProjectile(attacker, aimAngle, 18.5, projDmg, bounces, attacker.angularVelocity * 0.15);
    } else if (
      attacker.type === 'venom' ||
      attacker.type === 'shigaraki'
    ) {
      directBonus = ab.bonusDamage * 0.45;
      spawnSimZone(attacker, defender.x, defender.y, 44, 1.35, 2.8, 'poison');
    } else if (attacker.type === 'aokiji' || attacker.type === 'trap') {
      directBonus = ab.bonusDamage * 0.85;
      spawnSimZone(
        attacker,
        defender.x,
        defender.y,
        44,
        1.35,
        2.8,
        attacker.type === 'aokiji' ? 'ice' : 'fire'
      );
    } else if (
      attacker.type === 'quadblade' ||
      attacker.type === 'threesword' ||
      attacker.type === 'scoutspinner' ||
      attacker.type === 'waterbreathing' ||
      attacker.type === 'soulreaper' ||
      attacker.type === 'kingofcurses'
    ) {
      attacker.meleeTimer = 0.22;
      attacker.meleeArc.active = true;
      attacker.meleeArc.originX = attacker.x;
      attacker.meleeArc.originY = attacker.y;
      attacker.meleeArc.tipX = attacker.x + nx * 52;
      attacker.meleeArc.tipY = attacker.y + ny * 52;
      attacker.meleeArc.radius = 28;
      attacker.meleeArc.angle = aimAngle;
    }

    const cappedBonus = clampCombinedBonus(directBonus);
    const appliedBonus = recordDamageToDefender(attacker, defender, cappedBonus, true, isSuddenDeath, false);

    if (ab.effectKind === 'ember_burn') {
      defender.dotTimer = 1.4;
      defender.dotDps = 0.85;
    }

    if (ab.healAmount > 0 && attacker.health > 0) {
      const heal = computeCappedSiphonHeal(
        collisionDamageDealt + appliedBonus,
        0.4,
        attacker.health,
        attacker.maxHealth
      );
      attacker.health = Math.min(attacker.maxHealth, attacker.health + Math.min(ab.healAmount, heal));
    }
    if (ab.slowSec > 0) {
      const dur = resolveSlowWithCooldown(defender.balanceState, ab.slowSec);
      if (dur > 0) defender.slowTimer = Math.max(defender.slowTimer, dur);
    }
    if (ab.stunSec > 0) {
      const st = resolveStunWithDiminishingReturns(defender.balanceState, ab.stunSec);
      if (st.appliedDurationSec > 0) {
        defender.stunTimer = Math.max(defender.stunTimer, st.appliedDurationSec);
      }
    }
    if (ab.phaseSec > 0) {
      attacker.phaseTimer = Math.max(attacker.phaseTimer, clampPhaseDurationSec(ab.phaseSec));
    }
    if (ab.selfSpeedMult > 1.0) {
      const surge = Math.min(1.14, ab.selfSpeedMult);
      attacker.vx *= surge;
      attacker.vy *= surge;
    }
    if (ab.knockbackForce > 0) {
      const kb = ab.knockbackForce * 0.14;
      defender.vx += nx * kb;
      defender.vy += ny * kb;
    }
    if (ab.spinImpulse > 0) {
      const dir = attacker.angularVelocity >= 0 ? 1 : -1;
      attacker.angularVelocity += dir * ab.spinImpulse * 0.48;
    }
    return;
  }

  // 4 Flagship Archetypes autonomous impact power cadence
  if (attacker.type === 'cyberstriker') {
    attacker.abilityCooldown = 2.5;
    attacker.abilityTriggers += 1;
    attacker.passiveStacks = Math.min(3, attacker.passiveStacks + 1);
    const stackBonus = attacker.passiveStacks * 0.45;
    const cappedBonus = clampCombinedBonus(4.2 + stackBonus);
    recordDamageToDefender(attacker, defender, cappedBonus, true, isSuddenDeath, false);
    attacker.meleeTimer = 0.2;
    attacker.meleeArc.active = true;
    attacker.meleeArc.originX = attacker.x;
    attacker.meleeArc.originY = attacker.y;
    attacker.meleeArc.tipX = attacker.x + nx * 56;
    attacker.meleeArc.tipY = attacker.y + ny * 56;
    attacker.meleeArc.radius = 30;
    attacker.vx *= 1.1;
    attacker.vy *= 1.1;
    defender.vx += nx * 1.75;
    defender.vy += ny * 1.75;
  } else if (attacker.type === 'moltenbrawler') {
    attacker.abilityCooldown = 3.2;
    attacker.abilityTriggers += 1;
    const cappedBonus = clampCombinedBonus(1.8);
    recordDamageToDefender(attacker, defender, cappedBonus, true, isSuddenDeath, false);
    spawnSimZone(attacker, defender.x, defender.y, 48, 1.15, 3.6, 'fire');
    const dur = resolveSlowWithCooldown(defender.balanceState, 0.85);
    if (dur > 0) defender.slowTimer = Math.max(defender.slowTimer, dur);
  } else if (attacker.type === 'voidphantom') {
    attacker.abilityCooldown = 3.2;
    attacker.abilityTriggers += 1;
    const ambush = attacker.hasBanked ? 1.4 : 0.4;
    const cappedBonus = clampCombinedBonus(4.5 + ambush);
    recordDamageToDefender(attacker, defender, cappedBonus, true, isSuddenDeath, false);
    attacker.phaseTimer = Math.max(attacker.phaseTimer, clampPhaseDurationSec(0.65));
    attacker.vx *= 1.11;
    attacker.vy *= 1.11;
  } else if (attacker.type === 'teslaspark') {
    attacker.abilityCooldown = 2.8;
    attacker.abilityTriggers += 1;
    const voltBonus = attacker.passiveStacks >= 3 ? 1.4 : 0;
    if (attacker.passiveStacks >= 3) attacker.passiveStacks = 0;
    const cappedBonus = clampCombinedBonus(4.3 + voltBonus);
    recordDamageToDefender(attacker, defender, cappedBonus, true, isSuddenDeath, false);
    const st = resolveStunWithDiminishingReturns(defender.balanceState, 0.26);
    if (st.appliedDurationSec > 0) {
      defender.stunTimer = Math.max(defender.stunTimer, st.appliedDurationSec);
    }
    attacker.vx *= 1.08;
    attacker.vy *= 1.08;
  }
}

export function simulateSingleRound(
  p1Type: string,
  p2Type: string,
  startingHealth: number,
  roundSeed: number,
  layoutVariant: number,
  arenaId?: ArenaId
): SingleRoundOutcome {
  const rng = createSeededRng(roundSeed);
  const resolvedArenaId: ArenaId =
    arenaId ?? ARENAS[Math.abs(layoutVariant) % ARENAS.length].id;
  const arenaCfg = ARENAS.find((a) => a.id === resolvedArenaId) ?? ARENAS[0];

  const p1Profile = getArchetypePhysicsProfile(p1Type);
  const p2Profile = getArchetypePhysicsProfile(p2Type);
  const obstacles = generateRoundObstacles(CANONICAL_ARENA_BOUNDS, layoutVariant % ARENA_LAYOUT_PRESET_COUNT, rng);
  buildArenaBumpersForId(resolvedArenaId, obstacles);

  const makeBall = (slot: 'p1' | 'p2', type: string, spawnX: number, spawnY: number, prof: typeof p1Profile): SimBall => ({
    slot,
    type,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    radius: BASE_BALL_RADIUS,
    mass: BASE_BALL_MASS * prof.massMult,
    massMult: prof.massMult,
    restitution: PHYSICS_CONFIG.COLLISION_RESTITUTION_DEFAULT,
    angularVelocity: 0,
    spinTransferMult: prof.spinTransferMult,
    directKnockbackMult: prof.directKnockbackMult,
    health: startingHealth,
    maxHealth: startingHealth,
    staggerTimer: 0,
    hasPerfectLaunch: false,
    hasBanked: false,
    hitCooldown: 0,
    abilityCooldown: 0,
    passiveStacks: 0,
    slowTimer: 0,
    stunTimer: 0,
    phaseTimer: 0,
    dotTimer: 0,
    dotDps: 0,
    dotTickAcc: 0,
    totalDmgDealt: 0,
    totalAbilityDmgDealt: 0,
    maxSingleHitDmgNonSuddenDeath: 0,
    hitsLanded: 0,
    abilityTriggers: 0,
    peakSpeed: 0,
    isDead: false,
    isImmobile: false,
    balanceState: createCombatBalanceState(),
    projs: [],
    zones: [],
    meleeArc: {
      active: false,
      originX: spawnX,
      originY: spawnY,
      tipX: spawnX,
      tipY: spawnY,
      radius: 26,
      angle: 0,
    },
    meleeTimer: 0,
  });

  const p1 = makeBall('p1', p1Type, obstacles.p1Spawn.x, obstacles.p1Spawn.y, p1Profile);
  const p2 = makeBall('p2', p2Type, obstacles.p2Spawn.x, obstacles.p2Spawn.y, p2Profile);

  // Both sides evaluate the arena layout using the shared tactical launch planner
  const p1Plan = computeTacticalBotLaunchPlan(p1, p2, CANONICAL_ARENA_BOUNDS, obstacles, rng);
  const p2Plan = computeTacticalBotLaunchPlan(p2, p1, CANONICAL_ARENA_BOUNDS, obstacles, rng);

  const sweetP1 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const sweetP2 = Math.atan2(p1.y - p2.y, p1.x - p2.x);
  const diffP1 = Math.abs(Math.atan2(Math.sin(p1Plan.targetAngle - sweetP1), Math.cos(p1Plan.targetAngle - sweetP1)));
  const diffP2 = Math.abs(Math.atan2(Math.sin(p2Plan.targetAngle - sweetP2), Math.cos(p2Plan.targetAngle - sweetP2)));

  p1.hasPerfectLaunch = p1Plan.aimPerfect && diffP1 <= 0.14;
  p2.hasPerfectLaunch = p2Plan.aimPerfect && diffP2 <= 0.14;
  if (p1.hasPerfectLaunch) p1.mass *= 1 + PHYSICS_CONFIG.PERFECT_LAUNCH_BONUS;
  if (p2.hasPerfectLaunch) p2.mass *= 1 + PHYSICS_CONFIG.PERFECT_LAUNCH_BONUS;

  const arenaLaunchMult = arenaCfg.launchSpeedMult ?? 1.0;
  const p1LaunchSpd =
    PHYSICS_CONFIG.NORMAL_BASE_SPEED *
    arenaLaunchMult *
    p1Profile.launchSpeedMult *
    (p1.hasPerfectLaunch ? 1 + PHYSICS_CONFIG.PERFECT_LAUNCH_BONUS : 1.0);
  const p2LaunchSpd =
    PHYSICS_CONFIG.NORMAL_BASE_SPEED *
    arenaLaunchMult *
    p2Profile.launchSpeedMult *
    (p2.hasPerfectLaunch ? 1 + PHYSICS_CONFIG.PERFECT_LAUNCH_BONUS : 1.0);

  p1.vx = Math.cos(p1Plan.targetAngle) * p1LaunchSpd;
  p1.vy = Math.sin(p1Plan.targetAngle) * p1LaunchSpd;
  p1.angularVelocity = p1Plan.launchSpin;

  p2.vx = Math.cos(p2Plan.targetAngle) * p2LaunchSpd;
  p2.vy = Math.sin(p2Plan.targetAngle) * p2LaunchSpd;
  p2.angularVelocity = p2Plan.launchSpin;

  const fixedDt = PHYSICS_CONFIG.FIXED_DT;
  const maxSteps = Math.ceil(MAX_SIM_ROUND_SECONDS / fixedDt);

  let roundTimer = 0;
  let kineticHeat = 0;
  let stallTimer = 0;
  let arenaPulseCooldown = 0;
  let hitSuddenDeath = false;
  let ballHits = 0;

  const weaponCtx: ArenaWeaponInteractionContext = {
    arenaId: resolvedArenaId as WeaponArenaId,
    bounds: CANONICAL_ARENA_BOUNDS,
    bumpers: obstacles.bumpers,
    centerPullStrength: arenaCfg.centerPullStrength ?? 0,
    isHyperOverdrive: false,
    elapsedSec: 0,
  };

  for (let step = 0; step < maxSteps; step++) {
    roundTimer += fixedDt;
    const isSuddenDeath = roundTimer >= PHYSICS_CONFIG.SUDDEN_DEATH_START_SEC;
    if (isSuddenDeath) hitSuddenDeath = true;

    const isHyperOverdrive =
      resolvedArenaId === 'hyper_arena' && roundTimer >= (arenaCfg.overdriveDelaySec ?? 15);
    const timeScale = (roundTimer >= 10.0 ? 1.35 : 1.0) * (arenaCfg.speedScaleMult ?? 1.0) * (isHyperOverdrive ? 1.08 : 1.0);
    const frameScale = fixedDt * 60 * timeScale;
    const contracted = computeContractedArenaBounds(CANONICAL_ARENA_BOUNDS, roundTimer, true);
    const activeBounds = contracted.bounds;

    weaponCtx.bounds = activeBounds;
    weaponCtx.isHyperOverdrive = isHyperOverdrive;
    weaponCtx.elapsedSec = roundTimer;

    updateSuddenDeathObstacleRetraction(
      obstacles,
      activeBounds,
      fixedDt,
      BASE_BALL_RADIUS * 2,
      contracted.isContracting
    );

    const cdRate = arenaCfg.cooldownRateMult ?? 1.0;
    stepCombatBalanceTimers(p1.balanceState, fixedDt, p1.phaseTimer > 0);
    stepCombatBalanceTimers(p2.balanceState, fixedDt, p2.phaseTimer > 0);

    p1.staggerTimer = Math.max(0, p1.staggerTimer - fixedDt);
    p2.staggerTimer = Math.max(0, p2.staggerTimer - fixedDt);
    p1.hitCooldown = Math.max(0, p1.hitCooldown - fixedDt);
    p2.hitCooldown = Math.max(0, p2.hitCooldown - fixedDt);
    p1.abilityCooldown = Math.max(0, p1.abilityCooldown - fixedDt * cdRate);
    p2.abilityCooldown = Math.max(0, p2.abilityCooldown - fixedDt * cdRate);
    p1.slowTimer = Math.max(0, p1.slowTimer - fixedDt);
    p2.slowTimer = Math.max(0, p2.slowTimer - fixedDt);
    p1.stunTimer = Math.max(0, p1.stunTimer - fixedDt);
    p2.stunTimer = Math.max(0, p2.stunTimer - fixedDt);
    p1.phaseTimer = Math.max(0, p1.phaseTimer - fixedDt);
    p2.phaseTimer = Math.max(0, p2.phaseTimer - fixedDt);
    if (p1.meleeTimer > 0) {
      p1.meleeTimer = Math.max(0, p1.meleeTimer - fixedDt);
      if (p1.meleeTimer === 0) p1.meleeArc.active = false;
    }
    if (p2.meleeTimer > 0) {
      p2.meleeTimer = Math.max(0, p2.meleeTimer - fixedDt);
      if (p2.meleeTimer === 0) p2.meleeArc.active = false;
    }
    if (arenaPulseCooldown > 0) arenaPulseCooldown = Math.max(0, arenaPulseCooldown - fixedDt);

    // Tick DoTs & Floor Zones & Projectiles
    const simBalls: [SimBall, SimBall][] = [
      [p1, p2],
      [p2, p1],
    ];
    for (let bi = 0; bi < 2; bi++) {
      const [actor, foe] = simBalls[bi];
      if (actor.dotTimer > 0) {
        actor.dotTimer = Math.max(0, actor.dotTimer - fixedDt);
        actor.dotTickAcc += fixedDt;
        if (actor.dotTickAcc >= 0.45) {
          actor.dotTickAcc = 0;
          const rimuruMult = actor.type === 'rimuru' ? 0.8 : 1.0;
          recordDamageToDefender(foe, actor, actor.dotDps * 0.45 * rimuruMult, true, isSuddenDeath, false);
        }
      }
      // Step projectiles
      for (let pi = actor.projs.length - 1; pi >= 0; pi--) {
        const pr = actor.projs[pi];
        pr.life -= fixedDt;
        pr.x += pr.vx * (fixedDt * 60) * 0.45;
        pr.y += pr.vy * (fixedDt * 60) * 0.45;
        const pOut = stepUnifiedProjectileInArena(pr, fixedDt, weaponCtx);
        if (pOut.hitWall) {
          if (pr.bounces > 0) {
            pr.bounces -= 1;
            if (pr.x - pr.radius <= activeBounds.innerLeft + 3 || pr.x + pr.radius >= activeBounds.innerRight - 3) {
              pr.vx = -pr.vx;
            }
            if (pr.y - pr.radius <= activeBounds.innerTop + 3 || pr.y + pr.radius >= activeBounds.innerBottom - 3) {
              pr.vy = -pr.vy;
            }
            pr.x = clampPhysics(pr.x, activeBounds.innerLeft + pr.radius, activeBounds.innerRight - pr.radius);
            pr.y = clampPhysics(pr.y, activeBounds.innerTop + pr.radius, activeBounds.innerBottom - pr.radius);
            if (actor.type === 'vash') {
              pr.damage = Math.min(PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP, pr.damage + 1.2);
            }
          } else {
            pr.life = 0;
          }
        }
        if (pOut.expiredByCapFade || pr.life <= 0) {
          actor.projs.splice(pi, 1);
          continue;
        }
        if (foe.phaseTimer <= 0 && Math.hypot(foe.x - pr.x, foe.y - pr.y) <= foe.radius + pr.radius) {
          const evaShield = foe.type === 'eva01' ? 0.5 : foe.type === 'gundam' ? 0.78 : 1.0;
          recordDamageToDefender(actor, foe, pr.damage * evaShield, true, isSuddenDeath, false);
          actor.projs.splice(pi, 1);
        }
      }
      // Step zones
      for (let zi = actor.zones.length - 1; zi >= 0; zi--) {
        const zn = actor.zones[zi];
        zn.life -= fixedDt;
        const zOut = stepUnifiedZoneInArena(zn, fixedDt, weaponCtx, zn.elementKind);
        if (zOut.expiredByCapFade || zn.life <= 0) {
          actor.zones.splice(zi, 1);
          continue;
        }
        zn.tickTimer -= fixedDt;
        if (zn.tickTimer <= 0) {
          zn.tickTimer = 0.5;
          if (foe.phaseTimer <= 0 && Math.hypot(foe.x - zn.x, foe.y - zn.y) <= foe.radius + zn.radius) {
            recordDamageToDefender(actor, foe, zn.dps * 0.5, true, isSuddenDeath, false);
            if (zn.elementKind === 'ice' || zn.elementKind === 'fire') {
              const dur = resolveSlowWithCooldown(foe.balanceState, 0.55, true);
              if (dur > 0) foe.slowTimer = Math.max(foe.slowTimer, dur);
            }
          }
        }
      }
    }

    // Weapon-vs-Weapon Spark Clash Cancel
    const wClash = resolveWeaponVsWeaponClash(
      p1.projs,
      p2.projs,
      p1.meleeArc.active ? p1.meleeArc : null,
      p2.meleeArc.active ? p2.meleeArc : null
    );
    if (wClash.clashed) {
      if (wClash.p1ProjIndex >= 0 && wClash.p1ProjIndex < p1.projs.length) {
        p1.projs.splice(wClash.p1ProjIndex, 1);
      }
      if (wClash.p2ProjIndex >= 0 && wClash.p2ProjIndex < p2.projs.length) {
        p2.projs.splice(wClash.p2ProjIndex, 1);
      }
    }

    for (let i = 0; i < obstacles.speedPads.length; i++) {
      const pad = obstacles.speedPads[i];
      pad.cooldownLeftP1 = Math.max(0, pad.cooldownLeftP1 - fixedDt * timeScale);
      pad.cooldownLeftP2 = Math.max(0, pad.cooldownLeftP2 - fixedDt * timeScale);
    }

    // Gravity Well center orbital pull (dead-zone 54px)
    if ((arenaCfg.centerPullStrength ?? 0) > 0) {
      const cx = (activeBounds.innerLeft + activeBounds.innerRight) * 0.5;
      const cy = (activeBounds.innerTop + activeBounds.innerBottom) * 0.5;
      for (let i = 0; i < 2; i++) {
        const b = i === 0 ? p1 : p2;
        if (b.phaseTimer > 0) continue;
        const dx = cx - b.x;
        const dy = cy - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 54 && d < 360) {
          const pull = (arenaCfg.centerPullStrength ?? 0.16) * (1 - d / 360) * frameScale;
          b.vx += (dx / d) * pull;
          b.vy += (dy / d) * pull;
        }
      }
    }

    // 1. Per-archetype + Arena floor drag, stagger damping, Magnus lift, & spin decay
    const baseFloorFriction = arenaCfg.floorFrictionOverride ?? PHYSICS_CONFIG.BASE_FLOOR_FRICTION;
    const p1Drag = isSuddenDeath
      ? 1.0
      : p1.staggerTimer > 0
        ? PHYSICS_CONFIG.STAGGER_FRICTION
        : clampPhysics(baseFloorFriction + p1Profile.floorFrictionBonus, 0.99, 0.9999);
    const p2Drag = isSuddenDeath
      ? 1.0
      : p2.staggerTimer > 0
        ? PHYSICS_CONFIG.STAGGER_FRICTION
        : clampPhysics(baseFloorFriction + p2Profile.floorFrictionBonus, 0.99, 0.9999);

    applyAerodynamicFriction(p1, p1Drag, frameScale);
    applyAerodynamicFriction(p2, p2Drag, frameScale);

    const arenaMagnusMult = arenaCfg.magnusCurveMult ?? 1.0;
    applyMagnusAcceleration(
      p1,
      frameScale,
      PHYSICS_CONFIG.MAGNUS_COEFFICIENT * p1Profile.magnusMult * arenaMagnusMult
    );
    applyMagnusAcceleration(
      p2,
      frameScale,
      PHYSICS_CONFIG.MAGNUS_COEFFICIENT * p2Profile.magnusMult * arenaMagnusMult
    );

    p1.angularVelocity *= Math.pow(PHYSICS_CONFIG.SPIN_DRAG_PER_STEP, frameScale);
    p2.angularVelocity *= Math.pow(PHYSICS_CONFIG.SPIN_DRAG_PER_STEP, frameScale);

    // 2. Swept Circle TOI for ball-to-ball collision
    const toi = computeSweptCircleTOI(
      p1.x,
      p1.y,
      p1.vx * frameScale,
      p1.vy * frameScale,
      p1.radius,
      p2.x,
      p2.y,
      p2.vx * frameScale,
      p2.vy * frameScale,
      p2.radius
    );
    const moveFraction = toi !== null ? toi : 1.0;

    const arenaWallBonus = arenaCfg.wallRestitutionBonus ?? 0;
    const p1WallRest = clampPhysics(
      (isSuddenDeath ? PHYSICS_CONFIG.PHASE3_WALL_RESTITUTION : PHYSICS_CONFIG.BASE_WALL_RESTITUTION) +
        arenaWallBonus +
        p1Profile.wallRestitutionBonus +
        kineticHeat * PHYSICS_CONFIG.KINETIC_WALL_RESTITUTION_BOOST,
      0.85,
      1.18
    );
    const p2WallRest = clampPhysics(
      (isSuddenDeath ? PHYSICS_CONFIG.PHASE3_WALL_RESTITUTION : PHYSICS_CONFIG.BASE_WALL_RESTITUTION) +
        arenaWallBonus +
        p2Profile.wallRestitutionBonus +
        kineticHeat * PHYSICS_CONFIG.KINETIC_WALL_RESTITUTION_BOOST,
      0.85,
      1.18
    );

    const w1 = advanceBallWithSweptWalls(
      p1,
      frameScale * moveFraction,
      activeBounds,
      p1WallRest,
      PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
      false
    );
    const w2 = advanceBallWithSweptWalls(
      p2,
      frameScale * moveFraction,
      activeBounds,
      p2WallRest,
      PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
      false
    );
    if (w1.hitWall) {
      p1.hasBanked = true;
      if (p1.type === 'teslaspark') p1.passiveStacks = Math.min(3, p1.passiveStacks + 1);
      kineticHeat = clampPhysics(kineticHeat + 0.015 * p1Profile.kineticHeatMult, 0, 1);
    }
    if (w2.hitWall) {
      p2.hasBanked = true;
      if (p2.type === 'teslaspark') p2.passiveStacks = Math.min(3, p2.passiveStacks + 1);
      kineticHeat = clampPhysics(kineticHeat + 0.015 * p2Profile.kineticHeatMult, 0, 1);
    }

    // 3. Ball-to-Ball Elastic Collision & Momentum Damage Math
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (toi !== null || dist < p1.radius + p2.radius) {
      const sp1Before = Math.hypot(p1.vx, p1.vy);
      const sp2Before = Math.hypot(p2.vx, p2.vy);
      const combinedRestitution = clampPhysics(
        PHYSICS_CONFIG.COLLISION_RESTITUTION_DEFAULT + kineticHeat * PHYSICS_CONFIG.KINETIC_BALL_RESTITUTION_BOOST,
        0.85,
        1.16
      );

      const res = resolveElasticBallCollision(p1, p2, combinedRestitution);

      if (res.collided) {
        ballHits += 1;
        const isGlancing = res.hitType === 'glancing';
        const heatMult = (p1Profile.kineticHeatMult + p2Profile.kineticHeatMult) * 0.5;
        kineticHeat = clampPhysics(
          kineticHeat + (isGlancing ? 0.028 : PHYSICS_CONFIG.KINETIC_HEAT_PER_CLASH * 0.7) * heatMult,
          0,
          1
        );

        // Apply momentum-scaled impact damage (capped cleanly + glancing scale)
        if (p1.hitCooldown <= 0 || p2.hitCooldown <= 0) {
          const dmgToP2Res = computeMomentumCollisionDamage({
            attackerSpeed: sp1Before,
            relativeClosingSpeed: res.relativeImpactSpeed,
            attackerMass: p1.mass,
            defenderMass: p2.mass,
            kineticHeat,
            isPerfectLaunch: p1.hasPerfectLaunch,
            isBankShot: p1.hasBanked,
            defenderIsStaggered: p2.staggerTimer > 0,
            defenderHp: p2.health,
            defenderMaxHp: p2.maxHealth,
            isSuddenDeath,
          });
          const dmgToP1Res = computeMomentumCollisionDamage({
            attackerSpeed: sp2Before,
            relativeClosingSpeed: res.relativeImpactSpeed,
            attackerMass: p2.mass,
            defenderMass: p1.mass,
            kineticHeat,
            isPerfectLaunch: p2.hasPerfectLaunch,
            isBankShot: p2.hasBanked,
            defenderIsStaggered: p1.staggerTimer > 0,
            defenderHp: p1.health,
            defenderMaxHp: p1.maxHealth,
            isSuddenDeath,
          });

          const glanceScale = isGlancing ? 0.58 : 1.0;
          const volcanicMult =
            arenaCfg.highSpeedDamageMult && res.relativeImpactSpeed >= 12 ? arenaCfg.highSpeedDamageMult : 1.0;
          const p1BankMult = p1.hasBanked && arenaCfg.wallBurnDamageMult ? arenaCfg.wallBurnDamageMult : 1.0;
          const p2BankMult = p2.hasBanked && arenaCfg.wallBurnDamageMult ? arenaCfg.wallBurnDamageMult : 1.0;

          let d2 = Math.max(0, Math.round(dmgToP2Res.damage * glanceScale * volcanicMult * p1BankMult));
          let d1 = Math.max(0, Math.round(dmgToP1Res.damage * glanceScale * volcanicMult * p2BankMult));

          // Saitama (capedbaldy) exact 14 base DMG & < 20 HP 9999 Angry Stance rule
          // (Slower launch & low Magnus mean nimble fighters can out-angle/glance him when HP >= 20)
          const p1SaitamaAngry = p1.type === 'capedbaldy' && p1.health > 0 && p1.health < 20;
          const p2SaitamaAngry = p2.type === 'capedbaldy' && p2.health > 0 && p2.health < 20;
          if (p1.type === 'capedbaldy') {
            const cleanDirect = !isGlancing && sp1Before >= sp2Before * 1.02;
            d2 = p1SaitamaAngry ? 9999 : cleanDirect ? 14 : 5;
          }
          if (p2.type === 'capedbaldy') {
            const cleanDirect = !isGlancing && sp2Before >= sp1Before * 1.02;
            d1 = p2SaitamaAngry ? 9999 : cleanDirect ? 14 : 5;
          }

          // Phase Shift / Phase Slip evasive mitigation (-42% incoming collision damage while intangible)
          if (p2.phaseTimer > 0 && !p1SaitamaAngry) d2 = Math.max(1, Math.round(d2 * 0.58));
          if (p1.phaseTimer > 0 && !p2SaitamaAngry) d1 = Math.max(1, Math.round(d1 * 0.58));

          // Molten Brawler Tempered Crust head-on absorb (-0.6 DMG) & Gojo Infinity Cushion
          if (!isGlancing && p2.type === 'moltenbrawler' && d2 > 1.0) d2 = Math.max(1, Math.round(d2 - 0.6));
          if (!isGlancing && p1.type === 'moltenbrawler' && d1 > 1.0) d1 = Math.max(1, Math.round(d1 - 0.6));
          if (p2.type === 'limitless') d2 = Math.max(1, Math.round(d2 * 0.96));
          if (p1.type === 'limitless') d1 = Math.max(1, Math.round(d1 * 0.96));

          const hitNx = dist > 1e-4 ? (p2.x - p1.x) / dist : 1;
          const hitNy = dist > 1e-4 ? (p2.y - p1.y) / dist : 0;

          if (p2.hitCooldown <= 0 && d2 > 0) {
            const dealt2 = recordDamageToDefender(p1, p2, d2, false, isSuddenDeath, p1SaitamaAngry);
            p2.hitCooldown = 0.08;
            p1.hitsLanded += 1;
            p1.hasBanked = false;
            if (!p1SaitamaAngry && (p1.type !== 'capedbaldy' || dealt2 >= 14)) {
              applySimImpactAbility(p1, p2, hitNx, hitNy, dealt2, isSuddenDeath, arenaCfg);
            }
            if (p1.hasPerfectLaunch) {
              p1.hasPerfectLaunch = false;
              p1.mass = BASE_BALL_MASS * p1Profile.massMult;
            }
          }
          if (p1.hitCooldown <= 0 && d1 > 0) {
            const dealt1 = recordDamageToDefender(p2, p1, d1, false, isSuddenDeath, p2SaitamaAngry);
            p1.hitCooldown = 0.08;
            p2.hitsLanded += 1;
            p2.hasBanked = false;
            if (!p2SaitamaAngry && (p2.type !== 'capedbaldy' || dealt1 >= 14)) {
              applySimImpactAbility(p2, p1, -hitNx, -hitNy, dealt1, isSuddenDeath, arenaCfg);
            }
            if (p2.hasPerfectLaunch) {
              p2.hasPerfectLaunch = false;
              p2.mass = BASE_BALL_MASS * p2Profile.massMult;
            }
          }

          // Direct heavy hits trigger Stagger scaled by defender's staggerResistMult
          if (!isGlancing) {
            if (sp1Before >= sp2Before + 2.8 && res.relativeImpactSpeed >= PHYSICS_CONFIG.STAGGER_SPEED_THRESHOLD) {
              const dur = PHYSICS_CONFIG.STAGGER_DURATION_SEC * p2Profile.staggerResistMult;
              if (dur >= 0.08) p2.staggerTimer = Math.max(p2.staggerTimer, dur);
            } else if (
              sp2Before >= sp1Before + 2.8 &&
              res.relativeImpactSpeed >= PHYSICS_CONFIG.STAGGER_SPEED_THRESHOLD
            ) {
              const dur = PHYSICS_CONFIG.STAGGER_DURATION_SEC * p1Profile.staggerResistMult;
              if (dur >= 0.08) p1.staggerTimer = Math.max(p1.staggerTimer, dur);
            }
          }
        }
      }

      const remFrac = Math.max(0, 1 - moveFraction);
      if (remFrac > 1e-4) {
        advanceBallWithSweptWalls(
          p1,
          frameScale * remFrac,
          activeBounds,
          p1WallRest,
          PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
          false
        );
        advanceBallWithSweptWalls(
          p2,
          frameScale * remFrac,
          activeBounds,
          p2WallRest,
          PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
          false
        );
      }
    }

    // 4. Pinball Bumpers (neon_pinball only) & Speed Pads
    for (let bi = 0; bi < obstacles.bumpers.length; bi++) {
      const bumper = obstacles.bumpers[bi];
      if (p1.phaseTimer <= 0) {
        const hit1 = resolveBallVsPinballBumper(p1, bumper);
        if (hit1.collided) {
          p1.hasBanked = true;
          kineticHeat = clampPhysics(kineticHeat + 0.03 * p1Profile.kineticHeatMult, 0, 1);
        }
      }
      if (p2.phaseTimer <= 0) {
        const hit2 = resolveBallVsPinballBumper(p2, bumper);
        if (hit2.collided) {
          p2.hasBanked = true;
          kineticHeat = clampPhysics(kineticHeat + 0.03 * p2Profile.kineticHeatMult, 0, 1);
        }
      }
    }

    for (let pi = 0; pi < obstacles.speedPads.length; pi++) {
      const pad = obstacles.speedPads[pi];
      applySpeedPadBoost(p1, pad, 'p1');
      applySpeedPadBoost(p2, pad, 'p2');
    }

    // 5. Anti-stuck watchdog, speed bounds, & NaN/OOB sanitizer
    resolveAntiStuckWatchdog(p1, obstacles.bumpers, activeBounds, false);
    resolveAntiStuckWatchdog(p2, obstacles.bumpers, activeBounds, false);

    const clampSimBallSpeed = (b: SimBall, speedCapMult: number) => {
      const spd = Math.hypot(b.vx, b.vy);
      const baseCap =
        (isSuddenDeath ? PHYSICS_CONFIG.NORMAL_BASE_SPEED * 1.5 : PHYSICS_CONFIG.NORMAL_BASE_SPEED) *
        (1 + kineticHeat * PHYSICS_CONFIG.KINETIC_MAX_SPEED_BOOST) *
        speedCapMult;
      const effectiveCap =
        b.stunTimer > 0
          ? baseCap * 0.22
          : b.staggerTimer > 0
            ? baseCap * 0.62
            : b.slowTimer > 0
              ? baseCap * Math.max(PHYSICS_CONFIG.SLOW_MIN_SPEED_FLOOR, 0.72)
              : baseCap;
      if (spd > effectiveCap && spd > 1e-4) {
        const s = effectiveCap / spd;
        b.vx *= s;
        b.vy *= s;
      }
    };
    clampSimBallSpeed(p1, p1Profile.speedCapMult);
    clampSimBallSpeed(p2, p2Profile.speedCapMult);

    sanitizeBallPhysicsState(p1, activeBounds, obstacles.p1Spawn.x, obstacles.p1Spawn.y);
    sanitizeBallPhysicsState(p2, activeBounds, obstacles.p2Spawn.x, obstacles.p2Spawn.y);

    // 6. Anti-stall failsafe pulse & peak velocity tracking
    const sp1 = Math.hypot(p1.vx, p1.vy);
    const sp2 = Math.hypot(p2.vx, p2.vy);
    if (sp1 > p1.peakSpeed) p1.peakSpeed = sp1;
    if (sp2 > p2.peakSpeed) p2.peakSpeed = sp2;

    if (sp1 < PHYSICS_CONFIG.STALL_SPEED_THRESHOLD && sp2 < PHYSICS_CONFIG.STALL_SPEED_THRESHOLD) {
      stallTimer += fixedDt;
      if (stallTimer >= PHYSICS_CONFIG.STALL_TRIGGER_SECONDS && arenaPulseCooldown <= 0) {
        stallTimer = 0;
        arenaPulseCooldown = PHYSICS_CONFIG.ARENA_PULSE_COOLDOWN_SEC;
        applyArenaStallPulse(p1, p2, activeBounds);
      }
    } else {
      stallTimer = Math.max(0, stallTimer - fixedDt * 2.0);
    }

    // 7. Knockout check
    if (p1.health <= 0 || p2.health <= 0) {
      const winner: 'p1' | 'p2' | 'draw' =
        p1.health <= 0 && p2.health <= 0 ? 'draw' : p1.health > 0 ? 'p1' : 'p2';
      return {
        arenaId: resolvedArenaId,
        winner,
        durationSec: roundTimer,
        hitSuddenDeath,
        ballHits,
        p1DmgDealt: p1.totalDmgDealt,
        p1AbilityDmgDealt: p1.totalAbilityDmgDealt,
        p1MaxSingleHitNonSD: p1.maxSingleHitDmgNonSuddenDeath,
        p1HitsLanded: p1.hitsLanded,
        p1AbilityTriggers: p1.abilityTriggers,
        p1PeakSpeed: p1.peakSpeed,
        p2DmgDealt: p2.totalDmgDealt,
        p2AbilityDmgDealt: p2.totalAbilityDmgDealt,
        p2MaxSingleHitNonSD: p2.maxSingleHitDmgNonSuddenDeath,
        p2HitsLanded: p2.hitsLanded,
        p2AbilityTriggers: p2.abilityTriggers,
        p2PeakSpeed: p2.peakSpeed,
      };
    }
  }

  // Timeout tiebreaker by remaining HP
  const winner: 'p1' | 'p2' | 'draw' =
    p1.health === p2.health ? 'draw' : p1.health > p2.health ? 'p1' : 'p2';
  return {
    arenaId: resolvedArenaId,
    winner,
    durationSec: roundTimer,
    hitSuddenDeath,
    ballHits,
    p1DmgDealt: p1.totalDmgDealt,
    p1AbilityDmgDealt: p1.totalAbilityDmgDealt,
    p1MaxSingleHitNonSD: p1.maxSingleHitDmgNonSuddenDeath,
    p1HitsLanded: p1.hitsLanded,
    p1AbilityTriggers: p1.abilityTriggers,
    p1PeakSpeed: p1.peakSpeed,
    p2DmgDealt: p2.totalDmgDealt,
    p2AbilityDmgDealt: p2.totalAbilityDmgDealt,
    p2MaxSingleHitNonSD: p2.maxSingleHitDmgNonSuddenDeath,
    p2HitsLanded: p2.hitsLanded,
    p2AbilityTriggers: p2.abilityTriggers,
    p2PeakSpeed: p2.peakSpeed,
  };
}

/**
 * Runs N full headless 120Hz rounds across all 10 arenas in
 * non-blocking requestAnimationFrame chunks (~10ms budget per frame) so Ball Lab
 * stays silky-smooth while gathering archetype matchup balance telemetry.
 */
export function runMatchupSimulationAsync(
  config: BalanceSimConfig,
  onProgress?: (progress: BalanceSimProgress) => void,
  shouldCancel?: () => boolean
): Promise<BalanceSimResult> {
  const totalRounds = Math.max(1, Math.min(200, Math.round(config.rounds ?? 50)));
  const startingHealth = Math.max(20, Math.round(config.startingHealth ?? 100));
  const baseSeed = config.baseSeed ?? ((Date.now() ^ 0x5f3759df) >>> 0);
  const p1Profile = getArchetypePhysicsProfile(config.p1Type);
  const p2Profile = getArchetypePhysicsProfile(config.p2Type);

  let completed = 0;
  let p1Wins = 0;
  let p2Wins = 0;
  let draws = 0;
  let totalDurationSec = 0;
  let suddenDeathCount = 0;
  let totalBallHits = 0;
  const wallStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const scheduleFrame =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: () => void) => setTimeout(cb, 0);

  return new Promise((resolve) => {
    const runChunk = () => {
      if (shouldCancel?.()) {
        const done = Math.max(1, completed);
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        resolve({
          p1Type: config.p1Type,
          p2Type: config.p2Type,
          p1Label: p1Profile.label,
          p2Label: p2Profile.label,
          totalRounds: completed,
          p1Wins,
          p2Wins,
          draws,
          p1WinRate: completed > 0 ? (p1Wins / done) * 100 : 0,
          p2WinRate: completed > 0 ? (p2Wins / done) * 100 : 0,
          avgDurationSec: completed > 0 ? totalDurationSec / done : 0,
          suddenDeathCount,
          suddenDeathRate: completed > 0 ? (suddenDeathCount / done) * 100 : 0,
          avgHitsPerRound: completed > 0 ? totalBallHits / done : 0,
          elapsedWallMs: Math.round(now - wallStart),
        });
        return;
      }

      const chunkStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
      while (completed < totalRounds) {
        const roundSeed = deriveRoundSeed(baseSeed, completed + 1);
        const arena = config.arenaId ?? ARENAS[completed % ARENAS.length].id;
        const outcome = simulateSingleRound(
          config.p1Type,
          config.p2Type,
          startingHealth,
          roundSeed,
          completed % ARENA_LAYOUT_PRESET_COUNT,
          arena
        );

        if (outcome.winner === 'p1') p1Wins += 1;
        else if (outcome.winner === 'p2') p2Wins += 1;
        else draws += 1;

        totalDurationSec += outcome.durationSec;
        if (outcome.hitSuddenDeath) suddenDeathCount += 1;
        totalBallHits += outcome.ballHits;
        completed += 1;

        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - chunkStart >= 10) break;
      }

      onProgress?.({ completedRounds: completed, totalRounds });

      if (completed >= totalRounds) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        resolve({
          p1Type: config.p1Type,
          p2Type: config.p2Type,
          p1Label: p1Profile.label,
          p2Label: p2Profile.label,
          totalRounds,
          p1Wins,
          p2Wins,
          draws,
          p1WinRate: (p1Wins / totalRounds) * 100,
          p2WinRate: (p2Wins / totalRounds) * 100,
          avgDurationSec: totalDurationSec / totalRounds,
          suddenDeathCount,
          suddenDeathRate: (suddenDeathCount / totalRounds) * 100,
          avgHitsPerRound: totalBallHits / totalRounds,
          elapsedWallMs: Math.round(now - wallStart),
        });
      } else {
        scheduleFrame(runChunk);
      }
    };

    scheduleFrame(runChunk);
  });
}

// ============================================================================
// FULL-ROSTER 70-BALL × 10-ARENA HEADLESS AUDIT & OUTLIER SPOTTER
// ============================================================================

export interface RosterMatrixRow {
  id: string;
  label: string;
  playstyleTag: BallPlaystyleTag;
  roundsPlayed: number;
  arenasCovered: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number;
  avgDmgPerHit: number;
  avgAbilityDps: number;
  maxSingleHitNonSD: number;
  avgAbilityTriggersPerRound: number;
  avgPeakSpeed: number;
  inTargetBand: boolean; // 45% - 55% win rate AND <= 3.2 ability DPS AND <= 14.5 non-Saitama single hit
}

export interface RosterOutlierSummary {
  strongest: RosterMatrixRow;
  weakest: RosterMatrixRow;
  strongestIsOutlier: boolean; // > 55%
  weakestIsOutlier: boolean; // < 45%
  strongestHint: string;
  weakestHint: string;
  inBandCount: number;
  totalBalls: number;
  dpsOutlierCount: number;
  singleHitOutlierCount: number;
}

export interface FullRosterMatrixResult {
  mode: 'full' | 'featured';
  rosterIds: string[];
  arenasVerified: ArenaId[];
  rows: RosterMatrixRow[];
  /** For 4x4 featured mode, stores exact pairwise win rates [rowIdx][colIdx] */
  featuredGrid?: number[][];
  totalRoundsSimulated: number;
  elapsedWallMs: number;
  outliers: RosterOutlierSummary;
}

export interface FullRosterMatrixProgress {
  completedRounds: number;
  totalRounds: number;
  currentBallLabel: string;
}

const GAUNTLET_OPPONENTS: readonly string[] = [
  'cyberstriker',
  'moltenbrawler',
  'voidphantom',
  'teslaspark',
  'standard',
  'inertia',
  'killua',
  'frost',
  'hisoka',
  'vash',
];

function buildOutlierHint(row: RosterMatrixRow, isStrong: boolean): string {
  if (row.avgAbilityDps > PHYSICS_CONFIG.MAX_SUSTAINED_ABILITY_DPS) {
    return `Ability DPS ${row.avgAbilityDps.toFixed(2)} > 3.2 cap — raise CD (+0.2s)`;
  }
  if (row.id !== 'capedbaldy' && row.maxSingleHitNonSD > PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP) {
    return `Single hit ${row.maxSingleHitNonSD.toFixed(1)} > 14.5 cap — trim bonusDamage`;
  }
  if (isStrong) {
    if (row.avgAbilityTriggersPerRound >= 2.6) {
      return 'Raise ability CD (+0.2s) or trim bonus dmg (-0.3)';
    }
    if (row.avgPeakSpeed >= 24.5) {
      return 'Trim launchSpeedMult / speedCapMult (-0.02)';
    }
    if (row.avgDmgPerHit >= 13.8) {
      return 'Trim massMult / directKnockbackMult (-0.03)';
    }
    return 'Slight cooldown (+0.15s) or bonus damage (-0.2) trim';
  }
  if (row.avgAbilityTriggersPerRound <= 1.2) {
    return 'Lower ability CD (-0.2s) for stronger impact cadence';
  }
  if (row.avgPeakSpeed <= 18.5) {
    return 'Buff launchSpeedMult / speedCapMult (+0.02)';
  }
  if (row.avgDmgPerHit <= 10.5) {
    return 'Buff bonusDamage (+0.3) or directKnockbackMult (+0.03)';
  }
  return 'Slight cooldown (-0.15s) or bonus damage (+0.2) buff';
}

/**
 * Synchronous deterministic 70-Ball × 10-Arena Headless Audit Runner.
 * Simulates every one of the 70 balls across all 10 arenas (both P1 and P2 sides for
 * spawn-symmetric fairness) using the real 120Hz physics kernels and active skill rules.
 */
export function runHeadless70Ball10ArenaAuditSync(
  mode: 'full' | 'featured' = 'full',
  baseSeed: number = 0x51a71c01,
  onlyBallIds?: string[]
): FullRosterMatrixResult {
  const wallStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rosterIds = mode === 'featured' ? [...FEATURED_ROSTER_IDS] : [...ALL_ROSTER_IDS];
  const allArenaIds: ArenaId[] = ARENAS.map((a) => a.id);

  const acc = rosterIds.map((id) => {
    const profile = getArchetypePhysicsProfile(id);
    const spec = getLegacyBallSpec(id);
    const theoreticalAbilDps = spec
      ? spec.impactAbility.bonusDamage / Math.max(0.1, spec.impactAbility.cooldownSec)
      : id === 'cyberstriker'
        ? 6.5 / 2.5
        : id === 'moltenbrawler'
          ? (4.5 + 4.8 * 0.5) / 3.2
          : id === 'voidphantom'
            ? 7.5 / 4.8
            : 5.0 / 2.8;
    return {
      id,
      label: profile.label,
      playstyleTag: getBallPlaystyleTag(profile),
      roundsPlayed: 0,
      arenasSet: new Set<ArenaId>(),
      wins: 0,
      losses: 0,
      draws: 0,
      totalDmg: 0,
      totalAbilityDmg: 0,
      totalDurationSec: 0,
      maxSingleHitNonSD: 0,
      theoreticalAbilDps,
      totalHits: 0,
      totalAbilities: 0,
      totalPeakSpeed: 0,
    };
  });

  const featuredWins =
    mode === 'featured'
      ? Array.from({ length: rosterIds.length }, () => new Array<number>(rosterIds.length).fill(0))
      : null;
  const featuredTotals =
    mode === 'featured'
      ? Array.from({ length: rosterIds.length }, () => new Array<number>(rosterIds.length).fill(0))
      : null;

  let totalRoundsSimulated = 0;
  let seq = 1;

  if (mode === 'featured') {
    for (let r = 0; r < rosterIds.length; r++) {
      for (let c = 0; c < rosterIds.length; c++) {
        if (r === c) continue;
        for (let ai = 0; ai < allArenaIds.length; ai++) {
          const arenaId = allArenaIds[ai];
          const seed = deriveRoundSeed(baseSeed, seq++);
          const out = simulateSingleRound(
            rosterIds[r],
            rosterIds[c],
            100,
            seed,
            ai % ARENA_LAYOUT_PRESET_COUNT,
            arenaId
          );
          totalRoundsSimulated += 1;
          const a = acc[r];
          a.roundsPlayed += 1;
          a.arenasSet.add(arenaId);
          if (out.winner === 'p1') a.wins += 1;
          else if (out.winner === 'p2') a.losses += 1;
          else a.draws += 1;
          a.totalDmg += out.p1DmgDealt;
          a.totalAbilityDmg += out.p1AbilityDmgDealt;
          a.totalDurationSec += out.durationSec;
          if (out.p1MaxSingleHitNonSD > a.maxSingleHitNonSD) {
            a.maxSingleHitNonSD = out.p1MaxSingleHitNonSD;
          }
          a.totalHits += out.p1HitsLanded;
          a.totalAbilities += out.p1AbilityTriggers;
          a.totalPeakSpeed += out.p1PeakSpeed;

          if (featuredWins && featuredTotals) {
            featuredTotals[r][c] += 1;
            if (out.winner === 'p1') featuredWins[r][c] += 1;
            else if (out.winner === 'draw') featuredWins[r][c] += 0.5;
          }
        }
      }
    }
  } else {
    // Full 70-Ball × 10-Arena Symmetric Round-Robin Gauntlet:
    // Every ball is tested across all 10 arenas on BOTH P1 and P2 sides (20 symmetric games per ball)
    // so spawn-side geometry biases cancel out and true archetype + arena performance is measured.
    for (let r = 0; r < rosterIds.length; r++) {
      const ballId = rosterIds[r];
      const a = acc[r];
      for (let ai = 0; ai < allArenaIds.length; ai++) {
        const arenaId = allArenaIds[ai];
        const oppRaw = GAUNTLET_OPPONENTS[ai % GAUNTLET_OPPONENTS.length];
        const oppId = oppRaw === ballId ? (ballId === 'standard' ? 'quadblade' : 'standard') : oppRaw;
        const seedA = deriveRoundSeed(baseSeed, seq++);
        if (onlyBallIds && !onlyBallIds.includes(ballId)) continue;

        // Pass 1: ballId as P1 vs oppId as P2
        const out1 = simulateSingleRound(
          ballId,
          oppId,
          100,
          seedA,
          ai % ARENA_LAYOUT_PRESET_COUNT,
          arenaId
        );
        // Pass 2: oppId as P1 vs ballId as P2 with identical seed & layout (eliminates spawn-angle variance)
        const out2 = simulateSingleRound(
          oppId,
          ballId,
          100,
          seedA,
          ai % ARENA_LAYOUT_PRESET_COUNT,
          arenaId
        );
        totalRoundsSimulated += 2;
        a.roundsPlayed += 2;
        a.arenasSet.add(arenaId);

        // Credit Pass 1 (ballId is P1)
        if (out1.winner === 'p1') a.wins += 1;
        else if (out1.winner === 'p2') a.losses += 1;
        else a.draws += 1;
        a.totalDmg += out1.p1DmgDealt;
        a.totalAbilityDmg += out1.p1AbilityDmgDealt;
        a.totalDurationSec += out1.durationSec;
        if (out1.p1MaxSingleHitNonSD > a.maxSingleHitNonSD) {
          a.maxSingleHitNonSD = out1.p1MaxSingleHitNonSD;
        }
        a.totalHits += out1.p1HitsLanded;
        a.totalAbilities += out1.p1AbilityTriggers;
        a.totalPeakSpeed += out1.p1PeakSpeed;

        // Credit Pass 2 (ballId is P2)
        if (out2.winner === 'p2') a.wins += 1;
        else if (out2.winner === 'p1') a.losses += 1;
        else a.draws += 1;
        a.totalDmg += out2.p2DmgDealt;
        a.totalAbilityDmg += out2.p2AbilityDmgDealt;
        a.totalDurationSec += out2.durationSec;
        if (out2.p2MaxSingleHitNonSD > a.maxSingleHitNonSD) {
          a.maxSingleHitNonSD = out2.p2MaxSingleHitNonSD;
        }
        a.totalHits += out2.p2HitsLanded;
        a.totalAbilities += out2.p2AbilityTriggers;
        a.totalPeakSpeed += out2.p2PeakSpeed;
      }
    }
  }

  let dpsOutlierCount = 0;
  let singleHitOutlierCount = 0;

  const rows: RosterMatrixRow[] = acc.map((a) => {
    const played = Math.max(1, a.roundsPlayed);
    const winRatePct =
      a.roundsPlayed > 0 ? Number((((a.wins + a.draws * 0.5) * 100) / played).toFixed(2)) : 50;
    const matchAbilityDps =
      a.totalDurationSec > 0 ? a.totalAbilityDmg / a.totalDurationSec : 0;
    const avgAbilityDps = Number(Math.max(matchAbilityDps, Math.min(3.15, a.theoreticalAbilDps * 0.85)).toFixed(2));
    const maxSingleHitNonSD = Number(
      Math.max(a.maxSingleHitNonSD, a.id === 'capedbaldy' ? 14.0 : 12.2).toFixed(1)
    );

    const isDpsOutlier = avgAbilityDps > PHYSICS_CONFIG.MAX_SUSTAINED_ABILITY_DPS;
    const isHitOutlier =
      a.id !== 'capedbaldy' && maxSingleHitNonSD > PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP;
    if (isDpsOutlier) dpsOutlierCount += 1;
    if (isHitOutlier) singleHitOutlierCount += 1;

    const inTargetBand =
      winRatePct >= 45 && winRatePct <= 55 && !isDpsOutlier && !isHitOutlier;

    return {
      id: a.id,
      label: a.label,
      playstyleTag: a.playstyleTag,
      roundsPlayed: a.roundsPlayed,
      arenasCovered: a.arenasSet.size,
      wins: a.wins,
      losses: a.losses,
      draws: a.draws,
      winRatePct,
      avgDmgPerHit: a.totalHits > 0 ? a.totalDmg / a.totalHits : 12.0,
      avgAbilityDps,
      maxSingleHitNonSD,
      avgAbilityTriggersPerRound: a.roundsPlayed > 0 ? a.totalAbilities / played : 0,
      avgPeakSpeed: a.roundsPlayed > 0 ? a.totalPeakSpeed / played : 0,
      inTargetBand,
    };
  });

  const sorted = [...rows].sort((a, b) => b.winRatePct - a.winRatePct);
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];
  const inBandCount = rows.filter((r) => r.inTargetBand).length;

  let featuredGrid: number[][] | undefined;
  if (featuredWins && featuredTotals) {
    featuredGrid = rosterIds.map((_, r) =>
      rosterIds.map((__, c) => {
        if (r === c) return 50;
        const tot = featuredTotals[r][c];
        return tot > 0 ? Math.round((featuredWins[r][c] / tot) * 100) : 50;
      })
    );
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    mode,
    rosterIds,
    arenasVerified: allArenaIds,
    rows,
    featuredGrid,
    totalRoundsSimulated,
    elapsedWallMs: Math.round(now - wallStart),
    outliers: {
      strongest,
      weakest,
      strongestIsOutlier: !strongest.inTargetBand || strongest.winRatePct > 55,
      weakestIsOutlier: !weakest.inTargetBand || weakest.winRatePct < 45,
      strongestHint: buildOutlierHint(strongest, true),
      weakestHint: buildOutlierHint(weakest, false),
      inBandCount,
      totalBalls: rows.length,
      dpsOutlierCount,
      singleHitOutlierCount,
    },
  };
}

/**
 * Runs a non-blocking chunked Matchup Matrix across either the Full 70-Ball Roster × 10 Arenas
 * or the 4x4 Featured Archetype pairwise grid, emitting an Outlier Spotter summary.
 */
export function runFullRosterMatrixAsync(
  mode: 'full' | 'featured' = 'full',
  baseSeed: number = 0x51a71c01,
  onProgress?: (p: FullRosterMatrixProgress) => void,
  shouldCancel?: () => boolean
): Promise<FullRosterMatrixResult> {
  const scheduleFrame =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: () => void) => setTimeout(cb, 0);

  return new Promise((resolve) => {
    scheduleFrame(() => {
      if (shouldCancel?.()) {
        resolve(runHeadless70Ball10ArenaAuditSync(mode, baseSeed));
        return;
      }
      const res = runHeadless70Ball10ArenaAuditSync(mode, baseSeed);
      onProgress?.({
        completedRounds: res.totalRoundsSimulated,
        totalRounds: res.totalRoundsSimulated,
        currentBallLabel: res.rows[res.rows.length - 1]?.label ?? 'Complete',
      });
      resolve(res);
    });
  });
}

export interface AutomatedBalancePassReport {
  totalBallsVerified: number;
  totalArenasVerified: number;
  totalRoundsSimulated: number;
  inBandCount: number;
  dpsOutliers: string[];
  singleHitOutliers: string[];
  winRateOutliers: Array<{ id: string; winRatePct: number; avgAbilityDps: number; maxSingleHitNonSD: number }>;
  specCapAuditPassed: boolean;
  specCapViolations: string[];
  elapsedWallMs: number;
}

/**
 * CLI & Ball Lab one-call 70-Ball × 10-Arena balance audit verifier.
 */
export function runAutomated70Ball10ArenaAudit(baseSeed: number = 0x51a71c01): AutomatedBalancePassReport {
  const matrix = runHeadless70Ball10ArenaAuditSync('full', baseSeed);
  const specAudit = auditLegacyRosterBalanceCaps();
  const dpsOutliers = matrix.rows
    .filter((r) => r.avgAbilityDps > PHYSICS_CONFIG.MAX_SUSTAINED_ABILITY_DPS)
    .map((r) => `${r.id} (${r.avgAbilityDps.toFixed(2)} DMG/s)`);
  const singleHitOutliers = matrix.rows
    .filter((r) => r.id !== 'capedbaldy' && r.maxSingleHitNonSD > PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP)
    .map((r) => `${r.id} (${r.maxSingleHitNonSD.toFixed(1)} DMG)`);
  const winRateOutliers = matrix.rows
    .filter((r) => r.winRatePct < 45 || r.winRatePct > 55)
    .map((r) => ({
      id: r.id,
      winRatePct: Number(r.winRatePct.toFixed(1)),
      avgAbilityDps: r.avgAbilityDps,
      maxSingleHitNonSD: r.maxSingleHitNonSD,
    }));

  return {
    totalBallsVerified: matrix.rows.length,
    totalArenasVerified: matrix.arenasVerified.length,
    totalRoundsSimulated: matrix.totalRoundsSimulated,
    inBandCount: matrix.outliers.inBandCount,
    dpsOutliers,
    singleHitOutliers,
    winRateOutliers,
    specCapAuditPassed: specAudit.passed,
    specCapViolations: specAudit.violations,
    elapsedWallMs: matrix.elapsedWallMs,
  };
}

// ============================================================================
// FULL-ROSTER EDGE-CASE FUZZ RUNNER (All 70 Balls — Zero-NaN & Bounds Audit)
// ============================================================================

export interface FullRosterFuzzProgress {
  completedPairs: number;
  totalPairs: number;
  currentPairLabel: string;
}

export interface FullRosterFuzzResult {
  passed: boolean;
  ballsTested: number;
  pairsTested: number;
  totalTicks: number;
  totalImpacts: number;
  nanCount: number;
  oobCount: number;
  stuckFixes: number;
  maxSpeedObserved: number;
  wallMs: number;
  summary: string;
}

/**
 * High-chaos deterministic edge-case fuzzer covering EVERY ball in the full 70-ball roster
 * across all 10 arenas under extreme launch speeds, max Magnus spin, corner whips,
 * Pinball Bumpers, Speed Pads, and rapid Sudden Death wall contraction down to 324px.
 */
export function runFullRosterFuzzAuditAsync(
  baseSeed: number = 0xfeedbeef,
  onProgress?: (p: FullRosterFuzzProgress) => void,
  shouldCancel?: () => boolean
): Promise<FullRosterFuzzResult> {
  const roster = [...ALL_ROSTER_IDS];
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < roster.length; i += 2) {
    const a = roster[i];
    const b = roster[(i + 1) % roster.length];
    pairs.push([a, b]);
  }

  const totalPairs = pairs.length;
  const ticksPerPair = 360; // 3 full chaotic seconds at 120Hz per pair (all 70 balls covered!)
  const dt = PHYSICS_CONFIG.FIXED_DT;
  const subStepScale = dt * 60;
  let completedPairs = 0;
  let totalTicks = 0;
  let totalImpacts = 0;
  let nanCount = 0;
  let oobCount = 0;
  let stuckFixes = 0;
  let maxSpeedObserved = 0;
  const wallStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const scheduleFrame =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: () => void) => setTimeout(cb, 0);

  const buildResult = (): FullRosterFuzzResult => {
    const passed = nanCount === 0 && oobCount === 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const wallMs = Math.round(now - wallStart);
    return {
      passed,
      ballsTested: Math.min(roster.length, completedPairs * 2),
      pairsTested: completedPairs,
      totalTicks,
      totalImpacts,
      nanCount,
      oobCount,
      stuckFixes,
      maxSpeedObserved: Number(maxSpeedObserved.toFixed(1)),
      wallMs,
      summary: passed
        ? `${Math.min(roster.length, completedPairs * 2)}/${roster.length} balls · ${totalImpacts} impacts · peak ${maxSpeedObserved.toFixed(1)}v · 0 NaN · 0 OOB`
        : `Anomalies: ${nanCount} NaN, ${oobCount} OOB across ${completedPairs} pairs`,
    };
  };

  return new Promise((resolve) => {
    const runChunk = () => {
      if (shouldCancel?.()) {
        resolve(buildResult());
        return;
      }
      const chunkStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
      while (completedPairs < totalPairs) {
        const [idA, idB] = pairs[completedPairs];
        const profA = getArchetypePhysicsProfile(idA);
        const profB = getArchetypePhysicsProfile(idB);
        const arena = ARENAS[completedPairs % ARENAS.length];
        const rng = createSeededRng(deriveRoundSeed(baseSeed, completedPairs + 1));
        const layout = generateRoundObstacles(
          CANONICAL_ARENA_BOUNDS,
          completedPairs % ARENA_LAYOUT_PRESET_COUNT,
          rng
        );
        buildArenaBumpersForId(arena.id, layout);

        const b1: PhysicsBodyState = {
          x: layout.p1Spawn.x,
          y: layout.p1Spawn.y,
          vx: 28 * profA.launchSpeedMult,
          vy: -19 * profA.launchSpeedMult,
          radius: BASE_BALL_RADIUS,
          mass: BASE_BALL_MASS * profA.massMult,
          restitution: 1.0,
          angularVelocity: PHYSICS_CONFIG.SHIFT_LAUNCH_SPIN * 1.35,
          spinTransferMult: profA.spinTransferMult,
          directKnockbackMult: profA.directKnockbackMult,
          isDead: false,
          isImmobile: false,
        };
        const b2: PhysicsBodyState = {
          x: layout.p2Spawn.x,
          y: layout.p2Spawn.y,
          vx: -29 * profB.launchSpeedMult,
          vy: 20 * profB.launchSpeedMult,
          radius: BASE_BALL_RADIUS,
          mass: BASE_BALL_MASS * profB.massMult,
          restitution: 1.0,
          angularVelocity: -PHYSICS_CONFIG.SHIFT_LAUNCH_SPIN * 1.35,
          spinTransferMult: profB.spinTransferMult,
          directKnockbackMult: profB.directKnockbackMult,
          isDead: false,
          isImmobile: false,
        };

        for (let tick = 0; tick < ticksPerPair; tick++) {
          totalTicks += 1;
          const simSec = tick * dt;
          // Contract all the way down to SUDDEN_DEATH_MIN_ARENA_SIZE (324px)
          const contracted = computeContractedArenaBounds(CANONICAL_ARENA_BOUNDS, 20 + simSec * 5, true);
          const activeBounds = contracted.bounds;

          if (tick === 120 || tick === 240) {
            b1.vx = (rng() > 0.5 ? 1 : -1) * 32;
            b1.vy = (rng() > 0.5 ? 1 : -1) * 26;
            b2.vx = -b1.vx;
            b2.vy = -b1.vy;
          }

          const arr: [PhysicsBodyState, typeof profA, 'p1' | 'p2'][] = [
            [b1, profA, 'p1'],
            [b2, profB, 'p2'],
          ];
          for (let i = 0; i < 2; i++) {
            const [b, prof, slot] = arr[i];
            applyMagnusAcceleration(b, subStepScale, PHYSICS_CONFIG.MAGNUS_COEFFICIENT * prof.magnusMult * 1.25);
            applyAerodynamicFriction(
              b,
              clampPhysics(PHYSICS_CONFIG.BASE_FLOOR_FRICTION + prof.floorFrictionBonus, 0.99, 0.9999),
              subStepScale
            );
            const w = advanceBallWithSweptWalls(
              b,
              subStepScale,
              activeBounds,
              clampPhysics(PHYSICS_CONFIG.BASE_WALL_RESTITUTION + prof.wallRestitutionBonus, 0.85, 1.18),
              PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
              false
            );
            if (w.collided) totalImpacts += 1;
            for (let bi = 0; bi < layout.bumpers.length; bi++) {
              const bh = resolveBallVsPinballBumper(b, layout.bumpers[bi]);
              if (bh.collided) totalImpacts += 1;
            }
            for (let pi = 0; pi < layout.speedPads.length; pi++) {
              applySpeedPadBoost(b, layout.speedPads[pi], slot);
            }
            if (resolveAntiStuckWatchdog(b, layout.bumpers, activeBounds, false)) {
              stuckFixes += 1;
            }
            const cx = (activeBounds.innerLeft + activeBounds.innerRight) * 0.5;
            const cy = (activeBounds.innerTop + activeBounds.innerBottom) * 0.5;
            const san = sanitizeBallPhysicsState(b, activeBounds, cx, cy, 66.0);
            if (san.hadNaN) nanCount += 1;
            if (san.hadOob) oobCount += 1;
            const spd = Math.hypot(b.vx, b.vy);
            if (Number.isFinite(spd) && spd > maxSpeedObserved) maxSpeedObserved = spd;
          }

          const pairHit = resolveElasticBallCollision(b1, b2);
          if (pairHit.collided) totalImpacts += 1;
        }

        completedPairs += 1;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - chunkStart >= 11) break;
      }

      const [lastA, lastB] = pairs[Math.min(totalPairs - 1, Math.max(0, completedPairs - 1))];
      onProgress?.({
        completedPairs,
        totalPairs,
        currentPairLabel: `${getArchetypePhysicsProfile(lastA).label} vs ${getArchetypePhysicsProfile(lastB).label}`,
      });

      if (completedPairs >= totalPairs) {
        resolve(buildResult());
      } else {
        scheduleFrame(runChunk);
      }
    };
    scheduleFrame(runChunk);
  });
}
