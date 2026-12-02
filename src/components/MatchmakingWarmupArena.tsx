import React, { useEffect, useRef } from 'react';
import {
  PHYSICS_CONFIG,
  advanceBallWithSweptWalls,
  applyAerodynamicFriction,
  applyMagnusAcceleration,
  applySpeedPadBoost,
  generateRoundObstacles,
  getArchetypePhysicsProfile,
  resolveBallVsPinballBumper,
  type ArenaBounds,
  type PhysicsBodyState,
  type RoundObstacleLayout,
} from '../physics/ballPhysics';

interface MatchmakingWarmupArenaProps {
  active: boolean;
  ballId: string;
  ballName: string;
  ballEmoji: string;
  ballColor: string;
  ballGlowColor: string;
  statusText: string;
  onCancel: () => void;
}

const CANVAS_W = 1536;
const CANVAS_H = 864;
const ARENA_SIZE = 744;
const ARENA_X = (CANVAS_W - ARENA_SIZE) * 0.5;
const ARENA_Y = (CANVAS_H - ARENA_SIZE) * 0.5;
const WALL_THICKNESS = 20;
const INNER_LEFT = ARENA_X + WALL_THICKNESS;
const INNER_RIGHT = ARENA_X + ARENA_SIZE - WALL_THICKNESS;
const INNER_TOP = ARENA_Y + WALL_THICKNESS;
const INNER_BOTTOM = ARENA_Y + ARENA_SIZE - WALL_THICKNESS;
const BOUNDS: ArenaBounds = {
  innerLeft: INNER_LEFT,
  innerRight: INNER_RIGHT,
  innerTop: INNER_TOP,
  innerBottom: INNER_BOTTOM,
};
const BALL_RADIUS = 44;
const TRAIL_CAP = 20;
const MAX_SPARKS = 48;

interface WarmupSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export const MatchmakingWarmupArena: React.FC<MatchmakingWarmupArenaProps> = ({
  active,
  ballId,
  ballName,
  ballEmoji,
  ballColor,
  ballGlowColor,
  statusText,
  onCancel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;

    const syncCanvasDpr = () => {
      const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.round(CANVAS_W * dpr);
      canvas.height = Math.round(CANVAS_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncCanvasDpr();
    window.addEventListener('resize', syncCanvasDpr);

    const profile = getArchetypePhysicsProfile(ballId);
    const ball: PhysicsBodyState = {
      x: CANVAS_W * 0.5,
      y: CANVAS_H * 0.5 + 90,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      mass: 32 * profile.massMult,
      restitution: PHYSICS_CONFIG.COLLISION_RESTITUTION_DEFAULT,
      angularVelocity: 0,
      isDead: false,
      isImmobile: false,
      spinTransferMult: profile.spinTransferMult,
      directKnockbackMult: profile.directKnockbackMult,
    };

    let rotationAngle = 0;
    let squashAmount = 0;
    let squashVel = 0;
    let squashAngle = 0;
    let bankChain = 0;
    let peakKmh = 0;

    const trailX = new Float32Array(TRAIL_CAP);
    const trailY = new Float32Array(TRAIL_CAP);
    let trailHead = 0;
    let trailCount = 0;

    const sparks: WarmupSpark[] = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.3,
      size: 2,
      color: ballGlowColor,
    }));
    let sparkCursor = 0;

    const obstacles: RoundObstacleLayout = generateRoundObstacles(BOUNDS, 1);

    let isDragging = false;
    let activePointerId: number | null = null;
    let aimAngle = -Math.PI * 0.5;
    let aimPower = 0.72;
    let aimCurve = 0;
    let dragStartX = 0;
    let dragStartY = 0;

    const toArenaCoords = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = CANVAS_W / Math.max(1, rect.width);
      const scaleY = CANVAS_H / Math.max(1, rect.height);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
      };
    };

    const spawnBurst = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const s = sparks[sparkCursor];
        sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
        const a = Math.random() * Math.PI * 2;
        const spd = 2.5 + Math.random() * 6.5;
        s.active = true;
        s.x = x;
        s.y = y;
        s.vx = Math.cos(a) * spd;
        s.vy = Math.sin(a) * spd;
        s.maxLife = 0.22 + Math.random() * 0.22;
        s.life = s.maxLife;
        s.size = 1.6 + Math.random() * 2.2;
        s.color = color;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      isDragging = true;
      activePointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture
      }
      const pt = toArenaCoords(e.clientX, e.clientY);
      dragStartX = pt.x;
      dragStartY = pt.y;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      const pt = toArenaCoords(e.clientX, e.clientY);
      const dx = dragStartX - pt.x;
      const dy = dragStartY - pt.y;
      const pullDist = Math.hypot(dx, dy);
      if (pullDist > 6) {
        aimAngle = Math.atan2(dy, dx);
        aimPower = Math.max(0.25, Math.min(1.0, pullDist / 190));
        // Lateral pointer delta relative to pull axis produces subtle Magnus spin
        const perp = ((pt.x - ball.x) * Math.sin(aimAngle) - (pt.y - ball.y) * Math.cos(aimAngle)) / 240;
        aimCurve = Math.max(-1, Math.min(1, perp));
      }
    };

    const fireWarmupShot = () => {
      if (!isDragging) return;
      isDragging = false;
      activePointerId = null;
      const launchSpeed = (13.5 + aimPower * 12.5) * profile.speedCapMult;
      ball.vx = Math.cos(aimAngle) * launchSpeed;
      ball.vy = Math.sin(aimAngle) * launchSpeed;
      ball.angularVelocity = aimCurve * 16.5 * profile.spinTransferMult;
      bankChain = 0;
      squashAmount = 0.22;
      squashAngle = aimAngle;
      spawnBurst(ball.x, ball.y, ballGlowColor, 12);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', fireWarmupShot);
    window.addEventListener('pointercancel', fireWarmupShot);

    // Give initial gentle launch so warm-up arena feels immediately alive
    ball.vx = 10.5;
    ball.vy = -12.2;
    ball.angularVelocity = 6.5;

    let lastTs = performance.now();

    const step = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const stepScale = dt * 60;

      for (let i = 0; i < obstacles.bumpers.length; i++) {
        const b = obstacles.bumpers[i];
        if (b.flashTimer > 0) b.flashTimer = Math.max(0, b.flashTimer - dt);
        if (b.springTimer > 0) b.springTimer = Math.max(0, b.springTimer - dt);
      }
      for (let i = 0; i < obstacles.speedPads.length; i++) {
        const pad = obstacles.speedPads[i];
        if (pad.flashTimer > 0) pad.flashTimer = Math.max(0, pad.flashTimer - dt);
        if (pad.cooldownLeftP1 > 0) pad.cooldownLeftP1 = Math.max(0, pad.cooldownLeftP1 - dt);
      }

      // Sub-step warm-up physics
      const speed = Math.hypot(ball.vx, ball.vy);
      const substeps = Math.max(2, Math.min(8, Math.ceil((speed * stepScale) / 8)));
      const subScale = stepScale / substeps;
      for (let s = 0; s < substeps; s++) {
        applyMagnusAcceleration(ball, subScale, PHYSICS_CONFIG.MAGNUS_COEFFICIENT * profile.magnusMult);
        applyAerodynamicFriction(
          ball,
          Math.min(0.9994, PHYSICS_CONFIG.BASE_FLOOR_FRICTION + profile.floorFrictionBonus),
          subScale,
          PHYSICS_CONFIG.NORMAL_BASE_SPEED
        );
        const wallHitOut = advanceBallWithSweptWalls(
          ball,
          subScale,
          BOUNDS,
          PHYSICS_CONFIG.BASE_WALL_RESTITUTION,
          PHYSICS_CONFIG.WALL_TANGENTIAL_FRICTION,
          false
        );
        if (wallHitOut.collided) {
          bankChain += 1;
          squashAmount = Math.min(0.28, 0.08 + wallHitOut.impactSpeed * 0.012);
          squashAngle = Math.atan2(wallHitOut.normalY, wallHitOut.normalX);
          spawnBurst(wallHitOut.hitX, wallHitOut.hitY, ballGlowColor, 7);
        }

        for (let bIdx = 0; bIdx < obstacles.bumpers.length; bIdx++) {
          const bumper = obstacles.bumpers[bIdx];
          const bHit = resolveBallVsPinballBumper(ball, bumper);
          if (bHit.collided) {
            bumper.flashTimer = 0.28;
            bumper.springTimer = 0.24;
            bankChain += 1;
            squashAmount = 0.24;
            squashAngle = Math.atan2(bHit.ny, bHit.nx);
            spawnBurst(bHit.hitX, bHit.hitY, '#facc15', 9);
          }
        }

        for (let pIdx = 0; pIdx < obstacles.speedPads.length; pIdx++) {
          const pad = obstacles.speedPads[pIdx];
          if (applySpeedPadBoost(ball, pad, 'p1')) {
            pad.flashTimer = 0.3;
            spawnBurst(ball.x, ball.y, pad.color, 6);
          }
        }
      }

      const curSpeed = Math.hypot(ball.vx, ball.vy);
      const kmh = Math.round(curSpeed * 7.6);
      if (kmh > peakKmh) peakKmh = kmh;
      rotationAngle += (ball.angularVelocity * 0.08 + curSpeed * 0.03) * dt * 60;

      // Squash spring recovery
      const springForce = -squashAmount * 180 - squashVel * 18;
      squashVel += springForce * dt;
      squashAmount += squashVel * dt;

      if (curSpeed > 1.2) {
        trailX[trailHead] = ball.x;
        trailY[trailHead] = ball.y;
        trailHead = (trailHead + 1) % TRAIL_CAP;
        if (trailCount < TRAIL_CAP) trailCount += 1;
      }

      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparks[i];
        if (!sp.active) continue;
        sp.life -= dt;
        if (sp.life <= 0) {
          sp.active = false;
          continue;
        }
        sp.x += sp.vx * dt * 60;
        sp.y += sp.vy * dt * 60;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
      }

      // --- Render Arena ---
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle arena floor & grid
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE, 28);
      ctx.fillStyle = '#070f21';
      ctx.fill();
      ctx.lineWidth = WALL_THICKNESS;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(INNER_LEFT, INNER_TOP, INNER_RIGHT - INNER_LEFT, INNER_BOTTOM - INNER_TOP, 22);
      ctx.clip();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = INNER_LEFT; gx <= INNER_RIGHT; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, INNER_TOP);
        ctx.lineTo(gx, INNER_BOTTOM);
        ctx.stroke();
      }
      for (let gy = INNER_TOP; gy <= INNER_BOTTOM; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(INNER_LEFT, gy);
        ctx.lineTo(INNER_RIGHT, gy);
        ctx.stroke();
      }

      // Speed pads
      for (let i = 0; i < obstacles.speedPads.length; i++) {
        const pad = obstacles.speedPads[i];
        ctx.save();
        ctx.translate(pad.x, pad.y);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-pad.width * 0.5, -pad.height * 0.5, pad.width, pad.height, 8);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Pinball bumpers
      for (let i = 0; i < obstacles.bumpers.length; i++) {
        const bmp = obstacles.bumpers[i];
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, bmp.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#facc15';
        ctx.stroke();
      }

      // Motion trail
      for (let i = 0; i < trailCount; i++) {
        const idx = (trailHead - 1 - i + TRAIL_CAP) % TRAIL_CAP;
        const tFrac = 1 - i / TRAIL_CAP;
        ctx.globalAlpha = tFrac * 0.25;
        ctx.fillStyle = ballGlowColor;
        ctx.beginPath();
        ctx.arc(trailX[idx], trailY[idx], ball.radius * (0.25 + 0.55 * tFrac), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Aim reticle while dragging
      if (isDragging) {
        const guideLen = 70 + aimPower * 170;
        const endX = ball.x + Math.cos(aimAngle) * guideLen;
        const endY = ball.y + Math.sin(aimAngle) * guideLen;
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(ball.x, ball.y);
        ctx.quadraticCurveTo(
          (ball.x + endX) * 0.5 - Math.sin(aimAngle) * aimCurve * 55,
          (ball.y + endY) * 0.5 + Math.cos(aimAngle) * aimCurve * 55,
          endX,
          endY
        );
        ctx.stroke();
        ctx.restore();
      }

      // Ball body with squash/stretch
      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(squashAngle);
      const sx = 1 - squashAmount * 0.65;
      const sy = 1 + squashAmount * 0.65;
      ctx.scale(sx, sy);
      ctx.rotate(-squashAngle + rotationAngle);

      const grad = ctx.createRadialGradient(-12, -12, 4, 0, 0, ball.radius);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, ballColor);
      grad.addColorStop(1, ballGlowColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();

      ctx.font = '34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ballEmoji, 0, 2);
      ctx.restore();

      // Sparks
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparks[i];
        if (!sp.active) continue;
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncCanvasDpr);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', fireWarmupShot);
      window.removeEventListener('pointercancel', fireWarmupShot);
    };
  }, [active, ballId, ballColor, ballGlowColor, ballEmoji]);

  if (!active) return null;

  return (
    <div
      id="matchmaking-warmup-overlay"
      className="fixed inset-0 z-35 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden select-none victory-screen-enter"
      aria-label="Online Matchmaking Queue"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-contain opacity-35 pointer-events-none"
      />

      {/* Focused Minimalist Online Queue Card (max-w-sm w-full) */}
      <div className="relative z-40 w-full max-w-sm rounded-2xl bg-slate-950/90 border border-white/10 p-6 shadow-2xl flex flex-col items-center text-center gap-5">
        {/* Clean status indicator with subtle pulse */}
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">
            {statusText || 'Finding Opponent...'}
          </h3>
        </div>

        {/* Selected Ball Preview */}
        <div className="flex flex-col items-center gap-2.5 py-2">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-3xl border-2 border-white/25 shadow-lg"
            style={{
              backgroundColor: ballColor,
              boxShadow: `0 0 24px ${ballGlowColor}66`,
            }}
          >
            <span className="leading-none select-none">{ballEmoji}</span>
          </div>
          <span className="text-sm font-bold text-white tracking-wide">
            {ballName}
          </span>
        </div>

        {/* One clear Cancel button */}
        <button
          type="button"
          onClick={onCancel}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl font-medium text-xs uppercase tracking-wider bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-white/10 transition cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

export default MatchmakingWarmupArena;

