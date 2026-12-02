/**
 * Zero-Allocation Generic Object Pool for high-frequency VFX & Debris.
 * Pre-allocates all slot instances upfront and manages active items via
 * O(1) swap-remove, eliminating Garbage Collection micro-stutters during intense clashes.
 */
export class ObjectPool<T> {
  private readonly slots: T[];
  private activeCount = 0;
  readonly capacity: number;

  constructor(capacity: number, factory: () => T) {
    this.capacity = Math.max(1, capacity);
    this.slots = new Array<T>(this.capacity);
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i] = factory();
    }
  }

  get length(): number {
    return this.activeCount;
  }

  /**
   * Acquires a pooled slot. If capacity is reached, cleanly recycles the oldest
   * active slot (index 0) by rotating it to the back so visual chaos remains hard-capped
   * with zero runtime allocations.
   */
  acquire(): T {
    if (this.activeCount < this.capacity) {
      const slot = this.slots[this.activeCount];
      this.activeCount++;
      return slot;
    }
    // Pool full: recycle oldest active slot (index 0) cleanly without allocation
    const oldest = this.slots[0];
    const lastIdx = this.capacity - 1;
    for (let i = 0; i < lastIdx; i++) {
      this.slots[i] = this.slots[i + 1];
    }
    this.slots[lastIdx] = oldest;
    return oldest;
  }

  /**
   * Returns active slot at index i.
   */
  get(index: number): T {
    return this.slots[index];
  }

  /**
   * Releases active item at index i in O(1) via swap with last active slot.
   * Safe when iterating backwards: for (let i = pool.length - 1; i >= 0; i--).
   */
  releaseAt(index: number): void {
    if (index < 0 || index >= this.activeCount) return;
    this.activeCount--;
    if (index < this.activeCount) {
      const tmp = this.slots[index];
      this.slots[index] = this.slots[this.activeCount];
      this.slots[this.activeCount] = tmp;
    }
  }

  /**
   * Releases all active slots in O(1) without touching memory.
   */
  clear(): void {
    this.activeCount = 0;
  }

  /**
   * Iterates over all active slots forward (safe when not releasing).
   */
  forEachActive(fn: (item: T, index: number) => void): void {
    for (let i = 0; i < this.activeCount; i++) {
      fn(this.slots[i], i);
    }
  }
}

export interface PooledShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  secondaryColor: string | undefined;
  lineWidth: number;
  expansionSpeed: number;
  alpha: number;
  isImplosion?: boolean;
  implosionLife?: number;
  implosionMaxLife?: number;
  startRadius?: number;
}

export interface PooledChromaticGlitch {
  x: number;
  y: number;
  tx: number;
  ty: number;
  length: number;
  offsetNormal: number;
  splitPx: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  primaryColor: string;
  secondaryColor: string;
}

export interface PooledImpactFlash {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  colorA: string;
  colorB: string;
  blendedColor: string;
  alpha: number;
  life: number;
  maxLife: number;
  angle: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  sparkCount: number;
  debrisCount: number;
  seed: number;
  isGlancing: boolean;
}

export interface PooledSuctionParticle {
  targetBall: 'p1' | 'p2';
  angle: number;
  dist: number;
  startDist: number;
  speed: number;
  size: number;
  color: string;
  alpha: number;
}

export type ShatterArchetypeStyle =
  | 'cyberstriker'
  | 'moltenbrawler'
  | 'voidphantom'
  | 'teslaspark'
  | 'crystal'
  | 'metallic'
  | 'stone'
  | 'ember'
  | 'plasma'
  | 'arcane'
  | 'organic'
  | 'blade'
  | 'default';

export interface PooledShatterShard {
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
  rotation: number;
  color: string;
  glowColor: string;
  life: number;
  maxLife: number;
  points: { x: number; y: number }[];
  pointCount: number;
  isPersistentMicroDebris: boolean;
  plowCooldown: number;
  archetypeStyle: ShatterArchetypeStyle;
  seed: number;
  arcTimer: number;
  arcX: number;
  arcY: number;
}

export function createShockwavePool(capacity: number): ObjectPool<PooledShockwave> {
  return new ObjectPool<PooledShockwave>(capacity, () => ({
    x: 0,
    y: 0,
    radius: 0,
    maxRadius: 80,
    color: '#ffffff',
    secondaryColor: undefined,
    lineWidth: 3.5,
    expansionSpeed: 340,
    alpha: 0,
    isImplosion: false,
    implosionLife: 0,
    implosionMaxLife: 0.34,
    startRadius: 76,
  }));
}

export function createChromaticGlitchPool(capacity: number): ObjectPool<PooledChromaticGlitch> {
  return new ObjectPool<PooledChromaticGlitch>(capacity, () => ({
    x: 0,
    y: 0,
    tx: 1,
    ty: 0,
    length: 54,
    offsetNormal: 0,
    splitPx: 4,
    lineWidth: 2.5,
    life: 0,
    maxLife: 0.22,
    primaryColor: '#22d3ee',
    secondaryColor: '#f43f5e',
  }));
}

export function createImpactFlashPool(capacity: number): ObjectPool<PooledImpactFlash> {
  return new ObjectPool<PooledImpactFlash>(capacity, () => ({
    x: 0,
    y: 0,
    radius: 16,
    maxRadius: 96,
    colorA: '#ffffff',
    colorB: '#38bdf8',
    blendedColor: '#ffffff',
    alpha: 0,
    life: 0,
    maxLife: 0.16,
    angle: 0,
    nx: 1,
    ny: 0,
    tx: 0,
    ty: 1,
    sparkCount: 10,
    debrisCount: 4,
    seed: 1,
    isGlancing: false,
  }));
}

export function createSuctionParticlePool(capacity: number): ObjectPool<PooledSuctionParticle> {
  return new ObjectPool<PooledSuctionParticle>(capacity, () => ({
    targetBall: 'p1',
    angle: 0,
    dist: 60,
    startDist: 60,
    speed: 180,
    size: 2.5,
    color: '#ffffff',
    alpha: 0,
  }));
}

export function createShatterShardPool(capacity: number): ObjectPool<PooledShatterShard> {
  return new ObjectPool<PooledShatterShard>(capacity, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 10,
    mass: 4,
    restitution: 0.82,
    angularVelocity: 0,
    isDead: false,
    isImmobile: false,
    rotation: 0,
    color: '#ffffff',
    glowColor: '#38bdf8',
    life: 0,
    maxLife: 2.2,
    // Pre-allocate 6 vertex slots so shard creation never allocates new arrays/points
    points: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    pointCount: 4,
    isPersistentMicroDebris: false,
    plowCooldown: 0,
    archetypeStyle: 'default',
    seed: 0,
    arcTimer: 0,
    arcX: 0,
    arcY: 0,
  }));
}

export interface PooledGrazeArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  color: string;
  secondaryColor: string;
  life: number;
  maxLife: number;
  intensity: number;
  seed: number;
}

export function createGrazeArcPool(capacity: number): ObjectPool<PooledGrazeArc> {
  return new ObjectPool<PooledGrazeArc>(capacity, () => ({
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    midX: 0,
    midY: 0,
    color: '#38bdf8',
    secondaryColor: '#fde047',
    life: 0,
    maxLife: 0.22,
    intensity: 1,
    seed: 1,
  }));
}

export interface PooledImpactCallout {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  strokeColor: string;
  fontSize: number;
  scale: number;
  life: number;
  maxLife: number;
  isMajor: boolean;
  ownerSlot?: 'p1' | 'p2';
}

export function createImpactCalloutPool(capacity: number): ObjectPool<PooledImpactCallout> {
  return new ObjectPool<PooledImpactCallout>(capacity, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: -48,
    text: '',
    color: '#ffffff',
    strokeColor: '#020617',
    fontSize: 22,
    scale: 1,
    life: 0,
    maxLife: 0.65,
    isMajor: false,
    ownerSlot: 'p1',
  }));
}

export interface PooledAirShearStreak {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  length: number;
  width: number;
  speed: number;
  life: number;
  maxLife: number;
  intensity: number;
  color: string;
}

export function createAirShearStreakPool(capacity: number): ObjectPool<PooledAirShearStreak> {
  return new ObjectPool<PooledAirShearStreak>(capacity, () => ({
    x: 0,
    y: 0,
    dirX: 1,
    dirY: 0,
    length: 68,
    width: 2.2,
    speed: 260,
    life: 0,
    maxLife: 0.22,
    intensity: 0.85,
    color: '#e0f2fe',
  }));
}

export interface PooledSlipstreamChevron {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  wingSpan: number;
  depth: number;
  life: number;
  maxLife: number;
  color: string;
}

export function createSlipstreamChevronPool(capacity: number): ObjectPool<PooledSlipstreamChevron> {
  return new ObjectPool<PooledSlipstreamChevron>(capacity, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    wingSpan: 24,
    depth: 13,
    life: 0,
    maxLife: 0.28,
    color: '#22d3ee',
  }));
}

export interface PooledImpactWedge {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  angle: number;
  reach: number;
  spreadRad: number;
  life: number;
  maxLife: number;
  color: string;
  intensity: number;
}

export function createImpactWedgePool(capacity: number): ObjectPool<PooledImpactWedge> {
  return new ObjectPool<PooledImpactWedge>(capacity, () => ({
    x: 0,
    y: 0,
    dirX: 1,
    dirY: 0,
    angle: 0,
    reach: 86,
    spreadRad: 0.44,
    life: 0,
    maxLife: 0.22,
    color: '#fde047',
    intensity: 1.0,
  }));
}

const SMOKE_PALETTE = ['#4b5563', '#6b7280', '#374151', '#9ca3af', '#1f2937'] as const;
const EMBER_PALETTE = ['#ff5722', '#ff9800', '#f97316', '#fbbf24', '#ef4444'] as const;
const ICE_SHARD_PALETTE = ['#06b6d4', '#22d3ee', '#67e8f9', '#a5f3fc', '#e0f2fe'] as const;
const CLOUD_WHITE_PALETTE = ['#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0'] as const;

export function colorToRgbFloats(color: string = '#f59e0b'): { r: number; g: number; b: number } {
  if (!color) return { r: 0.96, g: 0.62, b: 0.07 };
  if (color.startsWith('#')) {
    let c = color.slice(1);
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const n = parseInt(c, 16);
    if (!isNaN(n)) {
      return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
    }
  }
  return { r: 0.96, g: 0.62, b: 0.07 };
}

export interface PooledExplosionParticleSlot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  opacity: number;
  decay: number;
  reset(x: number, y: number, color: string, speedMultiplier?: number): this;
}

export interface PooledRisingCircleParticleSlot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  opacity: number;
  isSmoke: boolean;
  decay: number;
  growth: number;
  reset(x: number, y: number, kind?: 'smoke' | 'ember'): this;
}

/**
 * Centralized Zero-Allocation ParticlePool for all transient combat effects:
 * - Contiguous Float32Array kinematics buffer for sparks, embers, smoke clouds, square tech sparks,
 *   directional slash streaks, and angular debris fragments.
 * - Pre-allocated ObjectPools for expanding/imploding shockwaves and physical polygon shatter shards.
 * - Eliminates per-frame and per-collision heap allocations to prevent GC spikes.
 */
export class ParticlePool {
  static readonly MAX = 220;
  static readonly STRIDE = 12;
  private static readonly RECYCLE_RING_CAP = 96;

  // Contiguous TypedArrays for zero-GC 120Hz particle kinematics & rendering
  readonly data = new Float32Array(ParticlePool.MAX * ParticlePool.STRIDE);
  readonly angVel = new Float32Array(ParticlePool.MAX);
  readonly colorIndices = new Uint16Array(ParticlePool.MAX);

  // Pre-allocated sub-pools for transient shockwaves & physical shatter debris shards
  readonly shockwavePool: ObjectPool<PooledShockwave>;
  readonly shatterShardPool: ObjectPool<PooledShatterShard>;

  private readonly paletteStrings: string[] = [];
  private readonly colorMap = new Map<string, number>();
  count = 0;
  activeCap = ParticlePool.MAX;
  private overwriteCursor = 0;
  private prewarmed = false;

  // Pre-allocated object recycle rings for legacy callers
  private explosionRecyclePool: PooledExplosionParticleSlot[] = [];
  private explosionRecycleCursor = 0;
  private risingCircleRecyclePool: PooledRisingCircleParticleSlot[] = [];
  private risingCircleRecycleCursor = 0;

  constructor(shockwaveCapacity: number = 14, shatterShardCapacity: number = 28) {
    this.shockwavePool = createShockwavePool(shockwaveCapacity);
    this.shatterShardPool = createShatterShardPool(shatterShardCapacity);
  }

  private createExplosionSlot(
    x: number,
    y: number,
    color: string,
    speedMultiplier: number = 1
  ): PooledExplosionParticleSlot {
    const slot: PooledExplosionParticleSlot = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 5,
      color,
      opacity: 1.0,
      decay: 0.01,
      reset(nx: number, ny: number, nColor: string, nSpeedMult: number = 1) {
        this.x = nx;
        this.y = ny;
        const angle = Math.random() * Math.PI * 2;
        const speed = (6.0 + Math.random() * 18.0) * nSpeedMult;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.radius = 4 + Math.random() * 6.5;
        this.color = nColor;
        this.opacity = 1.0;
        this.decay = 0.007 + Math.random() * 0.006;
        return this;
      },
    };
    return slot.reset(x, y, color, speedMultiplier);
  }

  private createRisingCircleSlot(
    x: number,
    y: number,
    kind: 'smoke' | 'ember' = 'ember'
  ): PooledRisingCircleParticleSlot {
    const slot: PooledRisingCircleParticleSlot = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 8,
      color: '#f97316',
      opacity: 1.0,
      isSmoke: false,
      decay: 0.008,
      growth: 0.08,
      reset(nx: number, ny: number, nKind: 'smoke' | 'ember' = 'ember') {
        this.isSmoke = nKind === 'smoke';
        this.x = nx + (Math.random() - 0.5) * 32;
        this.y = ny + (Math.random() - 0.5) * 32;
        this.vx = (Math.random() - 0.5) * (this.isSmoke ? 4.5 : 9.5);
        this.vy = -(3.0 + Math.random() * (this.isSmoke ? 5.0 : 9.5));
        this.radius = this.isSmoke ? 12 + Math.random() * 18 : 5 + Math.random() * 8;
        this.color = this.isSmoke
          ? SMOKE_PALETTE[Math.floor(Math.random() * SMOKE_PALETTE.length)]
          : EMBER_PALETTE[Math.floor(Math.random() * EMBER_PALETTE.length)];
        this.opacity = this.isSmoke ? 0.88 : 1.0;
        this.decay = this.isSmoke ? 0.005 + Math.random() * 0.004 : 0.007 + Math.random() * 0.005;
        this.growth = this.isSmoke ? 0.28 : 0.08;
        return this;
      },
    };
    return slot.reset(x, y, kind);
  }

  private internColor(color: string): number {
    const existing = this.colorMap.get(color);
    if (existing !== undefined) return existing;
    const rgb = colorToRgbFloats(color);
    const css = `rgb(${Math.floor(rgb.r * 255)},${Math.floor(rgb.g * 255)},${Math.floor(rgb.b * 255)})`;
    const nextIdx = this.paletteStrings.length;
    if (nextIdx >= 512) {
      return 0;
    }
    this.paletteStrings.push(css);
    this.colorMap.set(color, nextIdx);
    return nextIdx;
  }

  acquireExplosionParticle(
    x: number,
    y: number,
    color: string,
    speedMultiplier: number = 1
  ): PooledExplosionParticleSlot {
    const cap = ParticlePool.RECYCLE_RING_CAP;
    let instance: PooledExplosionParticleSlot;
    if (this.explosionRecyclePool.length < cap) {
      instance = this.createExplosionSlot(x, y, color, speedMultiplier);
      this.explosionRecyclePool.push(instance);
    } else {
      instance = this.explosionRecyclePool[this.explosionRecycleCursor % cap];
      this.explosionRecycleCursor = (this.explosionRecycleCursor + 1) % cap;
      instance.reset(x, y, color, speedMultiplier);
    }
    return instance;
  }

  acquireRisingCircleParticle(
    x: number,
    y: number,
    kind: 'smoke' | 'ember' = 'ember'
  ): PooledRisingCircleParticleSlot {
    const cap = ParticlePool.RECYCLE_RING_CAP;
    let instance: PooledRisingCircleParticleSlot;
    if (this.risingCircleRecyclePool.length < cap) {
      instance = this.createRisingCircleSlot(x, y, kind);
      this.risingCircleRecyclePool.push(instance);
    } else {
      instance = this.risingCircleRecyclePool[this.risingCircleRecycleCursor % cap];
      this.risingCircleRecycleCursor = (this.risingCircleRecycleCursor + 1) % cap;
      instance.reset(x, y, kind);
    }
    return instance;
  }

  setLowQualityCap(lowQuality: boolean): void {
    const nextCap = lowQuality
      ? Math.max(16, Math.floor(ParticlePool.MAX * 0.5))
      : ParticlePool.MAX;
    this.activeCap = nextCap;
    if (this.count > nextCap) {
      this.count = nextCap;
    }
  }

  /**
   * Pre-allocates recycle ring instances and interns core palette colors once on arena mount
   * so the first collision, first particle burst, and first Saitama Angry Stance flash never stutter.
   */
  prewarm(): void {
    if (this.prewarmed) return;
    this.prewarmed = true;
    const warmColors = [
      '#ffffff',
      '#facc15',
      '#fde047',
      '#fef08a',
      '#f97316',
      '#fb923c',
      '#ef4444',
      '#dc2626',
      '#f43f5e',
      '#38bdf8',
      '#22d3ee',
      '#06b6d4',
      '#0284c7',
      '#0891b2',
      '#e879f9',
      '#a855f7',
      '#7e22ce',
      '#c084fc',
      '#34d399',
      '#10b981',
      '#f59e0b',
      '#cbd5e1',
      '#94a3b8',
      '#64748b',
      ...SMOKE_PALETTE,
      ...EMBER_PALETTE,
      ...ICE_SHARD_PALETTE,
      ...CLOUD_WHITE_PALETTE,
    ];
    for (let i = 0; i < warmColors.length; i++) {
      this.internColor(warmColors[i]);
    }
    const cap = ParticlePool.RECYCLE_RING_CAP;
    while (this.explosionRecyclePool.length < cap) {
      const p = this.createExplosionSlot(0, 0, '#f59e0b', 1);
      p.opacity = 0;
      p.vx = 0;
      p.vy = 0;
      this.explosionRecyclePool.push(p);
    }
    while (this.risingCircleRecyclePool.length < cap) {
      const p = this.createRisingCircleSlot(0, 0, 'ember');
      p.opacity = 0;
      p.vx = 0;
      p.vy = 0;
      this.risingCircleRecyclePool.push(p);
    }
  }

  clear(): void {
    this.count = 0;
    this.overwriteCursor = 0;
    this.explosionRecycleCursor = 0;
    this.risingCircleRecycleCursor = 0;
    this.shockwavePool.clear();
    this.shatterShardPool.clear();
    for (let i = 0; i < this.explosionRecyclePool.length; i++) {
      this.explosionRecyclePool[i].opacity = 0;
      this.explosionRecyclePool[i].vx = 0;
      this.explosionRecyclePool[i].vy = 0;
    }
    for (let i = 0; i < this.risingCircleRecyclePool.length; i++) {
      this.risingCircleRecyclePool[i].opacity = 0;
      this.risingCircleRecyclePool[i].vx = 0;
      this.risingCircleRecyclePool[i].vy = 0;
    }
  }

  /**
   * Low-level zero-allocation slot spawner writing directly into the pre-allocated Float32Array buffer.
   * Types:
   *  0 = glowing circular spark / ember (with subtle gravity)
   *  1 = spinning angular debris shard (with subtle gravity)
   *  2 = expanding smoke / cloud puff (no gravity, expands over time)
   *  3 = spinning square tech spark (no gravity, crisp rotated quad)
   *  4 = directional velocity spark / blade slash streak
   */
  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    decay: number,
    type: number,
    color: string = '#f59e0b',
    life: number = 1.0,
    rot: number = 0,
    spinVel: number = 0
  ): void {
    const cap = Math.max(8, Math.min(ParticlePool.MAX, this.activeCap));
    let slotIndex: number;
    if (this.count < cap) {
      slotIndex = this.count;
      this.count++;
    } else {
      slotIndex = this.overwriteCursor % cap;
      this.overwriteCursor = (slotIndex + 1) % cap;
    }
    const idx = slotIndex * ParticlePool.STRIDE;
    const rgb = colorToRgbFloats(color);

    this.data[idx] = x;
    this.data[idx + 1] = y;
    this.data[idx + 2] = vx;
    this.data[idx + 3] = vy;
    this.data[idx + 4] = life;
    this.data[idx + 5] = decay;
    this.data[idx + 6] = radius;
    this.data[idx + 7] = type;
    this.data[idx + 8] = rgb.r;
    this.data[idx + 9] = rgb.g;
    this.data[idx + 10] = rgb.b;
    this.data[idx + 11] = rot;
    this.angVel[slotIndex] = spinVel;
    this.colorIndices[slotIndex] = this.internColor(color);
  }

  /**
   * Zero-allocation radial spark burst spawner.
   */
  spawnSparks(x: number, y: number, color: string, count: number = 12, qualityMult: number = 1.0): void {
    const scaledCount = Math.max(2, Math.round(count * qualityMult));
    for (let i = 0; i < scaledCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 6;
      const decay = 1 / (20 + Math.random() * 15);
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        2 + Math.random() * 3,
        decay,
        0,
        color,
        1.0,
        angle,
        0
      );
    }
  }

  /**
   * Zero-allocation square electrical/tech spark spawner (replaces `new SquareSparkParticle`).
   */
  spawnSquareSparks(x: number, y: number, baseColor: string = '#facc15', count: number = 1): void {
    for (let i = 0; i < count; i++) {
      const sx = x + (Math.random() - 0.5) * 24;
      const sy = y + (Math.random() - 0.5) * 24;
      const angle = Math.random() * Math.PI * 2;
      const speed = 8.5 + Math.random() * 22.0;
      const size = 7.0 + Math.random() * 9.0;
      const rot = Math.random() * Math.PI * 2;
      const vRot = (Math.random() - 0.5) * 0.55;
      const decay = 0.008 + Math.random() * 0.007;
      const col = i % 3 === 0 ? '#ffffff' : baseColor;
      this.spawn(
        sx,
        sy,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        size,
        decay,
        3,
        col,
        1.0,
        rot,
        vRot
      );
    }
  }

  /**
   * Zero-allocation directional slash spark streak spawner (replaces `new SlashSparkParticle`).
   */
  spawnSlashSparks(
    x: number,
    y: number,
    color: string = '#ef4444',
    count: number = 1,
    angle?: number
  ): void {
    for (let i = 0; i < count; i++) {
      const dir =
        angle !== undefined ? angle + (Math.random() - 0.5) * 0.4 : Math.random() * Math.PI * 2;
      const speed = 10.0 + Math.random() * 24.0;
      const width = 2.6 + Math.random() * 1.8;
      const decay = 0.009 + Math.random() * 0.007;
      this.spawn(
        x,
        y,
        Math.cos(dir) * speed,
        Math.sin(dir) * speed,
        width,
        decay,
        4,
        color,
        1.0,
        dir,
        0
      );
    }
  }

  /**
   * Zero-allocation rising thermal smoke or ember spawner (replaces `new RisingCircleParticle`).
   */
  spawnRisingParticles(
    x: number,
    y: number,
    kind: 'smoke' | 'ember' = 'ember',
    count: number = 1
  ): void {
    const isSmoke = kind === 'smoke';
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * 32;
      const py = y + (Math.random() - 0.5) * 32;
      const vx = (Math.random() - 0.5) * (isSmoke ? 4.5 : 9.5);
      const vy = -(3.0 + Math.random() * (isSmoke ? 5.0 : 9.5));
      const radius = isSmoke ? 12 + Math.random() * 18 : 5 + Math.random() * 8;
      const color = isSmoke
        ? SMOKE_PALETTE[Math.floor(Math.random() * SMOKE_PALETTE.length)]
        : EMBER_PALETTE[Math.floor(Math.random() * EMBER_PALETTE.length)];
      const life = isSmoke ? 0.88 : 1.0;
      const decay = isSmoke ? 0.005 + Math.random() * 0.004 : 0.007 + Math.random() * 0.005;
      this.spawn(px, py, vx, vy, radius, decay, isSmoke ? 2 : 0, color, life, 0, 0);
    }
  }

  /**
   * Zero-allocation jagged ice/crystal shard particle spawner (replaces `new ShardParticle`).
   */
  spawnIceShardParticles(x: number, y: number, customColor: string = '#22d3ee', count: number = 1): void {
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * 20;
      const py = y + (Math.random() - 0.5) * 20;
      const angle = Math.random() * Math.PI * 2;
      const speed = 8.0 + Math.random() * 20.0;
      const rot = Math.random() * Math.PI * 2;
      const vRot = (Math.random() - 0.5) * 0.45;
      const decay = 0.007 + Math.random() * 0.006;
      const size = 9 + Math.random() * 14;
      const pick = Math.floor(Math.random() * (ICE_SHARD_PALETTE.length + 1));
      const color = pick < ICE_SHARD_PALETTE.length ? ICE_SHARD_PALETTE[pick] : customColor;
      this.spawn(
        px,
        py,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        size,
        decay,
        1,
        color,
        1.0,
        rot,
        vRot
      );
    }
  }

  /**
   * Zero-allocation expanding white ninja smoke-bomb cloud spawner (replaces `new CloudParticle`).
   */
  spawnCloudParticles(x: number, y: number, count: number = 1): void {
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * 28;
      const py = y + (Math.random() - 0.5) * 28;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 8.0;
      const radius = 12 + Math.random() * 15;
      const decay = 0.008 + Math.random() * 0.006;
      const color = CLOUD_WHITE_PALETTE[Math.floor(Math.random() * CLOUD_WHITE_PALETTE.length)];
      this.spawn(
        px,
        py,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        radius,
        decay,
        2,
        color,
        0.95,
        0,
        0
      );
    }
  }

  /**
   * Zero-allocation inward-imploding singularity void particle spawner (replaces `new VoidParticle`).
   */
  spawnVoidParticles(originX: number, originY: number, color: string = '#a855f7', count: number = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 50 + Math.random() * 85;
      const px = originX + Math.cos(angle) * dist;
      const py = originY + Math.sin(angle) * dist;
      const speed = 6.0 + Math.random() * 10.0;
      const radius = 3.5 + Math.random() * 5.5;
      const decay = 0.008 + Math.random() * 0.006;
      this.spawn(
        px,
        py,
        -Math.cos(angle) * speed,
        -Math.sin(angle) * speed,
        radius,
        decay,
        0,
        color,
        1.0,
        angle,
        0
      );
    }
  }

  /**
   * Zero-allocation high-energy collision spark + spinning angular debris burst.
   */
  spawnDebris(
    x: number,
    y: number,
    primaryColor: string,
    secondaryColor: string,
    intensity: number = 0.7,
    dirAngle?: number,
    qualityMult: number = 1.0
  ): void {
    const clamped = Math.max(0.25, Math.min(1.5, intensity));
    const sparkCount = Math.max(3, Math.round((10 + clamped * 16) * qualityMult));
    for (let i = 0; i < sparkCount; i++) {
      const angle =
        typeof dirAngle === 'number' && i % 3 !== 0
          ? dirAngle + (Math.random() - 0.5) * 1.45
          : Math.random() * Math.PI * 2;
      const speed = (2.8 + Math.random() * 7.2) * (0.75 + clamped * 0.65);
      const col = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? primaryColor : secondaryColor;
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        2.2 + Math.random() * (2.6 + clamped * 1.6),
        1 / (18 + Math.random() * 16),
        i % 3 === 0 ? 4 : 0,
        col,
        1.0,
        angle,
        0
      );
    }
    const debrisCount = Math.max(1, Math.round((3 + clamped * 6) * qualityMult));
    for (let j = 0; j < debrisCount; j++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.4 + Math.random() * (4.5 + clamped * 3.0);
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        4.0 + Math.random() * 3.5,
        1 / (22 + Math.random() * 16),
        1,
        j % 2 === 0 ? primaryColor : secondaryColor,
        1.0,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.36
      );
    }
  }

  /**
   * Acquires and initializes a pre-allocated shockwave slot with zero heap allocation.
   */
  spawnShockwave(
    x: number,
    y: number,
    color: string,
    maxRadius: number = 80,
    secondaryColor?: string,
    lineWidth: number = 3.8,
    expansionSpeed: number = 340,
    targetPool: ObjectPool<PooledShockwave> = this.shockwavePool
  ): PooledShockwave {
    const sw = targetPool.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 10;
    sw.maxRadius = maxRadius;
    sw.color = color;
    sw.secondaryColor = secondaryColor;
    sw.lineWidth = lineWidth;
    sw.expansionSpeed = expansionSpeed;
    sw.alpha = 0.96;
    sw.isImplosion = false;
    sw.implosionLife = 0;
    return sw;
  }

  /**
   * Populates pre-allocated physical shatter shard slots in-place when a ball shatters on KO,
   * reusing the pre-allocated 6-vertex `points` array on each pooled shard (zero array/point allocations).
   */
  spawnShatterShardsFromBall(
    ball: { x: number; y: number; radius: number; color: string; glowColor?: string },
    inheritVx: number,
    inheritVy: number,
    shardCount: number = 10,
    archetypeStyle: ShatterArchetypeStyle = 'default',
    targetPool: ObjectPool<PooledShatterShard> = this.shatterShardPool
  ): void {
    const count = Math.max(8, Math.min(12, Math.round(shardCount)));
    const baseGlow = ball.glowColor || ball.color;

    for (let i = 0; i < count; i++) {
      const dst = targetPool.acquire();
      const sectorAngle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.36;
      const spawnOffset = ball.radius * (0.25 + Math.random() * 0.45);
      const burstSpeed = 6.5 + Math.random() * 11.5;
      const shardRadius = 11 + Math.random() * 8;
      const vertices = Math.min(dst.points.length, 4 + Math.floor(Math.random() * 3));

      dst.x = ball.x + Math.cos(sectorAngle) * spawnOffset;
      dst.y = ball.y + Math.sin(sectorAngle) * spawnOffset;
      dst.vx = inheritVx * 0.72 + Math.cos(sectorAngle) * burstSpeed;
      dst.vy = inheritVy * 0.72 + Math.sin(sectorAngle) * burstSpeed;
      dst.radius = shardRadius;
      dst.mass = 6;
      dst.restitution = 0.84;
      dst.angularVelocity = (Math.random() - 0.5) * 18;
      dst.isDead = false;
      dst.isImmobile = false;
      dst.rotation = Math.random() * Math.PI * 2;
      dst.color = i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? ball.color : baseGlow;
      dst.glowColor = baseGlow;
      dst.life = 0;
      dst.maxLife = 2.4 + Math.random() * 0.7;
      dst.isPersistentMicroDebris = false;
      dst.plowCooldown = 0;
      dst.archetypeStyle = archetypeStyle;
      dst.seed = Math.random() * 1000;
      dst.arcTimer = 0;
      dst.arcX = dst.x;
      dst.arcY = dst.y;
      dst.pointCount = vertices;

      for (let v = 0; v < vertices; v++) {
        const va = (v / vertices) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
        const vr = shardRadius * (0.65 + Math.random() * 0.55);
        dst.points[v].x = Math.cos(va) * vr;
        dst.points[v].y = Math.sin(va) * vr;
      }
    }
  }

  push(p: any): void {
    if (!p) return;
    const x = p.x ?? 0;
    const y = p.y ?? 0;
    const vx = p.vx ?? (Math.random() - 0.5) * 8;
    const vy = p.vy ?? (Math.random() - 0.5) * 8;
    const radius = p.radius ?? p.size ?? p.length ?? 4;
    const decay = p.decay ?? (p.maxLife ? 1 / Math.max(4, p.maxLife) : 0.025);
    const color = p.color ?? p.baseColor ?? '#f59e0b';
    const life = p.opacity ?? p.alpha ?? 1.0;
    const rot = p.rotation ?? 0;
    const spinVel = p.vRot ?? p.rotationSpeed ?? 0;

    let type = typeof p.type === 'number' ? p.type : 0;
    if (p.type === undefined) {
      if (p.points) type = 1;
      else if (p.isSmoke || p.kind === 'smoke') type = 2;
      else if (p.flashFrame !== undefined) type = 3;
      else if (p.length !== undefined) type = 4;
    }

    this.spawn(x, y, vx, vy, radius, decay, type, color, life, rot, spinVel);
  }

  /**
   * Pure TypedArray particle kinematics update (zero canvas calls, zero heap allocations).
   * Designed to run strictly synchronized with the 120Hz fixed-timestep physics loop.
   */
  step(dt: number = 1 / 120): void {
    if (this.count === 0 || dt <= 0) return;
    const step = Math.max(0.01, dt * 60);
    const dragFactor = Math.pow(0.94, step);
    const streakDrag = Math.pow(0.92, step);
    const data = this.data;
    const angVel = this.angVel;
    const colorIndices = this.colorIndices;
    const stride = ParticlePool.STRIDE;

    let i = 0;
    while (i < this.count) {
      const idx = i * stride;
      const type = data[idx + 7];
      const drag = type === 4 ? streakDrag : dragFactor;

      data[idx] += data[idx + 2] * step; // x += vx * step
      data[idx + 1] += data[idx + 3] * step; // y += vy * step
      data[idx + 2] *= drag; // vx *= drag
      data[idx + 3] *= drag; // vy *= drag

      if (type === 0 || type === 1) {
        data[idx + 3] += 0.14 * step; // gravity on embers & localized debris
      } else if (type === 2) {
        data[idx + 6] += 0.25 * step; // smoke puff growth
      }

      const spin = angVel[i];
      if (spin !== 0) {
        data[idx + 11] += spin * step;
      }

      const nextLife = data[idx + 4] - data[idx + 5] * step;
      data[idx + 4] = nextLife;

      if (nextLife <= 0) {
        this.count--;
        if (i < this.count) {
          const lastIdx = this.count * stride;
          for (let k = 0; k < stride; k++) {
            data[idx + k] = data[lastIdx + k];
          }
          angVel[i] = angVel[this.count];
          colorIndices[i] = colorIndices[this.count];
        }
        continue;
      }

      i++;
    }
  }

  /**
   * Pure zero-GC Canvas 2D render pass reading directly from contiguous TypedArrays
   * and interned palette strings (eliminates per-particle string & ctx.save() allocations).
   */
  draw(ctx: CanvasRenderingContext2D): void {
    if (this.count === 0) return;
    const data = this.data;
    const colorIndices = this.colorIndices;
    const palette = this.paletteStrings;
    const stride = ParticlePool.STRIDE;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    let lastColorIdx = -1;

    for (let i = 0; i < this.count; i++) {
      const idx = i * stride;
      const life = data[idx + 4];
      if (life <= 0) continue;

      const cIdx = colorIndices[i];
      if (cIdx !== lastColorIdx) {
        const css = palette[cIdx] ?? 'rgb(245,158,11)';
        ctx.fillStyle = css;
        ctx.strokeStyle = css;
        lastColorIdx = cIdx;
      }

      const x = data[idx];
      const y = data[idx + 1];
      const radius = data[idx + 6] > 0.5 ? data[idx + 6] : 0.5;
      const type = data[idx + 7];
      ctx.globalAlpha = life > 1 ? 1 : life;

      if (type === 4) {
        // Directional glowing velocity spark streak (contact-point spark spray / slash spark)
        const vx = data[idx + 2];
        const vy = data[idx + 3];
        ctx.lineWidth = radius > 1.2 ? radius : 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - vx * 1.9, y - vy * 1.9);
        ctx.stroke();
      } else if (type === 1 || type === 3) {
        // Spinning localized collision debris shard / flash quad (inline trig, zero ctx.save/restore!)
        const rot = data[idx + 11];
        const halfW = radius * 0.55;
        const halfH = type === 1 ? radius * 0.34 : halfW;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const dxW = cosR * halfW;
        const dyW = sinR * halfW;
        const dxH = -sinR * halfH;
        const dyH = cosR * halfH;
        ctx.beginPath();
        ctx.moveTo(x - dxW - dxH, y - dyW - dyH);
        ctx.lineTo(x + dxW - dxH, y + dyW - dyH);
        ctx.lineTo(x + dxW + dxH, y + dyW + dyH);
        ctx.lineTo(x - dxW + dxH, y - dyW + dyH);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  updateAndDraw(ctx: CanvasRenderingContext2D, dt: number = 0.016): void {
    this.step(dt);
    this.draw(ctx);
  }
}

export { ParticlePool as TypedParticlePool };
export const globalParticlePool = new ParticlePool();

