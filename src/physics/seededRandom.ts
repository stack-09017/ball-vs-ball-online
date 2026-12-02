import { PHYSICS_CONFIG } from './physicsConfig';

/**
 * Lightweight, deterministic 32-bit Mulberry32 Seeded PRNG.
 * Guarantees 100% identical random sequences across both clients and the
 * Cloudflare Worker Durable Object given the same match/round seed.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Returns a deterministic float in [0, 1). */
  next = (): number => {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /** Returns a deterministic float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns a deterministic integer in [min, maxInclusive]. */
  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }
}

export function hashSeedString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x1a2b3c4d;
}

export function deriveRoundSeed(matchSeed: number, roundNumber: number): number {
  let mixed = ((matchSeed >>> 0) ^ Math.imul((roundNumber + 1) >>> 0, 0x9e3779b1)) >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 0x85ebca6b) >>> 0;
  mixed ^= mixed >>> 13;
  return mixed || 0x2468ace1;
}

export function createSeededRng(seed: number): () => number {
  const prng = new SeededRandom(seed);
  return prng.next;
}

export interface OnlineBallSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angularVelocity?: number;
  receivedAt: number;
}

export interface ReconcileBounds {
  innerLeft: number;
  innerRight: number;
  innerTop: number;
  innerBottom: number;
}

export interface ReconcileTargetBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angularVelocity: number;
  targetX: number;
  targetY: number;
  targetVx: number;
  targetVy: number;
  visualOffsetX?: number;
  visualOffsetY?: number;
}

export interface ReconciliationResult {
  desyncPx: number;
  snapped: boolean;
}

/** Max positional correction (px) absorbed into visualOffsetX/Y instead of visible snapping. */
export const VISUAL_SYNC_SMOOTH_MAX_PX = 48;
/** Exponential time constant (~55ms) for decaying online visual reconciliation offsets back to zero. */
export const VISUAL_SYNC_DECAY_TAU_SEC = 0.055;
/** Upper jitter absorption window (~80ms) for velocity-aware remote extrapolation. */
const ONLINE_JITTER_EXTRAPOLATION_CAP_SEC = 0.08;
/** Hard teleport / round-reset snap threshold (px). */
const ONLINE_TELEPORT_SNAP_PX = 140;

/**
 * Smoothly decays a ball's purely visual online sync offset back toward (0, 0) over ~55ms.
 * Never mutates logical physics coordinates (x, y).
 */
export function decayVisualSyncOffset(
  body: { visualOffsetX?: number; visualOffsetY?: number },
  dt: number,
  tauSec: number = VISUAL_SYNC_DECAY_TAU_SEC
): void {
  const ox = body.visualOffsetX ?? 0;
  const oy = body.visualOffsetY ?? 0;
  if (ox === 0 && oy === 0) return;
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const decay = Math.exp(-safeDt / Math.max(0.01, tauSec));
  const nextX = ox * decay;
  const nextY = oy * decay;
  body.visualOffsetX = Math.abs(nextX) < 0.08 ? 0 : nextX;
  body.visualOffsetY = Math.abs(nextY) < 0.08 ? 0 : nextY;
}

const _scratchReconcileResult: ReconciliationResult = { desyncPx: 0, snapped: false };

/**
 * Silky Velocity-Aware Online State Interpolator & Micro-Jitter Smoother (Client-Only).
 * Absorbs packet-arrival jitter up to ~80ms with damped velocity prediction so remote balls
 * glide at full 60/144Hz fluidity without rubber-banding, blends minor corrections smoothly
 * via visualOffsetX/visualOffsetY, gracefully decelerates during transient packet gaps,
 * and snaps cleanly on large teleports or round resets. Zero per-frame heap allocations.
 */
export function reconcileRemoteBallState(
  body: ReconcileTargetBody,
  snapshot: OnlineBallSnapshot,
  bounds: ReconcileBounds,
  dt: number,
  timeScale: number,
  nowPerfMs: number
): ReconciliationResult {
  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  const minX = bounds.innerLeft + body.radius;
  const maxX = bounds.innerRight - body.radius;
  const minY = bounds.innerTop + body.radius;
  const maxY = bounds.innerBottom - body.radius;

  if (
    !snapshot ||
    !Number.isFinite(snapshot.x) ||
    !Number.isFinite(snapshot.y) ||
    !Number.isFinite(snapshot.vx) ||
    !Number.isFinite(snapshot.vy)
  ) {
    body.x = Math.max(minX, Math.min(maxX, Number.isFinite(body.x) ? body.x : (minX + maxX) * 0.5));
    body.y = Math.max(minY, Math.min(maxY, Number.isFinite(body.y) ? body.y : (minY + maxY) * 0.5));
    _scratchReconcileResult.desyncPx = 0;
    _scratchReconcileResult.snapped = false;
    return _scratchReconcileResult;
  }

  const maxExtrapSec = Math.max(
    ONLINE_JITTER_EXTRAPOLATION_CAP_SEC,
    PHYSICS_CONFIG.ONLINE_EXTRAPOLATION_MAX_SEC
  );
  const rawAgeSec = Math.max(0, (nowPerfMs - snapshot.receivedAt) / 1000);
  const ageSec = Math.min(maxExtrapSec, rawAgeSec);

  // Gently damp extrapolated velocity past 40ms so delayed packets never overshoot into walls or rubber-band
  const dampFactor =
    ageSec <= 0.04 ? 1.0 : Math.max(0.72, 1.0 - ((ageSec - 0.04) / Math.max(0.04, maxExtrapSec - 0.04)) * 0.24);
  const ageSteps = ageSec * 60 * timeScale * dampFactor;

  const predictedX = Math.max(minX, Math.min(maxX, snapshot.x + snapshot.vx * ageSteps));
  const predictedY = Math.max(minY, Math.min(maxY, snapshot.y + snapshot.vy * ageSteps));

  body.targetX = predictedX;
  body.targetY = predictedY;
  body.targetVx = snapshot.vx;
  body.targetVy = snapshot.vy;

  // If experiencing a transient packet gap (> maxExtrapSec), smoothly damp coasting velocity inside arena bounds
  if (rawAgeSec > maxExtrapSec) {
    const gapOverSec = Math.min(0.5, rawAgeSec - maxExtrapSec);
    const gapDamp = Math.exp(-gapOverSec * 3.5 * safeDt * 12);
    body.vx *= gapDamp;
    body.vy *= gapDamp;
  }

  // Step current body gently along its own blended velocity before applying error correction
  // so high-refresh displays (120/144Hz) glide continuously between 20-30Hz server packets
  const stepScale = safeDt * 60 * timeScale;
  const coastX = Math.max(minX, Math.min(maxX, body.x + body.vx * stepScale));
  const coastY = Math.max(minY, Math.min(maxY, body.y + body.vy * stepScale));

  const errX = predictedX - coastX;
  const errY = predictedY - coastY;
  const desyncPx = Math.hypot(errX, errY);
  const snapThreshold = Math.min(ONLINE_TELEPORT_SNAP_PX, Math.max(110, PHYSICS_CONFIG.ONLINE_SNAP_DESYNC_PX));

  if (desyncPx > snapThreshold) {
    // Large teleport, round reset, or severe packet drop: snap cleanly with zero residual offset
    body.x = predictedX;
    body.y = predictedY;
    body.vx = snapshot.vx;
    body.vy = snapshot.vy;
    body.visualOffsetX = 0;
    body.visualOffsetY = 0;
    if (typeof snapshot.angularVelocity === 'number' && Number.isFinite(snapshot.angularVelocity)) {
      body.angularVelocity = snapshot.angularVelocity;
    }
    _scratchReconcileResult.desyncPx = desyncPx;
    _scratchReconcileResult.snapped = true;
    return _scratchReconcileResult;
  }

  // Velocity-aware micro-jitter error blend:
  // ultra-gentle below 6px (absorbs network jitter), smooth mid-range, brisk convergence above 32px
  const rateScale = desyncPx < 6 ? 0.58 : desyncPx < 32 ? 0.92 : 1.38;
  const posAlpha = 1 - Math.exp(-PHYSICS_CONFIG.ONLINE_BLEND_RATE * rateScale * safeDt);
  const velAlpha = 1 - Math.exp(-(PHYSICS_CONFIG.ONLINE_BLEND_RATE * 1.55) * safeDt);

  const nextX = Math.max(minX, Math.min(maxX, coastX + errX * posAlpha));
  const nextY = Math.max(minY, Math.min(maxY, coastY + errY * posAlpha));
  const correctionDx = nextX - coastX;
  const correctionDy = nextY - coastY;

  body.x = nextX;
  body.y = nextY;
  body.vx += (snapshot.vx - body.vx) * velAlpha;
  body.vy += (snapshot.vy - body.vy) * velAlpha;

  // Absorb minor positional corrections into visualOffsetX/Y so rendered motion never jitters or snaps
  if (desyncPx < VISUAL_SYNC_SMOOTH_MAX_PX && desyncPx > 0.25) {
    const rawOx = (body.visualOffsetX ?? 0) - correctionDx * 0.78;
    const rawOy = (body.visualOffsetY ?? 0) - correctionDy * 0.78;
    const mag = Math.hypot(rawOx, rawOy);
    if (mag > VISUAL_SYNC_SMOOTH_MAX_PX) {
      const clampScale = VISUAL_SYNC_SMOOTH_MAX_PX / mag;
      body.visualOffsetX = rawOx * clampScale;
      body.visualOffsetY = rawOy * clampScale;
    } else {
      body.visualOffsetX = rawOx;
      body.visualOffsetY = rawOy;
    }
  } else if (desyncPx >= VISUAL_SYNC_SMOOTH_MAX_PX) {
    body.visualOffsetX = 0;
    body.visualOffsetY = 0;
  }

  if (typeof snapshot.angularVelocity === 'number' && Number.isFinite(snapshot.angularVelocity)) {
    body.angularVelocity += (snapshot.angularVelocity - body.angularVelocity) * velAlpha;
  }

  _scratchReconcileResult.desyncPx = desyncPx;
  _scratchReconcileResult.snapped = false;
  return _scratchReconcileResult;
}
