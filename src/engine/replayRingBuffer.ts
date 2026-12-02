/**
 * Lightweight Pre-Allocated 180-Frame Ring-Buffer "Instant Replay" Engine.
 * Records only primitive ball state (x, y, vx, vy, angle, scale, hp, chain)
 * and bitmask impact event flags per frame with ZERO runtime heap allocations.
 * Supports smooth 0.5x slow-motion interpolated playback directly on the arena canvas,
 * plus zero-allocation "Match Peak" 3-second window highlight snapshotting.
 */

export const REPLAY_BUFFER_CAPACITY = 180;

// Bitmask flags for key impact events within a recorded physics frame
export const REPLAY_EVENT_NONE = 0;
export const REPLAY_EVENT_CLASH = 1 << 0;
export const REPLAY_EVENT_BANK_SHOT = 1 << 1;
export const REPLAY_EVENT_DEADLOCK = 1 << 2;
export const REPLAY_EVENT_WALL_BOUNCE = 1 << 3;
export const REPLAY_EVENT_KO = 1 << 4;
export const REPLAY_EVENT_ARCHETYPE_SIG = 1 << 5;

export type ReplayClipMode = 'last_clash' | 'match_peak';

export interface ReplayFrameSlot {
  p1X: number;
  p1Y: number;
  p1Vx: number;
  p1Vy: number;
  p1Angle: number;
  p1ScaleX: number;
  p1ScaleY: number;
  p1SquashAngle: number;
  p1Hp: number;
  p1Dead: boolean;
  p1Chain: number;
  p1BankGold: number;

  p2X: number;
  p2Y: number;
  p2Vx: number;
  p2Vy: number;
  p2Angle: number;
  p2ScaleX: number;
  p2ScaleY: number;
  p2SquashAngle: number;
  p2Hp: number;
  p2Dead: boolean;
  p2Chain: number;
  p2BankGold: number;

  eventFlags: number;
  eventX: number;
  eventY: number;
  highlightScore: number;
}

/**
 * Pure zero-allocation frame highlight scorer used to rank 3-second action windows.
 * Scores Deadlock Clash breaks, 3x+ Bank Chains, and peak-velocity direct hits.
 */
export function computeFrameHighlightScore(
  eventFlags: number,
  p1Vx: number,
  p1Vy: number,
  p2Vx: number,
  p2Vy: number,
  p1Chain: number,
  p2Chain: number
): number {
  let score = 0;
  const maxChain = p1Chain > p2Chain ? p1Chain : p2Chain;
  const s1 = Math.hypot(p1Vx, p1Vy);
  const s2 = Math.hypot(p2Vx, p2Vy);
  const peakSpd = s1 > s2 ? s1 : s2;

  if (eventFlags & REPLAY_EVENT_DEADLOCK) {
    score += 160 + Math.round(peakSpd * 2.5);
  }
  if (eventFlags & REPLAY_EVENT_CLASH) {
    score += 48 + Math.round(peakSpd * 3.4);
    if (maxChain >= 3) {
      score += 110 + maxChain * 28;
    } else if (maxChain >= 1) {
      score += maxChain * 22;
    }
  }
  if ((eventFlags & (REPLAY_EVENT_BANK_SHOT | REPLAY_EVENT_WALL_BOUNCE)) && maxChain >= 3) {
    score += 65 + maxChain * 18;
  }
  if (eventFlags & REPLAY_EVENT_ARCHETYPE_SIG) {
    score += 38;
  }
  if (eventFlags & REPLAY_EVENT_KO) {
    score += 42;
  }
  return score;
}

export class ReplayRingBuffer {
  private readonly slots: ReplayFrameSlot[];
  private writeIndex = 0;
  private count = 0;
  private rollingScoreSum = 0;

  constructor(capacity: number = REPLAY_BUFFER_CAPACITY) {
    this.slots = new Array<ReplayFrameSlot>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.slots[i] = {
        p1X: 0,
        p1Y: 0,
        p1Vx: 0,
        p1Vy: 0,
        p1Angle: 0,
        p1ScaleX: 1,
        p1ScaleY: 1,
        p1SquashAngle: 0,
        p1Hp: 100,
        p1Dead: false,
        p1Chain: 0,
        p1BankGold: 0,

        p2X: 0,
        p2Y: 0,
        p2Vx: 0,
        p2Vy: 0,
        p2Angle: 0,
        p2ScaleX: 1,
        p2ScaleY: 1,
        p2SquashAngle: 0,
        p2Hp: 100,
        p2Dead: false,
        p2Chain: 0,
        p2BankGold: 0,

        eventFlags: 0,
        eventX: 0,
        eventY: 0,
        highlightScore: 0,
      };
    }
  }

  get length(): number {
    return this.count;
  }

  get capacity(): number {
    return this.slots.length;
  }

  get windowHighlightScore(): number {
    return this.rollingScoreSum;
  }

  clear(): void {
    this.writeIndex = 0;
    this.count = 0;
    this.rollingScoreSum = 0;
  }

  /**
   * Records a single frame into the circular buffer without allocating memory.
   */
  recordFrame(
    p1X: number,
    p1Y: number,
    p1Vx: number,
    p1Vy: number,
    p1Angle: number,
    p1ScaleX: number,
    p1ScaleY: number,
    p1SquashAngle: number,
    p1Hp: number,
    p1Dead: boolean,
    p1Chain: number,
    p1BankGold: number,
    p2X: number,
    p2Y: number,
    p2Vx: number,
    p2Vy: number,
    p2Angle: number,
    p2ScaleX: number,
    p2ScaleY: number,
    p2SquashAngle: number,
    p2Hp: number,
    p2Dead: boolean,
    p2Chain: number,
    p2BankGold: number,
    eventFlags: number,
    eventX: number,
    eventY: number,
    highlightScore: number = 0
  ): void {
    const slot = this.slots[this.writeIndex];
    if (this.count === this.slots.length) {
      this.rollingScoreSum = Math.max(0, this.rollingScoreSum - slot.highlightScore);
    }

    slot.p1X = p1X;
    slot.p1Y = p1Y;
    slot.p1Vx = p1Vx;
    slot.p1Vy = p1Vy;
    slot.p1Angle = p1Angle;
    slot.p1ScaleX = p1ScaleX;
    slot.p1ScaleY = p1ScaleY;
    slot.p1SquashAngle = p1SquashAngle;
    slot.p1Hp = p1Hp;
    slot.p1Dead = p1Dead;
    slot.p1Chain = p1Chain;
    slot.p1BankGold = p1BankGold;

    slot.p2X = p2X;
    slot.p2Y = p2Y;
    slot.p2Vx = p2Vx;
    slot.p2Vy = p2Vy;
    slot.p2Angle = p2Angle;
    slot.p2ScaleX = p2ScaleX;
    slot.p2ScaleY = p2ScaleY;
    slot.p2SquashAngle = p2SquashAngle;
    slot.p2Hp = p2Hp;
    slot.p2Dead = p2Dead;
    slot.p2Chain = p2Chain;
    slot.p2BankGold = p2BankGold;

    slot.eventFlags = eventFlags;
    slot.eventX = eventX;
    slot.eventY = eventY;
    slot.highlightScore = highlightScore;

    this.rollingScoreSum += highlightScore;

    this.writeIndex = (this.writeIndex + 1) % this.slots.length;
    if (this.count < this.slots.length) {
      this.count++;
    }
  }

  /**
   * Copies all chronological frames from another ReplayRingBuffer into this pre-allocated buffer
   * with ZERO runtime heap allocations (used to snapshot the "Match Peak" 3-second highlight window).
   */
  copyFrom(source: ReplayRingBuffer): void {
    const n = Math.min(this.slots.length, source.length);
    let scoreSum = 0;
    for (let i = 0; i < n; i++) {
      const src = source.getChronologicalFrame(i);
      const dst = this.slots[i];
      dst.p1X = src.p1X;
      dst.p1Y = src.p1Y;
      dst.p1Vx = src.p1Vx;
      dst.p1Vy = src.p1Vy;
      dst.p1Angle = src.p1Angle;
      dst.p1ScaleX = src.p1ScaleX;
      dst.p1ScaleY = src.p1ScaleY;
      dst.p1SquashAngle = src.p1SquashAngle;
      dst.p1Hp = src.p1Hp;
      dst.p1Dead = src.p1Dead;
      dst.p1Chain = src.p1Chain;
      dst.p1BankGold = src.p1BankGold;

      dst.p2X = src.p2X;
      dst.p2Y = src.p2Y;
      dst.p2Vx = src.p2Vx;
      dst.p2Vy = src.p2Vy;
      dst.p2Angle = src.p2Angle;
      dst.p2ScaleX = src.p2ScaleX;
      dst.p2ScaleY = src.p2ScaleY;
      dst.p2SquashAngle = src.p2SquashAngle;
      dst.p2Hp = src.p2Hp;
      dst.p2Dead = src.p2Dead;
      dst.p2Chain = src.p2Chain;
      dst.p2BankGold = src.p2BankGold;

      dst.eventFlags = src.eventFlags;
      dst.eventX = src.eventX;
      dst.eventY = src.eventY;
      dst.highlightScore = src.highlightScore;
      scoreSum += src.highlightScore;
    }
    this.count = n;
    this.writeIndex = n % this.slots.length;
    this.rollingScoreSum = scoreSum;
  }

  /**
   * Retrieves logical frame at chronological index [0 .. count - 1],
   * where 0 is the oldest frame in the 3-second window and count - 1 is the newest.
   */
  getChronologicalFrame(logicalIndex: number): ReplayFrameSlot {
    if (this.count === 0) return this.slots[0];
    const clamped = Math.max(0, Math.min(this.count - 1, logicalIndex));
    const oldestIndex =
      this.count < this.slots.length
        ? 0
        : this.writeIndex;
    const physicalIndex = (oldestIndex + clamped) % this.slots.length;
    return this.slots[physicalIndex];
  }
}
