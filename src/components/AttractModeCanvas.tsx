import React, { useEffect, useRef } from 'react';
import {
  PHYSICS_CONFIG,
  advanceBallWithSweptWalls,
  applyAerodynamicFriction,
  applyMagnusAcceleration,
  computeSweptCircleTOI,
  getArchetypePhysicsProfile,
  resolveAntiStuckWatchdog,
  resolveBallVsPinballBumper,
  resolveElasticBallCollision,
  type ArenaBounds,
  type ArenaPinballBumper,
  type ArenaWallSide,
  type PhysicsBodyState,
} from '../physics/ballPhysics';
import type { ArenaVisualThemeId } from '../engine/comfortPrefs';
import { ARENAS, type ArenaId } from '../engine/arenas';

export interface AttractRosterEntry {
  id: string;
  name: string;
  color: string;
  glowColor: string;
  emoji?: string;
}

interface AttractModeCanvasProps {
  /** Only true while user is on auth/splash/main-menu before entering a match or Ball Lab */
  active: boolean;
  roster?: readonly AttractRosterEntry[];
  arenaTheme?: ArenaVisualThemeId;
  watchMode?: boolean;
}

interface AttractArchetype {
  id: string;
  name: string;
  color: string;
  glow: string;
  accent: string;
}

// 4 distinct signature hues: Cyan, Crimson/Amber, Gold, Violet
const SHOWCASE_ARCHETYPES: readonly AttractArchetype[] = [
  { id: 'cyberstriker', name: 'Cyber Striker', color: '#00E5FF', glow: '#0077FF', accent: '#7DF3FF' },
  { id: 'moltenbrawler', name: 'Molten Brawler', color: '#FF3D5A', glow: '#FF7A00', accent: '#FFA94D' },
  { id: 'teslaspark', name: 'Tesla Spark', color: '#FACC15', glow: '#CA8A04', accent: '#FEF08A' },
  { id: 'voidphantom', name: 'Void Phantom', color: '#A855F7', glow: '#7E22CE', accent: '#E9D5FF' },
];

interface AttractBall extends PhysicsBodyState {
  archetype: AttractArchetype;
  rotationAngle: number;
  squashAmount: number;
  squashVelocity: number;
  squashAngle: number;
  velStretch: number;
  velStretchAngle: number;
  hitFlash: number;
  rimLightAlpha: number;
  rimLightAngle: number;
  rimLightColor: string;
  impulseTimer: number;
  floorFrictionBonus: number;
  magnusMult: number;
  auraPulse: number;
  orbitalAngle: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailHead: number;
  trailCount: number;
}

interface AttractSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface AttractShockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface AttractWallRipple {
  active: boolean;
  wall: ArenaWallSide;
  x: number;
  y: number;
  intensity: number;
  life: number;
  maxLife: number;
  color: string;
}

interface AttractEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  baseAlpha: number;
  phase: number;
  swayFreq: number;
  swayAmp: number;
  colorSlot: 0 | 1 | 2;
}

interface AttractArenaMood {
  id: ArenaId;
  outerBg: string;
  floorFill: string;
  floorFillAlt: string;
  gridStroke: string;
  hexDotColor: string;
  accentStroke: string;
  secondaryStroke: string;
  boundaryGlow: string;
  bumperRim: string;
  emberColors: readonly [string, string, string];
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 229;
  const b = parseInt(full.slice(4, 6), 16) || 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const ATTRACT_ARENA_MOODS: readonly AttractArenaMood[] = ARENAS.map((arena) => ({
  id: arena.id,
  outerBg: arena.outerBg,
  floorFill: arena.floorBg,
  floorFillAlt: arena.floorBgAlt,
  gridStroke: hexToRgba(arena.primaryColor, 0.095),
  hexDotColor: hexToRgba(arena.secondaryColor, 0.14),
  accentStroke: arena.primaryColor,
  secondaryStroke: arena.secondaryColor,
  boundaryGlow: hexToRgba(arena.borderInner, 0.44),
  bumperRim: arena.primaryColor,
  emberColors: [arena.primaryColor, arena.secondaryColor, arena.borderHighlight] as const,
}));

const STADIUM_INSET = 28;
const STADIUM_CORNER_RADIUS = 30;
const BALL_RADIUS = 32;
const BUMPER_RADIUS = 30;
const BALL_COUNT = 4;
const TRAIL_CAP = 20;
const MAX_SPARKS = 96;
const MAX_SHOCKWAVES = 16;
const MAX_WALL_RIPPLES = 12;
const MAX_EMBERS = 30;
const THEME_CYCLE_INTERVAL_SEC = 10.0;
const THEME_CROSSFADE_SEC = 1.5;
const MIN_CRUISING_SPEED = 11.6;
const EMERGENCY_MIN_SPEED = 4.5;
const MAX_CRUISING_SPEED = 27.5;

function prefersReducedMotionNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export const AttractModeCanvas: React.FC<AttractModeCanvasProps> = ({
  active,
  arenaTheme = 'neon_grid',
  watchMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const arenaThemeRef = useRef<ArenaVisualThemeId>(arenaTheme);

  useEffect(() => {
    arenaThemeRef.current = arenaTheme;
  }, [arenaTheme]);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let isDisposed = false;
    let rafId = 0;
    let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;
    let reducedMotion = prefersReducedMotionNow();

    let worldW = 1280;
    let worldH = 720;
    let scaleX = 1;
    let scaleY = 1;
    let cyanSpotGrad: CanvasGradient | null = null;
    let crimsonSpotGrad: CanvasGradient | null = null;

    const bounds: ArenaBounds = {
      innerLeft: STADIUM_INSET,
      innerRight: worldW - STADIUM_INSET,
      innerTop: STADIUM_INSET,
      innerBottom: worldH - STADIUM_INSET,
    };

    // 4 symmetric outer-quadrant bumpers (repositioned dynamically around the centered UI box)
    const makeBumper = (id: string): ArenaPinballBumper => ({
      id,
      x: 0,
      y: 0,
      radius: BUMPER_RADIUS,
      restitution: 1.34,
      minBounceSpeed: 15.6,
      flashTimer: 0,
      springTimer: 0,
      pulseScale: 1,
      lastHitNx: 1,
      lastHitNy: 0,
      color: '#00E5FF',
      retractState: 'active',
      retractTimer: 0,
      retractProgress: 0,
    });
    const bumpers: [ArenaPinballBumper, ArenaPinballBumper, ArenaPinballBumper, ArenaPinballBumper] = [
      makeBumper('quad-tl'),
      makeBumper('quad-tr'),
      makeBumper('quad-bl'),
      makeBumper('quad-br'),
    ];
    const bumperFlashColors: [string, string, string, string] = [
      '#00E5FF',
      '#FF3D5A',
      '#FACC15',
      '#A855F7',
    ];

    const positionOuterQuadrantBumpers = () => {
      const innerW = bounds.innerRight - bounds.innerLeft;
      const innerH = bounds.innerBottom - bounds.innerTop;
      const isLandscape = worldW >= worldH;
      const leftX = bounds.innerLeft + innerW * (isLandscape ? 0.145 : 0.22);
      const rightX = bounds.innerRight - innerW * (isLandscape ? 0.145 : 0.22);
      const topY = bounds.innerTop + innerH * (isLandscape ? 0.22 : 0.16);
      const bottomY = bounds.innerBottom - innerH * (isLandscape ? 0.22 : 0.16);

      bumpers[0].x = leftX;
      bumpers[0].y = topY;
      bumpers[1].x = rightX;
      bumpers[1].y = topY;
      bumpers[2].x = leftX;
      bumpers[2].y = bottomY;
      bumpers[3].x = rightX;
      bumpers[3].y = bottomY;
    };

    // Pre-allocated visual pools (zero per-frame heap allocations)
    const sparks: AttractSpark[] = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      life: 0,
      maxLife: 0.4,
      color: '#00E5FF',
    }));
    let sparkCursor = 0;

    const shockwaves: AttractShockwave[] = Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 10,
      maxRadius: 120,
      life: 0,
      maxLife: 0.4,
      color: '#ffffff',
    }));
    let shockwaveCursor = 0;

    const wallRipples: AttractWallRipple[] = Array.from({ length: MAX_WALL_RIPPLES }, () => ({
      active: false,
      wall: 'left',
      x: STADIUM_INSET,
      y: 360,
      intensity: 0.6,
      life: 0,
      maxLife: 0.36,
      color: '#00E5FF',
    }));
    let wallRippleCursor = 0;

    const embers: AttractEmber[] = Array.from({ length: MAX_EMBERS }, (_, idx) => ({
      x: Math.random() * 1280,
      y: Math.random() * 720,
      vx: (Math.random() - 0.5) * 14,
      vy: -(10 + Math.random() * 18),
      size: 1.2 + Math.random() * 1.5,
      baseAlpha: 0.24 + Math.random() * 0.38,
      phase: Math.random() * Math.PI * 2,
      swayFreq: 0.7 + Math.random() * 0.9,
      swayAmp: 8 + Math.random() * 14,
      colorSlot: (idx % 3) as 0 | 1 | 2,
    }));

    const makeAttractBall = (arch: AttractArchetype, x: number, y: number, idx: number): AttractBall => {
      const prof = getArchetypePhysicsProfile(arch.id);
      return {
        x,
        y,
        vx: 0,
        vy: 0,
        radius: BALL_RADIUS,
        mass: 32 * prof.massMult,
        restitution: PHYSICS_CONFIG.COLLISION_RESTITUTION_DEFAULT,
        angularVelocity: 0,
        isDead: false,
        isImmobile: false,
        spinTransferMult: prof.spinTransferMult,
        directKnockbackMult: prof.directKnockbackMult,
        archetype: arch,
        rotationAngle: 0,
        squashAmount: 0,
        squashVelocity: 0,
        squashAngle: 0,
        velStretch: 0,
        velStretchAngle: 0,
        hitFlash: 0,
        rimLightAlpha: 0,
        rimLightAngle: 0,
        rimLightColor: arch.accent,
        impulseTimer: 1.4 + idx * 0.68,
        floorFrictionBonus: prof.floorFrictionBonus,
        magnusMult: prof.magnusMult,
        auraPulse: 0,
        orbitalAngle: Math.random() * Math.PI * 2,
        trailX: new Float32Array(TRAIL_CAP),
        trailY: new Float32Array(TRAIL_CAP),
        trailHead: 0,
        trailCount: 0,
      };
    };

    const balls: [AttractBall, AttractBall, AttractBall, AttractBall] = [
      makeAttractBall(SHOWCASE_ARCHETYPES[0], 260, 220, 0),
      makeAttractBall(SHOWCASE_ARCHETYPES[1], 1020, 220, 1),
      makeAttractBall(SHOWCASE_ARCHETYPES[2], 260, 500, 2),
      makeAttractBall(SHOWCASE_ARCHETYPES[3], 1020, 500, 3),
    ];

    const syncCanvasSize = () => {
      const vw = Math.max(320, typeof window !== 'undefined' ? window.innerWidth : 1280);
      const vh = Math.max(320, typeof window !== 'undefined' ? window.innerHeight : 720);
      const dpr = Math.min(1.5, Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));
      const aspect = vw / vh;

      const prevW = worldW;
      const prevH = worldH;

      if (aspect >= 1) {
        worldH = 720;
        worldW = Math.max(720, Math.min(1680, Math.round(720 * aspect)));
      } else {
        worldW = 720;
        worldH = Math.max(720, Math.min(1560, Math.round(720 / aspect)));
      }

      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      scaleX = canvas.width / worldW;
      scaleY = canvas.height / worldH;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      bounds.innerLeft = STADIUM_INSET;
      bounds.innerRight = worldW - STADIUM_INSET;
      bounds.innerTop = STADIUM_INSET;
      bounds.innerBottom = worldH - STADIUM_INSET;
      positionOuterQuadrantBumpers();

      const spotR = Math.max(worldW, worldH) * 0.56;
      const nextCyan = ctx.createRadialGradient(0, 0, 0, 0, 0, spotR);
      nextCyan.addColorStop(0, 'rgba(0, 229, 255, 1)');
      nextCyan.addColorStop(0.5, 'rgba(0, 136, 255, 0.42)');
      nextCyan.addColorStop(1, 'rgba(0, 136, 255, 0)');
      cyanSpotGrad = nextCyan;

      const nextCrimson = ctx.createRadialGradient(worldW, worldH, 0, worldW, worldH, spotR);
      nextCrimson.addColorStop(0, 'rgba(255, 61, 90, 1)');
      nextCrimson.addColorStop(0.45, 'rgba(255, 122, 0, 0.45)');
      nextCrimson.addColorStop(1, 'rgba(255, 61, 90, 0)');
      crimsonSpotGrad = nextCrimson;

      // Re-proportion existing balls & embers smoothly if viewport resized
      if (prevW > 0 && prevH > 0) {
        const rx = worldW / prevW;
        const ry = worldH / prevH;
        for (let i = 0; i < BALL_COUNT; i++) {
          const b = balls[i];
          b.x = Math.max(bounds.innerLeft + b.radius, Math.min(bounds.innerRight - b.radius, b.x * rx));
          b.y = Math.max(bounds.innerTop + b.radius, Math.min(bounds.innerBottom - b.radius, b.y * ry));
          b.trailCount = 0;
          b.trailHead = 0;
        }
        for (let i = 0; i < MAX_EMBERS; i++) {
          embers[i].x = Math.max(0, Math.min(worldW, embers[i].x * rx));
          embers[i].y = Math.max(0, Math.min(worldH, embers[i].y * ry));
        }
      }
    };
    syncCanvasSize();

    let ambientTime = 0;
    let rallyHeat = 0.48;
    let physicsAccum = 0;
    let activeThemeIdx =
      arenaThemeRef.current === 'obsidian_forge'
        ? 1
        : arenaThemeRef.current === 'arctic_lab'
        ? 2
        : 0;
    let themeCycleElapsed = 0;

    const spawnSparks = (x: number, y: number, color: string, count: number, speedScale: number = 1) => {
      for (let i = 0; i < count; i++) {
        const s = sparks[sparkCursor];
        sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
        const a = Math.random() * Math.PI * 2;
        const spd = (3.0 + Math.random() * 8.2) * speedScale;
        s.active = true;
        s.x = x;
        s.y = y;
        s.vx = Math.cos(a) * spd;
        s.vy = Math.sin(a) * spd;
        s.size = 1.6 + Math.random() * 2.4;
        s.maxLife = 0.24 + Math.random() * 0.24;
        s.life = s.maxLife;
        s.color = color;
      }
    };

    const spawnShockwave = (x: number, y: number, color: string, maxRadius: number) => {
      const sw = shockwaves[shockwaveCursor];
      shockwaveCursor = (shockwaveCursor + 1) % MAX_SHOCKWAVES;
      sw.active = true;
      sw.x = x;
      sw.y = y;
      sw.radius = 10;
      sw.maxRadius = maxRadius;
      sw.maxLife = 0.38;
      sw.life = sw.maxLife;
      sw.color = color;
    };

    const triggerWallRipple = (wall: ArenaWallSide, x: number, y: number, speed: number, color: string) => {
      const r = wallRipples[wallRippleCursor];
      wallRippleCursor = (wallRippleCursor + 1) % MAX_WALL_RIPPLES;
      r.active = true;
      r.wall = wall;
      r.x = x;
      r.y = y;
      r.intensity = Math.max(0.38, Math.min(1, speed / 20));
      r.maxLife = 0.36;
      r.life = r.maxLife;
      r.color = color;
    };

    const triggerBallSquash = (ball: AttractBall, impactSpeed: number, angle: number) => {
      if (impactSpeed < 3.5) return;
      const impulse = Math.min(0.18, (impactSpeed / 22) * 0.16);
      if (impulse > ball.squashAmount) {
        ball.squashAmount = impulse;
        ball.squashAngle = angle;
        ball.squashVelocity = impulse * 2.1;
      }
    };

    const teardownAttractTransientState = () => {
      for (let i = 0; i < MAX_SPARKS; i++) sparks[i].active = false;
      for (let i = 0; i < MAX_SHOCKWAVES; i++) shockwaves[i].active = false;
      for (let i = 0; i < MAX_WALL_RIPPLES; i++) wallRipples[i].active = false;
      for (let i = 0; i < BALL_COUNT; i++) {
        const b = balls[i];
        b.trailHead = 0;
        b.trailCount = 0;
        b.squashAmount = 0;
        b.squashVelocity = 0;
        b.velStretch = 0;
        b.hitFlash = 0;
        b.rimLightAlpha = 0;
      }
      physicsAccum = 0;
    };

    const initShowcaseSimulation = () => {
      teardownAttractTransientState();

      const innerW = bounds.innerRight - bounds.innerLeft;
      const innerH = bounds.innerBottom - bounds.innerTop;
      const cx = worldW * 0.5;
      const cy = worldH * 0.5;

      // Spawn 4 distinct demo balls once on mount in outer stadium corridors
      const spawnPoints: readonly [number, number][] = [
        [bounds.innerLeft + innerW * 0.12, bounds.innerTop + innerH * 0.45],
        [bounds.innerRight - innerW * 0.12, bounds.innerTop + innerH * 0.55],
        [bounds.innerLeft + innerW * 0.32, bounds.innerTop + innerH * 0.16],
        [bounds.innerRight - innerW * 0.32, bounds.innerBottom - innerH * 0.16],
      ];

      const baseSpeed = PHYSICS_CONFIG.NORMAL_BASE_SPEED * 1.24;

      for (let i = 0; i < BALL_COUNT; i++) {
        const b = balls[i];
        const arch = SHOWCASE_ARCHETYPES[i];
        const prof = getArchetypePhysicsProfile(arch.id);
        const [sx, sy] = spawnPoints[i];

        b.archetype = arch;
        b.x = sx;
        b.y = sy;
        b.mass = 32 * prof.massMult;
        b.spinTransferMult = prof.spinTransferMult;
        b.directKnockbackMult = prof.directKnockbackMult;
        b.floorFrictionBonus = prof.floorFrictionBonus;
        b.magnusMult = prof.magnusMult;
        b.rotationAngle = 0;
        b.impulseTimer = 1.6 + i * 0.65;
        b.auraPulse = 0.28;
        b.trailHead = 0;
        b.trailCount = 0;

        // Aim toward an adjacent quadrant bumper or across the center clash lane
        const targetBumper = bumpers[(i + 1) % 4];
        const aimX = i % 2 === 0 ? targetBumper.x : cx + (Math.random() - 0.5) * 180;
        const aimY = i % 2 === 0 ? targetBumper.y : cy + (Math.random() - 0.5) * 140;
        const angle = Math.atan2(aimY - sy, aimX - sx) + (Math.random() - 0.5) * 0.32;
        const spd = baseSpeed * (0.96 + (i % 2) * 0.1);

        b.vx = Math.cos(angle) * spd;
        b.vy = Math.sin(angle) * spd;
        b.angularVelocity = (i % 2 === 0 ? 1 : -1) * (15.5 + i * 1.4);

        spawnShockwave(b.x, b.y, arch.color, 82);
        spawnSparks(b.x, b.y, arch.accent, 6, 0.8);
      }

      rallyHeat = 0.48;
    };

    const applyNaturalAutonomousImpulse = (ball: AttractBall, ballIdx: number, lowSpeedRecovery: boolean) => {
      const cx = worldW * 0.5;
      const cy = worldH * 0.5;
      let targetX = cx;
      let targetY = cy;

      // Pick a live target: another ball in open range, an outer bumper, or open arena lane
      const roll = Math.random();
      if (roll < 0.62) {
        let bestDist = Infinity;
        for (let j = 0; j < BALL_COUNT; j++) {
          if (j === ballIdx) continue;
          const other = balls[j];
          const d = Math.hypot(other.x - ball.x, other.y - ball.y);
          if (d > 110 && d < bestDist) {
            bestDist = d;
            targetX = other.x + other.vx * 0.22;
            targetY = other.y + other.vy * 0.22;
          }
        }
        if (!Number.isFinite(bestDist)) {
          const bmp = bumpers[(ballIdx + Math.floor(Math.random() * 3) + 1) % 4];
          targetX = bmp.x;
          targetY = bmp.y;
        }
      } else if (roll < 0.86) {
        const bmp = bumpers[(ballIdx + Math.floor(Math.random() * 4)) % 4];
        targetX = bmp.x;
        targetY = bmp.y;
      } else {
        const innerW = bounds.innerRight - bounds.innerLeft;
        const innerH = bounds.innerBottom - bounds.innerTop;
        targetX = cx + (Math.random() - 0.5) * innerW * 0.52;
        targetY = cy + (Math.random() - 0.5) * innerH * 0.52;
      }

      const rawAngle = Math.atan2(targetY - ball.y, targetX - ball.x);
      const curveOffset = (Math.random() - 0.5) * 0.44;
      const desiredAngle = rawAngle + curveOffset;
      const dirX = Math.cos(desiredAngle);
      const dirY = Math.sin(desiredAngle);

      const curSpeed = Math.hypot(ball.vx, ball.vy);
      const launchSpeed = 15.4 + Math.random() * 4.2;

      if (curSpeed < EMERGENCY_MIN_SPEED) {
        ball.vx = dirX * launchSpeed;
        ball.vy = dirY * launchSpeed;
      } else {
        const curDirX = ball.vx / curSpeed;
        const curDirY = ball.vy / curSpeed;
        const steerBlend = lowSpeedRecovery ? 0.58 : 0.44;
        const bx = curDirX * (1 - steerBlend) + dirX * steerBlend;
        const by = curDirY * (1 - steerBlend) + dirY * steerBlend;
        const bMag = Math.hypot(bx, by) || 1;
        const targetSpeed = Math.min(22.5, Math.max(curSpeed, launchSpeed));
        ball.vx = (bx / bMag) * targetSpeed;
        ball.vy = (by / bMag) * targetSpeed;
      }

      const spinSign = curveOffset >= 0 ? 1 : -1;
      ball.angularVelocity = spinSign * (13.0 + Math.random() * 7.5);
      ball.impulseTimer = 2.5 + Math.random() * 1.5;
      ball.auraPulse = 0.52;
      spawnShockwave(ball.x, ball.y, ball.archetype.accent, 88);
      spawnSparks(ball.x, ball.y, ball.archetype.accent, 6, 0.82);
    };

    const stepPhysics = (fixedDt: number) => {
      rallyHeat = 0.46 + 0.24 * Math.sin(ambientTime * 0.22);

      for (let i = 0; i < bumpers.length; i++) {
        const bmp = bumpers[i];
        if (bmp.flashTimer > 0) bmp.flashTimer = Math.max(0, bmp.flashTimer - fixedDt);
        if (bmp.springTimer > 0) bmp.springTimer = Math.max(0, bmp.springTimer - fixedDt);
      }

      const substeps = 2;
      const subStepScale = (fixedDt * 60) / substeps;
      const wallRest = Math.min(1.06, PHYSICS_CONFIG.BASE_WALL_RESTITUTION + rallyHeat * 0.07);
      const wallFric = PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION;

      for (let s = 0; s < substeps; s++) {
        for (let i = 0; i < BALL_COUNT; i++) {
          const b = balls[i];
          applyAerodynamicFriction(
            b,
            Math.min(0.9994, PHYSICS_CONFIG.BASE_FLOOR_FRICTION + b.floorFrictionBonus),
            subStepScale,
            PHYSICS_CONFIG.TRAIL_MAX_SPEED
          );
          applyMagnusAcceleration(
            b,
            subStepScale,
            PHYSICS_CONFIG.MAGNUS_COEFFICIENT * b.magnusMult * 1.2
          );
          b.angularVelocity *= Math.pow(0.996, subStepScale);
        }

        // Advance balls with swept stadium wall boundaries
        for (let i = 0; i < BALL_COUNT; i++) {
          const b = balls[i];
          const wHit = advanceBallWithSweptWalls(b, subStepScale, bounds, wallRest, wallFric, false);
          if (wHit.collided) {
            triggerBallSquash(b, wHit.impactSpeed, wHit.inwardAngle);
            if (wHit.hitWall) {
              triggerWallRipple(wHit.hitWall, wHit.hitX, wHit.hitY, wHit.impactSpeed, b.archetype.color);
            }
            if (wHit.impactSpeed > 7.5) {
              spawnSparks(wHit.hitX, wHit.hitY, b.archetype.accent, 6, 0.72);
            }
          }
        }

        // Pairwise swept ball-to-ball clashes across all 4 demo balls
        for (let i = 0; i < BALL_COUNT; i++) {
          for (let j = i + 1; j < BALL_COUNT; j++) {
            const a = balls[i];
            const b = balls[j];
            const toi = computeSweptCircleTOI(
              a.x,
              a.y,
              a.vx * subStepScale,
              a.vy * subStepScale,
              a.radius,
              b.x,
              b.y,
              b.vx * subStepScale,
              b.vy * subStepScale,
              b.radius
            );
            const dist = Math.hypot(b.x - a.x, b.y - a.y);
            if (toi !== null || dist < a.radius + b.radius) {
              const outcome = resolveElasticBallCollision(a, b, Math.min(1.12, 1.0 + rallyHeat * 0.08));
              if (outcome.collided) {
                const rel = outcome.relativeImpactSpeed;
                const hitAngle = Math.atan2(outcome.ny, outcome.nx);
                triggerBallSquash(a, rel * 0.85, hitAngle + Math.PI);
                triggerBallSquash(b, rel * 0.85, hitAngle);
                a.hitFlash = 0.09;
                b.hitFlash = 0.09;
                spawnShockwave(outcome.impactX, outcome.impactY, '#F8FAFC', 68 + Math.min(54, rel * 1.9));
                spawnSparks(outcome.impactX, outcome.impactY, a.archetype.accent, 7, 0.95);
                spawnSparks(outcome.impactX, outcome.impactY, b.archetype.accent, 7, 0.95);
              }
            }
          }
        }

        // Outer-quadrant pinball bumpers + upper velocity safety cap
        for (let i = 0; i < BALL_COUNT; i++) {
          const b = balls[i];
          for (let k = 0; k < bumpers.length; k++) {
            const bmp = bumpers[k];
            const res = resolveBallVsPinballBumper(b, bmp);
            if (res.collided) {
              bmp.flashTimer = 0.34;
              bmp.springTimer = 0.24;
              bumperFlashColors[k] = b.archetype.color;
              triggerBallSquash(b, res.impactSpeed * 1.05, Math.atan2(res.ny, res.nx));
              spawnShockwave(bmp.x, bmp.y, b.archetype.accent, bmp.radius * 3.4);
              spawnSparks(res.hitX, res.hitY, b.archetype.accent, 10, 0.95);
            }
          }

          const spd = Math.hypot(b.vx, b.vy);
          if (spd > MAX_CRUISING_SPEED) {
            const clampScale = MAX_CRUISING_SPEED / spd;
            b.vx *= clampScale;
            b.vy *= clampScale;
          }
        }
      }

      // Anti-stuck safety + natural staggered AI/impulse keeper (prevents stalling forever)
      for (let i = 0; i < BALL_COUNT; i++) {
        resolveAntiStuckWatchdog(balls[i], bumpers, bounds, false);
        const b = balls[i];
        b.rotationAngle += b.angularVelocity * fixedDt * 0.45;
        b.orbitalAngle += fixedDt * 2.6 * (i % 2 === 0 ? 1 : -1);
        b.impulseTimer -= fixedDt;

        const spd = Math.hypot(b.vx, b.vy);
        if (spd < MIN_CRUISING_SPEED || b.impulseTimer <= 0) {
          applyNaturalAutonomousImpulse(b, i, spd < MIN_CRUISING_SPEED);
        }
      }
    };

    const updateVisuals = (dt: number) => {
      ambientTime += dt;
      themeCycleElapsed += dt;
      if (themeCycleElapsed >= THEME_CYCLE_INTERVAL_SEC) {
        themeCycleElapsed -= THEME_CYCLE_INTERVAL_SEC;
        activeThemeIdx = (activeThemeIdx + 1) % ATTRACT_ARENA_MOODS.length;
      }

      for (let i = 0; i < BALL_COUNT; i++) {
        const b = balls[i];
        if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
        if (b.auraPulse > 0) b.auraPulse = Math.max(0, b.auraPulse - dt);

        if (Math.abs(b.squashAmount) > 0.0008 || Math.abs(b.squashVelocity) > 0.005) {
          const springDt = Math.min(0.033, dt);
          const accel = -285 * b.squashAmount - 24 * b.squashVelocity;
          b.squashVelocity += accel * springDt;
          b.squashAmount += b.squashVelocity * springDt;
          if (Math.abs(b.squashAmount) < 0.0012 && Math.abs(b.squashVelocity) < 0.01) {
            b.squashAmount = 0;
            b.squashVelocity = 0;
          }
        }

        const spd = Math.hypot(b.vx, b.vy);
        const targetStretch = spd > 14 ? Math.min(0.075, ((spd - 14) / 14) * 0.075) : 0;
        b.velStretch += (targetStretch - b.velStretch) * Math.min(1, dt * 16);
        if (spd > 1.5) b.velStretchAngle = Math.atan2(b.vy, b.vx);

        // Ring-buffer trail sample (zero allocation)
        b.trailX[b.trailHead] = b.x;
        b.trailY[b.trailHead] = b.y;
        b.trailHead = (b.trailHead + 1) % TRAIL_CAP;
        if (b.trailCount < TRAIL_CAP) b.trailCount++;

        // Dynamic 2.5D rim lighting from active quadrant bumpers
        let bestAlpha = 0;
        let bestAngle = 0;
        let bestColor = b.archetype.accent;
        for (let k = 0; k < bumpers.length; k++) {
          const bmp = bumpers[k];
          const dist = Math.hypot(bmp.x - b.x, bmp.y - b.y);
          if (dist < 260) {
            const strength = (1 - dist / 260) * (0.3 + bmp.flashTimer * 2.2);
            if (strength > bestAlpha) {
              bestAlpha = Math.min(0.92, strength);
              bestAngle = Math.atan2(bmp.y - b.y, bmp.x - b.x);
              bestColor = bmp.flashTimer > 0 ? bumperFlashColors[k] : b.archetype.accent;
            }
          }
        }
        b.rimLightAlpha = bestAlpha;
        b.rimLightAngle = bestAngle;
        b.rimLightColor = bestColor;
      }

      const step60 = dt * 60;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const s = sparks[i];
        if (!s.active) continue;
        s.life -= dt;
        if (s.life <= 0) {
          s.active = false;
          continue;
        }
        s.x += s.vx * step60;
        s.y += s.vy * step60;
        s.vx *= Math.pow(0.94, step60);
        s.vy *= Math.pow(0.94, step60);
      }

      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        sw.life -= dt;
        if (sw.life <= 0) {
          sw.active = false;
          continue;
        }
        const t = 1 - sw.life / sw.maxLife;
        sw.radius = 10 + (sw.maxRadius - 10) * (1 - (1 - t) * (1 - t));
      }

      for (let i = 0; i < MAX_WALL_RIPPLES; i++) {
        const r = wallRipples[i];
        if (!r.active) continue;
        r.life -= dt;
        if (r.life <= 0) r.active = false;
      }

      // Drifting ambient energy embers (zero heap allocations)
      if (!reducedMotion) {
        for (let i = 0; i < MAX_EMBERS; i++) {
          const e = embers[i];
          e.x += (e.vx + Math.sin(ambientTime * e.swayFreq + e.phase) * e.swayAmp) * dt;
          e.y += e.vy * dt;
          if (e.y < -16) {
            e.y = worldH + 16;
            e.x = Math.random() * worldW;
          }
          if (e.x < -16) e.x = worldW + 16;
          else if (e.x > worldW + 16) e.x = -16;
        }
      }
    };

    const drawTacticalFloor = (pal: AttractArenaMood, alpha: number) => {
      if (alpha <= 0.004) return;
      const cx = worldW * 0.5;
      const cy = worldH * 0.5;
      const innerW = bounds.innerRight - bounds.innerLeft;
      const innerH = bounds.innerBottom - bounds.innerTop;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Base stadium floor fill
      ctx.fillStyle = pal.floorFill;
      ctx.beginPath();
      ctx.roundRect(bounds.innerLeft, bounds.innerTop, innerW, innerH, STADIUM_CORNER_RADIUS);
      ctx.fill();

      // Subtle tactical orthogonal grid (batched single path for ultra-low draw cost)
      const gStep = 64;
      ctx.strokeStyle = pal.gridStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = cx % gStep; gx < bounds.innerRight; gx += gStep) {
        if (gx <= bounds.innerLeft) continue;
        ctx.moveTo(gx, bounds.innerTop);
        ctx.lineTo(gx, bounds.innerBottom);
      }
      for (let gy = cy % gStep; gy < bounds.innerBottom; gy += gStep) {
        if (gy <= bounds.innerTop) continue;
        ctx.moveTo(bounds.innerLeft, gy);
        ctx.lineTo(bounds.innerRight, gy);
      }
      ctx.stroke();

      // Subtle hex / lattice nodes at alternating grid intersections
      ctx.fillStyle = pal.hexDotColor;
      ctx.beginPath();
      for (let gx = cx % gStep; gx < bounds.innerRight; gx += gStep * 2) {
        if (gx <= bounds.innerLeft + 24) continue;
        for (let gy = cy % gStep; gy < bounds.innerBottom; gy += gStep * 2) {
          if (gy <= bounds.innerTop + 24) continue;
          ctx.moveTo(gx + 1.6, gy);
          ctx.arc(gx, gy, 1.6, 0, Math.PI * 2);
        }
      }
      ctx.fill();

      // Distinct floor accent motif per arena (all 10 arenas)
      ctx.strokeStyle = pal.accentStroke;
      ctx.globalAlpha = alpha * 0.16;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      switch (pal.id) {
        case 'cyber_grid': {
          // Clean corner circuit chevrons & outer lane ticks (open center)
          ctx.moveTo(bounds.innerLeft + 44, bounds.innerTop + 96);
          ctx.lineTo(bounds.innerLeft + 44, bounds.innerTop + 44);
          ctx.lineTo(bounds.innerLeft + 96, bounds.innerTop + 44);
          ctx.moveTo(bounds.innerRight - 96, bounds.innerTop + 44);
          ctx.lineTo(bounds.innerRight - 44, bounds.innerTop + 44);
          ctx.lineTo(bounds.innerRight - 44, bounds.innerTop + 96);
          ctx.moveTo(bounds.innerLeft + 44, bounds.innerBottom - 96);
          ctx.lineTo(bounds.innerLeft + 44, bounds.innerBottom - 44);
          ctx.lineTo(bounds.innerLeft + 96, bounds.innerBottom - 44);
          ctx.moveTo(bounds.innerRight - 96, bounds.innerBottom - 44);
          ctx.lineTo(bounds.innerRight - 44, bounds.innerBottom - 44);
          ctx.lineTo(bounds.innerRight - 44, bounds.innerBottom - 96);
          break;
        }
        case 'volcanic_core': {
          // Glowing magma corner fissures & perimeter veins (open center)
          const diag = 148;
          ctx.moveTo(bounds.innerLeft + 34, bounds.innerTop + diag);
          ctx.lineTo(bounds.innerLeft + diag, bounds.innerTop + 34);
          ctx.moveTo(bounds.innerRight - 34, bounds.innerTop + diag);
          ctx.lineTo(bounds.innerRight - diag, bounds.innerTop + 34);
          ctx.moveTo(bounds.innerLeft + 34, bounds.innerBottom - diag);
          ctx.lineTo(bounds.innerLeft + diag, bounds.innerBottom - 34);
          ctx.moveTo(bounds.innerRight - 34, bounds.innerBottom - diag);
          ctx.lineTo(bounds.innerRight - diag, bounds.innerBottom - 34);
          break;
        }
        case 'cryo_vault': {
          // Open Snow arena: pale-blue frost rim & delicate corner crystalline accents
          ctx.rect(bounds.innerLeft + 18, bounds.innerTop + 18, innerW - 36, innerH - 36);
          ctx.moveTo(bounds.innerLeft + 42, bounds.innerTop + 115);
          ctx.lineTo(bounds.innerLeft + 115, bounds.innerTop + 42);
          ctx.moveTo(bounds.innerRight - 42, bounds.innerBottom - 115);
          ctx.lineTo(bounds.innerRight - 115, bounds.innerBottom - 42);
          break;
        }
        case 'abyssal_tide': {
          // Open Water arena: smooth oceanic wave caustics across floor
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const wy = bounds.innerTop + innerH * (0.24 + wIdx * 0.26);
            const phase = (reducedMotion ? 0 : ambientTime * 0.75) + wIdx * 1.9;
            for (let seg = 0; seg <= 14; seg++) {
              const wx = bounds.innerLeft + (innerW * seg) / 14;
              const yPos = wy + Math.sin((seg / 14) * Math.PI * 3 + phase) * 14;
              if (seg === 0) ctx.moveTo(wx, yPos);
              else ctx.lineTo(wx, yPos);
            }
          }
          break;
        }
        case 'neon_pinball': {
          // Concentric arcade halo + octagonal track (center-feature arena)
          const octR = 205;
          for (let k = 0; k < 8; k++) {
            const a0 = (k * Math.PI) / 4 + Math.PI / 8;
            const a1 = ((k + 1) * Math.PI) / 4 + Math.PI / 8;
            ctx.moveTo(cx + Math.cos(a0) * octR, cy + Math.sin(a0) * octR);
            ctx.lineTo(cx + Math.cos(a1) * octR, cy + Math.sin(a1) * octR);
          }
          break;
        }
        case 'gravity_well': {
          // Outer orbital rings framing center well (center-feature arena)
          ctx.arc(cx, cy, 225, 0, Math.PI * 2);
          ctx.moveTo(cx + 275, cy);
          ctx.arc(cx, cy, 275, 0, Math.PI * 2);
          break;
        }
        case 'solar_foundry': {
          // Industrial hazard rails along top & bottom walls (open center)
          for (let k = -4; k <= 4; k++) {
            const off = k * 44;
            ctx.moveTo(cx + off - 14, bounds.innerTop + 26);
            ctx.lineTo(cx + off + 14, bounds.innerTop + 26);
            ctx.moveTo(cx + off - 14, bounds.innerBottom - 26);
            ctx.lineTo(cx + off + 14, bounds.innerBottom - 26);
          }
          ctx.rect(bounds.innerLeft + 44, bounds.innerTop + 44, innerW - 88, innerH - 88);
          break;
        }
        case 'toxic_reactor': {
          // Outer rim containment vent channels (open center)
          ctx.moveTo(bounds.innerLeft + 44, cy - 115);
          ctx.lineTo(bounds.innerLeft + 115, cy - 115);
          ctx.lineTo(bounds.innerLeft + 145, cy - 85);
          ctx.moveTo(bounds.innerRight - 44, cy + 115);
          ctx.lineTo(bounds.innerRight - 115, cy + 115);
          ctx.lineTo(bounds.innerRight - 145, cy + 85);
          break;
        }
        case 'zero_g_void': {
          // Clean outer starlight vector border frame (open center)
          ctx.rect(bounds.innerLeft + 34, bounds.innerTop + 34, innerW - 68, innerH - 68);
          ctx.rect(bounds.innerLeft + 52, bounds.innerTop + 52, innerW - 104, innerH - 104);
          break;
        }
        case 'hyper_arena': {
          // Dual-tone top/bottom mid-ticks only (open center)
          ctx.moveTo(cx, bounds.innerTop + 18);
          ctx.lineTo(cx, bounds.innerTop + 78);
          ctx.moveTo(cx, bounds.innerBottom - 18);
          ctx.lineTo(cx, bounds.innerBottom - 78);
          break;
        }
      }
      ctx.stroke();

      // Center Arena Clash Ring + Segmented Technical Arcs (strictly on the 2 center-feature arenas)
      if (pal.id === 'gravity_well' || pal.id === 'neon_pinball') {
        ctx.globalAlpha = alpha * 0.22;
        ctx.strokeStyle = pal.accentStroke;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, 175, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.14;
        ctx.strokeStyle = pal.secondaryStroke;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 122, 0, Math.PI * 2);
        ctx.stroke();

        const rot = reducedMotion ? 0 : ambientTime * 0.18;
        ctx.globalAlpha = alpha * 0.32;
        ctx.strokeStyle = pal.accentStroke;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        for (let seg = 0; seg < 3; seg++) {
          const aStart = rot + seg * ((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.arc(cx, cy, 150, aStart, aStart + 0.85);
          ctx.stroke();
        }
        ctx.globalAlpha = alpha * 0.24;
        ctx.strokeStyle = pal.secondaryStroke;
        ctx.lineWidth = 1.8;
        for (let seg = 0; seg < 4; seg++) {
          const aStart = -rot * 1.35 + seg * (Math.PI * 0.5);
          ctx.beginPath();
          ctx.arc(cx, cy, 192, aStart, aStart + 0.42);
          ctx.stroke();
        }
      }

      // Faint perimeter hazard / accent ticks along top, bottom, left, right rails
      ctx.globalAlpha = alpha * 0.18;
      ctx.strokeStyle = pal.accentStroke;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const tickStep = 36;
      for (let tx = bounds.innerLeft + 56; tx < bounds.innerRight - 56; tx += tickStep) {
        ctx.moveTo(tx, bounds.innerTop + 2);
        ctx.lineTo(tx - 6, bounds.innerTop + 10);
        ctx.moveTo(tx, bounds.innerBottom - 2);
        ctx.lineTo(tx + 6, bounds.innerBottom - 10);
      }
      for (let ty = bounds.innerTop + 56; ty < bounds.innerBottom - 56; ty += tickStep) {
        ctx.moveTo(bounds.innerLeft + 2, ty);
        ctx.lineTo(bounds.innerLeft + 10, ty + 6);
        ctx.moveTo(bounds.innerRight - 2, ty);
        ctx.lineTo(bounds.innerRight - 10, ty - 6);
      }
      ctx.stroke();

      ctx.restore();
    };

    const drawBoundaryFrame = (pal: AttractArenaMood, alpha: number) => {
      if (alpha <= 0.004) return;
      const innerW = bounds.innerRight - bounds.innerLeft;
      const innerH = bounds.innerBottom - bounds.innerTop;
      const l = bounds.innerLeft;
      const r = bounds.innerRight;
      const t = bounds.innerTop;
      const b = bounds.innerBottom;
      const brk = 34;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Soft neon stadium boundary halo
      ctx.strokeStyle = pal.boundaryGlow;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(l, t, innerW, innerH, STADIUM_CORNER_RADIUS);
      ctx.stroke();

      // Crisp primary boundary line
      ctx.strokeStyle = pal.accentStroke;
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(l, t, innerW, innerH, STADIUM_CORNER_RADIUS);
      ctx.stroke();

      // Heavy angled corner brackets inset slightly from outer stadium frame
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = pal.accentStroke;
      ctx.lineWidth = 3;
      ctx.lineCap = 'square';
      ctx.beginPath();
      // Top-left
      ctx.moveTo(l - 6, t + brk);
      ctx.lineTo(l - 6, t + 6);
      ctx.lineTo(l + 6, t - 6);
      ctx.lineTo(l + brk, t - 6);
      // Top-right
      ctx.moveTo(r - brk, t - 6);
      ctx.lineTo(r - 6, t - 6);
      ctx.lineTo(r + 6, t + 6);
      ctx.lineTo(r + 6, t + brk);
      // Bottom-left
      ctx.moveTo(l - 6, b - brk);
      ctx.lineTo(l - 6, b - 6);
      ctx.lineTo(l + 6, b + 6);
      ctx.lineTo(l + brk, b + 6);
      // Bottom-right
      ctx.moveTo(r - brk, b + 6);
      ctx.lineTo(r - 6, b + 6);
      ctx.lineTo(r + 6, b - 6);
      ctx.lineTo(r + 6, b - brk);
      ctx.stroke();

      ctx.restore();
    };

    const renderFrame = () => {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      const themePal = ATTRACT_ARENA_MOODS[activeThemeIdx % ATTRACT_ARENA_MOODS.length];
      const nextThemePal = ATTRACT_ARENA_MOODS[(activeThemeIdx + 1) % ATTRACT_ARENA_MOODS.length];
      const fadeStartSec = THEME_CYCLE_INTERVAL_SEC - THEME_CROSSFADE_SEC;
      let themeBlend = 0;
      if (themeCycleElapsed > fadeStartSec) {
        const rawT = Math.max(0, Math.min(1, (themeCycleElapsed - fadeStartSec) / THEME_CROSSFADE_SEC));
        themeBlend = rawT * rawT * (3 - 2 * rawT);
      }

      // Outer stadium abyss
      ctx.fillStyle = themePal.outerBg;
      ctx.fillRect(0, 0, worldW, worldH);
      if (themeBlend > 0.004) {
        ctx.save();
        ctx.globalAlpha = themeBlend;
        ctx.fillStyle = nextThemePal.outerBg;
        ctx.fillRect(0, 0, worldW, worldH);
        ctx.restore();
      }

      // Clip interior stadium floor
      const innerW = bounds.innerRight - bounds.innerLeft;
      const innerH = bounds.innerBottom - bounds.innerTop;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(bounds.innerLeft, bounds.innerTop, innerW, innerH, STADIUM_CORNER_RADIUS);
      ctx.clip();

      drawTacticalFloor(themePal, 1);
      if (themeBlend > 0.004) {
        drawTacticalFloor(nextThemePal, themeBlend);
      }

      // Ambient Stadium Corner Spotlights (cached gradients modulated via globalAlpha)
      const pulseCyan = reducedMotion ? 0.14 : 0.12 + Math.sin(ambientTime * 0.95) * 0.04;
      const pulseCrimson = reducedMotion ? 0.14 : 0.12 + Math.sin(ambientTime * 0.95 + Math.PI * 0.85) * 0.04;
      if (cyanSpotGrad) {
        ctx.globalAlpha = pulseCyan;
        ctx.fillStyle = cyanSpotGrad;
        ctx.fillRect(0, 0, worldW, worldH);
      }
      if (crimsonSpotGrad) {
        ctx.globalAlpha = pulseCrimson;
        ctx.fillStyle = crimsonSpotGrad;
        ctx.fillRect(0, 0, worldW, worldH);
      }
      ctx.globalAlpha = 1;

      // Slow-drifting ambient energy embers / light motes (cross-fade across arena themes)
      const invThemeBlend = 1 - themeBlend;
      const isCrossFadingTheme = themeBlend > 0.004;
      for (let i = 0; i < MAX_EMBERS; i++) {
        const e = embers[i];
        const flicker = reducedMotion
          ? e.baseAlpha * 0.7
          : e.baseAlpha * (0.68 + 0.32 * Math.sin(ambientTime * 2.1 + e.phase));

        if (invThemeBlend > 0.004) {
          ctx.fillStyle = themePal.emberColors[e.colorSlot];
          ctx.globalAlpha = flicker * 0.32 * invThemeBlend;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.size * 2.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = flicker * invThemeBlend;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
          ctx.fill();
        }
        if (isCrossFadingTheme) {
          ctx.fillStyle = nextThemePal.emberColors[e.colorSlot];
          ctx.globalAlpha = flicker * 0.32 * themeBlend;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.size * 2.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = flicker * themeBlend;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 4 Symmetric Outer-Quadrant Glowing Bumpers (cross-fade rim colors smoothly on theme change)
      for (let i = 0; i < bumpers.length; i++) {
        const bmp = bumpers[i];
        const flashRatio = Math.min(1, bmp.flashTimer / 0.34);
        const popScale =
          bmp.springTimer > 0 ? 1 + Math.sin((bmp.springTimer / 0.24) * Math.PI) * 0.24 : 1;
        const isFlashing = flashRatio > 0.05;
        const baseRimColor = isFlashing ? bumperFlashColors[i] : themePal.bumperRim;
        const nextRimColor = isFlashing ? bumperFlashColors[i] : nextThemePal.bumperRim;
        const rimAlphaA = isFlashing ? 1 : invThemeBlend;
        const rimAlphaB = isFlashing ? 0 : themeBlend;

        ctx.save();
        ctx.translate(bmp.x, bmp.y);
        ctx.scale(popScale, popScale);

        // Soft outer ambient halo
        if (rimAlphaA > 0.004) {
          ctx.fillStyle = baseRimColor;
          ctx.globalAlpha = (0.08 + flashRatio * 0.24) * rimAlphaA;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius + 14 + flashRatio * 10, 0, Math.PI * 2);
          ctx.fill();
        }
        if (rimAlphaB > 0.004) {
          ctx.fillStyle = nextRimColor;
          ctx.globalAlpha = (0.08 + flashRatio * 0.24) * rimAlphaB;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius + 14 + flashRatio * 10, 0, Math.PI * 2);
          ctx.fill();
        }

        // Dark metallic recessed body
        ctx.globalAlpha = 1;
        ctx.fillStyle = flashRatio > 0.2 ? 'rgba(255, 255, 255, 0.24)' : 'rgba(11, 15, 25, 0.92)';
        ctx.beginPath();
        ctx.arc(0, 0, bmp.radius, 0, Math.PI * 2);
        ctx.fill();

        // Inner kinetic core dot & ring
        if (rimAlphaA > 0.004) {
          ctx.strokeStyle = baseRimColor;
          ctx.globalAlpha = (0.45 + flashRatio * 0.45) * rimAlphaA;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius * 0.56, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = flashRatio > 0.25 ? '#F8FAFC' : baseRimColor;
          ctx.globalAlpha = (0.65 + flashRatio * 0.35) * rimAlphaA;
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = flashRatio > 0.35 ? '#F8FAFC' : baseRimColor;
          ctx.globalAlpha = (0.85 + flashRatio * 0.15) * rimAlphaA;
          ctx.lineWidth = 2.8 + flashRatio * 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (rimAlphaB > 0.004) {
          ctx.strokeStyle = nextRimColor;
          ctx.globalAlpha = (0.45 + flashRatio * 0.45) * rimAlphaB;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius * 0.56, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = flashRatio > 0.25 ? '#F8FAFC' : nextRimColor;
          ctx.globalAlpha = (0.65 + flashRatio * 0.35) * rimAlphaB;
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = flashRatio > 0.35 ? '#F8FAFC' : nextRimColor;
          ctx.globalAlpha = (0.85 + flashRatio * 0.15) * rimAlphaB;
          ctx.lineWidth = 2.8 + flashRatio * 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, bmp.radius, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.restore();
      }

      // Smooth Ball Trails (zero-GC ring buffers)
      for (let i = 0; i < BALL_COUNT; i++) {
        const b = balls[i];
        if (b.trailCount < 2) continue;
        for (let t = 0; t < b.trailCount; t++) {
          const idx = (b.trailHead - b.trailCount + t + TRAIL_CAP) % TRAIL_CAP;
          const frac = (t + 1) / b.trailCount;
          ctx.fillStyle = b.archetype.color;
          ctx.globalAlpha = frac * frac * 0.32;
          ctx.beginPath();
          ctx.arc(b.trailX[idx], b.trailY[idx], b.radius * (0.24 + frac * 0.58), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Expanding Energy Shockwave Rings
      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        const alpha = Math.max(0, sw.life / sw.maxLife);
        ctx.save();
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = alpha * 0.78;
        ctx.lineWidth = 1.6 + alpha * 3.0;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 4 Demo Balls (with spin-vortex arcs, directional squash-and-stretch, sheen & 2.5D rim light)
      for (let i = 0; i < BALL_COUNT; i++) {
        const b = balls[i];

        const absSpin = Math.abs(b.angularVelocity);
        if (absSpin > 5.5) {
          const spinAlpha = Math.min(0.65, (absSpin - 5.5) / 18);
          const dir = b.angularVelocity >= 0 ? 1 : -1;
          ctx.save();
          ctx.strokeStyle = b.archetype.accent;
          ctx.globalAlpha = spinAlpha;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          for (let a = 0; a < 2; a++) {
            const base = b.rotationAngle * dir * 1.4 + a * Math.PI;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.radius + 6, base, base + 0.92);
            ctx.stroke();
          }
          ctx.restore();
        }

        if (b.auraPulse > 0.02) {
          ctx.save();
          ctx.strokeStyle = b.archetype.accent;
          ctx.globalAlpha = Math.min(0.65, b.auraPulse * 1.15);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius + 9 + (0.55 - b.auraPulse) * 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Orbiting micro-motes
        ctx.save();
        ctx.fillStyle = b.archetype.accent;
        ctx.globalAlpha = 0.6;
        for (let k = 0; k < 3; k++) {
          const oa = b.orbitalAngle + (k * Math.PI * 2) / 3;
          const ox = b.x + Math.cos(oa) * (b.radius + 8);
          const oy = b.y + Math.sin(oa) * (b.radius + 8);
          ctx.beginPath();
          ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Ground shadow
        ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
        ctx.beginPath();
        ctx.ellipse(b.x + 3.5, b.y + 7, b.radius * 0.94, b.radius * 0.74, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(b.x, b.y);
        if (b.velStretch > 0.004) {
          ctx.rotate(b.velStretchAngle);
          ctx.scale(1 + b.velStretch, 1 / (1 + b.velStretch));
          ctx.rotate(-b.velStretchAngle);
        }
        if (Math.abs(b.squashAmount) > 0.002) {
          const s = Math.max(-0.1, Math.min(0.18, b.squashAmount));
          ctx.rotate(b.squashAngle);
          ctx.scale(1 - s, 1 / Math.max(0.8, 1 - s));
          ctx.rotate(-b.squashAngle);
        }

        // Ball body
        ctx.fillStyle = b.hitFlash > 0 ? '#F8FAFC' : b.archetype.color;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();

        // Rotating meridian markings
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, b.radius - 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.rotate(b.rotationAngle);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.65, -0.8, 0.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.65, Math.PI - 0.8, Math.PI + 0.8);
        ctx.stroke();
        ctx.restore();

        // Top-left 2.5D specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.beginPath();
        ctx.ellipse(-b.radius * 0.3, -b.radius * 0.32, b.radius * 0.22, b.radius * 0.12, -0.65, 0, Math.PI * 2);
        ctx.fill();

        // Dynamic 2.5D rim lighting
        if (b.rimLightAlpha > 0.04) {
          ctx.save();
          ctx.strokeStyle = b.rimLightColor;
          ctx.globalAlpha = b.rimLightAlpha * 0.85;
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, b.radius - 2, b.rimLightAngle - 0.72, b.rimLightAngle + 0.72);
          ctx.stroke();
          ctx.restore();
        }

        // Crisp outer rim stroke
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius - 1.1, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
      }

      // Clean Sparks (zero per-frame allocations)
      for (let i = 0; i < MAX_SPARKS; i++) {
        const s = sparks[i];
        if (!s.active) continue;
        const alpha = Math.max(0, s.life / s.maxLife);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * alpha + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.restore(); // end interior stadium clip

      // Glowing outer stadium boundary frame + corner armor brackets
      drawBoundaryFrame(themePal, 1);
      if (themeBlend > 0.004) {
        drawBoundaryFrame(nextThemePal, themeBlend);
      }

      // Reactive perimeter impact ripples
      for (let i = 0; i < MAX_WALL_RIPPLES; i++) {
        const r = wallRipples[i];
        if (!r.active) continue;
        const prog = 1 - r.life / r.maxLife;
        const alpha = (1 - prog) * r.intensity;
        const spread = 24 + prog * (64 + r.intensity * 62);
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = alpha * 0.88;
        ctx.lineWidth = 4 * (1 - prog * 0.45);
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (r.wall === 'left' || r.wall === 'right') {
          const wx = r.wall === 'left' ? bounds.innerLeft : bounds.innerRight;
          const y1 = Math.max(bounds.innerTop + 26, r.y - spread);
          const y2 = Math.min(bounds.innerBottom - 26, r.y + spread);
          ctx.moveTo(wx, y1);
          ctx.lineTo(wx, y2);
        } else {
          const wy = r.wall === 'top' ? bounds.innerTop : bounds.innerBottom;
          const x1 = Math.max(bounds.innerLeft + 26, r.x - spread);
          const x2 = Math.min(bounds.innerRight - 26, r.x + spread);
          ctx.moveTo(x1, wy);
          ctx.lineTo(x2, wy);
        }
        ctx.stroke();
        ctx.restore();
      }
    };

    initShowcaseSimulation();
    renderFrame();

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let lastTime = performance.now();
    const fixedDt = PHYSICS_CONFIG.FIXED_DT;

    const tick = (now: number) => {
      if (isDisposed || reducedMotion) return;
      rafId = requestAnimationFrame(tick);
      if (isTabHidden || (typeof document !== 'undefined' && document.hidden)) {
        lastTime = now;
        physicsAccum = 0;
        return;
      }

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0));
      physicsAccum += dt;

      let steps = 0;
      while (physicsAccum >= fixedDt && steps < 6) {
        stepPhysics(fixedDt);
        physicsAccum -= fixedDt;
        steps++;
      }
      if (physicsAccum > fixedDt * 4) physicsAccum = 0;

      updateVisuals(dt);
      renderFrame();
    };

    const startLoopIfAllowed = () => {
      if (isDisposed || reducedMotion || rafId !== 0) return;
      lastTime = performance.now();
      physicsAccum = 0;
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      isTabHidden = typeof document !== 'undefined' ? document.hidden : false;
      if (!isTabHidden) {
        lastTime = performance.now();
        physicsAccum = 0;
      }
    };

    const handleMotionPrefChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) {
        stopLoop();
        renderFrame();
      } else {
        startLoopIfAllowed();
      }
    };

    const handleResize = () => {
      syncCanvasSize();
      if (reducedMotion) renderFrame();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('resize', handleResize);
    if (motionQuery && typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', handleMotionPrefChange);
    }

    if (!reducedMotion) {
      startLoopIfAllowed();
    }

    return () => {
      isDisposed = true;
      stopLoop();
      teardownAttractTransientState();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', handleResize);
      if (motionQuery && typeof motionQuery.removeEventListener === 'function') {
        motionQuery.removeEventListener('change', handleMotionPrefChange);
      }
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none bg-[#04070D]"
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
      />
      {/* Open-Stage Edge Framing: keeps full live arena crystal clear across the center and right stage */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: watchMode
            ? 'radial-gradient(circle at 50% 50%, rgba(5, 7, 12, 0.02) 0%, rgba(5, 7, 12, 0.14) 76%, rgba(5, 7, 12, 0.32) 100%)'
            : 'radial-gradient(circle at 60% 50%, rgba(5, 7, 12, 0.02) 0%, rgba(5, 7, 12, 0.12) 74%, rgba(5, 7, 12, 0.34) 100%)',
        }}
      />
    </div>
  );
};
