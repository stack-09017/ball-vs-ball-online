import type { ArenaConfig } from './arenas';

// Zero-GC pre-allocated ambient pools for active-match custom arena effects (60-144Hz safe)
const MOTE_COUNT = 36;
const moteX = new Float32Array(MOTE_COUNT);
const moteY = new Float32Array(MOTE_COUNT);
const moteVx = new Float32Array(MOTE_COUNT);
const moteVy = new Float32Array(MOTE_COUNT);
const moteSize = new Float32Array(MOTE_COUNT);
const moteAlpha = new Float32Array(MOTE_COUNT);
const motePhase = new Float32Array(MOTE_COUNT);

const WATER_RING_COUNT = 12;
const waterRingActive = new Uint8Array(WATER_RING_COUNT);
const waterRingX = new Float32Array(WATER_RING_COUNT);
const waterRingY = new Float32Array(WATER_RING_COUNT);
const waterRingRadius = new Float32Array(WATER_RING_COUNT);
const waterRingMaxRadius = new Float32Array(WATER_RING_COUNT);
const waterRingAlpha = new Float32Array(WATER_RING_COUNT);
let waterRingCursor = 0;

const SOLAR_WALL_COUNT = 4; // 0:left, 1:right, 2:top, 3:bottom
const solarWallGlowAlpha = new Float32Array(SOLAR_WALL_COUNT);
const solarWallGlowCoord = new Float32Array(SOLAR_WALL_COUNT);

const GRAVITY_DUST_COUNT = 24;
const gravDustAngle = new Float32Array(GRAVITY_DUST_COUNT);
const gravDustRadiusNorm = new Float32Array(GRAVITY_DUST_COUNT);
const gravDustSpeed = new Float32Array(GRAVITY_DUST_COUNT);
const gravDustSize = new Float32Array(GRAVITY_DUST_COUNT);
const GRAVITY_RING_RADII = new Float32Array([58, 128, 208]);
const SOLAR_CORNER_X = new Float32Array(4);
const SOLAR_CORNER_Y = new Float32Array(4);

let poolsInitialized = false;
let lastStepMs = 0;

function ensureAmbientPools(): void {
  if (poolsInitialized) return;
  poolsInitialized = true;
  for (let i = 0; i < MOTE_COUNT; i++) {
    moteX[i] = Math.random();
    moteY[i] = Math.random();
    moteVx[i] = (Math.random() - 0.5) * 0.04;
    moteVy[i] = 0.015 + Math.random() * 0.045;
    moteSize[i] = 1.2 + Math.random() * 2.4;
    moteAlpha[i] = 0.22 + Math.random() * 0.52;
    motePhase[i] = Math.random() * Math.PI * 2;
  }
  for (let i = 0; i < GRAVITY_DUST_COUNT; i++) {
    gravDustAngle[i] = (i / GRAVITY_DUST_COUNT) * Math.PI * 2 + Math.random() * 0.25;
    gravDustRadiusNorm[i] = 0.2 + Math.random() * 0.78;
    gravDustSpeed[i] = 0.14 + Math.random() * 0.18;
    gravDustSize[i] = 1.3 + Math.random() * 1.9;
  }
}

export function spawnArenaWaterRipple(x: number, y: number, strength: number = 1): void {
  const clamped = Math.max(0.45, Math.min(1.6, strength));
  const idx = waterRingCursor;
  waterRingCursor = (waterRingCursor + 1) % WATER_RING_COUNT;
  waterRingActive[idx] = 1;
  waterRingX[idx] = x;
  waterRingY[idx] = y;
  waterRingRadius[idx] = 10;
  waterRingMaxRadius[idx] = 68 + clamped * 44;
  waterRingAlpha[idx] = 0.42 + clamped * 0.18;
}

export function triggerSolarFoundryWallGlow(
  side: 'left' | 'right' | 'top' | 'bottom' | null | undefined,
  coordPx: number
): void {
  if (!side) return;
  const idx = side === 'left' ? 0 : side === 'right' ? 1 : side === 'top' ? 2 : 3;
  solarWallGlowAlpha[idx] = 1.0;
  solarWallGlowCoord[idx] = coordPx;
}

export function clearArenaWaterRipples(): void {
  for (let i = 0; i < WATER_RING_COUNT; i++) {
    waterRingActive[i] = 0;
  }
  for (let i = 0; i < SOLAR_WALL_COUNT; i++) {
    solarWallGlowAlpha[i] = 0;
  }
}

export interface CustomArenaRenderParams {
  canvasWidth: number;
  canvasHeight: number;
  drawLeft: number;
  drawRight: number;
  drawTop: number;
  drawBottom: number;
  innerLeft: number;
  innerRight: number;
  innerTop: number;
  innerBottom: number;
  wallThickness: number;
  isEscalated: boolean;
  isMatchPoint: boolean;
  suddenDeathProgress: number;
  highContrast: boolean;
  contractedInsetPx: number;
  roundTimerSec: number;
  nowMs: number;
}

export function drawCustomArenaEnvironment(
  ctx: CanvasRenderingContext2D,
  arena: ArenaConfig,
  p: CustomArenaRenderParams
): void {
  ensureAmbientPools();

  const dtSec = lastStepMs > 0 ? Math.min(0.05, Math.max(0.001, (p.nowMs - lastStepMs) * 0.001)) : 0.016;
  lastStepMs = p.nowMs;

  const w = p.drawRight - p.drawLeft;
  const h = p.drawBottom - p.drawTop;
  const cx = (p.drawLeft + p.drawRight) * 0.5;
  const cy = (p.drawTop + p.drawBottom) * 0.5;
  const t = p.nowMs * 0.001;

  // 1. Outer Arena Backdrop
  ctx.fillStyle = arena.outerBg;
  ctx.fillRect(-160, -160, p.canvasWidth, p.canvasHeight);

  // 2. Interior Base Floor Gradient
  const floorGrad = ctx.createLinearGradient(p.innerLeft, p.innerTop, p.innerRight, p.innerBottom);
  floorGrad.addColorStop(0, arena.floorBg);
  floorGrad.addColorStop(0.5, arena.floorBgAlt);
  floorGrad.addColorStop(1, arena.floorBg);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(p.innerLeft, p.innerTop, p.innerRight - p.innerLeft, p.innerBottom - p.innerTop);

  // 3. Custom Floor Geometry & Zero-GC Ambient Animation clipped inside active bounds
  ctx.save();
  ctx.beginPath();
  ctx.rect(p.drawLeft, p.drawTop, w, h);
  ctx.clip();

  switch (arena.id) {
    case 'cyber_grid': {
      // Pulsing Neon Hex Floor + sweeping digital scan-wave + corner circuit chevrons (open center)
      const hexR = 36;
      const dx = hexR * 1.5;
      const dy = hexR * 1.73205;
      const pulse = 0.08 + Math.sin(t * 2.2) * 0.03;
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let col = -1; col * dx < w + hexR; col++) {
        const hx = p.drawLeft + col * dx;
        const yOff = (col & 1) === 0 ? 0 : dy * 0.5;
        for (let row = -1; row * dy < h + hexR; row++) {
          const hy = p.drawTop + row * dy + yOff;
          for (let k = 0; k < 3; k++) {
            const a0 = (k * Math.PI) / 3;
            const a1 = ((k + 1) * Math.PI) / 3;
            ctx.moveTo(hx + Math.cos(a0) * hexR, hy + Math.sin(a0) * hexR);
            ctx.lineTo(hx + Math.cos(a1) * hexR, hy + Math.sin(a1) * hexR);
          }
        }
      }
      ctx.stroke();

      // Animated sweeping cyan scan-wave across the hex floor
      const scanPhase = (t * 0.22) % 1;
      const scanY = p.drawTop - 40 + scanPhase * (h + 80);
      const scanGrad = ctx.createLinearGradient(0, scanY - 36, 0, scanY + 36);
      scanGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      scanGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
      scanGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(p.drawLeft, scanY - 36, w, 72);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const leg = 68;
      const inset = 22;
      ctx.moveTo(p.drawLeft + inset, p.drawTop + inset + leg);
      ctx.lineTo(p.drawLeft + inset, p.drawTop + inset);
      ctx.lineTo(p.drawLeft + inset + leg, p.drawTop + inset);
      ctx.moveTo(p.drawRight - inset - leg, p.drawTop + inset);
      ctx.lineTo(p.drawRight - inset, p.drawTop + inset);
      ctx.lineTo(p.drawRight - inset, p.drawTop + inset + leg);
      ctx.moveTo(p.drawLeft + inset, p.drawBottom - inset - leg);
      ctx.lineTo(p.drawLeft + inset, p.drawBottom - inset);
      ctx.lineTo(p.drawLeft + inset + leg, p.drawBottom - inset);
      ctx.moveTo(p.drawRight - inset - leg, p.drawBottom - inset);
      ctx.lineTo(p.drawRight - inset, p.drawBottom - inset);
      ctx.lineTo(p.drawRight - inset, p.drawBottom - inset - leg);
      ctx.stroke();
      break;
    }

    case 'volcanic_core': {
      // Magma edge perimeter heat glow + corner fissures + rising embers (open center)
      const edgeW = 54;
      const topMagma = ctx.createLinearGradient(0, p.drawTop, 0, p.drawTop + edgeW);
      topMagma.addColorStop(0, 'rgba(244, 63, 94, 0.24)');
      topMagma.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = topMagma;
      ctx.fillRect(p.drawLeft, p.drawTop, w, edgeW);

      const botMagma = ctx.createLinearGradient(0, p.drawBottom, 0, p.drawBottom - edgeW);
      botMagma.addColorStop(0, 'rgba(249, 115, 22, 0.24)');
      botMagma.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = botMagma;
      ctx.fillRect(p.drawLeft, p.drawBottom - edgeW, w, edgeW);

      ctx.strokeStyle = `rgba(249, 115, 22, ${(0.24 + Math.sin(t * 1.8) * 0.07).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.drawLeft + 26, p.drawTop + 135);
      ctx.lineTo(p.drawLeft + 92, p.drawTop + 76);
      ctx.lineTo(p.drawLeft + 162, p.drawTop + 34);
      ctx.moveTo(p.drawRight - 26, p.drawBottom - 135);
      ctx.lineTo(p.drawRight - 92, p.drawBottom - 76);
      ctx.lineTo(p.drawRight - 162, p.drawBottom - 34);
      ctx.moveTo(p.drawLeft + 42, p.drawBottom - 108);
      ctx.lineTo(p.drawLeft + 124, p.drawBottom - 38);
      ctx.moveTo(p.drawRight - 42, p.drawTop + 108);
      ctx.lineTo(p.drawRight - 124, p.drawTop + 38);
      ctx.stroke();

      for (let i = 0; i < 28; i++) {
        moteY[i] -= moteVy[i] * dtSec * 1.65;
        moteX[i] += Math.sin(t * 1.5 + motePhase[i]) * 0.008 * dtSec;
        if (moteY[i] < -0.05) {
          moteY[i] = 1.04;
          moteX[i] = (i * 0.37) % 1;
        }
        const px = p.drawLeft + moteX[i] * w;
        const py = p.drawTop + moteY[i] * h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 186, 116, 0.50)' : 'rgba(244, 63, 94, 0.42)';
        ctx.beginPath();
        ctx.arc(px, py, moteSize[i], 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'cryo_vault': {
      // Open Snow Arena (#0E1A2B): soft icy perimeter sheen, subtle pale crystalline corner cracks, gently drifting snow motes
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
      ctx.lineWidth = 3;
      ctx.strokeRect(p.drawLeft + 5, p.drawTop + 5, w - 10, h - 10);

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      // NW crystalline branch
      ctx.moveTo(p.drawLeft + 24, p.drawTop + 82);
      ctx.lineTo(p.drawLeft + 94, p.drawTop + 26);
      ctx.moveTo(p.drawLeft + 58, p.drawTop + 54);
      ctx.lineTo(p.drawLeft + 74, p.drawTop + 82);
      // NE crystalline branch
      ctx.moveTo(p.drawRight - 24, p.drawTop + 82);
      ctx.lineTo(p.drawRight - 94, p.drawTop + 26);
      ctx.moveTo(p.drawRight - 58, p.drawTop + 54);
      ctx.lineTo(p.drawRight - 74, p.drawTop + 82);
      // SW crystalline branch
      ctx.moveTo(p.drawLeft + 24, p.drawBottom - 82);
      ctx.lineTo(p.drawLeft + 94, p.drawBottom - 26);
      ctx.moveTo(p.drawLeft + 58, p.drawBottom - 54);
      ctx.lineTo(p.drawLeft + 74, p.drawBottom - 82);
      // SE crystalline branch
      ctx.moveTo(p.drawRight - 24, p.drawBottom - 82);
      ctx.lineTo(p.drawRight - 94, p.drawBottom - 26);
      ctx.moveTo(p.drawRight - 58, p.drawBottom - 54);
      ctx.lineTo(p.drawRight - 74, p.drawBottom - 82);
      ctx.stroke();

      for (let i = 0; i < 36; i++) {
        moteX[i] += (0.01 + Math.sin(t * 0.9 + motePhase[i]) * 0.008) * dtSec;
        moteY[i] += moteVy[i] * 0.65 * dtSec;
        if (moteX[i] > 1.03) moteX[i] = -0.03;
        if (moteX[i] < -0.03) moteX[i] = 1.03;
        if (moteY[i] > 1.03) moteY[i] = -0.03;
        ctx.fillStyle = `rgba(240, 249, 255, ${(moteAlpha[i] * 0.62).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.drawLeft + moteX[i] * w, p.drawTop + moteY[i] * h, moteSize[i] * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'abyssal_tide': {
      // Smooth Water Arena (#071A24): deep slate-teal caustic light waves + expanding bounce/clash water ripples (open center)
      ctx.lineWidth = 1.7;
      for (let waveIdx = 0; waveIdx < 3; waveIdx++) {
        const baseY = p.drawTop + h * (0.24 + waveIdx * 0.26);
        const phase = t * (0.85 + waveIdx * 0.22) + waveIdx * 2.1;
        ctx.strokeStyle =
          waveIdx % 2 === 0 ? 'rgba(34, 211, 238, 0.095)' : 'rgba(45, 212, 191, 0.08)';
        ctx.beginPath();
        const segs = 18;
        for (let s = 0; s <= segs; s++) {
          const sx = p.drawLeft + (w * s) / segs;
          const sy = baseY + Math.sin((s / segs) * Math.PI * 3 + phase) * 14;
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }

      // Soft expanding water ripple rings triggered by bounces & clashes (zero-GC fixed pool)
      ctx.lineWidth = 1.9;
      for (let i = 0; i < WATER_RING_COUNT; i++) {
        if (!waterRingActive[i]) continue;
        waterRingRadius[i] += 135 * dtSec;
        const progress = waterRingRadius[i] / Math.max(1, waterRingMaxRadius[i]);
        if (progress >= 1) {
          waterRingActive[i] = 0;
          continue;
        }
        const fade = waterRingAlpha[i] * (1 - progress) * (1 - progress);
        if (fade <= 0.012) {
          waterRingActive[i] = 0;
          continue;
        }
        ctx.strokeStyle = `rgba(103, 232, 249, ${fade.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(waterRingX[i], waterRingY[i], waterRingRadius[i], 0, Math.PI * 2);
        ctx.stroke();

        if (waterRingRadius[i] > 18) {
          ctx.strokeStyle = `rgba(45, 212, 191, ${(fade * 0.55).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(waterRingX[i], waterRingY[i], waterRingRadius[i] * 0.62, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
    }

    case 'neon_pinball': {
      // Arcade diamond lane arcs framing the 4 bumpers (center remains clear)
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'gravity_well': {
      // Rotating orbital rings + subtle core glow + zero-GC inward-drifting orbital dust particles
      const coreGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 108);
      coreGlow.addColorStop(0, 'rgba(250, 204, 21, 0.19)');
      coreGlow.addColorStop(0.5, 'rgba(129, 140, 248, 0.10)');
      coreGlow.addColorStop(1, 'rgba(129, 140, 248, 0)');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(cx - 112, cy - 112, 224, 224);

      for (let r = 0; r < GRAVITY_RING_RADII.length; r++) {
        const rad = GRAVITY_RING_RADII[r];
        const rot = t * (r % 2 === 0 ? 0.55 : -0.42) + r;
        ctx.strokeStyle = r === 0 ? 'rgba(250, 204, 21, 0.26)' : 'rgba(129, 140, 248, 0.22)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, rot, rot + Math.PI * 1.45);
        ctx.stroke();
      }

      const maxOrbitR = Math.min(w, h) * 0.44;
      for (let i = 0; i < GRAVITY_DUST_COUNT; i++) {
        gravDustRadiusNorm[i] -= gravDustSpeed[i] * dtSec * 0.55;
        gravDustAngle[i] += (0.45 + (1 - gravDustRadiusNorm[i]) * 1.25) * dtSec;
        if (gravDustRadiusNorm[i] <= 0.08) {
          gravDustRadiusNorm[i] = 0.85 + ((i * 0.13) % 0.14);
        }
        const dr = gravDustRadiusNorm[i] * maxOrbitR;
        const dx = cx + Math.cos(gravDustAngle[i]) * dr;
        const dy = cy + Math.sin(gravDustAngle[i]) * dr;
        const fade = Math.min(0.65, gravDustRadiusNorm[i] * 0.85);
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(250, 204, 21, ${fade.toFixed(2)})`
            : `rgba(165, 180, 252, ${fade.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(dx, dy, gravDustSize[i], 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'solar_foundry': {
      // Corner amber spotlights & heated hazard stripes on ALL 4 inner walls + reactive wall-burn glow
      SOLAR_CORNER_X[0] = p.drawLeft;
      SOLAR_CORNER_Y[0] = p.drawTop;
      SOLAR_CORNER_X[1] = p.drawRight;
      SOLAR_CORNER_Y[1] = p.drawTop;
      SOLAR_CORNER_X[2] = p.drawLeft;
      SOLAR_CORNER_Y[2] = p.drawBottom;
      SOLAR_CORNER_X[3] = p.drawRight;
      SOLAR_CORNER_Y[3] = p.drawBottom;
      for (let c = 0; c < 4; c++) {
        const gx = SOLAR_CORNER_X[c];
        const gy = SOLAR_CORNER_Y[c];
        const spot = ctx.createRadialGradient(gx, gy, 10, gx, gy, 190);
        spot.addColorStop(0, 'rgba(245, 158, 11, 0.16)');
        spot.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(p.drawLeft, p.drawTop, w, h);
      }

      // Heated hazard stripes on top, bottom, left & right inner rails
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let k = -6; k <= 6; k++) {
        const offset = k * 38;
        ctx.moveTo(cx + offset - 11, p.drawTop + 12);
        ctx.lineTo(cx + offset + 11, p.drawTop + 12);
        ctx.moveTo(cx + offset - 11, p.drawBottom - 12);
        ctx.lineTo(cx + offset + 11, p.drawBottom - 12);
        ctx.moveTo(p.drawLeft + 12, cy + offset - 11);
        ctx.lineTo(p.drawLeft + 12, cy + offset + 11);
        ctx.moveTo(p.drawRight - 12, cy + offset - 11);
        ctx.lineTo(p.drawRight - 12, cy + offset + 11);
      }
      ctx.stroke();

      // Reactive molten orange wall-burn glow on recently struck wall segments (decays smoothly)
      for (let i = 0; i < SOLAR_WALL_COUNT; i++) {
        if (solarWallGlowAlpha[i] <= 0.01) continue;
        solarWallGlowAlpha[i] = Math.max(0, solarWallGlowAlpha[i] - dtSec * 2.2);
        const a = solarWallGlowAlpha[i];
        const coord = solarWallGlowCoord[i];
        if (i === 0 || i === 1) {
          const xPos = i === 0 ? p.drawLeft : p.drawRight;
          const dir = i === 0 ? 1 : -1;
          const grad = ctx.createLinearGradient(xPos, coord, xPos + dir * 42, coord);
          grad.addColorStop(0, `rgba(251, 146, 60, ${(a * 0.55).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(i === 0 ? p.drawLeft : p.drawRight - 42, coord - 90, 42, 180);
        } else {
          const yPos = i === 2 ? p.drawTop : p.drawBottom;
          const dir = i === 2 ? 1 : -1;
          const grad = ctx.createLinearGradient(coord, yPos, coord, yPos + dir * 42);
          grad.addColorStop(0, `rgba(251, 146, 60, ${(a * 0.55).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(coord - 90, i === 2 ? p.drawTop : p.drawBottom - 42, 180, 42);
        }
      }
      break;
    }

    case 'toxic_reactor': {
      // Pulsing emerald outer rim vents + rising edge bubbles (open center)
      const ventPulse = 0.08 + Math.sin(t * 2.8) * 0.04;
      ctx.strokeStyle = `rgba(16, 185, 129, ${ventPulse.toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(p.drawLeft + 6, p.drawTop + 6, w - 12, h - 12);

      for (let i = 0; i < 24; i++) {
        motePhase[i] += dtSec * (0.9 + (i % 4) * 0.25);
        const edge = i % 4;
        const posFrac = ((i * 0.173) % 0.86) + 0.07;
        const drift = (motePhase[i] % 1) * 26;
        let bx = cx;
        let by = cy;
        if (edge === 0) {
          bx = p.drawLeft + posFrac * w;
          by = p.drawTop + 8 + drift;
        } else if (edge === 1) {
          bx = p.drawLeft + posFrac * w;
          by = p.drawBottom - 8 - drift;
        } else if (edge === 2) {
          bx = p.drawLeft + 8 + drift;
          by = p.drawTop + posFrac * h;
        } else {
          bx = p.drawRight - 8 - drift;
          by = p.drawTop + posFrac * h;
        }
        const fade = Math.sin((motePhase[i] % 1) * Math.PI);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(fade * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, 2.5 + (motePhase[i] % 1) * 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'zero_g_void': {
      // Multi-depth slowly drifting starfield + crisp vector border frame (open center)
      for (let i = 0; i < MOTE_COUNT; i++) {
        const depth = (i % 3) + 1;
        moteX[i] += (0.008 * depth + moteVx[i] * 0.35) * dtSec;
        if (moteX[i] > 1.02) moteX[i] = -0.02;
        if (moteX[i] < -0.02) moteX[i] = 1.02;
        const twinkle = 0.24 + 0.42 * (0.5 + 0.5 * Math.sin(t * 2.1 + motePhase[i]));
        ctx.fillStyle = `rgba(241, 245, 249, ${twinkle.toFixed(3)})`;
        const starSz = moteSize[i] * (0.65 + depth * 0.25);
        ctx.fillRect(p.drawLeft + moteX[i] * w, p.drawTop + moteY[i] * h, starSz, starSz);
      }
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(p.drawLeft + 28, p.drawTop + 28, w - 56, h - 56);
      break;
    }

    case 'hyper_arena': {
      // Breathing cyan/crimson stadium lighting + flat non-blocking center stadium clash ring emblem
      const breath = 0.14 + Math.sin(t * 1.9) * 0.035;
      const leftGlow = ctx.createRadialGradient(p.drawLeft, cy, 10, p.drawLeft, cy, w * 0.54);
      leftGlow.addColorStop(0, `rgba(0, 229, 255, ${breath.toFixed(3)})`);
      leftGlow.addColorStop(1, 'rgba(0, 229, 255, 0)');
      ctx.fillStyle = leftGlow;
      ctx.fillRect(p.drawLeft, p.drawTop, w, h);

      const rightGlow = ctx.createRadialGradient(p.drawRight, cy, 10, p.drawRight, cy, w * 0.54);
      rightGlow.addColorStop(0, `rgba(255, 61, 90, ${breath.toFixed(3)})`);
      rightGlow.addColorStop(1, 'rgba(255, 61, 90, 0)');
      ctx.fillStyle = rightGlow;
      ctx.fillRect(p.drawLeft, p.drawTop, w, h);

      // Flat non-blocking center stadium clash ring emblem
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 88, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(244, 63, 94, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, 88, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.moveTo(cx, p.drawTop + 8);
      ctx.lineTo(cx, p.drawTop + 42);
      ctx.moveTo(cx, p.drawBottom - 8);
      ctx.lineTo(cx, p.drawBottom - 42);
      ctx.stroke();

      const overdriveOn = (arena.overdriveDelaySec ?? 15) <= p.roundTimerSec;
      if (overdriveOn) {
        const rimPulse = 0.22 + Math.sin(t * 5.6) * 0.12;
        ctx.strokeStyle = `rgba(255, 185, 56, ${rimPulse.toFixed(3)})`;
        ctx.lineWidth = 5;
        ctx.strokeRect(p.drawLeft + 3, p.drawTop + 3, w - 6, h - 6);
      }
      break;
    }
  }

  // Contracted Sudden Death Danger Zone tint
  if (p.contractedInsetPx > 1) {
    const pulse = 0.24 + Math.sin(p.nowMs * 0.009) * 0.09;
    ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(3)})`;
    ctx.fillRect(p.innerLeft, p.innerTop, p.innerRight - p.innerLeft, p.drawTop - p.innerTop);
    ctx.fillRect(p.innerLeft, p.drawBottom, p.innerRight - p.innerLeft, p.innerBottom - p.drawBottom);
    ctx.fillRect(p.innerLeft, p.drawTop, p.drawLeft - p.innerLeft, p.drawBottom - p.drawTop);
    ctx.fillRect(p.drawRight, p.drawTop, p.innerRight - p.drawRight, p.drawBottom - p.drawTop);
  }

  ctx.restore();
}

// =============================================================================
// Universal Zero-GC Reactive Perimeter Wall Lighting Pool (180ms localized ripple)
// =============================================================================
const MAX_WALL_LIGHT_PULSES = 12;
const WALL_LIGHT_DURATION_SEC = 0.18;
// 0 = left, 1 = right, 2 = top, 3 = bottom
const _wallLightSide = new Uint8Array(MAX_WALL_LIGHT_PULSES);
const _wallLightCoord = new Float32Array(MAX_WALL_LIGHT_PULSES);
const _wallLightAge = new Float32Array(MAX_WALL_LIGHT_PULSES);
const _wallLightIntensity = new Float32Array(MAX_WALL_LIGHT_PULSES);
const _wallLightColor: string[] = new Array<string>(MAX_WALL_LIGHT_PULSES).fill('#38bdf8');
let _wallLightCount = 0;

export function clearArenaWallGlows(): void {
  _wallLightCount = 0;
}

export function triggerArenaWallGlow(
  side: 'left' | 'right' | 'top' | 'bottom',
  coordPx: number,
  colorHex: string = '#38bdf8',
  intensity: number = 1.0
): void {
  let slot = _wallLightCount;
  if (slot >= MAX_WALL_LIGHT_PULSES) {
    let oldest = 0;
    let maxAge = -1;
    for (let i = 0; i < MAX_WALL_LIGHT_PULSES; i++) {
      if (_wallLightAge[i] > maxAge) {
        maxAge = _wallLightAge[i];
        oldest = i;
      }
    }
    slot = oldest;
  } else {
    _wallLightCount++;
  }
  _wallLightSide[slot] = side === 'left' ? 0 : side === 'right' ? 1 : side === 'top' ? 2 : 3;
  _wallLightCoord[slot] = Number.isFinite(coordPx) ? coordPx : 432;
  _wallLightAge[slot] = 0;
  _wallLightIntensity[slot] = Math.max(0.35, Math.min(1.4, intensity));
  _wallLightColor[slot] = colorHex || '#38bdf8';
}

export function drawReactiveWallLights(
  ctx: CanvasRenderingContext2D,
  bounds: { innerLeft: number; innerRight: number; innerTop: number; innerBottom: number },
  dtSec: number
): void {
  if (_wallLightCount <= 0) return;
  const dt = Math.max(0, Math.min(0.05, dtSec));
  const { innerLeft, innerRight, innerTop, innerBottom } = bounds;
  const w = Math.max(60, innerRight - innerLeft);
  const h = Math.max(60, innerBottom - innerTop);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (let i = _wallLightCount - 1; i >= 0; i--) {
    _wallLightAge[i] += dt;
    const age = _wallLightAge[i];
    if (age >= WALL_LIGHT_DURATION_SEC) {
      const last = _wallLightCount - 1;
      if (i !== last) {
        _wallLightSide[i] = _wallLightSide[last];
        _wallLightCoord[i] = _wallLightCoord[last];
        _wallLightAge[i] = _wallLightAge[last];
        _wallLightIntensity[i] = _wallLightIntensity[last];
        _wallLightColor[i] = _wallLightColor[last];
      }
      _wallLightCount--;
      continue;
    }

    const t = age / WALL_LIGHT_DURATION_SEC;
    const decay = (1 - t) * (1 - t);
    const side = _wallLightSide[i];
    const coord = _wallLightCoord[i];
    const intensity = _wallLightIntensity[i];
    const color = _wallLightColor[i];
    const isVert = side === 0 || side === 1;
    const segMin = isVert ? innerTop : innerLeft;
    const segMax = isVert ? innerBottom : innerRight;
    const segSpan = isVert ? h : w;
    const clampedCoord = Math.max(segMin, Math.min(segMax, coord));
    const halfSpread = Math.min(segSpan * 0.72, 68 + t * (segSpan * 0.56));
    const startC = Math.max(segMin, clampedCoord - halfSpread);
    const endC = Math.min(segMax, clampedCoord + halfSpread);
    const spanLen = Math.max(1, endC - startC);
    const centerStop = Math.max(0.08, Math.min(0.92, (clampedCoord - startC) / spanLen));

    let x0: number, y0: number, x1: number, y1: number;
    if (side === 0) {
      x0 = innerLeft + 1; x1 = innerLeft + 1;
      y0 = startC; y1 = endC;
    } else if (side === 1) {
      x0 = innerRight - 1; x1 = innerRight - 1;
      y0 = startC; y1 = endC;
    } else if (side === 2) {
      x0 = startC; x1 = endC;
      y0 = innerTop + 1; y1 = innerTop + 1;
    } else {
      x0 = startC; x1 = endC;
      y0 = innerBottom - 1; y1 = innerBottom - 1;
    }

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(Math.max(0.02, centerStop - 0.22), color);
    grad.addColorStop(centerStop, '#ffffff');
    grad.addColorStop(Math.min(0.98, centerStop + 0.22), color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');

    // Wide neon bloom pass
    ctx.strokeStyle = grad;
    ctx.globalAlpha = Math.min(0.85, decay * 0.52 * intensity);
    ctx.lineWidth = 10 * (1 - t * 0.35);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Crisp hot-core perimeter stroke
    ctx.globalAlpha = Math.min(0.98, decay * 0.92 * intensity);
    ctx.lineWidth = 3.2 * (1 - t * 0.4);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  ctx.restore();
}
