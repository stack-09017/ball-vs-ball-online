import {
  PHYSICS_CONFIG,
  PhysicsConfig,
  ARCHETYPE_PHYSICS_PROFILES,
  ArchetypePhysicsProfile,
  getArchetypePhysicsProfile,
} from './physicsConfig';
import { createSeededRng } from './seededRandom';
export {
  PHYSICS_CONFIG,
  ARCHETYPE_PHYSICS_PROFILES,
  getArchetypePhysicsProfile,
  PHYSICS_PRESETS,
  PHYSICS_PRESET_LIST,
  applyPhysicsPreset,
  saveCustomPhysicsPreset,
  loadCustomPhysicsPreset,
  hasCustomPhysicsPreset,
  getPhysicsConfigSnapshot,
} from './physicsConfig';
export type {
  ArchetypePhysicsProfile,
  PhysicsPresetId,
  PhysicsPresetDefinition,
} from './physicsConfig';

export interface ArenaBounds {
  innerLeft: number;
  innerRight: number;
  innerTop: number;
  innerBottom: number;
}

export interface PhysicsBodyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  restitution: number;
  angularVelocity: number;
  isDead: boolean;
  isImmobile: boolean;
  spinTransferMult?: number;
  directKnockbackMult?: number;
  massMult?: number;
}

export type ArenaWallSide = 'left' | 'right' | 'top' | 'bottom';

export interface SweptWallHit {
  collided: boolean;
  impactSpeed: number;
  hitX: number;
  hitY: number;
  normalX: number;
  normalY: number;
  inwardAngle: number;
  phased: boolean;
  hitWall: ArenaWallSide | null;
  isRoundedCorner?: boolean;
  cornerTangentX?: number;
  cornerTangentY?: number;
  cornerTangentialSpeed?: number;
}

export interface BallCollisionOutcome {
  collided: boolean;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  impactX: number;
  impactY: number;
  relativeImpactSpeed: number;
  vRelNormal: number;
  vRelTangent: number;
  normalRatio: number;
  hitType: 'direct' | 'glancing';
  impulseMagnitude: number;
}

/** Backwards-compatible alias referencing the centralized PHYSICS_CONFIG */
export const PHYSICS_TUNING = PHYSICS_CONFIG;

export function clampPhysics(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Applies smooth exponential floor friction combined with non-linear quadratic
 * aerodynamic micro-drag above referenceSpeed so extreme hyper-velocity spikes
 * bleed off predictably while lower speeds glide cleanly.
 */
export function applyAerodynamicFriction(
  body: { vx: number; vy: number },
  baseFriction: number,
  subStepScale: number,
  referenceSpeed: number = PHYSICS_TUNING.NORMAL_BASE_SPEED
): void {
  const linearDrag = Math.pow(baseFriction, subStepScale);
  body.vx *= linearDrag;
  body.vy *= linearDrag;

  const speed = Math.hypot(body.vx, body.vy);
  if (speed > referenceSpeed && referenceSpeed > 0.1) {
    const excessNorm = (speed - referenceSpeed) / referenceSpeed;
    const aeroFactor = 1 / (1 + PHYSICS_TUNING.AERO_DRAG_COEFFICIENT * excessNorm * excessNorm * subStepScale);
    body.vx *= aeroFactor;
    body.vy *= aeroFactor;
  }
}

/**
 * Computes an adaptive sub-step count so no ball ever moves more than
 * ~8px (or 20% of its radius) in a single discrete integration step.
 */
export function computeSubstepCount(
  bodies: ReadonlyArray<{ vx: number; vy: number; radius: number; isDead?: boolean }>,
  frameStepScale: number
): number {
  let maxDisp = 0;
  let minRadius = 49.92;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.isDead) continue;
    const speed = Math.hypot(b.vx, b.vy);
    const disp = speed * frameStepScale;
    if (disp > maxDisp) maxDisp = disp;
    if (b.radius > 0 && b.radius < minRadius) minRadius = b.radius;
  }
  const safeMaxStep = Math.max(4, Math.min(PHYSICS_TUNING.MAX_DISPLACEMENT_PER_SUBSTEP, minRadius * 0.22));
  const needed = Math.ceil(maxDisp / safeMaxStep);
  return Math.max(
    PHYSICS_TUNING.MIN_SUBSTEPS,
    Math.min(PHYSICS_TUNING.MAX_SUBSTEPS, Number.isFinite(needed) ? needed : PHYSICS_TUNING.MIN_SUBSTEPS)
  );
}

/**
 * Analytical Continuous Collision Detection (Swept Circle vs Circle).
 * Solves |(p2 - p1) + t * (d2 - d1)|^2 = (r1 + r2)^2 for earliest t in [0, 1].
 * Returns null if the two circles do not collide during this sub-step.
 */
export function computeSweptCircleTOI(
  p1x: number,
  p1y: number,
  d1x: number,
  d1y: number,
  r1: number,
  p2x: number,
  p2y: number,
  d2x: number,
  d2y: number,
  r2: number
): number | null {
  const rx = p2x - p1x;
  const ry = p2y - p1y;
  const minDist = r1 + r2;
  const c = rx * rx + ry * ry - minDist * minDist;

  // Already touching or overlapping at start of sub-step
  if (c <= 0) {
    return 0;
  }

  const rvx = d2x - d1x;
  const rvy = d2y - d1y;
  const a = rvx * rvx + rvy * rvy;
  if (a <= 1e-8) {
    return null;
  }

  const b = rx * rvx + ry * rvy;
  // Moving apart
  if (b >= 0) {
    return null;
  }

  const discriminant = b * b - a * c;
  if (discriminant < 0) {
    return null;
  }

  const t = (-b - Math.sqrt(discriminant)) / a;
  if (t >= 0 && t <= 1) {
    return t;
  }
  return null;
}

// Pre-allocated Zero-GC scratch outcome for 120Hz ball-to-ball collision resolution
const _scratchElasticOutcome: BallCollisionOutcome = {
  collided: false,
  nx: 1,
  ny: 0,
  tx: 0,
  ty: 1,
  impactX: 0,
  impactY: 0,
  relativeImpactSpeed: 0,
  vRelNormal: 0,
  vRelTangent: 0,
  normalRatio: 1,
  hitType: 'direct',
  impulseMagnitude: 0,
};

/**
 * Exact 2D rigid-body elastic collision resolution honoring Conservation of Momentum:
 *   m1 * v1 + m2 * v2 = m1 * v1' + m2 * v2'
 * Applies inverse-mass positional projection so heavy fighters displace light fighters
 * proportionally, plus normal impulse and subtle tangential rolling-spin transfer.
 * Reuses a module-level scratch outcome object for zero per-collision GC allocations.
 */
export function resolveElasticBallCollision(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState,
  combinedRestitution?: number
): BallCollisionOutcome {
  let dx = b2.x - b1.x;
  let dy = b2.y - b1.y;
  let dist = Math.hypot(dx, dy);
  const minDist = b1.radius + b2.radius;

  if (dist >= minDist) {
    _scratchElasticOutcome.collided = false;
    _scratchElasticOutcome.nx = 1;
    _scratchElasticOutcome.ny = 0;
    _scratchElasticOutcome.tx = 0;
    _scratchElasticOutcome.ty = 1;
    _scratchElasticOutcome.impactX = (b1.x + b2.x) * 0.5;
    _scratchElasticOutcome.impactY = (b1.y + b2.y) * 0.5;
    _scratchElasticOutcome.relativeImpactSpeed = 0;
    _scratchElasticOutcome.vRelNormal = 0;
    _scratchElasticOutcome.vRelTangent = 0;
    _scratchElasticOutcome.normalRatio = 1;
    _scratchElasticOutcome.hitType = 'direct';
    _scratchElasticOutcome.impulseMagnitude = 0;
    return _scratchElasticOutcome;
  }

  // Handle rare exact-center coincidence safely
  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const nx = dx / dist;
  const ny = dy / dist;
  const tx = -ny;
  const ty = nx;

  const invMass1 = b1.isImmobile ? 0 : 1 / Math.max(1, b1.mass);
  const invMass2 = b2.isImmobile ? 0 : 1 / Math.max(1, b2.mass);
  const totalInvMass = invMass1 + invMass2;

  // Positional separation strictly proportional to inverse mass
  const overlap = minDist - dist;
  if (overlap > 0 && totalInvMass > 0) {
    const slop = 0.01;
    const correction = Math.max(0, overlap + slop);
    b1.x -= nx * correction * (invMass1 / totalInvMass);
    b1.y -= ny * correction * (invMass1 / totalInvMass);
    b2.x += nx * correction * (invMass2 / totalInvMass);
    b2.y += ny * correction * (invMass2 / totalInvMass);
  }

  const v1x = b1.isImmobile ? 0 : b1.vx;
  const v1y = b1.isImmobile ? 0 : b1.vy;
  const v2x = b2.isImmobile ? 0 : b2.vx;
  const v2y = b2.isImmobile ? 0 : b2.vy;

  const rvx = v1x - v2x;
  const rvy = v1y - v2y;
  const vRelNormal = rvx * nx + rvy * ny;
  const vRelTangent = rvx * tx + rvy * ty;
  const relativeImpactSpeed = Math.hypot(rvx, rvy);
  const normalRatio =
    relativeImpactSpeed > 1e-4 ? clampPhysics(vRelNormal / relativeImpactSpeed, 0, 1) : 1;

  const impactX = b1.x + nx * b1.radius;
  const impactY = b1.y + ny * b1.radius;

  // Only apply impulse if balls are approaching along the collision normal
  if (vRelNormal <= 0 || totalInvMass <= 0) {
    _scratchElasticOutcome.collided = false;
    _scratchElasticOutcome.nx = nx;
    _scratchElasticOutcome.ny = ny;
    _scratchElasticOutcome.tx = tx;
    _scratchElasticOutcome.ty = ty;
    _scratchElasticOutcome.impactX = impactX;
    _scratchElasticOutcome.impactY = impactY;
    _scratchElasticOutcome.relativeImpactSpeed = relativeImpactSpeed;
    _scratchElasticOutcome.vRelNormal = vRelNormal;
    _scratchElasticOutcome.vRelTangent = vRelTangent;
    _scratchElasticOutcome.normalRatio = normalRatio;
    _scratchElasticOutcome.hitType = 'direct';
    _scratchElasticOutcome.impulseMagnitude = 0;
    return _scratchElasticOutcome;
  }

  // Classify Direct Impact vs. Glancing Blow using closing normal ratio & tangential shear speed
  const hitType: 'direct' | 'glancing' =
    normalRatio < PHYSICS_CONFIG.GLANCING_NORMAL_RATIO_THRESHOLD && Math.abs(vRelTangent) > 2.2
      ? 'glancing'
      : 'direct';

  const e = clampPhysics(
    combinedRestitution ?? (b1.restitution + b2.restitution) * 0.5,
    0.72,
    1.16
  );

  // Conservation of Momentum impulse scalar:
  // j = (1 + e) * ((v1 - v2) . n) / (1/m1 + 1/m2)
  // Direct hits apply archetype knockback modifiers (e.g., Molten Brawler's +26% heavy slam).
  const j = ((1 + e) * vRelNormal) / totalInvMass;
  const b1DirectKb = hitType === 'direct' ? clampPhysics(b1.directKnockbackMult ?? 1.0, 0.75, 1.45) : 1.0;
  const b2DirectKb = hitType === 'direct' ? clampPhysics(b2.directKnockbackMult ?? 1.0, 0.75, 1.45) : 1.0;

  // Speed & Mass Trade-off Law: Light speedsters (massMult <= 0.90) take +10% extra knockback from heavy impacts (massMult >= 1.18).
  const m1Mult = b1.massMult ?? (b1.mass / 32);
  const m2Mult = b2.massMult ?? (b2.mass / 32);
  const b1TakesHeavyExtraKb =
    m1Mult <= PHYSICS_CONFIG.LIGHT_MASS_THRESHOLD && m2Mult >= PHYSICS_CONFIG.HEAVY_MASS_THRESHOLD
      ? PHYSICS_CONFIG.LIGHT_VS_HEAVY_EXTRA_KNOCKBACK
      : 1.0;
  const b2TakesHeavyExtraKb =
    m2Mult <= PHYSICS_CONFIG.LIGHT_MASS_THRESHOLD && m1Mult >= PHYSICS_CONFIG.HEAVY_MASS_THRESHOLD
      ? PHYSICS_CONFIG.LIGHT_VS_HEAVY_EXTRA_KNOCKBACK
      : 1.0;

  if (!b1.isImmobile) {
    b1.vx -= j * b2DirectKb * b1TakesHeavyExtraKb * invMass1 * nx;
    b1.vy -= j * b2DirectKb * b1TakesHeavyExtraKb * invMass1 * ny;
  }
  if (!b2.isImmobile) {
    b2.vx += j * b1DirectKb * b2TakesHeavyExtraKb * invMass2 * nx;
    b2.vy += j * b1DirectKb * b2TakesHeavyExtraKb * invMass2 * ny;
  }

  // Oblique tangential friction & spin transfer:
  // Heavily spinning curveballs & high-spin-transfer archetypes (e.g. Cyber-Striker)
  // clipping an opponent on a glancing angle transfer strong angular velocity and kick the exit vector.
  const spinSurfaceSlip = (b1.angularVelocity * b1.radius + b2.angularVelocity * b2.radius) * 0.014;
  const totalTangentialSlip = vRelTangent + spinSurfaceSlip;

  if (Math.abs(totalTangentialSlip) > 0.15) {
    const pairSpinMult = Math.max(b1.spinTransferMult ?? 1.0, b2.spinTransferMult ?? 1.0);
    const glanceKickMult = hitType === 'glancing' ? PHYSICS_CONFIG.GLANCING_EXTRA_SPIN_KICK : 1.0;
    const mu = clampPhysics(
      PHYSICS_CONFIG.BALL_SURFACE_FRICTION * (hitType === 'glancing' ? 1.12 : 1.0),
      0,
      0.75
    );
    const maxTangentImpulse = j * mu;
    const rawTangentImpulse =
      (-totalTangentialSlip / totalInvMass) *
      clampPhysics(PHYSICS_CONFIG.SPIN_TANGENTIAL_KICK * 3.2 * pairSpinMult, 0, 1.45);
    const jt = clampPhysics(rawTangentImpulse, -maxTangentImpulse, maxTangentImpulse);

    if (!b1.isImmobile) {
      b1.vx += jt * invMass1 * tx;
      b1.vy += jt * invMass1 * ty;
    }
    if (!b2.isImmobile) {
      b2.vx -= jt * invMass2 * tx;
      b2.vy -= jt * invMass2 * ty;
    }

    // Direct spin transfer + tangential roll torque across the glancing contact patch
    const transferRatio = clampPhysics(
      PHYSICS_CONFIG.SPIN_TRANSFER_RATIO * pairSpinMult * (hitType === 'glancing' ? 1.18 : 1.0),
      0,
      0.88
    );
    const prevOmega1 = b1.angularVelocity;
    const prevOmega2 = b2.angularVelocity;
    const rollTorque = clampPhysics(vRelTangent * 0.22 * glanceKickMult * pairSpinMult, -18, 18);

    if (!b1.isImmobile) {
      const incomingSpin = -prevOmega2 * transferRatio;
      const retainedSpin = prevOmega1 * (1 - transferRatio * 0.45);
      b1.angularVelocity = clampPhysics(
        retainedSpin + incomingSpin + rollTorque * (invMass1 / totalInvMass),
        -36,
        36
      );
    }
    if (!b2.isImmobile) {
      const incomingSpin = -prevOmega1 * transferRatio;
      const retainedSpin = prevOmega2 * (1 - transferRatio * 0.45);
      b2.angularVelocity = clampPhysics(
        retainedSpin + incomingSpin - rollTorque * (invMass2 / totalInvMass),
        -36,
        36
      );
    }
  }

  _scratchElasticOutcome.collided = true;
  _scratchElasticOutcome.nx = nx;
  _scratchElasticOutcome.ny = ny;
  _scratchElasticOutcome.tx = tx;
  _scratchElasticOutcome.ty = ty;
  _scratchElasticOutcome.impactX = impactX;
  _scratchElasticOutcome.impactY = impactY;
  _scratchElasticOutcome.relativeImpactSpeed = relativeImpactSpeed;
  _scratchElasticOutcome.vRelNormal = vRelNormal;
  _scratchElasticOutcome.vRelTangent = vRelTangent;
  _scratchElasticOutcome.normalRatio = normalRatio;
  _scratchElasticOutcome.hitType = hitType;
  _scratchElasticOutcome.impulseMagnitude = j;
  return _scratchElasticOutcome;
}

export interface CollisionContactBurst {
  contactX: number;
  contactY: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  normalAngle: number;
  tangentAngle: number;
  tangentDir: number;
  intensity: number;
  flashMaxRadius: number;
  sparkCount: number;
  debrisCount: number;
  isGlancing: boolean;
}

// Pre-allocated Zero-GC scratch contact-burst descriptor for 120Hz ball-vs-ball collisions
const _scratchContactBurst: CollisionContactBurst = {
  contactX: 0,
  contactY: 0,
  nx: 1,
  ny: 0,
  tx: 0,
  ty: 1,
  normalAngle: 0,
  tangentAngle: Math.PI * 0.5,
  tangentDir: 1,
  intensity: 0.5,
  flashMaxRadius: 84,
  sparkCount: 12,
  debrisCount: 5,
  isGlancing: false,
};

/**
 * Computes exact localized contact-point geometry and emission budgets for ball-vs-ball
 * collisions (Direct & Glancing) using a single pre-allocated scratch object (zero heap allocations).
 */
export function computeBallCollisionContactBurst(
  b1: Pick<PhysicsBodyState, 'x' | 'y' | 'radius'>,
  b2: Pick<PhysicsBodyState, 'x' | 'y' | 'radius'>,
  nx: number,
  ny: number,
  relativeImpactSpeed: number,
  hitType: 'direct' | 'glancing' = 'direct',
  tx?: number,
  ty?: number,
  vRelTangent: number = 0
): CollisionContactBurst {
  const nLen = Math.hypot(nx, ny);
  const safeNx = nLen > 1e-4 ? nx / nLen : 1;
  const safeNy = nLen > 1e-4 ? ny / nLen : 0;
  const rawTx = typeof tx === 'number' && Number.isFinite(tx) ? tx : -safeNy;
  const rawTy = typeof ty === 'number' && Number.isFinite(ty) ? ty : safeNx;
  const tLen = Math.hypot(rawTx, rawTy);
  const safeTx = tLen > 1e-4 ? rawTx / tLen : -safeNy;
  const safeTy = tLen > 1e-4 ? rawTy / tLen : safeNx;

  const rSum = Math.max(1, b1.radius + b2.radius);
  const weight1 = b1.radius / rSum;
  const dx = b2.x - b1.x;
  const dy = b2.y - b1.y;
  const dist = Math.hypot(dx, dy);
  // Exact perimeter contact point weighted by radius (falls back cleanly to normal projection)
  const contactX = dist > 1e-3 ? b1.x + dx * weight1 : b1.x + safeNx * b1.radius;
  const contactY = dist > 1e-3 ? b1.y + dy * weight1 : b1.y + safeNy * b1.radius;

  const isGlancing = hitType === 'glancing';
  const clampedRel = Number.isFinite(relativeImpactSpeed) ? Math.max(0, relativeImpactSpeed) : 0;
  const intensity = clampPhysics(
    isGlancing ? (clampedRel / 18) * 0.72 + Math.abs(vRelTangent) / 36 : clampedRel / 16.5,
    0.28,
    1.5
  );

  _scratchContactBurst.contactX = contactX;
  _scratchContactBurst.contactY = contactY;
  _scratchContactBurst.nx = safeNx;
  _scratchContactBurst.ny = safeNy;
  _scratchContactBurst.tx = safeTx;
  _scratchContactBurst.ty = safeTy;
  _scratchContactBurst.normalAngle = Math.atan2(safeNy, safeNx);
  _scratchContactBurst.tangentAngle = Math.atan2(safeTy, safeTx);
  _scratchContactBurst.tangentDir = vRelTangent >= 0 ? 1 : -1;
  _scratchContactBurst.intensity = intensity;
  _scratchContactBurst.flashMaxRadius = isGlancing
    ? 48 + intensity * 46
    : 68 + intensity * 74;
  _scratchContactBurst.sparkCount = isGlancing
    ? Math.round(10 + intensity * 12)
    : Math.round(12 + intensity * 16);
  _scratchContactBurst.debrisCount = isGlancing
    ? Math.round(3 + intensity * 4)
    : Math.round(5 + intensity * 7);
  _scratchContactBurst.isGlancing = isGlancing;
  return _scratchContactBurst;
}

export interface NearMissGrazeResult {
  grazed: boolean;
  gapPx: number;
  relativeSpeed: number;
  intensity: number;
  p1EdgeX: number;
  p1EdgeY: number;
  p2EdgeX: number;
  p2EdgeY: number;
  midX: number;
  midY: number;
}

const _scratchGrazeResult: NearMissGrazeResult = {
  grazed: false,
  gapPx: Infinity,
  relativeSpeed: 0,
  intensity: 0,
  p1EdgeX: 0,
  p1EdgeY: 0,
  p2EdgeX: 0,
  p2EdgeY: 0,
  midX: 0,
  midY: 0,
};

/**
 * Secondary proximity check just outside physical collision radius:
 * triggers when two fast-moving balls whip closely past each other without colliding.
 * Zero per-substep heap allocations via reusable scratch object.
 */
export function detectNearMissGraze(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState,
  marginPx: number = PHYSICS_CONFIG.GRAZE_MARGIN_PX
): NearMissGrazeResult {
  _scratchGrazeResult.grazed = false;
  _scratchGrazeResult.gapPx = Infinity;
  _scratchGrazeResult.relativeSpeed = 0;
  _scratchGrazeResult.intensity = 0;
  _scratchGrazeResult.p1EdgeX = b1.x;
  _scratchGrazeResult.p1EdgeY = b1.y;
  _scratchGrazeResult.p2EdgeX = b2.x;
  _scratchGrazeResult.p2EdgeY = b2.y;
  _scratchGrazeResult.midX = (b1.x + b2.x) * 0.5;
  _scratchGrazeResult.midY = (b1.y + b2.y) * 0.5;

  if (b1.isDead || b2.isDead || b1.isImmobile || b2.isImmobile) return _scratchGrazeResult;
  const dx = b2.x - b1.x;
  const dy = b2.y - b1.y;
  const dist = Math.hypot(dx, dy);
  const minDist = b1.radius + b2.radius;
  const gapPx = dist - minDist;

  if (gapPx <= 0.6 || gapPx > Math.max(4, marginPx)) {
    return _scratchGrazeResult;
  }

  const rvx = b1.vx - b2.vx;
  const rvy = b1.vy - b2.vy;
  const relativeSpeed = Math.hypot(rvx, rvy);
  if (relativeSpeed < PHYSICS_CONFIG.GRAZE_MIN_REL_SPEED) {
    return _scratchGrazeResult;
  }

  const nx = dx / (dist || 1);
  const ny = dy / (dist || 1);
  // Ensure there is strong tangential whip velocity passing by each other (not creeping straight apart)
  const tangentialPassSpeed = Math.abs(-rvx * ny + rvy * nx);
  if (tangentialPassSpeed < PHYSICS_CONFIG.GRAZE_MIN_REL_SPEED * 0.52) {
    return _scratchGrazeResult;
  }

  const p1EdgeX = b1.x + nx * b1.radius;
  const p1EdgeY = b1.y + ny * b1.radius;
  const p2EdgeX = b2.x - nx * b2.radius;
  const p2EdgeY = b2.y - ny * b2.radius;
  const proximityFactor = clampPhysics(1 - gapPx / Math.max(4, marginPx), 0.15, 1);
  const speedFactor = clampPhysics((relativeSpeed - PHYSICS_CONFIG.GRAZE_MIN_REL_SPEED) / 18, 0.25, 1);

  _scratchGrazeResult.grazed = true;
  _scratchGrazeResult.gapPx = gapPx;
  _scratchGrazeResult.relativeSpeed = relativeSpeed;
  _scratchGrazeResult.intensity = clampPhysics(proximityFactor * 0.55 + speedFactor * 0.45, 0.25, 1);
  _scratchGrazeResult.p1EdgeX = p1EdgeX;
  _scratchGrazeResult.p1EdgeY = p1EdgeY;
  _scratchGrazeResult.p2EdgeX = p2EdgeX;
  _scratchGrazeResult.p2EdgeY = p2EdgeY;
  _scratchGrazeResult.midX = (p1EdgeX + p2EdgeX) * 0.5;
  _scratchGrazeResult.midY = (p1EdgeY + p2EdgeY) * 0.5;
  return _scratchGrazeResult;
}

/**
 * Deterministic Near-Miss "Graze" Surge spin/curve kick (+8% spin/curve).
 * Executed strictly inside the fixed physics step so local & online simulations stay 100% in sync.
 */
export function applyNearMissGrazeSpinKick(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState,
  nx: number,
  ny: number
): void {
  const tx = -ny;
  const ty = nx;
  const relTan = (b1.vx - b2.vx) * tx + (b1.vy - b2.vy) * ty;
  const sign = relTan >= 0 ? 1 : -1;
  const maxSpin = Math.max(36, PHYSICS_CONFIG.MAX_LAUNCH_SPIN * 1.4);

  if (!b1.isDead && !b1.isImmobile) {
    const w1 = Number.isFinite(b1.angularVelocity) ? b1.angularVelocity : 0;
    const nextW1 = Math.abs(w1) >= 0.8 ? w1 * 1.08 : w1 + sign * 1.6;
    b1.angularVelocity = clampPhysics(nextW1, -maxSpin, maxSpin);
  }
  if (!b2.isDead && !b2.isImmobile) {
    const w2 = Number.isFinite(b2.angularVelocity) ? b2.angularVelocity : 0;
    const nextW2 = Math.abs(w2) >= 0.8 ? w2 * 1.08 : w2 - sign * 1.6;
    b2.angularVelocity = clampPhysics(nextW2, -maxSpin, maxSpin);
  }
}

/**
 * Resolves smooth skate-bowl rounded corner arc collisions for all 4 arena corners.
 * Prevents sharp 90-degree double-bounce traps by reflecting along the true inward radial normal
 * of each corner fillet arc of radius `cornerRadius`.
 */
export function resolveRoundedArenaCorner(
  ball: PhysicsBodyState,
  bounds: ArenaBounds,
  wallRestitution: number,
  wallTangentialFriction: number,
  result?: SweptWallHit,
  cornerRadius: number = PHYSICS_CONFIG.ARENA_CORNER_RADIUS
): boolean {
  const maxAllowedCorner = Math.min(
    (bounds.innerRight - bounds.innerLeft) * 0.32,
    (bounds.innerBottom - bounds.innerTop) * 0.32
  );
  const effectiveCornerR = clampPhysics(cornerRadius, 0, maxAllowedCorner);
  const innerArcR = effectiveCornerR - ball.radius;
  if (innerArcR <= 2) return false;

  const leftCx = bounds.innerLeft + effectiveCornerR;
  const rightCx = bounds.innerRight - effectiveCornerR;
  const topCy = bounds.innerTop + effectiveCornerR;
  const bottomCy = bounds.innerBottom - effectiveCornerR;

  let cornerCx: number | null = null;
  let cornerCy: number | null = null;
  let primaryWall: ArenaWallSide = 'left';

  if (ball.x < leftCx && ball.y < topCy) {
    cornerCx = leftCx;
    cornerCy = topCy;
    primaryWall = Math.abs(ball.x - leftCx) >= Math.abs(ball.y - topCy) ? 'left' : 'top';
  } else if (ball.x > rightCx && ball.y < topCy) {
    cornerCx = rightCx;
    cornerCy = topCy;
    primaryWall = Math.abs(ball.x - rightCx) >= Math.abs(ball.y - topCy) ? 'right' : 'top';
  } else if (ball.x < leftCx && ball.y > bottomCy) {
    cornerCx = leftCx;
    cornerCy = bottomCy;
    primaryWall = Math.abs(ball.x - leftCx) >= Math.abs(ball.y - bottomCy) ? 'left' : 'bottom';
  } else if (ball.x > rightCx && ball.y > bottomCy) {
    cornerCx = rightCx;
    cornerCy = bottomCy;
    primaryWall = Math.abs(ball.x - rightCx) >= Math.abs(ball.y - bottomCy) ? 'right' : 'bottom';
  }

  if (cornerCx === null || cornerCy === null) return false;

  const ox = ball.x - cornerCx;
  const oy = ball.y - cornerCy;
  const distFromCornerCenter = Math.hypot(ox, oy);
  if (distFromCornerCenter <= innerArcR || distFromCornerCenter < 1e-4) {
    return false;
  }

  // Outward radial unit vector from corner arc center toward the wall corner
  const outX = ox / distFromCornerCenter;
  const outY = oy / distFromCornerCenter;
  // Inward normal pointing smoothly back into the arena bowl
  const nx = -outX;
  const ny = -outY;

  // Project ball cleanly inside the rounded inner arc with a 0.35px anti-pin separation margin
  const safeArcR = Math.max(0.5, innerArcR - 0.35);
  ball.x = cornerCx + outX * safeArcR;
  ball.y = cornerCy + outY * safeArcR;

  const preSpeed = Math.hypot(ball.vx, ball.vy);
  const vDotN = ball.vx * nx + ball.vy * ny;
  const tx = -ny;
  const ty = nx;
  const vDotT = ball.vx * tx + ball.vy * ty;
  const maxAllowedSpeed = PHYSICS_CONFIG.TRAIL_MAX_SPEED * 1.45;

  if (vDotN < 0) {
    const impactNormalSpeed = -vDotN;
    const absVt = Math.abs(vDotT);
    const isShallowCarve =
      absVt > 2.2 && impactNormalSpeed < absVt * PHYSICS_CONFIG.CORNER_CARVE_SHALLOW_RATIO;

    let newVn: number;
    let newVt: number;

    if (isShallowCarve) {
      // Skate-bowl tangential velocity conservation:
      // Redirect shallow corner normal energy smoothly along the curved rail so high-speed
      // high-restitution balls (e.g. Tesla Spark at max Kinetic Heat) carve cleanly without micro-bounce loss.
      const tangentSign = vDotT >= 0 ? 1 : -1;
      const conservedFactor = clampPhysics(Math.max(0.996, Math.min(1.03, wallRestitution)), 0.992, 1.035);
      const targetSpeed = Math.min(maxAllowedSpeed, preSpeed * conservedFactor);
      newVn = Math.min(
        impactNormalSpeed * wallRestitution,
        Math.max(1.25, impactNormalSpeed * 0.52 + preSpeed * 0.14)
      );
      newVt = tangentSign * Math.sqrt(Math.max(0, targetSpeed * targetSpeed - newVn * newVn));
    } else {
      // Standard radial reflection with speed-conservation floor to eliminate corner energy bleed
      newVn = Math.max(1.25, impactNormalSpeed * wallRestitution);
      newVt = vDotT * Math.min(0.999, wallTangentialFriction + 0.008);
      const postSpeed = Math.hypot(newVn, newVt);
      const minConservedSpeed = Math.min(maxAllowedSpeed, preSpeed * clampPhysics(wallRestitution, 0.88, 1.02));
      if (postSpeed > 0.05 && postSpeed < minConservedSpeed) {
        const boost = minConservedSpeed / postSpeed;
        newVn *= boost;
        newVt *= boost;
      }
    }

    ball.vx = nx * newVn + tx * newVt;
    ball.vy = ny * newVn + ty * newVt;
    const postCornerSpeed = Math.hypot(ball.vx, ball.vy);
    if (postCornerSpeed > maxAllowedSpeed) {
      const clampRatio = maxAllowedSpeed / postCornerSpeed;
      ball.vx *= clampRatio;
      ball.vy *= clampRatio;
    }
    ball.angularVelocity = clampPhysics((newVt / Math.max(20, ball.radius)) * 18, -34, 34);

    if (result) {
      result.collided = true;
      result.isRoundedCorner = true;
      const tangentSign = newVt >= 0 ? 1 : -1;
      result.cornerTangentX = tx * tangentSign;
      result.cornerTangentY = ty * tangentSign;
      result.cornerTangentialSpeed = Math.max(result.cornerTangentialSpeed ?? 0, Math.abs(newVt));
      const effectiveHitSpeed = Math.max(impactNormalSpeed, Math.abs(newVt) * 0.72);
      const isStrongestHit = effectiveHitSpeed >= result.impactSpeed;
      result.impactSpeed = Math.max(result.impactSpeed, effectiveHitSpeed);
      if (isStrongestHit || !result.hitWall) {
        result.hitWall = primaryWall;
        result.hitX = cornerCx + outX * effectiveCornerR;
        result.hitY = cornerCy + outY * effectiveCornerR;
        result.normalX = nx;
        result.normalY = ny;
        result.inwardAngle = Math.atan2(ny, nx);
      }
    }
    return true;
  }

  // If pushed into a corner while vDotN is near zero, enforce a clean minimum inward separation velocity
  if (vDotN < 1.25) {
    const nudgeVn = 1.25 - vDotN;
    ball.vx += nx * nudgeVn;
    ball.vy += ny * nudgeVn;
  }

  return false;
}

// 4-slot pre-allocated scratch ring for advanceBallWithSweptWalls (zero GC allocations & safe for paired p1/p2 calls)
const _scratchSweptWallHits: SweptWallHit[] = [
  { collided: false, impactSpeed: 0, hitX: 0, hitY: 0, normalX: 0, normalY: 0, inwardAngle: 0, phased: false, hitWall: null },
  { collided: false, impactSpeed: 0, hitX: 0, hitY: 0, normalX: 0, normalY: 0, inwardAngle: 0, phased: false, hitWall: null },
  { collided: false, impactSpeed: 0, hitX: 0, hitY: 0, normalX: 0, normalY: 0, inwardAngle: 0, phased: false, hitWall: null },
  { collided: false, impactSpeed: 0, hitX: 0, hitY: 0, normalX: 0, normalY: 0, inwardAngle: 0, phased: false, hitWall: null },
];
let _scratchSweptWallCursor = 0;

/**
 * Continuous Swept Wall Integration for a single ball during a sub-step.
 * Computes exact wall Time of Impact (TOI) up to 2 reflections per sub-step (corners),
 * guarantees the ball never clips outside ArenaBounds, applies tuned wall restitution
 * and tangential friction, and adds a micro deflection on near-orthogonal bounces to
 * prevent infinite deadlocked horizontal/vertical bounce loops.
 */
export function advanceBallWithSweptWalls(
  ball: PhysicsBodyState,
  subStepScale: number,
  bounds: ArenaBounds,
  wallRestitution: number,
  wallTangentialFriction: number,
  isPhaseShift: boolean
): SweptWallHit {
  const result = _scratchSweptWallHits[_scratchSweptWallCursor];
  _scratchSweptWallCursor = (_scratchSweptWallCursor + 1) & 3;
  result.collided = false;
  result.impactSpeed = 0;
  result.hitX = ball.x;
  result.hitY = ball.y;
  result.normalX = 0;
  result.normalY = 0;
  result.inwardAngle = 0;
  result.phased = false;
  result.hitWall = null;
  result.isRoundedCorner = false;
  result.cornerTangentX = 0;
  result.cornerTangentY = 0;
  result.cornerTangentialSpeed = 0;

  if (ball.isDead || ball.isImmobile) {
    return result;
  }

  const minX = bounds.innerLeft + ball.radius;
  const maxX = bounds.innerRight - ball.radius;
  const minY = bounds.innerTop + ball.radius;
  const maxY = bounds.innerBottom - ball.radius;

  if (isPhaseShift) {
    ball.x += ball.vx * subStepScale;
    ball.y += ball.vy * subStepScale;
    if (ball.x + ball.radius < bounds.innerLeft && ball.vx < 0) {
      ball.x = maxX;
      result.phased = true;
    } else if (ball.x - ball.radius > bounds.innerRight && ball.vx > 0) {
      ball.x = minX;
      result.phased = true;
    }
    if (ball.y + ball.radius < bounds.innerTop && ball.vy < 0) {
      ball.y = maxY;
      result.phased = true;
    } else if (ball.y - ball.radius > bounds.innerBottom && ball.vy > 0) {
      ball.y = minY;
      result.phased = true;
    }
    return result;
  }

  let remainingFraction = 1.0;

  for (let iter = 0; iter < 2 && remainingFraction > 1e-4; iter++) {
    const dx = ball.vx * subStepScale * remainingFraction;
    const dy = ball.vy * subStepScale * remainingFraction;

    let earliestT = 1.0;
    let hitAxis: ArenaWallSide | null = null;

    if (dx < -1e-6 && ball.x + dx < minX) {
      const t = Math.max(0, (minX - ball.x) / dx);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'left';
      }
    } else if (dx > 1e-6 && ball.x + dx > maxX) {
      const t = Math.max(0, (maxX - ball.x) / dx);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'right';
      }
    }

    if (dy < -1e-6 && ball.y + dy < minY) {
      const t = Math.max(0, (minY - ball.y) / dy);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'top';
      }
    } else if (dy > 1e-6 && ball.y + dy > maxY) {
      const t = Math.max(0, (maxY - ball.y) / dy);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'bottom';
      }
    }

    ball.x += dx * earliestT;
    ball.y += dy * earliestT;

    // Check smooth skate-bowl rounded corners before flat wall fallback
    const hitRoundedCorner = resolveRoundedArenaCorner(
      ball,
      bounds,
      wallRestitution,
      wallTangentialFriction,
      result
    );
    if (hitRoundedCorner) {
      remainingFraction *= Math.max(0, 1 - earliestT * 0.85);
      continue;
    }

    if (!hitAxis) {
      break;
    }

    result.collided = true;

    if (hitAxis === 'left' || hitAxis === 'right') {
      const normalSpeed = Math.abs(ball.vx);
      const isStrongestHit = normalSpeed >= result.impactSpeed;
      result.impactSpeed = Math.max(result.impactSpeed, normalSpeed);
      ball.x = hitAxis === 'left' ? minX + 0.25 : maxX - 0.25;
      const reboundVx = Math.max(1.2, Math.abs(ball.vx) * wallRestitution);
      ball.vx = hitAxis === 'left' ? reboundVx : -reboundVx;
      ball.vy *= wallTangentialFriction;
      // Anti-infinite-loop deflection if hitting wall nearly perpendicularly
      if (Math.abs(ball.vy) < 0.4) {
        ball.vy += (ball.y < (minY + maxY) * 0.5 ? 1 : -1) * 0.65;
      }
      ball.angularVelocity = (ball.vy / Math.max(20, ball.radius)) * 18;
      if (isStrongestHit || !result.hitWall) {
        result.hitWall = hitAxis;
        result.hitX = hitAxis === 'left' ? bounds.innerLeft : bounds.innerRight;
        result.hitY = ball.y;
        result.normalX = hitAxis === 'left' ? 1 : -1;
        result.normalY = 0;
        result.inwardAngle = hitAxis === 'left' ? 0 : Math.PI;
      }
    } else {
      const normalSpeed = Math.abs(ball.vy);
      const isStrongestHit = normalSpeed >= result.impactSpeed;
      result.impactSpeed = Math.max(result.impactSpeed, normalSpeed);
      ball.y = hitAxis === 'top' ? minY + 0.25 : maxY - 0.25;
      const reboundVy = Math.max(1.2, Math.abs(ball.vy) * wallRestitution);
      ball.vy = hitAxis === 'top' ? reboundVy : -reboundVy;
      ball.vx *= wallTangentialFriction;
      if (Math.abs(ball.vx) < 0.4) {
        ball.vx += (ball.x < (minX + maxX) * 0.5 ? 1 : -1) * 0.65;
      }
      ball.angularVelocity = (-ball.vx / Math.max(20, ball.radius)) * 18;
      if (isStrongestHit || !result.hitWall) {
        result.hitWall = hitAxis;
        result.hitX = ball.x;
        result.hitY = hitAxis === 'top' ? bounds.innerTop : bounds.innerBottom;
        result.normalX = 0;
        result.normalY = hitAxis === 'top' ? 1 : -1;
        result.inwardAngle = hitAxis === 'top' ? Math.PI / 2 : -Math.PI / 2;
      }
    }

    remainingFraction *= 1 - earliestT;
  }

  // Hard invariant clamp: ball perimeter can never exceed inner arena bounds or rounded corners
  if (ball.x < minX) {
    ball.x = minX + 0.25;
    if (ball.vx < 0) ball.vx = Math.max(1.2, Math.abs(ball.vx) * wallRestitution);
  } else if (ball.x > maxX) {
    ball.x = maxX - 0.25;
    if (ball.vx > 0) ball.vx = -Math.max(1.2, Math.abs(ball.vx) * wallRestitution);
  }
  if (ball.y < minY) {
    ball.y = minY + 0.25;
    if (ball.vy < 0) ball.vy = Math.max(1.2, Math.abs(ball.vy) * wallRestitution);
  } else if (ball.y > maxY) {
    ball.y = maxY - 0.25;
    if (ball.vy > 0) ball.vy = -Math.max(1.2, Math.abs(ball.vy) * wallRestitution);
  }
  resolveRoundedArenaCorner(ball, bounds, wallRestitution, wallTangentialFriction, result);

  // Clamp post-wall velocity so high-speed impacts resolve crisply without tunneling
  const maxWallExitSpeed = PHYSICS_CONFIG.TRAIL_MAX_SPEED * 1.45;
  const postWallSpeed = Math.hypot(ball.vx, ball.vy);
  if (postWallSpeed > maxWallExitSpeed) {
    const scale = maxWallExitSpeed / postWallSpeed;
    ball.vx *= scale;
    ball.vy *= scale;
  }

  return result;
}

// ============================================================================
// DYNAMIC ARENA OBSTACLES (THE NEUTRAL ZONE: PINBALL BUMPER & SPEED PADS)
// ============================================================================

export type ObstacleRetractState = 'active' | 'warning' | 'retracted';

export interface ArenaPinballBumper {
  id: string;
  x: number;
  y: number;
  radius: number;
  restitution: number;
  minBounceSpeed: number;
  flashTimer: number;
  springTimer: number;
  pulseScale: number;
  lastHitNx: number;
  lastHitNy: number;
  color: string;
  retractState: ObstacleRetractState;
  retractTimer: number;
  retractProgress: number;
}

export interface ArenaSpeedPad {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dirX: number;
  dirY: number;
  boostMultiplier: number;
  minExitSpeed: number;
  flashTimer: number;
  streakTimer: number;
  cooldownLeftP1: number;
  cooldownLeftP2: number;
  color: string;
  retractState: ObstacleRetractState;
  retractTimer: number;
  retractProgress: number;
}

export const ARENA_LAYOUT_PRESET_COUNT = 5;

export interface RoundObstacleLayout {
  variant: number;
  presetName: string;
  bumpers: ArenaPinballBumper[];
  bumper: ArenaPinballBumper | null;
  speedPads: ArenaSpeedPad[];
  p1Spawn: { x: number; y: number };
  p2Spawn: { x: number; y: number };
}

export function generateRoundObstacles(
  bounds: ArenaBounds,
  variantOverride?: number,
  rng: () => number = Math.random
): RoundObstacleLayout {
  const w = bounds.innerRight - bounds.innerLeft;
  const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
  const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
  const variant =
    typeof variantOverride === 'number'
      ? Math.abs(Math.floor(variantOverride)) % ARENA_LAYOUT_PRESET_COUNT
      : Math.floor(rng() * ARENA_LAYOUT_PRESET_COUNT);

  const makeBumper = (id: string, x: number, y: number, radius: number = 30): ArenaPinballBumper => ({
    id,
    x,
    y,
    radius,
    restitution: 1.32,
    minBounceSpeed: 12.7,
    flashTimer: 0,
    springTimer: 0,
    pulseScale: 1.0,
    lastHitNx: 1,
    lastHitNy: 0,
    color: '#facc15',
    retractState: 'active',
    retractTimer: 0,
    retractProgress: 0,
  });

  const makePad = (
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    dirX: number,
    dirY: number,
    color: string = '#22d3ee',
    boostMultiplier: number = 1.48,
    minExitSpeed: number = 18.8
  ): ArenaSpeedPad => ({
    id,
    x,
    y,
    width,
    height,
    dirX,
    dirY,
    boostMultiplier,
    minExitSpeed,
    flashTimer: 0,
    streakTimer: 0,
    cooldownLeftP1: 0,
    cooldownLeftP2: 0,
    color,
    retractState: 'active',
    retractTimer: 0,
    retractProgress: 0,
  });

  let presetName = 'CENTER BUMPER';
  let bumpers: ArenaPinballBumper[] = [];
  let speedPads: ArenaSpeedPad[] = [];
  let p1Spawn = { x: bounds.innerLeft + w * 0.22, y: cy };
  let p2Spawn = { x: bounds.innerLeft + w * 0.78, y: cy };

  const h = bounds.innerBottom - bounds.innerTop;
  if (variant === 0) {
    // Preset 0: Classic Center Bumper + symmetric horizontal top/bottom boost rails
    presetName = 'CENTER BUMPER';
    bumpers = [makeBumper('bumper_center', cx, cy, 31)];
    speedPads = [
      makePad('pad_top', cx, cy - h * 0.30, 134, 46, 1, 0, '#22d3ee', 1.48, 18.8),
      makePad('pad_bottom', cx, cy + h * 0.30, 134, 46, -1, 0, '#22d3ee', 1.48, 18.8),
    ];
  } else if (variant === 1) {
    // Preset 1: Dual Offset Bumpers framing an open center snipe corridor + symmetric vertical flank pads
    presetName = 'DUAL OFFSET BUMPERS';
    bumpers = [
      makeBumper('bumper_north', cx, cy - h * 0.20, 27),
      makeBumper('bumper_south', cx, cy + h * 0.20, 27),
    ];
    speedPads = [
      makePad('pad_west_flank', cx - w * 0.33, cy, 46, 124, 0, -1, '#38bdf8', 1.48, 19.0),
      makePad('pad_east_flank', cx + w * 0.33, cy, 46, 124, 0, 1, '#38bdf8', 1.48, 19.0),
    ];
  } else if (variant === 2) {
    // Preset 2: Side Speed Lanes (long outer rail boosts) + slalom center bumper + staggered spawns
    presetName = 'SIDE SPEED LANES';
    bumpers = [makeBumper('bumper_slalom', cx, cy, 29)];
    speedPads = [
      makePad('pad_top_rail', cx, cy - h * 0.33, 178, 44, 1, 0, '#06b6d4', 1.54, 19.8),
      makePad('pad_bottom_rail', cx, cy + h * 0.33, 178, 44, -1, 0, '#06b6d4', 1.54, 19.8),
    ];
    p1Spawn = { x: bounds.innerLeft + w * 0.22, y: cy - h * 0.11 };
    p2Spawn = { x: bounds.innerLeft + w * 0.78, y: cy + h * 0.11 };
  } else if (variant === 3) {
    // Preset 3: Diagonal Twin Bumpers + opposing diagonal speed pads + mirrored spawns
    presetName = 'DIAGONAL TWIN BUMPERS';
    bumpers = [
      makeBumper('bumper_nw', cx - w * 0.15, cy - h * 0.15, 26),
      makeBumper('bumper_se', cx + w * 0.15, cy + h * 0.15, 26),
    ];
    speedPads = [
      makePad('pad_ne', cx + w * 0.19, cy - h * 0.25, 128, 44, -1, 0, '#a855f7', 1.5, 19.2),
      makePad('pad_sw', cx - w * 0.19, cy + h * 0.25, 128, 44, 1, 0, '#a855f7', 1.5, 19.2),
    ];
    p1Spawn = { x: bounds.innerLeft + w * 0.22, y: cy + h * 0.11 };
    p2Spawn = { x: bounds.innerLeft + w * 0.78, y: cy - h * 0.11 };
  } else {
    // Preset 4: Open Duel (zero bumpers, twin flanking speed pads for pure high-velocity curveball duels)
    presetName = 'OPEN DUEL';
    bumpers = [];
    speedPads = [
      makePad('pad_open_top', cx, cy - h * 0.28, 148, 46, 1, 0, '#34d399', 1.52, 19.4),
      makePad('pad_open_bottom', cx, cy + h * 0.28, 148, 46, -1, 0, '#34d399', 1.52, 19.4),
    ];
    p1Spawn = { x: bounds.innerLeft + w * 0.22, y: cy - h * 0.07 };
    p2Spawn = { x: bounds.innerLeft + w * 0.78, y: cy + h * 0.07 };
  }

  return {
    variant,
    presetName,
    bumpers,
    bumper: bumpers[0] ?? null,
    speedPads,
    p1Spawn,
    p2Spawn,
  };
}

/**
 * Enforces strict 10-arena center geometry & obstacle discipline:
 * - `neon_pinball`: 4 outer-quadrant glowing circular bumpers (fixed r = 26px).
 * - `gravity_well`: Zero pinball bumpers (central orbital core with 54px dead-zone only).
 * - `hyper_arena` + the 7 open-center arenas (`cyber_grid`, `volcanic_core`, `cryo_vault`,
 *   `abyssal_tide`, `solar_foundry`, `toxic_reactor`, `zero_g_void`): Completely open centers
 *   with zero physical bumpers for unobstructed tactical play.
 */
export function applyArenaObstacleDiscipline(
  layout: RoundObstacleLayout,
  arenaId: string | null | undefined,
  bounds: ArenaBounds,
  primaryColor?: string
): RoundObstacleLayout {
  if (!arenaId) return layout;

  if (primaryColor) {
    for (let pi = 0; pi < layout.speedPads.length; pi++) {
      layout.speedPads[pi].color = primaryColor;
    }
  }

  if (arenaId === 'neon_pinball') {
    const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
    const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
    const offX = (bounds.innerRight - bounds.innerLeft) * 0.23;
    const offY = (bounds.innerBottom - bounds.innerTop) * 0.23;
    const makeNeonBumper = (
      id: string,
      x: number,
      y: number,
      color: string,
      radius: number = 26
    ): ArenaPinballBumper => ({
      id,
      x,
      y,
      radius,
      restitution: 1.42,
      minBounceSpeed: 11.9,
      flashTimer: 0,
      springTimer: 0,
      pulseScale: 1.0,
      lastHitNx: 1,
      lastHitNy: 0,
      color,
      retractState: 'active',
      retractTimer: 0,
      retractProgress: 0,
    });
    const neonBumpers = [
      makeNeonBumper('neon_bumper_nw', cx - offX, cy - offY, '#c084fc', 26),
      makeNeonBumper('neon_bumper_ne', cx + offX, cy - offY, '#22d3ee', 26),
      makeNeonBumper('neon_bumper_sw', cx - offX, cy + offY, '#22d3ee', 26),
      makeNeonBumper('neon_bumper_se', cx + offX, cy + offY, '#c084fc', 26),
    ];
    return {
      ...layout,
      presetName: 'NEON PINBALL',
      bumpers: neonBumpers,
      bumper: neonBumpers[0] ?? null,
    };
  }

  // Gravity Well uses its central orbital core (54px dead-zone) only;
  // Hyper Arena uses a flat non-blocking center emblem;
  // all remaining 7 arenas keep completely open centers with zero physical bumpers.
  return {
    ...layout,
    bumpers: [],
    bumper: null,
  };
}

export interface BumperCollisionOutcome {
  collided: boolean;
  nx: number;
  ny: number;
  hitX: number;
  hitY: number;
  impactSpeed: number;
}

const _scratchBumperOutcome: BumperCollisionOutcome = {
  collided: false,
  nx: 1,
  ny: 0,
  hitX: 0,
  hitY: 0,
  impactSpeed: 0,
};

export function resolveBallVsPinballBumper(
  ball: PhysicsBodyState,
  bumper: ArenaPinballBumper
): BumperCollisionOutcome {
  if (ball.isDead || ball.isImmobile || bumper.retractState === 'retracted') {
    _scratchBumperOutcome.collided = false;
    _scratchBumperOutcome.nx = 1;
    _scratchBumperOutcome.ny = 0;
    _scratchBumperOutcome.hitX = bumper.x;
    _scratchBumperOutcome.hitY = bumper.y;
    _scratchBumperOutcome.impactSpeed = 0;
    return _scratchBumperOutcome;
  }

  let dx = ball.x - bumper.x;
  let dy = ball.y - bumper.y;
  let dist = Math.hypot(dx, dy);
  const minDist = ball.radius + bumper.radius;

  if (dist >= minDist) {
    _scratchBumperOutcome.collided = false;
    _scratchBumperOutcome.nx = 1;
    _scratchBumperOutcome.ny = 0;
    _scratchBumperOutcome.hitX = bumper.x;
    _scratchBumperOutcome.hitY = bumper.y;
    _scratchBumperOutcome.impactSpeed = 0;
    return _scratchBumperOutcome;
  }

  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  // Push ball completely outside the bumper perimeter with a clean 0.65px separation margin
  ball.x = bumper.x + nx * (minDist + 0.65);
  ball.y = bumper.y + ny * (minDist + 0.65);

  const vDotN = ball.vx * nx + ball.vy * ny;
  const speedBefore = Math.hypot(ball.vx, ball.vy);

  if (vDotN < 0) {
    const e = Math.max(1.15, bumper.restitution);
    ball.vx -= (1 + e) * vDotN * nx;
    ball.vy -= (1 + e) * vDotN * ny;
  } else {
    ball.vx += nx * 6.5;
    ball.vy += ny * 6.5;
  }

  // Ensure crisp pinball pop speed on impact and clamp maximum velocity to prevent multi-bumper tunneling
  const postSpeed = Math.hypot(ball.vx, ball.vy);
  const maxBumperSpeed = PHYSICS_CONFIG.TRAIL_MAX_SPEED * 1.45;
  if (postSpeed < bumper.minBounceSpeed) {
    const scale = bumper.minBounceSpeed / Math.max(0.1, postSpeed);
    ball.vx *= scale;
    ball.vy *= scale;
  } else if (postSpeed > maxBumperSpeed) {
    const scale = maxBumperSpeed / postSpeed;
    ball.vx *= scale;
    ball.vy *= scale;
  }

  if (typeof ball.angularVelocity === 'number') {
    const tangentVel = -ball.vx * ny + ball.vy * nx;
    ball.angularVelocity = (tangentVel / Math.max(20, ball.radius)) * 20;
  }

  _scratchBumperOutcome.collided = true;
  _scratchBumperOutcome.nx = nx;
  _scratchBumperOutcome.ny = ny;
  _scratchBumperOutcome.hitX = bumper.x + nx * bumper.radius;
  _scratchBumperOutcome.hitY = bumper.y + ny * bumper.radius;
  _scratchBumperOutcome.impactSpeed = Math.max(Math.abs(vDotN), speedBefore);
  return _scratchBumperOutcome;
}

export function applySpeedPadBoost(
  ball: PhysicsBodyState,
  pad: ArenaSpeedPad,
  ballSlot: 'p1' | 'p2'
): boolean {
  if (ball.isDead || ball.isImmobile || pad.retractState === 'retracted') return false;
  const cooldown = ballSlot === 'p1' ? pad.cooldownLeftP1 : pad.cooldownLeftP2;
  if (cooldown > 0) return false;

  const halfW = pad.width * 0.5 + ball.radius * 0.48;
  const halfH = pad.height * 0.5 + ball.radius * 0.48;
  if (Math.abs(ball.x - pad.x) > halfW || Math.abs(ball.y - pad.y) > halfH) {
    return false;
  }

  if (ballSlot === 'p1') pad.cooldownLeftP1 = 0.42;
  else pad.cooldownLeftP2 = 0.42;

  const curSpeed = Math.hypot(ball.vx, ball.vy);
  const velDirX = curSpeed > 0.2 ? ball.vx / curSpeed : pad.dirX;
  const velDirY = curSpeed > 0.2 ? ball.vy / curSpeed : pad.dirY;
  // Blend the ball's heading with the pad chevron direction so rolling onto it accelerates cleanly
  const blendX = velDirX * 0.62 + pad.dirX * 0.38;
  const blendY = velDirY * 0.62 + pad.dirY * 0.38;
  const blendMag = Math.hypot(blendX, blendY) || 1;
  const nextSpeed = Math.max(pad.minExitSpeed, curSpeed * pad.boostMultiplier);

  ball.vx = (blendX / blendMag) * nextSpeed;
  ball.vy = (blendY / blendMag) * nextSpeed;

  return true;
}

// ============================================================================
// SPIN DYNAMICS (MAGNUS EFFECT), DEADLOCK CLASH & PERSISTENT MICRO-DEBRIS
// ============================================================================

/**
 * Applies the 2D Magnus lift acceleration perpendicular to velocity:
 *   a_magnus = k_M * (omega x v)  =>  ax = -k_M * omega * vy, ay = +k_M * omega * vx
 * Positive angularVelocity bends the path clockwise (to the right of motion);
 * negative angularVelocity bends it counter-clockwise (to the left of motion).
 */
export function applyMagnusAcceleration(
  body: { vx: number; vy: number; angularVelocity: number },
  subStepScale: number,
  magnusCoeff: number = PHYSICS_TUNING.MAGNUS_COEFFICIENT
): void {
  const omega = body.angularVelocity;
  if (!Number.isFinite(omega) || Math.abs(omega) < 0.15) return;
  const speedSq = body.vx * body.vx + body.vy * body.vy;
  if (speedSq < 0.25) return;

  const ax = -magnusCoeff * omega * body.vy;
  const ay = magnusCoeff * omega * body.vx;
  body.vx += ax * subStepScale;
  body.vy += ay * subStepScale;
}

export interface DeadlockDetectionResult {
  isDeadlock: boolean;
  nx: number;
  ny: number;
  contactX: number;
  contactY: number;
  speed1: number;
  speed2: number;
  closingSpeed: number;
  durationSec: number;
}

const _scratchDeadlockResult: DeadlockDetectionResult = {
  isDeadlock: false,
  nx: 1,
  ny: 0,
  contactX: 0,
  contactY: 0,
  speed1: 0,
  speed2: 0,
  closingSpeed: 0,
  durationSec: 0,
};

/**
 * Detects a high-speed, nearly directly head-on impact (within ~10 degrees of
 * opposing velocity vectors along the collision normal) to trigger Deadlock Clash.
 * Zero per-substep heap allocations via reusable scratch object.
 */
export function detectDeadlockImpact(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState
): DeadlockDetectionResult {
  const dx = b2.x - b1.x;
  const dy = b2.y - b1.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  const contactX = b1.x + nx * b1.radius;
  const contactY = b1.y + ny * b1.radius;

  _scratchDeadlockResult.isDeadlock = false;
  _scratchDeadlockResult.nx = nx;
  _scratchDeadlockResult.ny = ny;
  _scratchDeadlockResult.contactX = contactX;
  _scratchDeadlockResult.contactY = contactY;
  _scratchDeadlockResult.speed1 = 0;
  _scratchDeadlockResult.speed2 = 0;
  _scratchDeadlockResult.closingSpeed = 0;
  _scratchDeadlockResult.durationSec = 0;

  if (b1.isDead || b2.isDead || b1.isImmobile || b2.isImmobile) {
    return _scratchDeadlockResult;
  }

  const speed1 = Math.hypot(b1.vx, b1.vy);
  const speed2 = Math.hypot(b2.vx, b2.vy);
  _scratchDeadlockResult.speed1 = speed1;
  _scratchDeadlockResult.speed2 = speed2;
  if (speed1 < PHYSICS_TUNING.DEADLOCK_MIN_BALL_SPEED || speed2 < PHYSICS_TUNING.DEADLOCK_MIN_BALL_SPEED) {
    return _scratchDeadlockResult;
  }

  const u1x = b1.vx / speed1;
  const u1y = b1.vy / speed1;
  const u2x = b2.vx / speed2;
  const u2y = b2.vy / speed2;

  const velDot = u1x * u2x + u1y * u2y;
  const b1IntoNormal = u1x * nx + u1y * ny;
  const b2IntoNormal = -(u2x * nx + u2y * ny);
  const closingSpeed = (b1.vx - b2.vx) * nx + (b1.vy - b2.vy) * ny;

  const isHeadOn =
    velDot <= PHYSICS_TUNING.DEADLOCK_HEADON_DOT_THRESHOLD &&
    b1IntoNormal >= PHYSICS_TUNING.DEADLOCK_NORMAL_ALIGN_THRESHOLD &&
    b2IntoNormal >= PHYSICS_TUNING.DEADLOCK_NORMAL_ALIGN_THRESHOLD &&
    closingSpeed >= PHYSICS_TUNING.DEADLOCK_MIN_CLOSING_SPEED;

  const intensity = clampPhysics((closingSpeed - 20) / 22, 0, 1);
  const durationSec = 0.65 + intensity * 0.55; // 0.65s - 1.20s grinding climax

  _scratchDeadlockResult.isDeadlock = isHeadOn;
  _scratchDeadlockResult.closingSpeed = closingSpeed;
  _scratchDeadlockResult.durationSec = durationSec;
  return _scratchDeadlockResult;
}

/**
 * Resolves the end of a Deadlock Clash by cleanly separating both balls and
 * violently repelling them at 150% of their entry speed with slight randomized exit angles.
 */
export function resolveDeadlockExplosion(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState,
  nx: number,
  ny: number,
  entrySpeed1: number,
  entrySpeed2: number,
  rng: () => number = Math.random
): void {
  const minDist = b1.radius + b2.radius;
  const midX = (b1.x + b2.x) * 0.5;
  const midY = (b1.y + b2.y) * 0.5;
  const rSum = Math.max(1, minDist);
  const p1Share = b1.radius / rSum;
  const p2Share = b2.radius / rSum;

  b1.x = midX - nx * (minDist * p1Share + 2.0);
  b1.y = midY - ny * (minDist * p1Share + 2.0);
  b2.x = midX + nx * (minDist * p2Share + 2.0);
  b2.y = midY + ny * (minDist * p2Share + 2.0);

  const baseAngle = Math.atan2(ny, nx);
  const jitter1 = (rng() - 0.5) * 0.34; // ~±10° deterministic exit angle
  const jitter2 = (rng() - 0.5) * 0.34;

  const exitSpeed1 = Math.max(18.0, entrySpeed1 * PHYSICS_TUNING.DEADLOCK_EXIT_SPEED_MULT);
  const exitSpeed2 = Math.max(18.0, entrySpeed2 * PHYSICS_TUNING.DEADLOCK_EXIT_SPEED_MULT);

  if (!b1.isImmobile) {
    const outAngle1 = baseAngle + Math.PI + jitter1;
    b1.vx = Math.cos(outAngle1) * exitSpeed1;
    b1.vy = Math.sin(outAngle1) * exitSpeed1;
    b1.angularVelocity = (jitter1 >= 0 ? 1 : -1) * 20;
  }
  if (!b2.isImmobile) {
    const outAngle2 = baseAngle + jitter2;
    b2.vx = Math.cos(outAngle2) * exitSpeed2;
    b2.vy = Math.sin(outAngle2) * exitSpeed2;
    b2.angularVelocity = (jitter2 >= 0 ? -1 : 1) * 20;
  }
}

/**
 * Interactive Micro-Debris collision: scatters persistent floor fragments dynamically
 * when plowed through by a moving ball, subtly nudging the ball's trajectory by a
 * fraction of a degree (~0.25° - 0.65°) without dealing HP damage.
 */
export function resolveBallVsMicroDebris(
  ball: PhysicsBodyState,
  shard: PhysicsBodyState,
  rng: () => number = Math.random
): boolean {
  if (ball.isDead || ball.isImmobile || shard.isDead) return false;
  let dx = shard.x - ball.x;
  let dy = shard.y - ball.y;
  let dist = Math.hypot(dx, dy);
  const minDist = ball.radius + shard.radius;
  if (dist >= minDist) return false;

  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  // Push lightweight debris clear of the ball
  shard.x = ball.x + nx * (minDist + 1.2);
  shard.y = ball.y + ny * (minDist + 1.2);

  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const tx = -ny;
  const ty = nx;
  const tangentSign = ball.vx * tx + ball.vy * ty >= 0 ? 1 : -1;

  // Transfer kinetic scatter impulse + intense tumble spin to the shard
  const scatterSpeed = Math.max(3.5, ballSpeed * 0.85);
  shard.vx = nx * scatterSpeed + tx * tangentSign * (2.0 + rng() * 3.0);
  shard.vy = ny * scatterSpeed + ty * tangentSign * (2.0 + rng() * 3.0);
  shard.angularVelocity = tangentSign * (14 + rng() * 14);

  // Micro-deflect the ball's trajectory by a fraction of a degree (0.25° - 0.65°)
  if (ballSpeed > 1.2) {
    const deflectRad = -tangentSign * (0.0045 + rng() * 0.0065);
    const cosD = Math.cos(deflectRad);
    const sinD = Math.sin(deflectRad);
    const nvx = (ball.vx * cosD - ball.vy * sinD) * 0.996;
    const nvy = (ball.vx * sinD + ball.vy * cosD) * 0.996;
    ball.vx = nvx;
    ball.vy = nvy;
  }

  return true;
}

// ============================================================================
// ANTI-STUCK WATCHDOG & ANTI-STALL ARENA PULSE FAILSAFES
// ============================================================================

/**
 * Physics Watchdog: detects if a ball is wedged/overlapping between the Pinball Bumper
 * and an arena wall (or deeply intersecting the bumper), cleanly separates the ball
 * along an unobstructed escape vector, and injects an outward impulse.
 */
export function resolveAntiStuckWatchdog(
  ball: PhysicsBodyState,
  bumperOrBumpers: ArenaPinballBumper | ArenaPinballBumper[] | null,
  bounds: ArenaBounds,
  isPhaseShift: boolean = false
): boolean {
  if (ball.isDead || ball.isImmobile || isPhaseShift) return false;

  const minX = bounds.innerLeft + ball.radius;
  const maxX = bounds.innerRight - ball.radius;
  const minY = bounds.innerTop + ball.radius;
  const maxY = bounds.innerBottom - ball.radius;

  const nearLeft = ball.x <= minX + 2.5;
  const nearRight = ball.x >= maxX - 2.5;
  const nearTop = ball.y <= minY + 2.5;
  const nearBottom = ball.y >= maxY - 2.5;
  const touchingWall = nearLeft || nearRight || nearTop || nearBottom;

  const bumperCount = Array.isArray(bumperOrBumpers)
    ? bumperOrBumpers.length
    : bumperOrBumpers
    ? 1
    : 0;

  // Case 1: Wedged simultaneously against any active bumper AND an arena wall, or deeply embedded in a bumper
  for (let i = 0; i < bumperCount; i++) {
    const bumper = Array.isArray(bumperOrBumpers)
      ? bumperOrBumpers[i]
      : (bumperOrBumpers as ArenaPinballBumper);
    if (bumper.retractState === 'retracted') continue;
    const dx = ball.x - bumper.x;
    const dy = ball.y - bumper.y;
    const dist = Math.hypot(dx, dy);
    const minBumperDist = ball.radius + bumper.radius;
    const bumperOverlap = minBumperDist - dist;

    if ((bumperOverlap > -1.5 && touchingWall) || bumperOverlap > 3.5) {
      let wallNx = 0;
      let wallNy = 0;
      if (nearLeft) wallNx += 1;
      if (nearRight) wallNx -= 1;
      if (nearTop) wallNy += 1;
      if (nearBottom) wallNy -= 1;

      const bumpNx = dist > 1e-4 ? dx / dist : 1;
      const bumpNy = dist > 1e-4 ? dy / dist : 0;

      // Combine wall inward normal & bumper outward normal; if opposing, pick lateral tangent toward arena center
      let escX = bumpNx + wallNx;
      let escY = bumpNy + wallNy;
      let escMag = Math.hypot(escX, escY);
      if (escMag < 0.25) {
        const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
        const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
        const tx = -bumpNy;
        const ty = bumpNx;
        const sideSign = (cx - ball.x) * tx + (cy - ball.y) * ty >= 0 ? 1 : -1;
        escX = tx * sideSign;
        escY = ty * sideSign;
        escMag = Math.hypot(escX, escY) || 1;
      }
      escX /= escMag;
      escY /= escMag;

      ball.x = clampPhysics(bumper.x + bumpNx * (minBumperDist + 3.0) + escX * 4.0, minX + 1, maxX - 1);
      ball.y = clampPhysics(bumper.y + bumpNy * (minBumperDist + 3.0) + escY * 4.0, minY + 1, maxY - 1);

      const escapeSpeed = Math.max(Math.hypot(ball.vx, ball.vy), PHYSICS_CONFIG.WEDGE_SEPARATION_SPEED);
      ball.vx = escX * escapeSpeed;
      ball.vy = escY * escapeSpeed;
      return true;
    }
  }

  // Case 2: Corner trap clamp where both axes hit wall bounds with near-zero velocity
  const inCorner = (nearLeft || nearRight) && (nearTop || nearBottom);
  if (inCorner && Math.hypot(ball.vx, ball.vy) < PHYSICS_CONFIG.STALL_SPEED_THRESHOLD * 0.65) {
    const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
    const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
    const toCx = cx - ball.x;
    const toCy = cy - ball.y;
    const mag = Math.hypot(toCx, toCy) || 1;
    ball.x = clampPhysics(ball.x + (toCx / mag) * 3.5, minX + 1, maxX - 1);
    ball.y = clampPhysics(ball.y + (toCy / mag) * 3.5, minY + 1, maxY - 1);
    ball.vx = (toCx / mag) * PHYSICS_CONFIG.WEDGE_SEPARATION_SPEED;
    ball.vy = (toCy / mag) * PHYSICS_CONFIG.WEDGE_SEPARATION_SPEED;
    return true;
  }

  return false;
}

/**
 * Anti-Stall Arena Pulse: nudges both balls smoothly back toward the arena center
 * with slight opposing tangential twist whenever a rally stalls below playable velocity.
 */
export function applyArenaStallPulse(
  b1: PhysicsBodyState,
  b2: PhysicsBodyState,
  bounds: ArenaBounds
): { centerX: number; centerY: number } {
  const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
  const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
  const pulseSpeed = PHYSICS_CONFIG.ARENA_PULSE_SPEED;

  const nudgeBall = (b: PhysicsBodyState, tangentTwist: number) => {
    if (b.isDead || b.isImmobile) return;
    let dx = cx - b.x;
    let dy = cy - b.y;
    let dist = Math.hypot(dx, dy);
    if (dist < 12) {
      dx = tangentTwist > 0 ? 1 : -1;
      dy = 0.4 * tangentTwist;
      dist = Math.hypot(dx, dy) || 1;
    }
    const nx = dx / dist;
    const ny = dy / dist;
    const tx = -ny * tangentTwist;
    const ty = nx * tangentTwist;
    const vxDir = nx * 0.88 + tx * 0.28;
    const vyDir = ny * 0.88 + ty * 0.28;
    const vMag = Math.hypot(vxDir, vyDir) || 1;
    const targetSpeed = Math.max(Math.hypot(b.vx, b.vy), pulseSpeed);
    b.vx = (vxDir / vMag) * targetSpeed;
    b.vy = (vyDir / vMag) * targetSpeed;
  };

  nudgeBall(b1, 1);
  nudgeBall(b2, -1);
  return { centerX: cx, centerY: cy };
}

// ============================================================================
// ============================================================================
// FIRST-BOUNCE & CURVE TRAJECTORY PREVIEW (ZERO-ALLOCATION FORWARD MICRO-SIM)
// ============================================================================

export const AIM_PREVIEW_MAX_PRIMARY_POINTS = 40;
export const AIM_PREVIEW_MAX_BOUNCE_POINTS = 18;
export const AIM_PREVIEW_MAX_BOUNCE2_POINTS = 14;

export interface AimTrajectoryPreview {
  primaryX: Float32Array;
  primaryY: Float32Array;
  primaryCount: number;
  bounceX: Float32Array;
  bounceY: Float32Array;
  bounceCount: number;
  bounce2X: Float32Array;
  bounce2Y: Float32Array;
  bounce2Count: number;
  hitType: 'wall' | 'bumper' | 'opponent' | 'none';
  hit2Type: 'wall' | 'bumper' | 'opponent' | 'none';
  hitIsCorner: boolean;
  impactX: number;
  impactY: number;
  impact2X: number;
  impact2Y: number;
  impactNormalX: number;
  impactNormalY: number;
  bounceDirX: number;
  bounceDirY: number;
  isCurved: boolean;
}

// Module-level zero-allocation scratch buffers reused every animation frame (primary + alt comparison slot)
const _scratchAimPrimaryX = new Float32Array(AIM_PREVIEW_MAX_PRIMARY_POINTS);
const _scratchAimPrimaryY = new Float32Array(AIM_PREVIEW_MAX_PRIMARY_POINTS);
const _scratchAimBounceX = new Float32Array(AIM_PREVIEW_MAX_BOUNCE_POINTS);
const _scratchAimBounceY = new Float32Array(AIM_PREVIEW_MAX_BOUNCE_POINTS);
const _scratchAimBounce2X = new Float32Array(AIM_PREVIEW_MAX_BOUNCE2_POINTS);
const _scratchAimBounce2Y = new Float32Array(AIM_PREVIEW_MAX_BOUNCE2_POINTS);
const _scratchAimPrimaryXAlt = new Float32Array(AIM_PREVIEW_MAX_PRIMARY_POINTS);
const _scratchAimPrimaryYAlt = new Float32Array(AIM_PREVIEW_MAX_PRIMARY_POINTS);
const _scratchAimBounceXAlt = new Float32Array(AIM_PREVIEW_MAX_BOUNCE_POINTS);
const _scratchAimBounceYAlt = new Float32Array(AIM_PREVIEW_MAX_BOUNCE_POINTS);
const _scratchAimBounce2XAlt = new Float32Array(AIM_PREVIEW_MAX_BOUNCE2_POINTS);
const _scratchAimBounce2YAlt = new Float32Array(AIM_PREVIEW_MAX_BOUNCE2_POINTS);
const _scratchAimSim = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  angularVelocity: 0,
};
const _scratchAimPreview: AimTrajectoryPreview = {
  primaryX: _scratchAimPrimaryX,
  primaryY: _scratchAimPrimaryY,
  primaryCount: 0,
  bounceX: _scratchAimBounceX,
  bounceY: _scratchAimBounceY,
  bounceCount: 0,
  bounce2X: _scratchAimBounce2X,
  bounce2Y: _scratchAimBounce2Y,
  bounce2Count: 0,
  hitType: 'none',
  hit2Type: 'none',
  hitIsCorner: false,
  impactX: 0,
  impactY: 0,
  impact2X: 0,
  impact2Y: 0,
  impactNormalX: 0,
  impactNormalY: 0,
  bounceDirX: 1,
  bounceDirY: 0,
  isCurved: false,
};
const _scratchAimPreviewAlt: AimTrajectoryPreview = {
  primaryX: _scratchAimPrimaryXAlt,
  primaryY: _scratchAimPrimaryYAlt,
  primaryCount: 0,
  bounceX: _scratchAimBounceXAlt,
  bounceY: _scratchAimBounceYAlt,
  bounceCount: 0,
  bounce2X: _scratchAimBounce2XAlt,
  bounce2Y: _scratchAimBounce2YAlt,
  bounce2Count: 0,
  hitType: 'none',
  hit2Type: 'none',
  hitIsCorner: false,
  impactX: 0,
  impactY: 0,
  impact2X: 0,
  impact2Y: 0,
  impactNormalX: 0,
  impactNormalY: 0,
  bounceDirX: 1,
  bounceDirY: 0,
  isCurved: false,
};
const _singleBumperScratch: ArenaPinballBumper[] = [];

/**
 * Zero-allocation Launch Phase forward micro-simulation (~34 virtual steps) using the
 * ball's actual archetype mass, floor/aerodynamic drag, wall restitution, and Magnus curve modifier.
 * Supports an optional configOverride & alternate scratch buffer for Ball Lab Slot A vs. Slot B comparison.
 */
export function computeAimTrajectoryPreview(
  startX: number,
  startY: number,
  angle: number,
  ballRadius: number,
  launchSpin: number,
  bounds: ArenaBounds,
  bumperOrBumpers: ArenaPinballBumper | ArenaPinballBumper[] | null,
  launchSpeed: number = PHYSICS_CONFIG.NORMAL_BASE_SPEED,
  magnusMult: number = 1.0,
  massMult: number = 1.0,
  floorFriction: number = PHYSICS_CONFIG.BASE_FLOOR_FRICTION,
  wallRestitution: number = PHYSICS_CONFIG.BASE_WALL_RESTITUTION,
  configOverride?: Partial<PhysicsConfig>,
  useAltBuffer: boolean = false,
  opponentBody?: { x: number; y: number; radius: number; isDead?: boolean } | null
): AimTrajectoryPreview {
  const outPrimaryX = useAltBuffer ? _scratchAimPrimaryXAlt : _scratchAimPrimaryX;
  const outPrimaryY = useAltBuffer ? _scratchAimPrimaryYAlt : _scratchAimPrimaryY;
  const outBounceX = useAltBuffer ? _scratchAimBounceXAlt : _scratchAimBounceX;
  const outBounceY = useAltBuffer ? _scratchAimBounceYAlt : _scratchAimBounceY;
  const outBounce2X = useAltBuffer ? _scratchAimBounce2XAlt : _scratchAimBounce2X;
  const outBounce2Y = useAltBuffer ? _scratchAimBounce2YAlt : _scratchAimBounce2Y;
  const outPreview = useAltBuffer ? _scratchAimPreviewAlt : _scratchAimPreview;
  const cfgMagnusCoeff = configOverride?.MAGNUS_COEFFICIENT ?? PHYSICS_CONFIG.MAGNUS_COEFFICIENT;
  const cfgCornerRadius = configOverride?.ARENA_CORNER_RADIUS ?? PHYSICS_CONFIG.ARENA_CORNER_RADIUS;
  const cfgSpinDrag = configOverride?.SPIN_DRAG_PER_STEP ?? PHYSICS_CONFIG.SPIN_DRAG_PER_STEP;
  const cfgAeroDrag = configOverride?.AERO_DRAG_COEFFICIENT ?? PHYSICS_CONFIG.AERO_DRAG_COEFFICIENT;
  const minX = bounds.innerLeft + ballRadius;
  const maxX = bounds.innerRight - ballRadius;
  const minY = bounds.innerTop + ballRadius;
  const maxY = bounds.innerBottom - ballRadius;

  let bumperList: ArenaPinballBumper[];
  let bumperCount = 0;
  if (Array.isArray(bumperOrBumpers)) {
    bumperList = bumperOrBumpers;
    bumperCount = bumperOrBumpers.length;
  } else if (bumperOrBumpers) {
    _singleBumperScratch[0] = bumperOrBumpers;
    bumperList = _singleBumperScratch;
    bumperCount = 1;
  } else {
    bumperList = _singleBumperScratch;
    bumperCount = 0;
  }

  const isCurved = Math.abs(launchSpin) >= 1.8;
  const safeMass = clampPhysics(Number.isFinite(massMult) ? massMult : 1.0, 0.72, 1.45);
  // Heavier archetypes resist lateral Magnus drift subtly while light archetypes carve sharper
  const massCurveFactor = 1 / Math.pow(safeMass, 0.22);
  const effectiveMagnus =
    cfgMagnusCoeff * clampPhysics(magnusMult, 0.5, 2.2) * massCurveFactor;
  const effectiveFriction = clampPhysics(
    Number.isFinite(floorFriction) ? floorFriction : PHYSICS_CONFIG.BASE_FLOOR_FRICTION,
    0.985,
    0.9996
  );
  const effectiveWallRest = clampPhysics(
    Number.isFinite(wallRestitution) ? wallRestitution : PHYSICS_CONFIG.BASE_WALL_RESTITUTION,
    0.72,
    1.18
  );

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const startEdgeX = startX + cosA * (ballRadius + 6);
  const startEdgeY = startY + sinA * (ballRadius + 6);

  let pCount = 0;
  outPrimaryX[pCount] = startEdgeX;
  outPrimaryY[pCount] = startEdgeY;
  pCount++;

  _scratchAimSim.x = startX;
  _scratchAimSim.y = startY;
  _scratchAimSim.vx = cosA * launchSpeed;
  _scratchAimSim.vy = sinA * launchSpeed;
  _scratchAimSim.angularVelocity = isCurved ? launchSpin : 0;

  let hitType: 'wall' | 'bumper' | 'opponent' | 'none' = 'none';
  let hitIsCorner = false;
  let hitBumperRestitution = 1.32;
  let impactX = startEdgeX;
  let impactY = startEdgeY;
  let impactNormalX = 0;
  let impactNormalY = 0;
  const hasOpp = Boolean(opponentBody && !opponentBody.isDead && opponentBody.radius > 0);
  const oppX = hasOpp ? (opponentBody as { x: number }).x : 0;
  const oppY = hasOpp ? (opponentBody as { y: number }).y : 0;
  const oppHitDist = hasOpp ? ballRadius + (opponentBody as { radius: number }).radius : 0;

  const effCornerR = clampPhysics(
    cfgCornerRadius,
    0,
    Math.min(
      (bounds.innerRight - bounds.innerLeft) * 0.32,
      (bounds.innerBottom - bounds.innerTop) * 0.32
    )
  );
  const innerArcR = effCornerR - ballRadius;
  const leftCx = bounds.innerLeft + effCornerR;
  const rightCx = bounds.innerRight - effCornerR;
  const topCy = bounds.innerTop + effCornerR;
  const bottomCy = bounds.innerBottom - effCornerR;

  // 34 lightweight micro-steps (~1.25 scale => ~22px per step, covering full arena cleanly)
  const stepScale = 1.24;
  const maxPrimarySteps = 34;

  const stepSimFriction = (scale: number) => {
    const lin = Math.pow(effectiveFriction, scale);
    _scratchAimSim.vx *= lin;
    _scratchAimSim.vy *= lin;
    const spd = Math.hypot(_scratchAimSim.vx, _scratchAimSim.vy);
    if (spd > launchSpeed && launchSpeed > 0.1) {
      const excessNorm = (spd - launchSpeed) / launchSpeed;
      const aeroFactor = 1 / (1 + cfgAeroDrag * excessNorm * excessNorm * scale);
      _scratchAimSim.vx *= aeroFactor;
      _scratchAimSim.vy *= aeroFactor;
    }
  };

  for (let i = 0; i < maxPrimarySteps; i++) {
    const prevX = _scratchAimSim.x;
    const prevY = _scratchAimSim.y;

    // Apply actual archetype aerodynamic floor drag + Magnus curve acceleration
    stepSimFriction(stepScale);
    if (isCurved) {
      applyMagnusAcceleration(_scratchAimSim, stepScale, effectiveMagnus);
      _scratchAimSim.angularVelocity *= Math.pow(cfgSpinDrag, stepScale);
    }

    const nextX = prevX + _scratchAimSim.vx * stepScale;
    const nextY = prevY + _scratchAimSim.vy * stepScale;

    let earliestT = 1.0;
    let candidateHit: 'wall' | 'bumper' | 'opponent' | 'none' = 'none';
    let candidateCorner = false;
    let candNx = 0;
    let candNy = 0;
    let candBumperRest = 1.32;

    const segDx = nextX - prevX;
    const segDy = nextY - prevY;
    const a = segDx * segDx + segDy * segDy;

    // 0. Analytical swept circle-vs-opponent intersection
    if (hasOpp && a > 1e-6) {
      const toOppX = prevX - oppX;
      const toOppY = prevY - oppY;
      const b = 2 * (toOppX * segDx + toOppY * segDy);
      const c = toOppX * toOppX + toOppY * toOppY - oppHitDist * oppHitDist;
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const tO = (-b - Math.sqrt(disc)) / (2 * a);
        if (tO >= 0 && tO <= 1 && tO < earliestT) {
          earliestT = tO;
          candidateHit = 'opponent';
          candidateCorner = false;
          const hx = prevX + segDx * tO;
          const hy = prevY + segDy * tO;
          const oDist = Math.hypot(hx - oppX, hy - oppY) || 1;
          candNx = (hx - oppX) / oDist;
          candNy = (hy - oppY) / oDist;
        }
      }
    }

    // 1. Analytical swept circle-vs-bumper intersection
    if (a > 1e-6) {
      for (let bi = 0; bi < bumperCount; bi++) {
        const bumper = bumperList[bi];
        if (!bumper || bumper.retractState === 'retracted') continue;
        const bumperHitDist = ballRadius + bumper.radius;
        const toBumperX = prevX - bumper.x;
        const toBumperY = prevY - bumper.y;
        const b = 2 * (toBumperX * segDx + toBumperY * segDy);
        const c = toBumperX * toBumperX + toBumperY * toBumperY - bumperHitDist * bumperHitDist;
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          const tB = (-b - Math.sqrt(disc)) / (2 * a);
          if (tB >= 0 && tB <= 1 && tB < earliestT) {
            earliestT = tB;
            candidateHit = 'bumper';
            candidateCorner = false;
            candBumperRest = bumper.restitution;
            const hx = prevX + segDx * tB;
            const hy = prevY + segDy * tB;
            const bDist = Math.hypot(hx - bumper.x, hy - bumper.y) || 1;
            candNx = (hx - bumper.x) / bDist;
            candNy = (hy - bumper.y) / bDist;
          }
        }
      }
    }

    // 2. Rounded skate-bowl arena corners
    if (innerArcR > 2) {
      let cCx = 0;
      let cCy = 0;
      let inCorner = false;
      if (nextX < leftCx && nextY < topCy) {
        cCx = leftCx;
        cCy = topCy;
        inCorner = true;
      } else if (nextX > rightCx && nextY < topCy) {
        cCx = rightCx;
        cCy = topCy;
        inCorner = true;
      } else if (nextX < leftCx && nextY > bottomCy) {
        cCx = leftCx;
        cCy = bottomCy;
        inCorner = true;
      } else if (nextX > rightCx && nextY > bottomCy) {
        cCx = rightCx;
        cCy = bottomCy;
        inCorner = true;
      }
      if (inCorner) {
        const ox = nextX - cCx;
        const oy = nextY - cCy;
        const dC = Math.hypot(ox, oy);
        if (dC > innerArcR && dC > 1e-4) {
          const prevDist = Math.hypot(prevX - cCx, prevY - cCy);
          const tC = clampPhysics((innerArcR - prevDist) / Math.max(1e-4, dC - prevDist), 0, 1);
          if (tC < earliestT) {
            earliestT = tC;
            candidateHit = 'wall';
            candidateCorner = true;
            const hx = prevX + segDx * tC;
            const hy = prevY + segDy * tC;
            const hDist = Math.hypot(hx - cCx, hy - cCy) || 1;
            candNx = -(hx - cCx) / hDist;
            candNy = -(hy - cCy) / hDist;
          }
        }
      }
    }

    // 3. Flat arena perimeter walls
    if (segDx < -1e-6 && nextX < minX) {
      const tW = Math.max(0, (minX - prevX) / segDx);
      if (tW < earliestT) {
        earliestT = tW;
        candidateHit = 'wall';
        candidateCorner = false;
        candNx = 1;
        candNy = 0;
      }
    } else if (segDx > 1e-6 && nextX > maxX) {
      const tW = Math.max(0, (maxX - prevX) / segDx);
      if (tW < earliestT) {
        earliestT = tW;
        candidateHit = 'wall';
        candidateCorner = false;
        candNx = -1;
        candNy = 0;
      }
    }

    if (segDy < -1e-6 && nextY < minY) {
      const tW = Math.max(0, (minY - prevY) / segDy);
      if (tW < earliestT) {
        earliestT = tW;
        candidateHit = 'wall';
        candidateCorner = false;
        candNx = 0;
        candNy = 1;
      }
    } else if (segDy > 1e-6 && nextY > maxY) {
      const tW = Math.max(0, (maxY - prevY) / segDy);
      if (tW < earliestT) {
        earliestT = tW;
        candidateHit = 'wall';
        candidateCorner = false;
        candNx = 0;
        candNy = -1;
      }
    }

    if (candidateHit !== 'none') {
      _scratchAimSim.x = prevX + segDx * earliestT;
      _scratchAimSim.y = prevY + segDy * earliestT;
      hitType = candidateHit;
      hitIsCorner = candidateCorner;
      hitBumperRestitution = candBumperRest;
      impactX = _scratchAimSim.x;
      impactY = _scratchAimSim.y;
      impactNormalX = candNx;
      impactNormalY = candNy;
      if (pCount < AIM_PREVIEW_MAX_PRIMARY_POINTS) {
        outPrimaryX[pCount] = impactX;
        outPrimaryY[pCount] = impactY;
        pCount++;
      }
      break;
    }

    _scratchAimSim.x = nextX;
    _scratchAimSim.y = nextY;
    if (pCount < AIM_PREVIEW_MAX_PRIMARY_POINTS - 1) {
      outPrimaryX[pCount] = _scratchAimSim.x;
      outPrimaryY[pCount] = _scratchAimSim.y;
      pCount++;
    }
    impactX = _scratchAimSim.x;
    impactY = _scratchAimSim.y;
  }

  // 4. First-Bounce & Second-Bounce Reflection Vectors (up to 3 total segments / 2 wall bounces, zero-GC)
  let bCount = 0;
  let b2Count = 0;
  let hit2Type: 'wall' | 'bumper' | 'opponent' | 'none' = 'none';
  let impact2X = impactX;
  let impact2Y = impactY;
  let bounceDirX = cosA;
  let bounceDirY = sinA;

  if (hitType === 'wall' || hitType === 'bumper') {
    const vDotN = _scratchAimSim.vx * impactNormalX + _scratchAimSim.vy * impactNormalY;
    const bounceRest = hitType === 'bumper' ? Math.max(1.15, hitBumperRestitution) : effectiveWallRest;
    if (vDotN < 0) {
      _scratchAimSim.vx -= (1 + bounceRest) * vDotN * impactNormalX;
      _scratchAimSim.vy -= (1 + bounceRest) * vDotN * impactNormalY;
    }
    const postSpd = Math.hypot(_scratchAimSim.vx, _scratchAimSim.vy) || 1;
    bounceDirX = _scratchAimSim.vx / postSpd;
    bounceDirY = _scratchAimSim.vy / postSpd;

    // Dampen post-bounce spin for realistic reflected arc preview
    _scratchAimSim.angularVelocity *= 0.62;
    outBounceX[bCount] = impactX;
    outBounceY[bCount] = impactY;
    bCount++;

    const maxBounceDist = 260;
    const bounceStepScale = 0.88;
    let traveled = 0;
    let hit2Nx = 0;
    let hit2Ny = 0;
    let hit2BumperRest = 1.32;

    for (let j = 0; j < AIM_PREVIEW_MAX_BOUNCE_POINTS - 1 && traveled < maxBounceDist; j++) {
      const bPrevX = _scratchAimSim.x;
      const bPrevY = _scratchAimSim.y;
      stepSimFriction(bounceStepScale);
      if (isCurved) {
        applyMagnusAcceleration(_scratchAimSim, bounceStepScale, effectiveMagnus);
        _scratchAimSim.angularVelocity *= Math.pow(cfgSpinDrag, bounceStepScale);
      }
      const bx = bPrevX + _scratchAimSim.vx * bounceStepScale;
      const by = bPrevY + _scratchAimSim.vy * bounceStepScale;
      const bDx = bx - bPrevX;
      const bDy = by - bPrevY;
      const bA = bDx * bDx + bDy * bDy;
      traveled += Math.sqrt(bA);

      let secT = 2.0;
      let secHit: 'wall' | 'bumper' | 'opponent' | 'none' = 'none';
      let sNx = 0;
      let sNy = 0;
      let sBmpRest = 1.32;

      if (hasOpp && bA > 1e-6) {
        const toOppX = bPrevX - oppX;
        const toOppY = bPrevY - oppY;
        const bb = 2 * (toOppX * bDx + toOppY * bDy);
        const cc = toOppX * toOppX + toOppY * toOppY - oppHitDist * oppHitDist;
        const disc = bb * bb - 4 * bA * cc;
        if (disc >= 0) {
          const tO = (-bb - Math.sqrt(disc)) / (2 * bA);
          if (tO >= 0 && tO <= 1 && tO < secT) {
            secT = tO;
            secHit = 'opponent';
            const hx = bPrevX + bDx * tO;
            const hy = bPrevY + bDy * tO;
            const oDist = Math.hypot(hx - oppX, hy - oppY) || 1;
            sNx = (hx - oppX) / oDist;
            sNy = (hy - oppY) / oDist;
          }
        }
      }

      if (bA > 1e-6) {
        for (let bi = 0; bi < bumperCount; bi++) {
          const bmp = bumperList[bi];
          if (!bmp || bmp.retractState === 'retracted') continue;
          const sumR = ballRadius + bmp.radius;
          const toBx = bPrevX - bmp.x;
          const toBy = bPrevY - bmp.y;
          const bb = 2 * (toBx * bDx + toBy * bDy);
          const cc = toBx * toBx + toBy * toBy - sumR * sumR;
          const disc = bb * bb - 4 * bA * cc;
          if (disc >= 0) {
            const tB = (-bb - Math.sqrt(disc)) / (2 * bA);
            if (tB >= 0 && tB <= 1 && tB < secT) {
              secT = tB;
              secHit = 'bumper';
              const hx = bPrevX + bDx * tB;
              const hy = bPrevY + bDy * tB;
              const bDist = Math.hypot(hx - bmp.x, hy - bmp.y) || 1;
              sNx = (hx - bmp.x) / bDist;
              sNy = (hy - bmp.y) / bDist;
              sBmpRest = bmp.restitution;
            }
          }
        }
      }

      if (bDx < -1e-6 && bx < minX) {
        const tW = Math.max(0, (minX - bPrevX) / bDx);
        if (tW < secT) { secT = tW; secHit = 'wall'; sNx = 1; sNy = 0; }
      } else if (bDx > 1e-6 && bx > maxX) {
        const tW = Math.max(0, (maxX - bPrevX) / bDx);
        if (tW < secT) { secT = tW; secHit = 'wall'; sNx = -1; sNy = 0; }
      }
      if (bDy < -1e-6 && by < minY) {
        const tW = Math.max(0, (minY - bPrevY) / bDy);
        if (tW < secT) { secT = tW; secHit = 'wall'; sNx = 0; sNy = 1; }
      } else if (bDy > 1e-6 && by > maxY) {
        const tW = Math.max(0, (maxY - bPrevY) / bDy);
        if (tW < secT) { secT = tW; secHit = 'wall'; sNx = 0; sNy = -1; }
      }

      if (secHit !== 'none') {
        impact2X = clampPhysics(bPrevX + bDx * secT, minX, maxX);
        impact2Y = clampPhysics(bPrevY + bDy * secT, minY, maxY);
        _scratchAimSim.x = impact2X;
        _scratchAimSim.y = impact2Y;
        hit2Type = secHit;
        hit2Nx = sNx;
        hit2Ny = sNy;
        hit2BumperRest = sBmpRest;
        outBounceX[bCount] = impact2X;
        outBounceY[bCount] = impact2Y;
        bCount++;
        break;
      }

      _scratchAimSim.x = bx;
      _scratchAimSim.y = by;
      outBounceX[bCount] = bx;
      outBounceY[bCount] = by;
      bCount++;
    }

    // 5. Third segment (2nd wall/bumper bounce tail fading cleanly to 0)
    if (hit2Type === 'wall' || hit2Type === 'bumper') {
      const vDotN2 = _scratchAimSim.vx * hit2Nx + _scratchAimSim.vy * hit2Ny;
      const b2Rest = hit2Type === 'bumper' ? Math.max(1.1, hit2BumperRest) : effectiveWallRest;
      if (vDotN2 < 0) {
        _scratchAimSim.vx -= (1 + b2Rest) * vDotN2 * hit2Nx;
        _scratchAimSim.vy -= (1 + b2Rest) * vDotN2 * hit2Ny;
      }
      _scratchAimSim.angularVelocity *= 0.6;
      outBounce2X[b2Count] = impact2X;
      outBounce2Y[b2Count] = impact2Y;
      b2Count++;

      const maxBounce2Dist = 130;
      const b2StepScale = 0.68;
      let traveled2 = 0;
      for (let k = 0; k < AIM_PREVIEW_MAX_BOUNCE2_POINTS - 1 && traveled2 < maxBounce2Dist; k++) {
        stepSimFriction(b2StepScale);
        if (isCurved) {
          applyMagnusAcceleration(_scratchAimSim, b2StepScale, effectiveMagnus);
          _scratchAimSim.angularVelocity *= Math.pow(cfgSpinDrag, b2StepScale);
        }
        const bx2 = _scratchAimSim.x + _scratchAimSim.vx * b2StepScale;
        const by2 = _scratchAimSim.y + _scratchAimSim.vy * b2StepScale;
        traveled2 += Math.hypot(bx2 - _scratchAimSim.x, by2 - _scratchAimSim.y);
        const hitEnd =
          bx2 <= minX ||
          bx2 >= maxX ||
          by2 <= minY ||
          by2 >= maxY ||
          (hasOpp && Math.hypot(bx2 - oppX, by2 - oppY) <= oppHitDist);
        outBounce2X[b2Count] = clampPhysics(bx2, minX, maxX);
        outBounce2Y[b2Count] = clampPhysics(by2, minY, maxY);
        b2Count++;
        if (hitEnd) break;
        _scratchAimSim.x = bx2;
        _scratchAimSim.y = by2;
      }
    }
  }

  outPreview.primaryCount = pCount;
  outPreview.bounceCount = bCount;
  outPreview.bounce2Count = b2Count;
  outPreview.hitType = hitType;
  outPreview.hit2Type = hit2Type;
  outPreview.hitIsCorner = hitIsCorner;
  outPreview.impactX = impactX;
  outPreview.impactY = impactY;
  outPreview.impact2X = impact2X;
  outPreview.impact2Y = impact2Y;
  outPreview.impactNormalX = impactNormalX;
  outPreview.impactNormalY = impactNormalY;
  outPreview.bounceDirX = bounceDirX;
  outPreview.bounceDirY = bounceDirY;
  outPreview.isCurved = isCurved;
  return outPreview;
}

/**
 * Serializes a Ball Lab obstacle layout into normalized (0.0–1.0) arena coordinates
 * ready to paste directly into Seeded Arena Layout Presets.
 */
export interface NormalizedArenaLayoutPresetJSON {
  schema: 'ball-vs-ball-arena-preset-v1';
  presetName: string;
  sourceVariant: number;
  mirrorSymmetry: boolean;
  bumpers: Array<{
    id: string;
    u: number;
    v: number;
    radiusNorm: number;
    radiusPx: number;
    restitution: number;
  }>;
  speedPads: Array<{
    id: string;
    u: number;
    v: number;
    widthNorm: number;
    heightNorm: number;
    dirX: number;
    dirY: number;
    boostMultiplier: number;
  }>;
  p1Spawn: { u: number; v: number };
  p2Spawn: { u: number; v: number };
}

export function serializeNormalizedArenaLayoutPreset(
  layout: RoundObstacleLayout,
  bounds: ArenaBounds,
  mirrorSymmetry: boolean
): NormalizedArenaLayoutPresetJSON {
  const w = Math.max(1, bounds.innerRight - bounds.innerLeft);
  const h = Math.max(1, bounds.innerBottom - bounds.innerTop);
  const r4 = (n: number) => Number(clampPhysics(n, 0, 1).toFixed(4));

  return {
    schema: 'ball-vs-ball-arena-preset-v1',
    presetName: `CUSTOM · ${layout.presetName}`,
    sourceVariant: layout.variant,
    mirrorSymmetry,
    bumpers: layout.bumpers.map((b) => ({
      id: b.id,
      u: r4((b.x - bounds.innerLeft) / w),
      v: r4((b.y - bounds.innerTop) / h),
      radiusNorm: r4(b.radius / Math.min(w, h)),
      radiusPx: Math.round(b.radius),
      restitution: Number(b.restitution.toFixed(2)),
    })),
    speedPads: layout.speedPads.map((p) => ({
      id: p.id,
      u: r4((p.x - bounds.innerLeft) / w),
      v: r4((p.y - bounds.innerTop) / h),
      widthNorm: r4(p.width / w),
      heightNorm: r4(p.height / h),
      dirX: Math.round(p.dirX),
      dirY: Math.round(p.dirY),
      boostMultiplier: Number(p.boostMultiplier.toFixed(2)),
    })),
    p1Spawn: {
      u: r4((layout.p1Spawn.x - bounds.innerLeft) / w),
      v: r4((layout.p1Spawn.y - bounds.innerTop) / h),
    },
    p2Spawn: {
      u: r4((layout.p2Spawn.x - bounds.innerLeft) / w),
      v: r4((layout.p2Spawn.y - bounds.innerTop) / h),
    },
  };
}

// ============================================================================
// TACTICAL AI BOT LAUNCH PLANNER (FUN SOLO RALLIES)
// ============================================================================

export type BotDifficultyTier = 'casual' | 'tactical' | 'ace';

export interface TacticalBotLaunchPlan {
  targetAngle: number;
  launchSpin: number;
  aimPerfect: boolean;
  lockDelaySec: number;
  strategy: 'direct' | 'curve_snipe' | 'speed_pad' | 'bumper_bank' | 'wall_bank';
  difficulty: BotDifficultyTier;
}

export interface BotLaunchArenaContext {
  arenaId?: string;
  centerPullStrength?: number;
}

/**
 * Evaluates the arena geometry (player position, Pinball Bumper obstruction, Speed Pads,
 * arena gravity/wall-burn hazards, and 1-bounce wall reflections) and builds a launch plan
 * with natural human-like 350–650ms decision cadence.
 */
export function computeTacticalBotLaunchPlan(
  botBall: { x: number; y: number; radius: number },
  playerBall: { x: number; y: number; radius: number; vx?: number; vy?: number },
  bounds: ArenaBounds,
  obstacles: RoundObstacleLayout,
  rng: () => number = Math.random,
  difficulty: BotDifficultyTier = 'tactical',
  arenaContext?: BotLaunchArenaContext
): TacticalBotLaunchPlan {
  const rawDx = playerBall.x - botBall.x;
  const rawDy = playerBall.y - botBall.y;
  const rawDist = Math.hypot(rawDx, rawDy) || 1;
  const pVx = Number.isFinite(playerBall.vx) ? (playerBall.vx as number) : 0;
  const pVy = Number.isFinite(playerBall.vy) ? (playerBall.vy as number) : 0;
  const pSpeed = Math.hypot(pVx, pVy);
  // Lead target based on P1's position and current velocity for dynamic intercepts
  const leadScale = pSpeed > 0.25 ? Math.max(0.08, Math.min(0.65, rawDist / 260)) * 16 : 0;
  const marginLead = playerBall.radius + 14;
  const leadTargetX = Math.max(
    bounds.innerLeft + marginLead,
    Math.min(bounds.innerRight - marginLead, playerBall.x + pVx * leadScale)
  );
  const leadTargetY = Math.max(
    bounds.innerTop + marginLead,
    Math.min(bounds.innerBottom - marginLead, playerBall.y + pVy * leadScale)
  );
  const dx = leadTargetX - botBall.x;
  const dy = leadTargetY - botBall.y;
  const directAngle = Math.atan2(dy, dx);
  const centerPull = Math.max(0, arenaContext?.centerPullStrength ?? 0);
  const isSolarFoundry = arenaContext?.arenaId === 'solar_foundry';
  const isGravityWell = arenaContext?.arenaId === 'gravity_well' || centerPull > 0;
  const isNeonPinball = arenaContext?.arenaId === 'neon_pinball';

  // Check if any Pinball Bumper sits along a candidate line segment
  const findBlockingBumper = (
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): ArenaPinballBumper | null => {
    const segDx = x2 - x1;
    const segDy = y2 - y1;
    const segLen = Math.hypot(segDx, segDy) || 1;
    const ux = segDx / segLen;
    const uy = segDy / segLen;
    for (let i = 0; i < obstacles.bumpers.length; i++) {
      const b = obstacles.bumpers[i];
      const toBumperX = b.x - x1;
      const toBumperY = b.y - y1;
      const proj = toBumperX * ux + toBumperY * uy;
      if (proj > 0 && proj < segLen) {
        const perpDist = Math.abs(toBumperX * -uy + toBumperY * ux);
        if (perpDist < botBall.radius + b.radius + 8) {
          return b;
        }
      }
    }
    return null;
  };

  const blockingBumper = findBlockingBumper(botBall.x, botBall.y, leadTargetX, leadTargetY);
  const bumperBlocksDirect = blockingBumper !== null;
  const roll = rng();
  // Natural human-like reaction cadence (350-650ms) so shots feel readable and fair
  const naturalLockDelaySec = 0.35 + rng() * 0.30;

  // Sanitize candidate angle so the CPU never fires straight into a tight corner or adjacent bumper self-bounce loop,
  // and offsets aiming vectors away from the center core in Gravity Well.
  const sanitizeLaunchPlan = (plan: TacticalBotLaunchPlan): TacticalBotLaunchPlan => {
    let angle = Number.isFinite(plan.targetAngle) ? plan.targetAngle : directAngle;
    const spin = Number.isFinite(plan.launchSpin) ? plan.launchSpin : 0;
    const centerX = (bounds.innerLeft + bounds.innerRight) * 0.5;
    const centerY = (bounds.innerTop + bounds.innerBottom) * 0.5;

    // Gravity Well hazard awareness: offset aiming vectors away from the center singularity core
    if (isGravityWell) {
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      const toCenterX = centerX - botBall.x;
      const toCenterY = centerY - botBall.y;
      const projOnRay = toCenterX * dirX + toCenterY * dirY;
      const distToCenter = Math.hypot(toCenterX, toCenterY);
      const perpToCenter = toCenterX * -dirY + toCenterY * dirX;
      if (projOnRay > 20 && projOnRay < Math.max(rawDist, distToCenter + 90) && Math.abs(perpToCenter) < 108) {
        const awaySign = perpToCenter >= 0 ? -1 : 1;
        const avoidBoost = Math.max(0.16, Math.min(0.28, (centerPull || 0.28) * 0.72));
        angle += awaySign * avoidBoost;
      }
    }

    const probeDist = Math.max(54, botBall.radius * 3.2);
    const probeX = botBall.x + Math.cos(angle) * probeDist;
    const probeY = botBall.y + Math.sin(angle) * probeDist;

    // 1. Corner & near-wall self-bounce guard (skip override for intentional wall_bank shots)
    const margin = botBall.radius + 10;
    const hitsNearWall =
      probeX <= bounds.innerLeft + margin ||
      probeX >= bounds.innerRight - margin ||
      probeY <= bounds.innerTop + margin ||
      probeY >= bounds.innerBottom - margin;

    if (hitsNearWall && plan.strategy !== 'wall_bank') {
      const toCenterAngle = Math.atan2(centerY - botBall.y, centerX - botBall.x);
      const safeTargetX = leadTargetX * 0.65 + centerX * 0.35;
      const safeTargetY = leadTargetY * 0.65 + centerY * 0.35;
      angle = Math.atan2(safeTargetY - botBall.y, safeTargetX - botBall.x);
      if (!Number.isFinite(angle)) angle = toCenterAngle;
    }

    // 2. Point-blank bumper self-bounce guard: if a bumper is right in front of the launch vector, deflect around it
    // (skip when intentionally aiming at a bumper in Neon Pinball / bumper_bank)
    if (plan.strategy !== 'bumper_bank') {
      for (let i = 0; i < obstacles.bumpers.length; i++) {
        const b = obstacles.bumpers[i];
        const toBx = b.x - botBall.x;
        const toBy = b.y - botBall.y;
        const distB = Math.hypot(toBx, toBy);
        const minClearance = botBall.radius + b.radius + 18;
        if (distB > 1 && distB < minClearance + 95) {
          const dirX = Math.cos(angle);
          const dirY = Math.sin(angle);
          const proj = toBx * dirX + toBy * dirY;
          if (proj > 0 && proj < distB + b.radius) {
            const perp = toBx * -dirY + toBy * dirX;
            if (Math.abs(perp) < botBall.radius + b.radius + 6) {
              const deflectSign = perp >= 0 ? -1 : 1;
              angle += deflectSign * 0.38;
            }
          }
        }
      }
    }

    return {
      ...plan,
      targetAngle: angle,
      launchSpin: spin,
      lockDelaySec: Math.max(0.35, Math.min(0.65, Number.isFinite(plan.lockDelaySec) ? plan.lockDelaySec : naturalLockDelaySec)),
    };
  };

  // Helper to compute a clean 1-bounce wall bank angle off top, bottom, left, or right walls
  const findWallBankCandidate = (): { angle: number; spin: number } | null => {
    const topWallY = bounds.innerTop + botBall.radius;
    const botWallY = bounds.innerBottom - botBall.radius;
    const leftWallX = bounds.innerLeft + botBall.radius;
    const rightWallX = bounds.innerRight - botBall.radius;
    const cornerClear = botBall.radius + 46;

    const validBanks: Array<{ angle: number; spin: number }> = [];

    // Horizontal rails (Top & Bottom)
    const hRails = [
      { wallY: topWallY, mirrorY: 2 * topWallY - leadTargetY, sign: 1 },
      { wallY: botWallY, mirrorY: 2 * botWallY - leadTargetY, sign: -1 },
    ];
    for (let c = 0; c < hRails.length; c++) {
      const rail = hRails[c];
      const denom = rail.mirrorY - botBall.y;
      if (Math.abs(denom) < 1e-3) continue;
      const tHit = (rail.wallY - botBall.y) / denom;
      if (tHit <= 0.14 || tHit >= 0.86) continue;
      const bankX = botBall.x + (leadTargetX - botBall.x) * tHit;
      if (bankX < bounds.innerLeft + cornerClear || bankX > bounds.innerRight - cornerClear) {
        continue;
      }
      if (
        !findBlockingBumper(botBall.x, botBall.y, bankX, rail.wallY) &&
        !findBlockingBumper(bankX, rail.wallY, leadTargetX, leadTargetY)
      ) {
        const bankAngle = Math.atan2(rail.wallY - botBall.y, bankX - botBall.x);
        const subtleSpin = rail.sign * (dx >= 0 ? -9.5 : 9.5);
        validBanks.push({ angle: bankAngle, spin: subtleSpin });
      }
    }

    // Vertical rails (Left & Right)
    const vRails = [
      { wallX: leftWallX, mirrorX: 2 * leftWallX - leadTargetX, sign: 1 },
      { wallX: rightWallX, mirrorX: 2 * rightWallX - leadTargetX, sign: -1 },
    ];
    for (let c = 0; c < vRails.length; c++) {
      const rail = vRails[c];
      // Avoid shallow self-bounces off the wall immediately behind the bot
      if (Math.abs(rail.wallX - botBall.x) < botBall.radius * 2.1) continue;
      const denom = rail.mirrorX - botBall.x;
      if (Math.abs(denom) < 1e-3) continue;
      const tHit = (rail.wallX - botBall.x) / denom;
      if (tHit <= 0.14 || tHit >= 0.86) continue;
      const bankY = botBall.y + (leadTargetY - botBall.y) * tHit;
      if (bankY < bounds.innerTop + cornerClear || bankY > bounds.innerBottom - cornerClear) {
        continue;
      }
      if (
        !findBlockingBumper(botBall.x, botBall.y, rail.wallX, bankY) &&
        !findBlockingBumper(rail.wallX, bankY, leadTargetX, leadTargetY)
      ) {
        const bankAngle = Math.atan2(bankY - botBall.y, rail.wallX - botBall.x);
        const subtleSpin = rail.sign * (dy >= 0 ? 9.5 : -9.5);
        validBanks.push({ angle: bankAngle, spin: subtleSpin });
      }
    }

    if (validBanks.length === 0) return null;
    return validBanks[Math.floor(rng() * validBanks.length)];
  };

  // Helper to target outer bumpers cleanly in Neon Pinball or bumper-rich layouts
  const findOuterBumperCandidate = (): { angle: number; spin: number } | null => {
    if (obstacles.bumpers.length === 0) return null;
    const centerX = (bounds.innerLeft + bounds.innerRight) * 0.5;
    const centerY = (bounds.innerTop + bounds.innerBottom) * 0.5;
    // Rank bumpers by distance from arena center so outer bumpers are strongly favored in Neon Pinball
    const sorted = [...obstacles.bumpers].sort(
      (a, b) =>
        Math.hypot(b.x - centerX, b.y - centerY) - Math.hypot(a.x - centerX, a.y - centerY)
    );
    const poolCount = isNeonPinball ? Math.max(1, Math.ceil(sorted.length * 0.65)) : sorted.length;
    const targetBumper = sorted[Math.floor(rng() * poolCount)];
    const edgeSign = leadTargetY >= targetBumper.y ? 1 : -1;
    const edgeTargetX = targetBumper.x;
    const edgeTargetY = targetBumper.y + edgeSign * (targetBumper.radius * 0.68);
    const bankAngle = Math.atan2(edgeTargetY - botBall.y, edgeTargetX - botBall.x);
    return { angle: bankAngle, spin: edgeSign * 11.0 };
  };

  // ---- CASUAL TIER: Direct shots with wider angle/timing variance (plus Solar Foundry bank awareness) ----
  if (difficulty === 'casual') {
    if (isSolarFoundry && roll < 0.45) {
      const bank = findWallBankCandidate();
      if (bank) {
        return sanitizeLaunchPlan({
          targetAngle: bank.angle + (rng() - 0.5) * 0.14,
          launchSpin: bank.spin * 0.6,
          aimPerfect: rng() < 0.18,
          lockDelaySec: 0.42 + rng() * 0.23,
          strategy: 'wall_bank',
          difficulty,
        });
      }
    }
    const attemptPerfect = rng() < 0.14;
    const variance = attemptPerfect
      ? (rng() - 0.5) * 0.16
      : (rng() - 0.5) * 0.44;
    return sanitizeLaunchPlan({
      targetAngle: directAngle + variance,
      launchSpin: rng() < 0.12 ? (rng() < 0.5 ? 7 : -7) : 0,
      aimPerfect: attemptPerfect,
      lockDelaySec: 0.42 + rng() * 0.23,
      strategy: 'direct',
      difficulty,
    });
  }

  // ---- ACE TIER: Analytical 1-bounce wall bank shots, Neon Pinball bumper snipes & precision Magnus curves ----
  if (difficulty === 'ace') {
    const wantWallBank =
      (isSolarFoundry && roll < 0.85) ||
      (bumperBlocksDirect && roll < 0.48) ||
      (!bumperBlocksDirect && roll < 0.36);
    if (wantWallBank) {
      const bank = findWallBankCandidate();
      if (bank) {
        return sanitizeLaunchPlan({
          targetAngle: bank.angle + (rng() - 0.5) * 0.035,
          launchSpin: bank.spin,
          aimPerfect: rng() < 0.88,
          lockDelaySec: 0.35 + rng() * 0.24,
          strategy: 'wall_bank',
          difficulty,
        });
      }
    }

    if (isNeonPinball && obstacles.bumpers.length > 0 && roll < 0.62) {
      const bumperShot = findOuterBumperCandidate();
      if (bumperShot) {
        return sanitizeLaunchPlan({
          targetAngle: bumperShot.angle + (rng() - 0.5) * 0.04,
          launchSpin: bumperShot.spin,
          aimPerfect: rng() < 0.88,
          lockDelaySec: 0.36 + rng() * 0.24,
          strategy: 'bumper_bank',
          difficulty,
        });
      }
    }

    if ((bumperBlocksDirect && roll < 0.82) || (!bumperBlocksDirect && roll < 0.56)) {
      const refY = blockingBumper ? blockingBumper.y : (bounds.innerTop + bounds.innerBottom) * 0.5;
      const topSpace = refY - bounds.innerTop;
      const bottomSpace = bounds.innerBottom - refY;
      const goUp = topSpace > bottomSpace + 20 ? true : bottomSpace > topSpace + 20 ? false : rng() < 0.5;
      const shootRight = dx >= 0;
      const offsetSign = shootRight ? (goUp ? -1 : 1) : (goUp ? 1 : -1);
      const aimOffset = offsetSign * (0.28 + rng() * 0.1);
      const curveSpin = -offsetSign * (20.5 + rng() * 4.5);
      return sanitizeLaunchPlan({
        targetAngle: directAngle + aimOffset,
        launchSpin: curveSpin,
        aimPerfect: rng() < 0.86,
        lockDelaySec: 0.35 + rng() * 0.25,
        strategy: 'curve_snipe',
        difficulty,
      });
    }

    if (obstacles.bumpers.length > 0 && roll < 0.84) {
      const bumperShot = findOuterBumperCandidate();
      if (bumperShot) {
        return sanitizeLaunchPlan({
          targetAngle: bumperShot.angle + (rng() - 0.5) * 0.04,
          launchSpin: bumperShot.spin,
          aimPerfect: rng() < 0.88,
          lockDelaySec: 0.36 + rng() * 0.24,
          strategy: 'bumper_bank',
          difficulty,
        });
      }
    }

    return sanitizeLaunchPlan({
      targetAngle: directAngle + (rng() - 0.5) * 0.06,
      launchSpin: rng() < 0.35 ? (rng() < 0.5 ? 11 : -11) : 0,
      aimPerfect: rng() < 0.92,
      lockDelaySec: 0.35 + rng() * 0.22,
      strategy: 'direct',
      difficulty,
    });
  }

  // ---- TACTICAL TIER (Default Solo Bot): Balanced human-like decisions (350–650ms cadence) ----
  // Strategy 1: Opportunistic 1-bounce wall bank shot (heavily prioritized in Solar Foundry for +20% Wall Burn)
  const tacticalWallBankChance = isSolarFoundry ? 0.78 : bumperBlocksDirect ? 0.34 : 0.24;
  if (roll < tacticalWallBankChance) {
    const bank = findWallBankCandidate();
    if (bank) {
      return sanitizeLaunchPlan({
        targetAngle: bank.angle + (rng() - 0.5) * 0.065,
        launchSpin: bank.spin * 0.85,
        aimPerfect: rng() < 0.58,
        lockDelaySec: 0.38 + rng() * 0.26,
        strategy: 'wall_bank',
        difficulty,
      });
    }
  }

  // Strategy 1b: Active Outer Bumper Targeting in Neon Pinball
  if (isNeonPinball && obstacles.bumpers.length > 0 && roll < 0.56) {
    const bumperShot = findOuterBumperCandidate();
    if (bumperShot) {
      return sanitizeLaunchPlan({
        targetAngle: bumperShot.angle + (rng() - 0.5) * 0.07,
        launchSpin: bumperShot.spin * 0.85,
        aimPerfect: rng() < 0.56,
        lockDelaySec: 0.37 + rng() * 0.26,
        strategy: 'bumper_bank',
        difficulty,
      });
    }
  }

  // Strategy 2: Curved Magnus Snipe around a blocking bumper (or 26% mix-up curveball)
  if ((bumperBlocksDirect && roll < 0.68) || (!bumperBlocksDirect && roll < 0.42)) {
    const refY = blockingBumper ? blockingBumper.y : (bounds.innerTop + bounds.innerBottom) * 0.5;
    const topSpace = refY - bounds.innerTop;
    const bottomSpace = bounds.innerBottom - refY;
    const goUp = topSpace > bottomSpace + 20 ? true : bottomSpace > topSpace + 20 ? false : rng() < 0.5;
    const shootRight = dx >= 0;
    const offsetSign = shootRight ? (goUp ? -1 : 1) : (goUp ? 1 : -1);
    const aimOffset = offsetSign * (0.24 + rng() * 0.12);
    const curveSpin = -offsetSign * (16.0 + rng() * 5.0);
    return sanitizeLaunchPlan({
      targetAngle: directAngle + aimOffset,
      launchSpin: curveSpin,
      aimPerfect: rng() < 0.54,
      lockDelaySec: 0.37 + rng() * 0.26,
      strategy: 'curve_snipe',
      difficulty,
    });
  }

  // Strategy 3: Speed Pad Boost Lane Shot
  if (obstacles.speedPads.length > 0 && roll < 0.78 && roll >= 0.56) {
    const pad = obstacles.speedPads[Math.floor(rng() * obstacles.speedPads.length)];
    const padAngle = Math.atan2(pad.y - botBall.y, pad.x - botBall.x);
    const humanJitter = (rng() - 0.5) * 0.085;
    return sanitizeLaunchPlan({
      targetAngle: padAngle + humanJitter,
      launchSpin: rng() < 0.35 ? (rng() < 0.5 ? 11 : -11) : 0,
      aimPerfect: rng() < 0.5,
      lockDelaySec: 0.36 + rng() * 0.27,
      strategy: 'speed_pad',
      difficulty,
    });
  }

  // Strategy 4: Pinball Bumper Ricochet / Bank Shot
  if (obstacles.bumpers.length > 0 && roll >= 0.78 && roll < 0.92) {
    const bumperShot = findOuterBumperCandidate();
    if (bumperShot) {
      return sanitizeLaunchPlan({
        targetAngle: bumperShot.angle + (rng() - 0.5) * 0.075,
        launchSpin: bumperShot.spin * 0.85,
        aimPerfect: rng() < 0.54,
        lockDelaySec: 0.38 + rng() * 0.26,
        strategy: 'bumper_bank',
        difficulty,
      });
    }
  }

  // Strategy 5: Direct Intercept Snipe with human-like timing & slight natural variance
  const attemptPerfect = rng() < 0.62;
  const variance = attemptPerfect
    ? (rng() - 0.5) * 0.12
    : (rng() - 0.5) * 0.25;
  return sanitizeLaunchPlan({
    targetAngle: directAngle + variance,
    launchSpin: rng() < 0.25 ? (variance >= 0 ? -11 : 11) : 0,
    aimPerfect: attemptPerfect,
    lockDelaySec: 0.35 + rng() * 0.30,
    strategy: 'direct',
    difficulty,
  });
}

// ============================================================================
// VELOCITY-BASED MOMENTUM DAMAGE MATH (WITH FAIRNESS CAP & EXECUTE RELIEF)
// ============================================================================

export interface MomentumDamageInput {
  attackerSpeed: number;
  relativeClosingSpeed: number;
  attackerMass: number;
  defenderMass: number;
  kineticHeat: number; // 0.0 -> 1.0+
  isPerfectLaunch: boolean;
  isBankShot?: boolean;
  defenderIsStaggered: boolean;
  defenderHp: number;
  defenderMaxHp: number;
  isSuddenDeath: boolean;
  speedScale?: number;
}

export interface MomentumDamageResult {
  damage: number;
  isCritical: boolean;
  isCapped: boolean;
  isExecuteZone: boolean;
  isBankShot: boolean;
}

/**
 * Computes fair, momentum-driven ball-to-ball impact damage:
 * scales smoothly with relative closing speed, attacker-to-defender mass ratio,
 * Kinetic Escalation heat, Perfect Launch (+15%), Bank Shot (+15%), and Stagger vulnerability (1.25x),
 * with a clean single-hit cap that relaxes when the defender is already in execute HP range.
 */
export function computeMomentumCollisionDamage(
  input: MomentumDamageInput
): MomentumDamageResult {
  const closing = Math.max(
    0,
    Number.isFinite(input.relativeClosingSpeed) ? input.relativeClosingSpeed : 0
  );
  const attackerSpd = Math.max(
    0,
    Number.isFinite(input.attackerSpeed) ? input.attackerSpeed : 0
  );
  const effectiveSpeed = Math.max(closing * 0.72, attackerSpd * 0.85);
  if (effectiveSpeed < PHYSICS_CONFIG.DAMAGE_MIN_CLOSING_SPEED) {
    return {
      damage: 0,
      isCritical: false,
      isCapped: false,
      isExecuteZone: false,
      isBankShot: false,
    };
  }

  const speedScale = clampPhysics(input.speedScale ?? 1.0, 0.25, 2.0);
  const atkMass = Math.max(1, Number.isFinite(input.attackerMass) ? input.attackerMass : 32);
  const defMass = Math.max(1, Number.isFinite(input.defenderMass) ? input.defenderMass : 32);
  // Square-root mass scaling rewards heavy bruisers without instant unfair one-shots
  const massFactor = clampPhysics(Math.sqrt(atkMass / defMass), 0.72, 1.48);

  const kineticMult =
    1 + clampPhysics(input.kineticHeat, 0, 1.5) * PHYSICS_CONFIG.DAMAGE_KINETIC_HEAT_SCALE;
  const perfectMult = input.isPerfectLaunch
    ? 1 + PHYSICS_CONFIG.DAMAGE_PERFECT_LAUNCH_SCALE
    : 1.0;
  const bankMult = input.isBankShot
    ? 1 + PHYSICS_CONFIG.BANK_SHOT_BONUS
    : 1.0;
  const staggerMult = input.defenderIsStaggered
    ? PHYSICS_CONFIG.DAMAGE_STAGGER_CRIT_MULT
    : 1.0;
  const suddenDeathMult = input.isSuddenDeath ? 1.35 : 1.0;

  // Sub-linear velocity curve above normal base speed so ultra-fast hits hit harder without exploding
  const normalizedSpd =
    effectiveSpeed <= 18
      ? effectiveSpeed * 0.56
      : 18 * 0.56 + Math.pow(effectiveSpeed - 18, 0.82) * 0.65;

  const rawDamage =
    normalizedSpd *
    PHYSICS_CONFIG.DAMAGE_BASE_MULT *
    speedScale *
    massFactor *
    kineticMult *
    perfectMult *
    bankMult *
    staggerMult *
    suddenDeathMult;

  const hpRatio =
    input.defenderMaxHp > 0 ? clampPhysics(input.defenderHp / input.defenderMaxHp, 0, 1) : 1;
  const isExecuteZone = hpRatio <= PHYSICS_CONFIG.DAMAGE_EXECUTE_HP_RATIO;
  // Strict Anti-OP Single-Hit Damage Ceiling: 14.5 DMG standard, 24.0 DMG during Sudden Death 3X climax.
  const cap = input.isSuddenDeath
    ? PHYSICS_CONFIG.DAMAGE_SUDDEN_DEATH_HIT_CAP
    : PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP;

  const isCapped = rawDamage > cap;
  const finalDamage = Math.max(1, Number(Math.min(rawDamage, cap).toFixed(2)));
  const isCritical =
    input.defenderIsStaggered ||
    input.isPerfectLaunch ||
    Boolean(input.isBankShot) ||
    finalDamage >= PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP * 0.72;

  return {
    damage: finalDamage,
    isCritical,
    isCapped,
    isExecuteZone,
    isBankShot: Boolean(input.isBankShot),
  };
}

// ============================================================================
// SUDDEN DEATH ARENA CONTRACTION (GUARANTEED DECISIVE CLIMAX)
// ============================================================================

export interface ContractedArenaState {
  bounds: ArenaBounds;
  insetPx: number;
  maxInsetPx: number;
  isContracting: boolean;
  progress: number; // 0.0 -> 1.0
  activeWidth: number;
  activeHeight: number;
}

/**
 * Smoothly shrinks the active rounded-corner arena boundaries inward once the
 * round exceeds SUDDEN_DEATH_START_SEC (or uses an authoritative override inset
 * for online sync / stress testing).
 */
export function computeContractedArenaBounds(
  baseBounds: ArenaBounds,
  elapsedRoundSec: number,
  enabled: boolean,
  overrideInsetPx?: number
): ContractedArenaState {
  const baseW = Math.max(120, baseBounds.innerRight - baseBounds.innerLeft);
  const baseH = Math.max(120, baseBounds.innerBottom - baseBounds.innerTop);
  const minSize = clampPhysics(
    PHYSICS_CONFIG.SUDDEN_DEATH_MIN_ARENA_SIZE,
    180,
    Math.min(baseW, baseH) - 20
  );
  const maxInsetX = Math.max(0, (baseW - minSize) * 0.5);
  const maxInsetY = Math.max(0, (baseH - minSize) * 0.5);
  const maxInsetPx = Math.min(maxInsetX, maxInsetY);

  let insetPx = 0;
  if (typeof overrideInsetPx === 'number' && Number.isFinite(overrideInsetPx)) {
    insetPx = clampPhysics(overrideInsetPx, 0, maxInsetPx);
  } else if (enabled && elapsedRoundSec > PHYSICS_CONFIG.SUDDEN_DEATH_START_SEC) {
    const overSec = elapsedRoundSec - PHYSICS_CONFIG.SUDDEN_DEATH_START_SEC;
    insetPx = clampPhysics(
      overSec * PHYSICS_CONFIG.SUDDEN_DEATH_SHRINK_RATE_PX_PER_SEC,
      0,
      maxInsetPx
    );
  }

  const bounds: ArenaBounds = {
    innerLeft: baseBounds.innerLeft + insetPx,
    innerRight: baseBounds.innerRight - insetPx,
    innerTop: baseBounds.innerTop + insetPx,
    innerBottom: baseBounds.innerBottom - insetPx,
  };

  return {
    bounds,
    insetPx,
    maxInsetPx,
    isContracting: insetPx > 0.5,
    progress: maxInsetPx > 0.5 ? clampPhysics(insetPx / maxInsetPx, 0, 1) : 0,
    activeWidth: bounds.innerRight - bounds.innerLeft,
    activeHeight: bounds.innerBottom - bounds.innerTop,
  };
}

export const OBSTACLE_RETRACT_WARNING_SEC = 0.30;

export interface ObstacleRetractionEvent {
  kind: 'bumper' | 'speed_pad';
  id: string;
  x: number;
  y: number;
  color: string;
  phase: 'warning_started' | 'retracted';
}

/**
 * Deterministically evaluates clearance between every Pinball Bumper / Speed Pad and the
 * shrinking Sudden Death arena bounds inside the fixed-timestep loop.
 * Once a closing wall falls within a full ball diameter (`ballDiameterPx`) of an obstacle's
 * perimeter (or clips it), plays a 300ms warning flicker and cleanly retracts/disables the
 * obstacle's hitbox so close-quarters Sudden Death duels never suffer wall-pinch bugs.
 */
export function updateSuddenDeathObstacleRetraction(
  obstacles: RoundObstacleLayout,
  activeBounds: ArenaBounds,
  dt: number,
  ballDiameterPx: number = 99.84,
  isContracting: boolean = true
): ObstacleRetractionEvent[] {
  const events: ObstacleRetractionEvent[] = [];
  const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const clearanceThreshold = Math.max(48, Number.isFinite(ballDiameterPx) ? ballDiameterPx : 99.84);

  for (let i = 0; i < obstacles.bumpers.length; i++) {
    const bumper = obstacles.bumpers[i];
    if (bumper.retractState === 'retracted') continue;

    const minClearance = Math.min(
      bumper.x - bumper.radius - activeBounds.innerLeft,
      activeBounds.innerRight - (bumper.x + bumper.radius),
      bumper.y - bumper.radius - activeBounds.innerTop,
      activeBounds.innerBottom - (bumper.y + bumper.radius)
    );

    if (bumper.retractState === 'active') {
      if (isContracting && minClearance < clearanceThreshold) {
        bumper.retractState = 'warning';
        bumper.retractTimer = OBSTACLE_RETRACT_WARNING_SEC;
        bumper.retractProgress = 0;
        events.push({
          kind: 'bumper',
          id: bumper.id,
          x: bumper.x,
          y: bumper.y,
          color: bumper.color,
          phase: 'warning_started',
        });
      }
    } else if (bumper.retractState === 'warning') {
      bumper.retractTimer = Math.max(0, bumper.retractTimer - safeDt);
      bumper.retractProgress = clampPhysics(
        1 - bumper.retractTimer / OBSTACLE_RETRACT_WARNING_SEC,
        0,
        1
      );
      if (bumper.retractTimer <= 0 || minClearance <= -6) {
        bumper.retractState = 'retracted';
        bumper.retractTimer = 0;
        bumper.retractProgress = 1;
        events.push({
          kind: 'bumper',
          id: bumper.id,
          x: bumper.x,
          y: bumper.y,
          color: bumper.color,
          phase: 'retracted',
        });
      }
    }
  }

  for (let i = 0; i < obstacles.speedPads.length; i++) {
    const pad = obstacles.speedPads[i];
    if (pad.retractState === 'retracted') continue;

    const halfW = pad.width * 0.5;
    const halfH = pad.height * 0.5;
    const minClearance = Math.min(
      pad.x - halfW - activeBounds.innerLeft,
      activeBounds.innerRight - (pad.x + halfW),
      pad.y - halfH - activeBounds.innerTop,
      activeBounds.innerBottom - (pad.y + halfH)
    );

    if (pad.retractState === 'active') {
      if (isContracting && minClearance < clearanceThreshold) {
        pad.retractState = 'warning';
        pad.retractTimer = OBSTACLE_RETRACT_WARNING_SEC;
        pad.retractProgress = 0;
        events.push({
          kind: 'speed_pad',
          id: pad.id,
          x: pad.x,
          y: pad.y,
          color: pad.color,
          phase: 'warning_started',
        });
      }
    } else if (pad.retractState === 'warning') {
      pad.retractTimer = Math.max(0, pad.retractTimer - safeDt);
      pad.retractProgress = clampPhysics(
        1 - pad.retractTimer / OBSTACLE_RETRACT_WARNING_SEC,
        0,
        1
      );
      if (pad.retractTimer <= 0 || minClearance <= -6) {
        pad.retractState = 'retracted';
        pad.retractTimer = 0;
        pad.retractProgress = 1;
        events.push({
          kind: 'speed_pad',
          id: pad.id,
          x: pad.x,
          y: pad.y,
          color: pad.color,
          phase: 'retracted',
        });
      }
    }
  }

  return events;
}

/**
 * Restores all bumpers and speed pads in a layout back to active state
 * (used when Ball Lab Stress Test finishes and arena bounds expand back out).
 */
export function resetObstacleRetractionState(obstacles: RoundObstacleLayout): void {
  for (let i = 0; i < obstacles.bumpers.length; i++) {
    const b = obstacles.bumpers[i];
    b.retractState = 'active';
    b.retractTimer = 0;
    b.retractProgress = 0;
  }
  for (let i = 0; i < obstacles.speedPads.length; i++) {
    const p = obstacles.speedPads[i];
    p.retractState = 'active';
    p.retractTimer = 0;
    p.retractProgress = 0;
  }
}

// ============================================================================
// PHYSICS STATE SANITIZATION (ZERO NaN / INFINITY / OUT-OF-BOUNDS GUARD)
// ============================================================================

export interface SanitizeResult {
  hadNaN: boolean;
  hadOob: boolean;
  clampedSpeed: boolean;
}

/**
 * Defensive physics invariant check executed after complex multi-object collisions
 * (ball + Pinball Bumper + shrinking Sudden Death wall). Guarantees no ball ever
 * propagates NaN, ±Infinity, divide-by-zero velocity, runaway speeds, or escapes bounds.
 */
export function sanitizeBallPhysicsState(
  ball: PhysicsBodyState,
  bounds: ArenaBounds,
  fallbackX: number,
  fallbackY: number,
  maxAllowedSpeed: number = 64.0
): SanitizeResult {
  let hadNaN = false;
  let hadOob = false;
  let clampedSpeed = false;

  const safeRadius = Number.isFinite(ball.radius) && ball.radius > 4 ? ball.radius : 49.92;
  if (!Number.isFinite(ball.radius) || ball.radius <= 4) {
    ball.radius = safeRadius;
    hadNaN = true;
  }

  if (!Number.isFinite(ball.mass) || ball.mass <= 0.5) {
    ball.mass = 32;
    hadNaN = true;
  }
  if (!Number.isFinite(ball.restitution) || ball.restitution < 0.2 || ball.restitution > 1.8) {
    ball.restitution = PHYSICS_CONFIG.COLLISION_RESTITUTION_DEFAULT;
    hadNaN = true;
  }

  if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y)) {
    ball.x = fallbackX;
    ball.y = fallbackY;
    hadNaN = true;
  }

  if (!Number.isFinite(ball.vx) || !Number.isFinite(ball.vy)) {
    ball.vx = 0;
    ball.vy = 0;
    hadNaN = true;
  }

  if (!Number.isFinite(ball.angularVelocity)) {
    ball.angularVelocity = 0;
    hadNaN = true;
  } else if (Math.abs(ball.angularVelocity) > 48) {
    ball.angularVelocity = clampPhysics(ball.angularVelocity, -48, 48);
  }

  const speed = Math.hypot(ball.vx, ball.vy);
  const safeCap = Math.max(24, maxAllowedSpeed);
  if (!Number.isFinite(speed)) {
    ball.vx = 0;
    ball.vy = 0;
    hadNaN = true;
  } else if (speed > safeCap) {
    const scale = safeCap / speed;
    ball.vx *= scale;
    ball.vy *= scale;
    clampedSpeed = true;
  }

  // Hard invariant bounds clamp (even under rapid Sudden Death wall contraction)
  const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
  const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
  const minX = Math.min(cx, bounds.innerLeft + ball.radius);
  const maxX = Math.max(cx, bounds.innerRight - ball.radius);
  const minY = Math.min(cy, bounds.innerTop + ball.radius);
  const maxY = Math.max(cy, bounds.innerBottom - ball.radius);

  const tol = 3.5;
  if (ball.x < minX - tol || ball.x > maxX + tol || ball.y < minY - tol || ball.y > maxY + tol) {
    hadOob = true;
  }

  if (ball.x < minX) {
    ball.x = minX;
    if (ball.vx < 0) ball.vx = Math.abs(ball.vx) * 0.9;
  } else if (ball.x > maxX) {
    ball.x = maxX;
    if (ball.vx > 0) ball.vx = -Math.abs(ball.vx) * 0.9;
  }

  if (ball.y < minY) {
    ball.y = minY;
    if (ball.vy < 0) ball.vy = Math.abs(ball.vy) * 0.9;
  } else if (ball.y > maxY) {
    ball.y = maxY;
    if (ball.vy > 0) ball.vy = -Math.abs(ball.vy) * 0.9;
  }

  return { hadNaN, hadOob, clampedSpeed };
}

// ============================================================================
// RALLY MOMENTUM STREAK TRACKER (2+ UNANSWERED DIRECT HITS — VISUAL/AUDIO ONLY)
// ============================================================================

export interface MomentumStreakState {
  count: number;
  shimmerPhase: number;
}

export interface MomentumShimmerParams {
  active: boolean;
  streakLevel: number; // 1 at 2-hit, 2 at 3-hit, up to 4 at 5+
  glowRadiusMult: number;
  glowAlpha: number;
  sweepRadians: number;
  breath: number;
  orbitSpeedRadPerSec: number;
}

export function createMomentumStreakState(): MomentumStreakState {
  return { count: 0, shimmerPhase: 0 };
}

export function resetMomentumStreak(state: MomentumStreakState): void {
  state.count = 0;
  state.shimmerPhase = 0;
}

/**
 * Registers a direct hit between attacker and victim strictly for diegetic hot-hand feedback.
 * Increments the attacker's consecutive unanswered count and immediately resets the victim's streak to 0.
 * Zero damage or physics modifiers are ever applied.
 */
export function registerMomentumDirectHit(
  attacker: MomentumStreakState,
  victim: MomentumStreakState
): number {
  attacker.count = Math.min(99, (attacker.count | 0) + 1);
  victim.count = 0;
  victim.shimmerPhase = 0;
  return attacker.count;
}

export function getMomentumStreakTier(streakCount: number): number {
  return streakCount >= 2 ? Math.min(4, streakCount - 1) : 0;
}

export function stepMomentumShimmerPhase(
  state: MomentumStreakState,
  dt: number,
  isAlive: boolean
): void {
  if (state.count >= 2 && isAlive) {
    const tier = getMomentumStreakTier(state.count);
    state.shimmerPhase = (state.shimmerPhase + dt * (4.4 + tier * 1.1)) % (Math.PI * 2);
  } else {
    state.shimmerPhase = 0;
  }
}

const _scratchMomentumShimmer: MomentumShimmerParams = {
  active: false,
  streakLevel: 0,
  glowRadiusMult: 1.0,
  glowAlpha: 0,
  sweepRadians: 0.56,
  breath: 1.0,
  orbitSpeedRadPerSec: 4.4,
};

/**
 * Zero-allocation visual parameter computation for the 2+ Momentum Streak rim shimmer & drawCachedGlow halo.
 */
export function getMomentumShimmerParams(
  streakCount: number,
  shimmerPhase: number
): MomentumShimmerParams {
  const tier = getMomentumStreakTier(streakCount);
  if (tier <= 0) {
    _scratchMomentumShimmer.active = false;
    _scratchMomentumShimmer.streakLevel = 0;
    _scratchMomentumShimmer.glowRadiusMult = 1.0;
    _scratchMomentumShimmer.glowAlpha = 0;
    _scratchMomentumShimmer.sweepRadians = 0.56;
    _scratchMomentumShimmer.breath = 1.0;
    _scratchMomentumShimmer.orbitSpeedRadPerSec = 4.4;
    return _scratchMomentumShimmer;
  }
  const breath = 0.74 + 0.26 * Math.sin(shimmerPhase * 1.85);
  _scratchMomentumShimmer.active = true;
  _scratchMomentumShimmer.streakLevel = tier;
  _scratchMomentumShimmer.glowRadiusMult = 1.38 + tier * 0.11;
  _scratchMomentumShimmer.glowAlpha = Math.min(0.68, (0.24 + tier * 0.085) * breath);
  _scratchMomentumShimmer.sweepRadians = 0.56 + tier * 0.12;
  _scratchMomentumShimmer.breath = breath;
  _scratchMomentumShimmer.orbitSpeedRadPerSec = 4.4 + tier * 1.1;
  return _scratchMomentumShimmer;
}

// ============================================================================
// ZERO-GC SPATIAL GRID PARTITIONING (O(N) BROADPHASE & MULTI-BALL RESOLUTION)
// ============================================================================

export interface SpatialGridPartition {
  cellSize: number;
  maxBodies: number;
  maxCells: number;
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  invCellW: number;
  invCellH: number;
  cellHeads: Int32Array;
  entryBodyIdx: Int32Array;
  entryNext: Int32Array;
  entryCount: number;
  pairVisitedStamp: Int32Array;
  pairStamp: number;
  scratchPairA: Int32Array;
  scratchPairB: Int32Array;
}

/**
 * Allocates a reusable fixed-capacity Spatial Grid Partition for zero-GC
 * broadphase collision detection across 2-ball and 4-ball rallies @ 120Hz/144Hz.
 */
export function createSpatialGridPartition(
  cellSize: number = 136,
  maxBodies: number = 32,
  maxCells: number = 128
): SpatialGridPartition {
  const safeMaxBodies = Math.max(4, maxBodies | 0);
  const safeMaxCells = Math.max(16, maxCells | 0);
  const maxEntries = safeMaxBodies * 4;
  const maxPairs = Math.max(64, (safeMaxBodies * (safeMaxBodies - 1)) >> 1);
  return {
    cellSize: Math.max(32, cellSize),
    maxBodies: safeMaxBodies,
    maxCells: safeMaxCells,
    cols: 1,
    rows: 1,
    originX: 0,
    originY: 0,
    invCellW: 1 / Math.max(32, cellSize),
    invCellH: 1 / Math.max(32, cellSize),
    cellHeads: new Int32Array(safeMaxCells),
    entryBodyIdx: new Int32Array(maxEntries),
    entryNext: new Int32Array(maxEntries),
    entryCount: 0,
    pairVisitedStamp: new Int32Array(safeMaxBodies * safeMaxBodies),
    pairStamp: 1,
    scratchPairA: new Int32Array(maxPairs),
    scratchPairB: new Int32Array(maxPairs),
  };
}

/**
 * Populates the pre-allocated spatial hash grid with every active, alive body's
 * AABB bounds inside the arena. Performs zero heap allocations.
 */
export function populateSpatialGrid(
  grid: SpatialGridPartition,
  bodies: ReadonlyArray<PhysicsBodyState>,
  bounds: ArenaBounds
): void {
  const spanW = Math.max(64, bounds.innerRight - bounds.innerLeft);
  const spanH = Math.max(64, bounds.innerBottom - bounds.innerTop);
  const rawCols = Math.max(1, Math.ceil(spanW / grid.cellSize));
  const rawRows = Math.max(1, Math.ceil(spanH / grid.cellSize));
  // Ensure cols * rows strictly fits within grid.maxCells while guaranteeing 100% arena coverage
  const maxCols = Math.min(16, rawCols);
  const maxRows = Math.min(Math.max(1, Math.floor(grid.maxCells / Math.max(1, maxCols))), rawRows);
  const cols = Math.max(1, maxCols);
  const rows = Math.max(1, maxRows);

  grid.cols = cols;
  grid.rows = rows;
  grid.originX = bounds.innerLeft;
  grid.originY = bounds.innerTop;
  grid.invCellW = cols / spanW;
  grid.invCellH = rows / spanH;

  const cellCount = cols * rows;
  grid.cellHeads.fill(-1, 0, cellCount);
  grid.entryCount = 0;

  const limit = Math.min(bodies.length, grid.maxBodies);
  const maxEntries = grid.entryBodyIdx.length;

  for (let i = 0; i < limit; i++) {
    const b = bodies[i];
    if (!b || b.isDead) continue;
    const r = Math.max(1, b.radius);
    let minCx = Math.floor((b.x - r - grid.originX) * grid.invCellW);
    let maxCx = Math.floor((b.x + r - grid.originX) * grid.invCellW);
    let minCy = Math.floor((b.y - r - grid.originY) * grid.invCellH);
    let maxCy = Math.floor((b.y + r - grid.originY) * grid.invCellH);

    if (minCx < 0) minCx = 0;
    else if (minCx >= cols) minCx = cols - 1;
    if (maxCx < 0) maxCx = 0;
    else if (maxCx >= cols) maxCx = cols - 1;
    if (minCy < 0) minCy = 0;
    else if (minCy >= rows) minCy = rows - 1;
    if (maxCy < 0) maxCy = 0;
    else if (maxCy >= rows) maxCy = rows - 1;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (grid.entryCount >= maxEntries) return;
        const cellIdx = rowOffset + cx;
        const entryIdx = grid.entryCount++;
        grid.entryBodyIdx[entryIdx] = i;
        grid.entryNext[entryIdx] = grid.cellHeads[cellIdx];
        grid.cellHeads[cellIdx] = entryIdx;
      }
    }
  }
}

/**
 * Emits unique deduplicated broadphase candidate pairs (i < j) from populated cells
 * into pre-allocated Int32Array output buffers using stamp-based O(1) deduplication.
 */
export function collectSpatialGridPairs(
  grid: SpatialGridPartition,
  bodies: ReadonlyArray<PhysicsBodyState>,
  outPairA: Int32Array,
  outPairB: Int32Array,
  maxPairs: number
): number {
  let pairCount = 0;
  const cellCount = grid.cols * grid.rows;
  const stride = grid.maxBodies;

  grid.pairStamp += 1;
  if (grid.pairStamp >= 0x7fffffff) {
    grid.pairVisitedStamp.fill(0);
    grid.pairStamp = 1;
  }
  const stamp = grid.pairStamp;

  for (let cellIdx = 0; cellIdx < cellCount; cellIdx++) {
    let eA = grid.cellHeads[cellIdx];
    while (eA !== -1) {
      const idxA = grid.entryBodyIdx[eA];
      const bA = bodies[idxA];
      let eB = grid.entryNext[eA];
      while (eB !== -1) {
        const idxB = grid.entryBodyIdx[eB];
        if (idxA !== idxB) {
          const lo = idxA < idxB ? idxA : idxB;
          const hi = idxA < idxB ? idxB : idxA;
          const key = lo * stride + hi;
          if (grid.pairVisitedStamp[key] !== stamp) {
            grid.pairVisitedStamp[key] = stamp;
            const bB = bodies[idxB];
            if (bA && bB && !bA.isDead && !bB.isDead) {
              const minDist = bA.radius + bB.radius;
              const dx = bB.x - bA.x;
              const dy = bB.y - bA.y;
              if (dx * dx + dy * dy <= (minDist + 16) * (minDist + 16)) {
                if (pairCount < maxPairs) {
                  outPairA[pairCount] = lo;
                  outPairB[pairCount] = hi;
                  pairCount++;
                }
              }
            }
          }
        }
        eB = grid.entryNext[eB];
      }
      eA = grid.entryNext[eA];
    }
  }
  return pairCount;
}

/**
 * Spatial-grid broadphase + elastic narrowphase ball-to-ball collision resolver.
 * Efficiently handles 2-ball and 4-ball matches with zero per-step heap allocations.
 */
export function resolveSpatialGridBallCollisions<T extends PhysicsBodyState>(
  grid: SpatialGridPartition,
  bodies: ReadonlyArray<T>,
  bounds: ArenaBounds,
  combinedRestitution?: number,
  onPairCollided?: (
    a: T,
    b: T,
    outcome: BallCollisionOutcome,
    idxA: number,
    idxB: number
  ) => void
): number {
  if (bodies.length < 2) return 0;
  populateSpatialGrid(grid, bodies, bounds);
  const pairCount = collectSpatialGridPairs(
    grid,
    bodies,
    grid.scratchPairA,
    grid.scratchPairB,
    grid.scratchPairA.length
  );
  let collisions = 0;
  for (let p = 0; p < pairCount; p++) {
    const idxA = grid.scratchPairA[p];
    const idxB = grid.scratchPairB[p];
    const a = bodies[idxA];
    const b = bodies[idxB];
    if (!a || !b || a.isDead || b.isDead) continue;
    const outcome = resolveElasticBallCollision(a, b, combinedRestitution);
    if (outcome.collided) {
      collisions++;
      if (onPairCollided) {
        onPairCollided(a, b, outcome, idxA, idxB);
      }
    }
  }
  return collisions;
}

// ============================================================================
// HEADLESS ZERO-NaN / BOUNDS STRESS VERIFIER (UNIFIED HEALTH CHECK SUITE)
// ============================================================================

export interface ZeroNanStressAuditResult {
  passed: boolean;
  ticksSimulated: number;
  nanCount: number;
  oobCount: number;
  maxSpeedObserved: number;
  collisionsTested: number;
  wallMs: number;
  summary: string;
}

/**
 * Deterministic high-chaos stress audit (extreme velocity, max Magnus spin, corner whips,
 * Pinball Bumpers, and Sudden Death wall contraction) verifying zero NaN/Infinity values
 * and strict arena bounds containment across 720 fixed 120Hz ticks (6 simulated seconds).
 */
export function runZeroNanBoundsStressAudit(seed: number = 0x57a55ed1): ZeroNanStressAuditResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const baseBounds: ArenaBounds = {
    innerLeft: 44,
    innerRight: 956,
    innerTop: 44,
    innerBottom: 556,
  };
  const rng = createSeededRng(seed);
  const layout = generateRoundObstacles(baseBounds, 1, rng);

  const b1: PhysicsBodyState = {
    x: layout.p1Spawn.x,
    y: layout.p1Spawn.y,
    vx: 38.5,
    vy: -26.2,
    radius: 49.92,
    mass: 32,
    restitution: 1.0,
    angularVelocity: PHYSICS_CONFIG.SHIFT_LAUNCH_SPIN * 1.4,
    isDead: false,
    isImmobile: false,
  };
  const b2: PhysicsBodyState = {
    x: layout.p2Spawn.x,
    y: layout.p2Spawn.y,
    vx: -39.0,
    vy: 25.8,
    radius: 49.92,
    mass: 36,
    restitution: 1.0,
    angularVelocity: -PHYSICS_CONFIG.SHIFT_LAUNCH_SPIN * 1.4,
    isDead: false,
    isImmobile: false,
  };

  const totalTicks = 720; // 6 seconds at 120Hz
  const dt = PHYSICS_CONFIG.FIXED_DT;
  const subStepScale = dt * 60; // 0.5 at 120Hz relative to 60Hz baseline
  let nanCount = 0;
  let oobCount = 0;
  let collisionsTested = 0;
  let maxSpeedObserved = 0;

  for (let tick = 0; tick < totalTicks; tick++) {
    const simSec = tick * dt;
    // Rapid Sudden Death contraction during second half of stress audit
    const inset = simSec > 2.2 ? Math.min(135, (simSec - 2.2) * 34) : 0;
    const activeBounds: ArenaBounds = {
      innerLeft: baseBounds.innerLeft + inset,
      innerRight: baseBounds.innerRight - inset,
      innerTop: baseBounds.innerTop + inset * 0.62,
      innerBottom: baseBounds.innerBottom - inset * 0.62,
    };

    // Periodically inject extreme high-velocity corner-whip impulses
    if (tick % 180 === 90) {
      b1.vx = (rng() > 0.5 ? 1 : -1) * 44;
      b1.vy = (rng() > 0.5 ? 1 : -1) * 34;
      b2.vx = -b1.vx;
      b2.vy = -b1.vy;
    }

    const ballsArr = [b1, b2];
    for (let i = 0; i < 2; i++) {
      const b = ballsArr[i];
      applyMagnusAcceleration(b, subStepScale, PHYSICS_CONFIG.MAGNUS_COEFFICIENT * 1.25);
      applyAerodynamicFriction(b, PHYSICS_CONFIG.BASE_FLOOR_FRICTION, subStepScale);

      const wallHit = advanceBallWithSweptWalls(
        b,
        subStepScale,
        activeBounds,
        PHYSICS_CONFIG.BASE_WALL_RESTITUTION,
        0.04,
        false
      );
      if (wallHit.collided) collisionsTested++;

      for (let bi = 0; bi < layout.bumpers.length; bi++) {
        const bumperHit = resolveBallVsPinballBumper(b, layout.bumpers[bi]);
        if (bumperHit.collided) collisionsTested++;
      }
      for (let pi = 0; pi < layout.speedPads.length; pi++) {
        applySpeedPadBoost(b, layout.speedPads[pi], i === 0 ? 'p1' : 'p2');
      }

      const cx = (activeBounds.innerLeft + activeBounds.innerRight) * 0.5;
      const cy = (activeBounds.innerTop + activeBounds.innerBottom) * 0.5;
      const san = sanitizeBallPhysicsState(b, activeBounds, cx, cy, 64.0);
      if (san.hadNaN) nanCount++;
      if (san.hadOob) oobCount++;
      const spd = Math.hypot(b.vx, b.vy);
      if (Number.isFinite(spd) && spd > maxSpeedObserved) {
        maxSpeedObserved = spd;
      }
    }

    const pairRes = resolveElasticBallCollision(b1, b2);
    if (pairRes.collided) {
      collisionsTested++;
    }
  }

  const wallMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const passed = nanCount === 0 && oobCount === 0;
  return {
    passed,
    ticksSimulated: totalTicks,
    nanCount,
    oobCount,
    maxSpeedObserved: Number(maxSpeedObserved.toFixed(1)),
    collisionsTested,
    wallMs,
    summary: passed
      ? `${totalTicks} ticks · ${collisionsTested} impacts · peak ${maxSpeedObserved.toFixed(1)}v · 0 NaN · 0 OOB`
      : `Anomalies detected: ${nanCount} NaN/Inf, ${oobCount} OOB across ${totalTicks} ticks`,
  };
}

// ============================================================================
// COMBAT BALANCE GUARDRAILS, UNIFIED WEAPON/PROJECTILE/ZONE PHYSICS KERNEL
// & ZERO-GC 3-STAGE ANIMATION CLARITY PIPELINE
// ============================================================================

export const TEAM_P1_ACCENT = '#38BDF8';
export const TEAM_P2_ACCENT = '#F43F5E';
export const OVERDRIVE_MOLTEN_GOLD = '#FACC15';

export const ABILITY_DPS_RING_CAPACITY = 24;

export interface CombatBalanceState {
  // Stun Diminishing Returns & Anti-Stunlock
  stunDrWindowTimer: number;
  stunDrCount: number;
  stunImmunityTimer: number;
  stunImmunityFlashTimer: number;
  // Slow re-apply cooldown
  slowReapplyCooldown: number;
  // Phase re-materialization telegraph (0.25s visible warning before contact damage)
  phaseRematerializeTimer: number;
  wasPhasedLastTick: boolean;
  // 10-second sliding window ring buffer for 3.2 effective DMG/sec sustained ability DPS cap
  dpsRingTimes: Float32Array;
  dpsRingDmgs: Float32Array;
  dpsRingCursor: number;
  dpsRingCount: number;
  simTimeSec: number;
}

export function createCombatBalanceState(): CombatBalanceState {
  return {
    stunDrWindowTimer: 0,
    stunDrCount: 0,
    stunImmunityTimer: 0,
    stunImmunityFlashTimer: 0,
    slowReapplyCooldown: 0,
    phaseRematerializeTimer: 0,
    wasPhasedLastTick: false,
    dpsRingTimes: new Float32Array(ABILITY_DPS_RING_CAPACITY),
    dpsRingDmgs: new Float32Array(ABILITY_DPS_RING_CAPACITY),
    dpsRingCursor: 0,
    dpsRingCount: 0,
    simTimeSec: 0,
  };
}

export function resetCombatBalanceState(state: CombatBalanceState): void {
  state.stunDrWindowTimer = 0;
  state.stunDrCount = 0;
  state.stunImmunityTimer = 0;
  state.stunImmunityFlashTimer = 0;
  state.slowReapplyCooldown = 0;
  state.phaseRematerializeTimer = 0;
  state.wasPhasedLastTick = false;
  state.dpsRingTimes.fill(0);
  state.dpsRingDmgs.fill(0);
  state.dpsRingCursor = 0;
  state.dpsRingCount = 0;
  state.simTimeSec = 0;
}

export function stepCombatBalanceTimers(
  state: CombatBalanceState,
  dt: number,
  isCurrentlyPhased: boolean
): void {
  const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  state.simTimeSec += safeDt;

  if (state.stunDrWindowTimer > 0) {
    state.stunDrWindowTimer = Math.max(0, state.stunDrWindowTimer - safeDt);
    if (state.stunDrWindowTimer === 0) {
      state.stunDrCount = 0;
    }
  }
  if (state.stunImmunityTimer > 0) {
    state.stunImmunityTimer = Math.max(0, state.stunImmunityTimer - safeDt);
  }
  if (state.stunImmunityFlashTimer > 0) {
    state.stunImmunityFlashTimer = Math.max(0, state.stunImmunityFlashTimer - safeDt);
  }
  if (state.slowReapplyCooldown > 0) {
    state.slowReapplyCooldown = Math.max(0, state.slowReapplyCooldown - safeDt);
  }
  if (state.phaseRematerializeTimer > 0) {
    state.phaseRematerializeTimer = Math.max(0, state.phaseRematerializeTimer - safeDt);
  }

  // Trigger visible 0.25s re-materialization telegraph when exiting Phase Shift
  if (state.wasPhasedLastTick && !isCurrentlyPhased) {
    state.phaseRematerializeTimer = PHYSICS_CONFIG.PHASE_REMATERIALIZE_TELEGRAPH_SEC;
  }
  state.wasPhasedLastTick = isCurrentlyPhased;
}

export interface StunApplyOutcome {
  appliedDurationSec: number;
  isImmune: boolean;
  triggeredImmunity: boolean;
  wasHalved: boolean;
}

const _scratchStunOutcome: StunApplyOutcome = {
  appliedDurationSec: 0,
  isImmune: false,
  triggeredImmunity: false,
  wasHalved: false,
};

/**
 * Enforces Hard Stun Diminishing Returns & Anti-Stunlock:
 * - Hard-capped at 0.32s max per hit.
 * - 2nd stun within 4.0s halves duration (max 0.16s).
 * - 3rd stun within 4.0s grants 1.5s full stun immunity (crisp white ring flash).
 */
export function resolveStunWithDiminishingReturns(
  targetState: CombatBalanceState,
  requestedSec: number
): StunApplyOutcome {
  _scratchStunOutcome.appliedDurationSec = 0;
  _scratchStunOutcome.isImmune = false;
  _scratchStunOutcome.triggeredImmunity = false;
  _scratchStunOutcome.wasHalved = false;

  const baseReq = Math.max(0, Number.isFinite(requestedSec) ? requestedSec : 0);
  if (baseReq <= 0) return _scratchStunOutcome;

  if (targetState.stunImmunityTimer > 0) {
    _scratchStunOutcome.isImmune = true;
    targetState.stunImmunityFlashTimer = Math.max(targetState.stunImmunityFlashTimer, 0.24);
    return _scratchStunOutcome;
  }

  const cappedBase = Math.min(PHYSICS_CONFIG.STUN_MAX_DURATION_SEC, baseReq);
  if (targetState.stunDrWindowTimer <= 0) {
    targetState.stunDrCount = 0;
  }

  targetState.stunDrCount += 1;
  targetState.stunDrWindowTimer = PHYSICS_CONFIG.STUN_DR_WINDOW_SEC;

  if (targetState.stunDrCount >= 3) {
    targetState.stunDrCount = 0;
    targetState.stunDrWindowTimer = 0;
    targetState.stunImmunityTimer = PHYSICS_CONFIG.STUN_IMMUNITY_DURATION_SEC;
    targetState.stunImmunityFlashTimer = 0.42;
    _scratchStunOutcome.isImmune = true;
    _scratchStunOutcome.triggeredImmunity = true;
    return _scratchStunOutcome;
  }

  if (targetState.stunDrCount === 2) {
    _scratchStunOutcome.appliedDurationSec = Number(
      (cappedBase * PHYSICS_CONFIG.STUN_DR_SECOND_MULT).toFixed(3)
    );
    _scratchStunOutcome.wasHalved = true;
    return _scratchStunOutcome;
  }

  _scratchStunOutcome.appliedDurationSec = Number(cappedBase.toFixed(3));
  return _scratchStunOutcome;
}

/**
 * Enforces Slow / Chill cap: 1.4s max duration and 2.5s per-target re-apply cooldown.
 */
export function resolveSlowWithCooldown(
  targetState: CombatBalanceState,
  requestedSec: number,
  allowRefreshWithinActive: boolean = false
): number {
  const safeReq = Math.max(0, Number.isFinite(requestedSec) ? requestedSec : 0);
  if (safeReq <= 0) return 0;
  if (!allowRefreshWithinActive && targetState.slowReapplyCooldown > 0) {
    return 0;
  }
  const applied = Math.min(PHYSICS_CONFIG.SLOW_MAX_DURATION_SEC, safeReq);
  if (!allowRefreshWithinActive) {
    targetState.slowReapplyCooldown = PHYSICS_CONFIG.SLOW_REAPPLY_COOLDOWN_SEC;
  }
  return applied;
}

/**
 * Enforces Siphon / Lifesteal hard cap: <= 45% of damage dealt, max +3.5 HP per proc,
 * and never heals above startingHP (maxHp).
 */
export function computeCappedSiphonHeal(
  damageDealt: number,
  requestedRatio: number,
  currentHp: number,
  maxHp: number
): number {
  const safeDmg = Math.max(0, Number.isFinite(damageDealt) ? damageDealt : 0);
  const safeRatio = clampPhysics(
    Number.isFinite(requestedRatio) ? requestedRatio : 0.35,
    0,
    PHYSICS_CONFIG.SIPHON_MAX_DAMAGE_RATIO
  );
  const rawHeal = Math.min(safeDmg * safeRatio, PHYSICS_CONFIG.SIPHON_MAX_HEAL_PER_PROC);
  const headroom = Math.max(0, maxHp - currentHp);
  return Math.min(rawHeal, headroom);
}

/**
 * Enforces Phase / Intangibility hard cap (1.4s max duration).
 */
export function clampPhaseDurationSec(requestedSec: number): number {
  return clampPhysics(
    Number.isFinite(requestedSec) ? requestedSec : 0,
    0,
    PHYSICS_CONFIG.PHASE_MAX_DURATION_SEC
  );
}

/**
 * Enforces both the Single-Hit Damage Ceiling (14.5 DMG standard / 24.0 DMG Sudden Death;
 * sole exception: Saitama < 20 HP Angry Stance 9999 DMG) AND the 10-second sliding
 * window Per-Ball Sustained Ability DPS Cap (<= 3.2 effective DMG/sec).
 * Strictly zero-GC using the pre-allocated ring buffer inside `attackerState`.
 */
export function clampAndRecordAbilityDamage(
  attackerState: CombatBalanceState,
  rawDamage: number,
  isSuddenDeath: boolean,
  isSaitamaAngryStance: boolean = false
): number {
  if (isSaitamaAngryStance && rawDamage >= 9000) {
    return 9999;
  }
  const safeRaw = Math.max(0, Number.isFinite(rawDamage) ? rawDamage : 0);
  if (safeRaw <= 0) return 0;

  const hitCap = isSuddenDeath
    ? PHYSICS_CONFIG.DAMAGE_SUDDEN_DEATH_HIT_CAP
    : PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP;
  let clamped = Math.min(safeRaw, hitCap);

  // Sum ability damage dealt in the last 10.0 seconds (zero heap allocation)
  const nowSec = attackerState.simTimeSec;
  const windowSec = PHYSICS_CONFIG.ABILITY_DPS_WINDOW_SEC;
  const maxWindowBudget = PHYSICS_CONFIG.MAX_SUSTAINED_ABILITY_DPS * windowSec * (isSuddenDeath ? 1.5 : 1.0);
  let windowSum = 0;
  const count = attackerState.dpsRingCount;
  for (let i = 0; i < count; i++) {
    const dtAge = nowSec - attackerState.dpsRingTimes[i];
    if (dtAge >= 0 && dtAge <= windowSec) {
      windowSum += attackerState.dpsRingDmgs[i];
    }
  }

  const remainingBudget = Math.max(0, maxWindowBudget - windowSum);
  if (remainingBudget <= 0.15) {
    // Soft floor prevents total dead hits on multi-tick DoTs while strictly respecting average cap
    return 0;
  }
  clamped = Math.min(clamped, remainingBudget);

  // Record into fixed-size ring buffer
  const idx = attackerState.dpsRingCursor;
  attackerState.dpsRingTimes[idx] = nowSec;
  attackerState.dpsRingDmgs[idx] = clamped;
  attackerState.dpsRingCursor = (idx + 1) % ABILITY_DPS_RING_CAPACITY;
  if (attackerState.dpsRingCount < ABILITY_DPS_RING_CAPACITY) {
    attackerState.dpsRingCount += 1;
  }

  return clamped;
}

// ============================================================================
// UNIVERSAL WEAPON × 10-ARENA INTERACTION RULES
// ============================================================================

export type WeaponArenaId =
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

export interface ArenaWeaponModifier {
  readonly arenaId: WeaponArenaId;
  readonly projectileSpeedMult: number;
  readonly laserTrailStyle: boolean;
  readonly zoneRadiusShrinkMult: number;
  readonly iceFrostShards: boolean;
  readonly fireZoneDecayMult: number;
  readonly lightningWaterReachMult: number;
  readonly waterSplashBonus: number;
  readonly magnusCurveMult: number;
  readonly orbitWidthMult: number;
  readonly fireEmberTrails: boolean;
  readonly lavaFissureSpeedBoost: number;
  readonly bumperRicochetEnabled: boolean;
  readonly bumperRicochetSpeedMult: number;
  readonly bumperRicochetMaxBounces: number;
  readonly gravityBendFactor: number;
  readonly gravityInnerDeadZone: number;
  readonly gravityOuterRange: number;
  readonly wallBankGoldBurnEnabled: boolean;
  readonly wallBankDamageMult: number;
  readonly cooldownRateMult: number;
  readonly poisonAcidDurationMult: number;
  readonly overdriveDamageMult: number;
  readonly moltenGoldOuterEdge: boolean;
}

const BASE_ARENA_WEAPON_MOD: ArenaWeaponModifier = Object.freeze({
  arenaId: 'cyber_grid',
  projectileSpeedMult: 1.0,
  laserTrailStyle: false,
  zoneRadiusShrinkMult: 1.0,
  iceFrostShards: false,
  fireZoneDecayMult: 1.0,
  lightningWaterReachMult: 1.0,
  waterSplashBonus: 0,
  magnusCurveMult: 1.0,
  orbitWidthMult: 1.0,
  fireEmberTrails: false,
  lavaFissureSpeedBoost: 1.0,
  bumperRicochetEnabled: false,
  bumperRicochetSpeedMult: 1.0,
  bumperRicochetMaxBounces: 0,
  gravityBendFactor: 0,
  gravityInnerDeadZone: 54,
  gravityOuterRange: 340,
  wallBankGoldBurnEnabled: false,
  wallBankDamageMult: 1.0,
  cooldownRateMult: 1.0,
  poisonAcidDurationMult: 1.0,
  overdriveDamageMult: 1.0,
  moltenGoldOuterEdge: false,
});

const ARENA_WEAPON_MODIFIERS: Readonly<Record<WeaponArenaId, ArenaWeaponModifier>> = Object.freeze({
  cyber_grid: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'cyber_grid',
    projectileSpeedMult: 1.1,
    laserTrailStyle: true,
  }),
  cryo_vault: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'cryo_vault',
    zoneRadiusShrinkMult: 1.12,
    iceFrostShards: true,
  }),
  abyssal_tide: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'abyssal_tide',
    fireZoneDecayMult: 1.35,
    lightningWaterReachMult: 1.1,
    waterSplashBonus: 0.05,
    magnusCurveMult: 1.12,
  }),
  volcanic_core: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'volcanic_core',
    fireEmberTrails: true,
    lavaFissureSpeedBoost: 1.08,
  }),
  neon_pinball: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'neon_pinball',
    bumperRicochetEnabled: true,
    bumperRicochetSpeedMult: 1.15,
    bumperRicochetMaxBounces: 2,
  }),
  gravity_well: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'gravity_well',
    gravityBendFactor: 0.75,
    gravityInnerDeadZone: 54,
    gravityOuterRange: 340,
  }),
  solar_foundry: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'solar_foundry',
    wallBankGoldBurnEnabled: true,
    wallBankDamageMult: 1.15,
  }),
  toxic_reactor: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'toxic_reactor',
    cooldownRateMult: 1.35,
    poisonAcidDurationMult: 1.15,
  }),
  zero_g_void: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'zero_g_void',
    magnusCurveMult: 1.25,
    orbitWidthMult: 1.14,
  }),
  hyper_arena: Object.freeze({
    ...BASE_ARENA_WEAPON_MOD,
    arenaId: 'hyper_arena',
  }),
});

const HYPER_ARENA_OVERDRIVE_MOD: ArenaWeaponModifier = Object.freeze({
  ...BASE_ARENA_WEAPON_MOD,
  arenaId: 'hyper_arena',
  projectileSpeedMult: 1.1,
  overdriveDamageMult: 1.1,
  moltenGoldOuterEdge: true,
});

export function getArenaWeaponModifier(
  arenaId: string | null | undefined,
  isHyperOverdrive: boolean = false
): ArenaWeaponModifier {
  if (arenaId === 'hyper_arena' && isHyperOverdrive) {
    return HYPER_ARENA_OVERDRIVE_MOD;
  }
  if (arenaId && Object.prototype.hasOwnProperty.call(ARENA_WEAPON_MODIFIERS, arenaId)) {
    return ARENA_WEAPON_MODIFIERS[arenaId as WeaponArenaId];
  }
  return ARENA_WEAPON_MODIFIERS.cyber_grid;
}

export interface ArenaWeaponInteractionContext {
  arenaId: WeaponArenaId;
  bounds: ArenaBounds;
  bumpers: ArenaPinballBumper[];
  centerPullStrength: number;
  isHyperOverdrive: boolean;
  elapsedSec: number;
}

export interface UnifiedProjectileLike {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  radius?: number;
  damage?: number;
  bounces?: number;
  life?: number;
  maxLife?: number;
  spin?: number;
  _arenaSpeedApplied?: boolean;
  _bumperBounceCount?: number;
  _fissureBoosted?: boolean;
  _wallBurned?: boolean;
  _capFadeTimer?: number;
  _capFadeMax?: number;
}

export interface UnifiedProjectileStepOutcome {
  hitWall: boolean;
  hitBumper: boolean;
  ignitedWallBurn: boolean;
  crossedLavaFissure: boolean;
  expiredByCapFade: boolean;
  hitX: number;
  hitY: number;
}

const _scratchProjStep: UnifiedProjectileStepOutcome = {
  hitWall: false,
  hitBumper: false,
  ignitedWallBurn: false,
  crossedLavaFissure: false,
  expiredByCapFade: false,
  hitX: 0,
  hitY: 0,
};

/**
 * Applies all 10-Arena Weapon Interaction Rules to any solid projectile (bullets, shurikens,
 * arrows, energy bolts, rubber fists, etc.) using ACTIVE arena bounds — zero per-frame allocations.
 */
export function stepUnifiedProjectileInArena(
  proj: UnifiedProjectileLike,
  dt: number,
  ctx: ArenaWeaponInteractionContext
): UnifiedProjectileStepOutcome {
  _scratchProjStep.hitWall = false;
  _scratchProjStep.hitBumper = false;
  _scratchProjStep.ignitedWallBurn = false;
  _scratchProjStep.crossedLavaFissure = false;
  _scratchProjStep.expiredByCapFade = false;
  _scratchProjStep.hitX = proj.x;
  _scratchProjStep.hitY = proj.y;

  // Handle 120ms entity-cap fade-out cleanly
  if (typeof proj._capFadeTimer === 'number' && proj._capFadeTimer > 0) {
    proj._capFadeTimer -= dt;
    if (proj._capFadeTimer <= 0) {
      _scratchProjStep.expiredByCapFade = true;
      return _scratchProjStep;
    }
  }

  if (typeof proj.vx !== 'number' || typeof proj.vy !== 'number') {
    return _scratchProjStep;
  }

  const mod = getArenaWeaponModifier(ctx.arenaId, ctx.isHyperOverdrive);
  const frameStep = Math.max(0.05, dt * 60);

  // One-time initial speed/damage boost for Cyber Grid (+10% speed) and Hyper Arena Overdrive (+10% speed & DMG)
  if (!proj._arenaSpeedApplied) {
    proj._arenaSpeedApplied = true;
    if (mod.projectileSpeedMult !== 1.0) {
      proj.vx *= mod.projectileSpeedMult;
      proj.vy *= mod.projectileSpeedMult;
    }
    if (mod.overdriveDamageMult !== 1.0 && typeof proj.damage === 'number' && proj.damage > 0) {
      proj.damage = Math.min(PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP, proj.damage * mod.overdriveDamageMult);
    }
  }

  // Gravity Well: bend projectiles smoothly along radial gravity vector (centerPullStrength * 0.75) in [54px..340px]
  if (mod.gravityBendFactor > 0) {
    const cx = (ctx.bounds.innerLeft + ctx.bounds.innerRight) * 0.5;
    const cy = (ctx.bounds.innerTop + ctx.bounds.innerBottom) * 0.5;
    const gdx = cx - proj.x;
    const gdy = cy - proj.y;
    const gDist = Math.hypot(gdx, gdy);
    if (gDist >= mod.gravityInnerDeadZone && gDist <= mod.gravityOuterRange) {
      const basePull = Math.max(0.14, ctx.centerPullStrength);
      const radialPull = basePull * mod.gravityBendFactor * (1 - gDist / mod.gravityOuterRange) * frameStep;
      proj.vx += (gdx / gDist) * radialPull;
      proj.vy += (gdy / gDist) * radialPull;
    }
  }

  // Abyssal Tide (1.12x) & Zero-G Void (1.25x): enhance curved projectile Magnus bend
  if (mod.magnusCurveMult !== 1.0 && typeof proj.spin === 'number' && Math.abs(proj.spin) > 0.2) {
    const spd = Math.hypot(proj.vx, proj.vy);
    if (spd > 0.5) {
      const perpX = -proj.vy / spd;
      const perpY = proj.vx / spd;
      const extraBend = (mod.magnusCurveMult - 1.0) * proj.spin * 0.014 * frameStep;
      proj.vx += perpX * extraBend;
      proj.vy += perpY * extraBend;
    }
  }

  // Volcanic Core: +8% speed boost after crossing central lava fissures (diagonal/cross center zone)
  if (mod.lavaFissureSpeedBoost > 1.0 && !proj._fissureBoosted) {
    const cx = (ctx.bounds.innerLeft + ctx.bounds.innerRight) * 0.5;
    const cy = (ctx.bounds.innerTop + ctx.bounds.innerBottom) * 0.5;
    const dxC = Math.abs(proj.x - cx);
    const dyC = Math.abs(proj.y - cy);
    if (dxC < 44 || dyC < 44 || Math.abs(dxC - dyC) < 28) {
      proj._fissureBoosted = true;
      proj.vx *= mod.lavaFissureSpeedBoost;
      proj.vy *= mod.lavaFissureSpeedBoost;
      _scratchProjStep.crossedLavaFissure = true;
    }
  }

  // Neon Pinball: solid projectiles physically ricochet off the 4 glowing bumpers (+1 bonus bounce, +15% speed, max 2 bounces)
  if (mod.bumperRicochetEnabled && ctx.bumpers.length > 0) {
    const bouncesUsed = proj._bumperBounceCount ?? 0;
    if (bouncesUsed < mod.bumperRicochetMaxBounces) {
      const pRad = Math.max(4, proj.radius ?? 8);
      for (let bi = 0; bi < ctx.bumpers.length; bi++) {
        const bumper = ctx.bumpers[bi];
        if (!bumper || bumper.retractState === 'retracted') continue;
        const bx = proj.x - bumper.x;
        const by = proj.y - bumper.y;
        const dist = Math.hypot(bx, by);
        const minDist = bumper.radius + pRad;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? bx / dist : 1;
          const ny = dist > 1e-4 ? by / dist : 0;
          const vDotN = proj.vx * nx + proj.vy * ny;
          if (vDotN < 0) {
            proj.x = bumper.x + nx * (minDist + 1.5);
            proj.y = bumper.y + ny * (minDist + 1.5);
            proj.vx = (proj.vx - 2 * vDotN * nx) * mod.bumperRicochetSpeedMult;
            proj.vy = (proj.vy - 2 * vDotN * ny) * mod.bumperRicochetSpeedMult;
            proj._bumperBounceCount = bouncesUsed + 1;
            if (typeof proj.bounces === 'number') {
              proj.bounces = Math.min(mod.bumperRicochetMaxBounces, proj.bounces + 1);
            }
            bumper.flashTimer = 0.22;
            bumper.pulseScale = 1.2;
            _scratchProjStep.hitBumper = true;
            _scratchProjStep.hitX = proj.x;
            _scratchProjStep.hitY = proj.y;
            break;
          }
        }
      }
    }
  }

  // Solar Foundry: projectiles that bank off an active arena wall ignite with Molten Gold trail & +15% DMG (capped at 14.5)
  const pRad = Math.max(4, proj.radius ?? 8);
  const nearLeft = proj.x - pRad <= ctx.bounds.innerLeft + 2;
  const nearRight = proj.x + pRad >= ctx.bounds.innerRight - 2;
  const nearTop = proj.y - pRad <= ctx.bounds.innerTop + 2;
  const nearBottom = proj.y + pRad >= ctx.bounds.innerBottom - 2;
  if (nearLeft || nearRight || nearTop || nearBottom) {
    _scratchProjStep.hitWall = true;
    _scratchProjStep.hitX = clampPhysics(proj.x, ctx.bounds.innerLeft, ctx.bounds.innerRight);
    _scratchProjStep.hitY = clampPhysics(proj.y, ctx.bounds.innerTop, ctx.bounds.innerBottom);
    if (mod.wallBankGoldBurnEnabled && !proj._wallBurned) {
      proj._wallBurned = true;
      _scratchProjStep.ignitedWallBurn = true;
      if (typeof proj.damage === 'number' && proj.damage > 0) {
        proj.damage = Math.min(PHYSICS_CONFIG.DAMAGE_SINGLE_HIT_CAP, proj.damage * mod.wallBankDamageMult);
      }
      // Grant 1 clean wall bank reflection in Solar Foundry if projectile wasn't already reflected
      if ((nearLeft && proj.vx < 0) || (nearRight && proj.vx > 0)) {
        proj.vx = -proj.vx;
        proj.x = clampPhysics(proj.x, ctx.bounds.innerLeft + pRad + 1, ctx.bounds.innerRight - pRad - 1);
      }
      if ((nearTop && proj.vy < 0) || (nearBottom && proj.vy > 0)) {
        proj.vy = -proj.vy;
        proj.y = clampPhysics(proj.y, ctx.bounds.innerTop + pRad + 1, ctx.bounds.innerBottom - pRad - 1);
      }
    }
  }

  return _scratchProjStep;
}

export interface UnifiedZoneLike {
  x: number;
  y: number;
  radius: number;
  life?: number;
  maxLife?: number;
  timer?: number;
  _arenaZoneScaled?: boolean;
  _capFadeTimer?: number;
  _capFadeMax?: number;
}

export interface UnifiedZoneStepOutcome {
  evaporatedSteam: boolean;
  expiredByCapFade: boolean;
}

const _scratchZoneStep: UnifiedZoneStepOutcome = {
  evaporatedSteam: false,
  expiredByCapFade: false,
};

/**
 * Applies active arena bounds clamping and 10-Arena Floor Zone rules:
 * - `cryo_vault`: grounded traps/puddles shrink radius 12% faster.
 * - `abyssal_tide`: fire/lava zones evaporate 35% faster with steam puffs.
 * - `toxic_reactor`: poison/acid zones persist +15% longer.
 * - 120ms cap-fade cleanly dissolves overflow zones beyond the 2-zone cap.
 */
export function stepUnifiedZoneInArena(
  zone: UnifiedZoneLike,
  dt: number,
  ctx: ArenaWeaponInteractionContext,
  elementKind: 'fire' | 'ice' | 'poison' | 'water' | 'generic'
): UnifiedZoneStepOutcome {
  _scratchZoneStep.evaporatedSteam = false;
  _scratchZoneStep.expiredByCapFade = false;

  // Keep floor zone center strictly within active arena bounds
  const pad = Math.min(28, Math.max(8, zone.radius * 0.35));
  zone.x = clampPhysics(zone.x, ctx.bounds.innerLeft + pad, ctx.bounds.innerRight - pad);
  zone.y = clampPhysics(zone.y, ctx.bounds.innerTop + pad, ctx.bounds.innerBottom - pad);

  if (typeof zone._capFadeTimer === 'number' && zone._capFadeTimer > 0) {
    zone._capFadeTimer -= dt;
    if (zone._capFadeTimer <= 0) {
      _scratchZoneStep.expiredByCapFade = true;
      return _scratchZoneStep;
    }
  }

  const mod = getArenaWeaponModifier(ctx.arenaId, ctx.isHyperOverdrive);

  // Cryo Vault: grounded traps/puddles shrink radius -12% faster
  if (mod.zoneRadiusShrinkMult > 1.0 && zone.radius > 16) {
    zone.radius = Math.max(16, zone.radius - dt * 2.8 * (mod.zoneRadiusShrinkMult - 1.0) * 8);
  }

  // Abyssal Tide: fire/lava zones evaporate 35% faster with steam puffs
  if (elementKind === 'fire' && mod.fireZoneDecayMult > 1.0) {
    const extraDecay = dt * (mod.fireZoneDecayMult - 1.0);
    if (typeof zone.life === 'number') {
      zone.life = Math.max(0, zone.life - extraDecay);
    } else if (typeof zone.timer === 'number') {
      zone.timer = Math.max(0, zone.timer - extraDecay);
    }
    _scratchZoneStep.evaporatedSteam = true;
  }

  // Toxic Reactor: poison/acid zones persist +15% longer
  if (elementKind === 'poison' && mod.poisonAcidDurationMult > 1.0 && !zone._arenaZoneScaled) {
    zone._arenaZoneScaled = true;
    if (typeof zone.life === 'number' && zone.life > 0) {
      zone.life *= mod.poisonAcidDurationMult;
    }
    if (typeof zone.maxLife === 'number' && zone.maxLife > 0) {
      zone.maxLife *= mod.poisonAcidDurationMult;
    }
    if (typeof zone.timer === 'number' && zone.timer > 0) {
      zone.timer *= mod.poisonAcidDurationMult;
    }
  }

  return _scratchZoneStep;
}

/**
 * Enforces Active Entity Caps (Zero Visual Soup):
 * Max 3 simultaneous projectiles/summons/traps per ball; max 2 active floor zones per ball.
 * Excess oldest entities are tagged to fade out cleanly over 120ms (`ENTITY_CAP_FADE_SEC`).
 */
export function enforceUnifiedEntityCap<T extends { _capFadeTimer?: number; _capFadeMax?: number }>(
  list: T[],
  maxActive: number
): void {
  if (!list || list.length <= maxActive) return;
  let activeCount = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i];
    if (!item) continue;
    if (typeof item._capFadeTimer === 'number' && item._capFadeTimer > 0) {
      continue;
    }
    activeCount += 1;
    if (activeCount > maxActive) {
      item._capFadeTimer = PHYSICS_CONFIG.ENTITY_CAP_FADE_SEC;
      item._capFadeMax = PHYSICS_CONFIG.ENTITY_CAP_FADE_SEC;
    }
  }
}

// ============================================================================
// WEAPON-VS-WEAPON SPARK CLASH CANCEL
// ============================================================================

export interface MeleeWeaponArcSnapshot {
  active: boolean;
  originX: number;
  originY: number;
  tipX: number;
  tipY: number;
  radius: number;
  angle: number;
}

export interface WeaponClashOutcome {
  clashed: boolean;
  clashX: number;
  clashY: number;
  nx: number;
  ny: number;
  kind: 'projectile_cancel' | 'melee_recoil' | 'melee_deflect';
  p1ProjIndex: number;
  p2ProjIndex: number;
}

const _scratchWeaponClash: WeaponClashOutcome = {
  clashed: false,
  clashX: 0,
  clashY: 0,
  nx: 1,
  ny: 0,
  kind: 'projectile_cancel',
  p1ProjIndex: -1,
  p2ProjIndex: -1,
};

/**
 * Resolves Weapon-vs-Weapon Spark Clash Cancel between opposing projectiles and melee weapon arcs.
 * Zero-GC: mutates and returns a single module-level scratch outcome descriptor.
 */
export function resolveWeaponVsWeaponClash(
  p1Projs: ReadonlyArray<UnifiedProjectileLike> | null,
  p2Projs: ReadonlyArray<UnifiedProjectileLike> | null,
  p1Melee: MeleeWeaponArcSnapshot | null,
  p2Melee: MeleeWeaponArcSnapshot | null
): WeaponClashOutcome {
  _scratchWeaponClash.clashed = false;
  _scratchWeaponClash.p1ProjIndex = -1;
  _scratchWeaponClash.p2ProjIndex = -1;

  // 1. Projectile vs. Projectile Spark Clash Cancel
  if (p1Projs && p2Projs && p1Projs.length > 0 && p2Projs.length > 0) {
    for (let i = 0; i < p1Projs.length; i++) {
      const a = p1Projs[i];
      if (!a || (typeof a._capFadeTimer === 'number' && a._capFadeTimer > 0)) continue;
      const rA = Math.max(8, a.radius ?? 10);
      for (let j = 0; j < p2Projs.length; j++) {
        const b = p2Projs[j];
        if (!b || (typeof b._capFadeTimer === 'number' && b._capFadeTimer > 0)) continue;
        const rB = Math.max(8, b.radius ?? 10);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= rA + rB + 4) {
          const invD = dist > 1e-4 ? 1 / dist : 1;
          _scratchWeaponClash.clashed = true;
          _scratchWeaponClash.clashX = (a.x + b.x) * 0.5;
          _scratchWeaponClash.clashY = (a.y + b.y) * 0.5;
          _scratchWeaponClash.nx = dx * invD;
          _scratchWeaponClash.ny = dy * invD;
          _scratchWeaponClash.kind = 'projectile_cancel';
          _scratchWeaponClash.p1ProjIndex = i;
          _scratchWeaponClash.p2ProjIndex = j;
          return _scratchWeaponClash;
        }
      }
    }
  }

  // 2. Melee Weapon Arc vs. Melee Weapon Arc Spark Recoil
  if (p1Melee && p1Melee.active && p2Melee && p2Melee.active) {
    const dx = p2Melee.tipX - p1Melee.tipX;
    const dy = p2Melee.tipY - p1Melee.tipY;
    const dist = Math.hypot(dx, dy);
    if (dist <= p1Melee.radius + p2Melee.radius + 10) {
      const invD = dist > 1e-4 ? 1 / dist : 1;
      _scratchWeaponClash.clashed = true;
      _scratchWeaponClash.clashX = (p1Melee.tipX + p2Melee.tipX) * 0.5;
      _scratchWeaponClash.clashY = (p1Melee.tipY + p2Melee.tipY) * 0.5;
      _scratchWeaponClash.nx = dx * invD;
      _scratchWeaponClash.ny = dy * invD;
      _scratchWeaponClash.kind = 'melee_recoil';
      return _scratchWeaponClash;
    }
  }

  // 3. Melee Weapon Arc vs. Opposing Projectile Spark Deflect Cancel
  if (p1Melee && p1Melee.active && p2Projs && p2Projs.length > 0) {
    for (let j = 0; j < p2Projs.length; j++) {
      const b = p2Projs[j];
      if (!b || (typeof b._capFadeTimer === 'number' && b._capFadeTimer > 0)) continue;
      const dx = b.x - p1Melee.tipX;
      const dy = b.y - p1Melee.tipY;
      const dist = Math.hypot(dx, dy);
      if (dist <= p1Melee.radius + Math.max(8, b.radius ?? 10) + 6) {
        const invD = dist > 1e-4 ? 1 / dist : 1;
        _scratchWeaponClash.clashed = true;
        _scratchWeaponClash.clashX = b.x;
        _scratchWeaponClash.clashY = b.y;
        _scratchWeaponClash.nx = dx * invD;
        _scratchWeaponClash.ny = dy * invD;
        _scratchWeaponClash.kind = 'melee_deflect';
        _scratchWeaponClash.p2ProjIndex = j;
        return _scratchWeaponClash;
      }
    }
  }

  if (p2Melee && p2Melee.active && p1Projs && p1Projs.length > 0) {
    for (let i = 0; i < p1Projs.length; i++) {
      const a = p1Projs[i];
      if (!a || (typeof a._capFadeTimer === 'number' && a._capFadeTimer > 0)) continue;
      const dx = a.x - p2Melee.tipX;
      const dy = a.y - p2Melee.tipY;
      const dist = Math.hypot(dx, dy);
      if (dist <= p2Melee.radius + Math.max(8, a.radius ?? 10) + 6) {
        const invD = dist > 1e-4 ? 1 / dist : 1;
        _scratchWeaponClash.clashed = true;
        _scratchWeaponClash.clashX = a.x;
        _scratchWeaponClash.clashY = a.y;
        _scratchWeaponClash.nx = dx * invD;
        _scratchWeaponClash.ny = dy * invD;
        _scratchWeaponClash.kind = 'melee_deflect';
        _scratchWeaponClash.p1ProjIndex = i;
        return _scratchWeaponClash;
      }
    }
  }

  return _scratchWeaponClash;
}

// ============================================================================
// 3-STAGE ANIMATION CLARITY STANDARD (ZERO-GC PRE-ALLOCATED SKILL CUE POOL)
// Stage 1 — Telegraph (90ms–160ms): Geometric charge indicator
// Stage 2 — Active Release (140ms–260ms): Bold crisp vector silhouette
// Stage 3 — Clean Recovery (120ms–200ms): Sharp tapering dissolve
// ============================================================================

export type SkillCueKind = 'blade_slash' | 'muzzle_shot' | 'ground_reticle' | 'core_pulse';

export interface SkillAnimCueSlot {
  active: boolean;
  kind: SkillCueKind;
  x: number;
  y: number;
  angle: number;
  radius: number;
  ageSec: number;
  telegraphSec: number; // 0.09..0.16
  releaseSec: number;   // 0.14..0.26
  recoverySec: number;  // 0.12..0.20
  elementColor: string;
  teamAccent: string;
  isOverdriveGold: boolean;
}

export const SKILL_ANIM_CUE_POOL_SIZE = 32;

export class SkillAnimCuePool {
  readonly slots: SkillAnimCueSlot[];
  private cursor = 0;

  constructor(capacity: number = SKILL_ANIM_CUE_POOL_SIZE) {
    this.slots = Array.from({ length: capacity }, () => ({
      active: false,
      kind: 'core_pulse' as SkillCueKind,
      x: 0,
      y: 0,
      angle: 0,
      radius: 42,
      ageSec: 0,
      telegraphSec: 0.11,
      releaseSec: 0.18,
      recoverySec: 0.15,
      elementColor: '#ffffff',
      teamAccent: TEAM_P1_ACCENT,
      isOverdriveGold: false,
    }));
  }

  clear(): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].active = false;
    }
    this.cursor = 0;
  }

  spawn(
    kind: SkillCueKind,
    x: number,
    y: number,
    angle: number,
    radius: number,
    elementColor: string,
    isPlayerOne: boolean,
    isOverdriveGold: boolean = false,
    telegraphSec: number = 0.11,
    releaseSec: number = 0.18,
    recoverySec: number = 0.15
  ): void {
    let slot = this.slots[this.cursor];
    for (let k = 0; k < this.slots.length; k++) {
      const idx = (this.cursor + k) % this.slots.length;
      if (!this.slots[idx].active) {
        slot = this.slots[idx];
        this.cursor = (idx + 1) % this.slots.length;
        break;
      }
    }
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.radius = Math.max(18, radius);
    slot.ageSec = 0;
    slot.telegraphSec = clampPhysics(telegraphSec, 0.09, 0.16);
    slot.releaseSec = clampPhysics(releaseSec, 0.14, 0.26);
    slot.recoverySec = clampPhysics(recoverySec, 0.12, 0.20);
    slot.elementColor = elementColor;
    slot.teamAccent = isPlayerOne ? TEAM_P1_ACCENT : TEAM_P2_ACCENT;
    slot.isOverdriveGold = isOverdriveGold;
  }

  update(dt: number): void {
    const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.ageSec += safeDt;
      if (s.ageSec >= s.telegraphSec + s.releaseSec + s.recoverySec) {
        s.active = false;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      const t1 = s.telegraphSec;
      const t2 = t1 + s.releaseSec;

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);

      if (s.ageSec < t1) {
        // STAGE 1 — TELEGRAPH (90ms–160ms): crisp geometric charge indicator so opponent can parry
        const u = clampPhysics(s.ageSec / t1, 0, 1);
        const alpha = 0.45 + u * 0.45;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = s.teamAccent;
        ctx.lineWidth = 2.0;
        if (s.kind === 'blade_slash') {
          // Crisp 4-point blade glint contracting toward release arc
          const gSize = (1 - u * 0.45) * 16;
          ctx.beginPath();
          ctx.moveTo(s.radius * 0.65 - gSize, 0);
          ctx.lineTo(s.radius * 0.65 + gSize, 0);
          ctx.moveTo(s.radius * 0.65, -gSize);
          ctx.lineTo(s.radius * 0.65, gSize);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, s.radius * (1.08 - u * 0.14), -0.65, 0.65);
          ctx.stroke();
        } else if (s.kind === 'muzzle_shot') {
          // Crisp muzzle charge dot + converging crosshair ticks
          const r = 14 * (1 - u * 0.55);
          ctx.beginPath();
          ctx.arc(s.radius * 0.55, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(s.radius * 0.55, 0, 3.2 + u * 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (s.kind === 'ground_reticle') {
          // Geometric octagonal ground target reticle contracting inward
          const r = s.radius * (1.18 - u * 0.18);
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // Core contraction ring
          const r = s.radius * (1.22 - u * 0.32);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (s.ageSec < t2) {
        // STAGE 2 — ACTIVE RELEASE (140ms–260ms): bold high-contrast vector silhouette aligned with real hitbox
        const u = clampPhysics((s.ageSec - t1) / s.releaseSec, 0, 1);
        const alpha = 0.95 - u * 0.25;
        ctx.globalAlpha = alpha;
        if (s.kind === 'blade_slash') {
          const arcSpan = 1.15;
          // Outer team ownership rim (or razor-thin Molten Gold in Hyper Arena Overdrive)
          ctx.strokeStyle = s.isOverdriveGold ? OVERDRIVE_MOLTEN_GOLD : s.teamAccent;
          ctx.lineWidth = 8.5 * (1 - u * 0.3);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, s.radius, -arcSpan, arcSpan);
          ctx.stroke();
          // Element mid-stroke
          ctx.strokeStyle = s.elementColor;
          ctx.lineWidth = 5.2 * (1 - u * 0.25);
          ctx.stroke();
          // Bright crisp white core
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        } else if (s.kind === 'muzzle_shot') {
          const len = s.radius * (0.85 + u * 0.55);
          ctx.strokeStyle = s.isOverdriveGold ? OVERDRIVE_MOLTEN_GOLD : s.teamAccent;
          ctx.lineWidth = 6.5 * (1 - u * 0.35);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.radius * 0.35, 0);
          ctx.lineTo(s.radius * 0.35 + len, 0);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else {
          const r = s.radius * (0.86 + u * 0.22);
          ctx.strokeStyle = s.isOverdriveGold ? OVERDRIVE_MOLTEN_GOLD : s.teamAccent;
          ctx.lineWidth = 5.5 * (1 - u * 0.3);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = s.elementColor;
          ctx.lineWidth = 3.0 * (1 - u * 0.25);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      } else {
        // STAGE 3 — CLEAN RECOVERY (120ms–200ms): sharp tapering dissolve
        const u = clampPhysics((s.ageSec - t2) / s.recoverySec, 0, 1);
        const alpha = (1 - u) * 0.55;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = s.isOverdriveGold ? OVERDRIVE_MOLTEN_GOLD : s.elementColor;
        ctx.lineWidth = Math.max(0.8, 3.0 * (1 - u));
        if (s.kind === 'blade_slash') {
          const arcSpan = 1.15 * (1 - u * 0.45);
          ctx.beginPath();
          ctx.arc(0, 0, s.radius * (1 + u * 0.08), -arcSpan, arcSpan);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, s.radius * (1.06 + u * 0.14), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }
}

/**
 * Draws the crisp thin Team Ownership Ring (#38BDF8 Sky for P1, #F43F5E Crimson for P2/Bot)
 * around any active projectile, blade, trap, or puddle so mirror matches are 100% readable at 144Hz.
 * Adds a razor-thin Molten Gold outer edge during Hyper Arena Overdrive or Solar Foundry Wall Burn.
 */
export function drawTeamOwnershipRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  isPlayerOne: boolean,
  alpha: number = 0.9,
  moltenGoldEdge: boolean = false
): void {
  if (radius <= 1 || alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = clampPhysics(alpha, 0, 1);
  ctx.strokeStyle = isPlayerOne ? TEAM_P1_ACCENT : TEAM_P2_ACCENT;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x, y, radius + 2.2, 0, Math.PI * 2);
  ctx.stroke();
  if (moltenGoldEdge) {
    ctx.strokeStyle = OVERDRIVE_MOLTEN_GOLD;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, radius + 4.0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export interface CombatGuardrailsAuditReport {
  passed: boolean;
  failures: string[];
}

/**
 * Deterministic verification audit for all Combat Balance Guardrails & Unified Weapon Physics rules.
 */
export function runCombatBalanceGuardrailsAudit(): CombatGuardrailsAuditReport {
  const failures: string[] = [];

  // 1. Single-Hit Damage Ceilings (14.5 standard, 24.0 Sudden Death)
  const stdHit = computeMomentumCollisionDamage({
    attackerSpeed: 40,
    relativeClosingSpeed: 45,
    attackerMass: 50,
    defenderMass: 24,
    kineticHeat: 1.5,
    isPerfectLaunch: true,
    isBankShot: true,
    defenderIsStaggered: true,
    defenderHp: 12,
    defenderMaxHp: 100,
    isSuddenDeath: false,
  });
  if (stdHit.damage > 14.5) failures.push(`Standard hit ${stdHit.damage} exceeded 14.5 cap`);

  const sdHit = computeMomentumCollisionDamage({
    attackerSpeed: 40,
    relativeClosingSpeed: 45,
    attackerMass: 50,
    defenderMass: 24,
    kineticHeat: 1.5,
    isPerfectLaunch: true,
    isBankShot: true,
    defenderIsStaggered: true,
    defenderHp: 12,
    defenderMaxHp: 100,
    isSuddenDeath: true,
  });
  if (sdHit.damage > 24.0) failures.push(`Sudden Death hit ${sdHit.damage} exceeded 24.0 cap`);

  // 2. Stun Diminishing Returns (0.32s -> 0.16s -> 1.5s immunity)
  const bal = createCombatBalanceState();
  const s1 = resolveStunWithDiminishingReturns(bal, 0.9);
  if (Math.abs(s1.appliedDurationSec - 0.32) > 0.001) failures.push(`Stun #1 was ${s1.appliedDurationSec}`);
  const s2 = resolveStunWithDiminishingReturns(bal, 0.9);
  if (Math.abs(s2.appliedDurationSec - 0.16) > 0.001) failures.push(`Stun #2 was ${s2.appliedDurationSec}`);
  const s3 = resolveStunWithDiminishingReturns(bal, 0.9);
  if (!s3.triggeredImmunity || s3.appliedDurationSec !== 0 || bal.stunImmunityTimer < 1.49) {
    failures.push('Stun #3 did not grant 1.5s immunity');
  }

  // 3. Slow cap & re-apply cooldown
  const slow1 = resolveSlowWithCooldown(bal, 3.0);
  const slow2 = resolveSlowWithCooldown(bal, 1.0);
  if (slow1 > 1.4 || slow2 !== 0) failures.push(`Slow cap/CD failed (${slow1}, ${slow2})`);

  // 4. Siphon cap (<= 45% dmg, max +3.5 HP, never > maxHp)
  const heal1 = computeCappedSiphonHeal(14, 0.9, 80, 100);
  const heal2 = computeCappedSiphonHeal(4, 0.9, 99, 100);
  if (heal1 > 3.5 || heal2 > 1.0) failures.push(`Siphon cap failed (${heal1}, ${heal2})`);

  // 5. Entity cap 120ms fade
  const list: Array<{ id: number; _capFadeTimer?: number }> = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  enforceUnifiedEntityCap(list, 3);
  if ((list[0]._capFadeTimer ?? 0) <= 0 || (list[3]._capFadeTimer ?? 0) > 0) {
    failures.push('Entity cap oldest-fade failed');
  }

  // 6. Weapon-vs-Weapon Spark Clash Cancel
  const clash = resolveWeaponVsWeaponClash(
    [{ x: 600, y: 400, radius: 10 }],
    [{ x: 610, y: 400, radius: 10 }],
    null,
    null
  );
  if (!clash.clashed || clash.kind !== 'projectile_cancel') {
    failures.push('Weapon-vs-Weapon projectile Spark Clash Cancel failed');
  }

  return { passed: failures.length === 0, failures };
}


