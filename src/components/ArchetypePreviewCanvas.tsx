import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getLegacyBallSpec,
  drawLegacyBallSurfaceMotif,
  drawLegacyBallOrbitMotif,
  getBallMaterialAudioMeta,
} from '../physics/legacyBallSpecs';

export interface ArchetypePreviewCanvasProps {
  archetypeId: string;
  primaryColor?: string;
  glowColor?: string;
  emoji?: string;
  size?: number;
  isSelected?: boolean;
  isHovered?: boolean;
  /** When false, renders a crisp 2.5D frame while idle and animates on hover/selection */
  animate?: boolean;
  /** Enables tap/click 1-second local Launch Burst + onBallImpact Power demonstration */
  interactivePreview?: boolean;
  /** Respects global mute state for subtle SFX preview */
  isMuted?: boolean;
}

// Module-level singleton preview coordinator so clicking another ball or starting a match
// immediately cancels and resets any running mini-canvas demo with zero leaked timers/audio.
type PreviewCancelListener = (activeInstanceId: number | null) => void;
const previewCancelListeners = new Set<PreviewCancelListener>();
let nextPreviewInstanceId = 1;
let previewAudioCtx: AudioContext | null = null;
let activePreviewNodes: Array<{ stop?: (when?: number) => void; gain?: GainNode }> = [];

function stopPreviewAudioImmediate(): void {
  const ctx = previewAudioCtx;
  const now = ctx ? ctx.currentTime : 0;
  for (let i = 0; i < activePreviewNodes.length; i++) {
    const item = activePreviewNodes[i];
    try {
      if (item.gain && ctx) {
        item.gain.gain.cancelScheduledValues(now);
        item.gain.gain.setTargetAtTime(0.0001, now, 0.012);
      }
      if (item.stop) {
        item.stop(now + 0.045);
      }
    } catch {
      // already stopped
    }
  }
  activePreviewNodes = [];
}

/**
 * Cancels any running interactive select-screen power preview and silences preview SFX cleanly.
 * Call when transitioning into a match or closing selection screens.
 */
export function cancelAllArchetypePreviews(): void {
  stopPreviewAudioImmediate();
  previewCancelListeners.forEach((fn) => fn(null));
}

function playSubtlePreviewSfx(archetypeId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtxCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;
    if (!previewAudioCtx) {
      previewAudioCtx = new AudioCtxCtor();
    }
    if (previewAudioCtx.state === 'suspended') {
      try {
        void previewAudioCtx.resume().catch(() => {});
      } catch {
        // Ignore browser autoplay policy rejection
      }
    }
    stopPreviewAudioImmediate();

    const ctx = previewAudioCtx;
    const now = ctx.currentTime;
    const meta = getBallMaterialAudioMeta(archetypeId);
    const legacy = getLegacyBallSpec(archetypeId);
    const baseFreq = Math.max(110, Math.min(920, meta.grindFreqHz));

    // 1. Subtle launch burst cue (t = 0.0s -> 0.24s)
    const launchOsc = ctx.createOscillator();
    const launchGain = ctx.createGain();
    launchOsc.type = legacy?.signature.launchSynth.waveform ?? (archetypeId === 'teslaspark' ? 'sawtooth' : 'triangle');
    launchOsc.frequency.setValueAtTime(baseFreq * 0.85, now);
    launchOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.16);
    launchGain.gain.setValueAtTime(0.0001, now);
    launchGain.gain.setTargetAtTime(0.045, now, 0.012);
    launchGain.gain.setTargetAtTime(0.0001, now + 0.14, 0.025);
    launchOsc.connect(launchGain);
    launchGain.connect(ctx.destination);
    launchOsc.start(now);
    launchOsc.stop(now + 0.26);

    // 2. Subtle autonomous onBallImpact power cue (t = 0.36s -> 0.72s)
    const hitTime = now + 0.36;
    const hitOsc = ctx.createOscillator();
    const hitGain = ctx.createGain();
    hitOsc.type = archetypeId === 'moltenbrawler' ? 'sawtooth' : archetypeId === 'voidphantom' ? 'sine' : 'triangle';
    hitOsc.frequency.setValueAtTime(baseFreq * 1.32, hitTime);
    hitOsc.frequency.exponentialRampToValueAtTime(Math.max(80, baseFreq * 0.62), hitTime + 0.26);
    hitGain.gain.setValueAtTime(0.0001, hitTime);
    hitGain.gain.setTargetAtTime(0.055, hitTime, 0.01);
    hitGain.gain.setTargetAtTime(0.0001, hitTime + 0.18, 0.04);
    hitOsc.connect(hitGain);
    hitGain.connect(ctx.destination);
    hitOsc.start(hitTime);
    hitOsc.stop(hitTime + 0.38);

    activePreviewNodes = [
      { stop: (w) => launchOsc.stop(w), gain: launchGain },
      { stop: (w) => hitOsc.stop(w), gain: hitGain },
    ];
  } catch {
    // Ignore autoplay/device restrictions
  }
}

/**
 * Lightweight, zero-leak mini-canvas live preview for Character Select cards.
 * Renders a spinning 2.5D orb with stationary overhead specular sheen, archetype-specific
 * energy motifs, and an interactive 1-second Launch Burst + Autonomous Power demonstration.
 */
export const ArchetypePreviewCanvas: React.FC<ArchetypePreviewCanvasProps> = ({
  archetypeId,
  primaryColor = '#38bdf8',
  glowColor = '#22d3ee',
  emoji = '⚡',
  size = 96,
  isSelected = false,
  isHovered = false,
  animate = true,
  interactivePreview = true,
  isMuted = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const instanceIdRef = useRef<number>(nextPreviewInstanceId++);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);
  const demoProgressRef = useRef<number>(-1); // -1 = idle, 0..1 = active 1-second demo

  const stateRef = useRef({ isSelected, isHovered, animate, isMuted });
  stateRef.current.isSelected = isSelected;
  stateRef.current.isHovered = isHovered;
  stateRef.current.animate = animate;
  stateRef.current.isMuted = isMuted;

  useEffect(() => {
    const myId = instanceIdRef.current;
    const listener: PreviewCancelListener = (activeId) => {
      if (activeId !== myId && demoProgressRef.current >= 0) {
        demoProgressRef.current = -1;
        setIsDemoPlaying(false);
      }
    };
    previewCancelListeners.add(listener);
    return () => {
      previewCancelListeners.delete(listener);
      if (demoProgressRef.current >= 0) {
        demoProgressRef.current = -1;
        stopPreviewAudioImmediate();
      }
    };
  }, []);

  const triggerPowerDemo = useCallback(
    (e?: React.MouseEvent | React.KeyboardEvent) => {
      if (!interactivePreview) return;
      e?.stopPropagation();
      const myId = instanceIdRef.current;
      previewCancelListeners.forEach((fn) => fn(myId));
      demoProgressRef.current = 0;
      setIsDemoPlaying(true);
      if (!stateRef.current.isMuted) {
        playSubtlePreviewSfx(archetypeId);
      }
    },
    [archetypeId, interactivePreview]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const legacySpec = getLegacyBallSpec(archetypeId);
    const matMeta = getBallMaterialAudioMeta(archetypeId);
    const shouldSpin = (!reducedMotion && (animate || isSelected || isHovered)) || isDemoPlaying;

    let rafId = 0;
    let disposed = false;
    let phase = legacySpec ? 0.55 : 0;
    let lastTs = performance.now();

    const drawFrame = (nowTs: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;

      const activeBoost = stateRef.current.isSelected ? 1.55 : stateRef.current.isHovered ? 1.25 : 1.0;
      if (shouldSpin) {
        phase += dt * 1.45 * activeBoost;
      }

      // Advance 1.0s local Launch Burst + Autonomous Impact Power demo
      let demoT = demoProgressRef.current;
      if (demoT >= 0) {
        demoT += dt;
        if (demoT >= 1.0) {
          demoProgressRef.current = -1;
          demoT = -1;
          setIsDemoPlaying(false);
        } else {
          demoProgressRef.current = demoT;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const baseCx = size * 0.5;
      const baseCy = size * 0.5;
      const r = size * 0.265;
      const pulse = 0.5 + 0.5 * Math.sin(phase * 2.1);

      // Compute slight ballistic dash offset during demo (pullback -> launch surge -> impact recoil -> recenter)
      let dx = 0;
      let dy = 0;
      if (demoT >= 0) {
        if (demoT < 0.16) {
          const p = demoT / 0.16;
          dx = -r * 0.42 * p;
          dy = r * 0.12 * p;
        } else if (demoT < 0.36) {
          const p = (demoT - 0.16) / 0.2;
          dx = -r * 0.42 + r * 0.88 * p;
          dy = r * 0.12 - r * 0.22 * p;
        } else if (demoT < 0.54) {
          const p = (demoT - 0.36) / 0.18;
          dx = r * 0.46 * (1 - p);
          dy = -r * 0.1 * (1 - p);
        }
      }
      const cx = baseCx + dx;
      const cy = baseCy + dy;

      // Soft ambient backdrop aura
      const auraR = r * (1.68 + pulse * 0.14 * activeBoost + (demoT >= 0 ? 0.22 : 0));
      const auraGrad = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, auraR);
      auraGrad.addColorStop(0, `${glowColor}66`);
      auraGrad.addColorStop(0.55, `${primaryColor}26`);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Demo Stage 1 (0.14s - 0.48s): Launch Burst cone & expanding ring behind launch vector
      if (demoT >= 0.14 && demoT <= 0.52) {
        const lt = (demoT - 0.14) / 0.38;
        const alpha = Math.max(0, 1 - lt);
        const burstX = baseCx - r * 0.38;
        const burstY = baseCy + r * 0.1;
        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = matMeta.accentColor;
        ctx.lineWidth = Math.max(1.4, 2.4 * (1 - lt));
        ctx.beginPath();
        ctx.arc(burstX, burstY, r * (0.45 + lt * 1.45), 0, Math.PI * 2);
        ctx.stroke();

        // Directional chevron / spark jet
        ctx.strokeStyle = matMeta.secondaryColor;
        ctx.lineWidth = 2;
        for (let k = -1; k <= 1; k++) {
          const ang = -0.18 + k * 0.34;
          const d0 = r * (0.2 + lt * 0.4);
          const d1 = r * (0.65 + lt * 1.25);
          ctx.beginPath();
          ctx.moveTo(burstX - Math.cos(ang) * d0, burstY - Math.sin(ang) * d0);
          ctx.lineTo(burstX - Math.cos(ang) * d1, burstY - Math.sin(ang) * d1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Demo Stage 2 (0.34s - 0.96s): Autonomous onBallImpact Power demonstration
      if (demoT >= 0.34) {
        const it = Math.min(1, (demoT - 0.34) / 0.62);
        const impactAlpha = Math.max(0, 1 - it);
        const targetX = baseCx + r * 0.82;
        const targetY = baseCy - r * 0.18;

        ctx.save();
        if (archetypeId === 'moltenbrawler' || legacySpec?.impactAbility.effectKind === 'ember_burn') {
          // Expanding molten / ember floor pool
          const poolR = r * (0.55 + it * 1.15);
          ctx.globalAlpha = impactAlpha * 0.72;
          const pg = ctx.createRadialGradient(targetX, targetY, 1, targetX, targetY, poolR);
          pg.addColorStop(0, '#fde047');
          pg.addColorStop(0.55, matMeta.accentColor);
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(targetX, targetY, poolR, 0, Math.PI * 2);
          ctx.fill();
        } else if (
          archetypeId === 'teslaspark' ||
          legacySpec?.impactAbility.effectKind === 'shock_stun'
        ) {
          // Jagged chain-lightning bolt from ball to impact point
          ctx.globalAlpha = Math.min(1, impactAlpha * 1.35);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let s = 1; s <= 4; s++) {
            const f = s / 5;
            const jx = (s % 2 === 0 ? 1 : -1) * r * 0.24 * (1 - it * 0.5);
            const jy = (s % 2 === 0 ? -1 : 1) * r * 0.24;
            ctx.lineTo(cx + (targetX - cx) * f + jx, cy + (targetY - cy) * f + jy);
          }
          ctx.lineTo(targetX, targetY);
          ctx.stroke();
        } else if (
          archetypeId === 'voidphantom' ||
          legacySpec?.impactAbility.effectKind === 'phase_slip'
        ) {
          // Ghost phase afterimage rings
          for (let g = 1; g <= 2; g++) {
            ctx.globalAlpha = impactAlpha * (0.55 / g);
            ctx.strokeStyle = matMeta.accentColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx - g * r * 0.35 * it, cy + g * r * 0.1 * it, r * (0.95 + it * 0.25), 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          // Cyber crescent slice / Legacy kinetic power wave + burst rays
          ctx.globalAlpha = impactAlpha * 0.92;
          ctx.strokeStyle = matMeta.accentColor;
          ctx.lineWidth = 2.6 * (1 - it * 0.5);
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1.05 + it * 0.95), -0.85, 0.85);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1.1 + it * 0.85), -0.55, 0.55);
          ctx.stroke();
        }

        // Crisp impact star flash right on contact
        if (it < 0.35) {
          const starA = 1 - it / 0.35;
          ctx.globalAlpha = starA;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(targetX, targetY, r * (0.28 + it * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Subtle grounded drop shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + r * 0.98, r * 0.88, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer orbiting energy ring (archetype-flavored)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.72);
      if (archetypeId === 'cyberstriker') {
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([9, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.42, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(-phase * 1.65);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.1;
        ctx.setLineDash([14, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#cffafe';
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(r * 1.25, -4);
        ctx.lineTo(r * 1.56, 0);
        ctx.lineTo(r * 1.25, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (archetypeId === 'moltenbrawler') {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        for (let i = 0; i < 4; i++) {
          const a = phase * 0.65 + (i * Math.PI) / 2;
          const dist = r * (1.26 + 0.14 * Math.sin(phase * 2.4 + i));
          ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#f97316';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (archetypeId === 'voidphantom') {
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.65)';
        ctx.lineWidth = 1.7;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        for (let i = 0; i < 3; i++) {
          const a = -phase * 1.1 + (i * Math.PI * 2) / 3;
          const sx = Math.cos(a) * r * 1.32;
          const sy = Math.sin(a) * r * 1.32;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(a + Math.PI * 0.25);
          ctx.fillStyle = '#f5d0fe';
          ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
          ctx.restore();
        }
      } else if (archetypeId === 'teslaspark') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 2; k++) {
          const baseA = phase * 1.4 + k * Math.PI;
          ctx.beginPath();
          for (let s = 0; s <= 5; s++) {
            const frac = s / 5;
            const a = baseA + (frac - 0.5) * 1.05;
            const jitter = s === 0 || s === 5 ? 0 : Math.sin(phase * 18 + s * 5.2 + k * 3) * 3.4;
            const rr = r * 1.24 + jitter;
            const px = Math.cos(a) * rr;
            const py = Math.sin(a) * rr;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(Math.cos(phase * 2.2) * r * 1.3, Math.sin(phase * 2.2) * r * 1.3, 2.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (legacySpec) {
        ctx.restore();
        ctx.save();
        drawLegacyBallOrbitMotif(
          ctx,
          cx,
          cy,
          r,
          phase * 1.08,
          phase,
          legacySpec,
          reducedMotion,
          size <= 64,
          false
        );
      } else {
        ctx.strokeStyle = `${glowColor}88`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Core 3D Sphere Body
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(
        cx - r * 0.34,
        cy - r * 0.36,
        r * 0.1,
        cx,
        cy,
        r * 1.1
      );
      if (archetypeId === 'cyberstriker') {
        bodyGrad.addColorStop(0, '#cffafe');
        bodyGrad.addColorStop(0.42, '#06b6d4');
        bodyGrad.addColorStop(1, '#082f49');
      } else if (archetypeId === 'moltenbrawler') {
        bodyGrad.addColorStop(0, '#57534e');
        bodyGrad.addColorStop(0.58, '#1c1917');
        bodyGrad.addColorStop(1, '#09090b');
      } else if (archetypeId === 'voidphantom') {
        bodyGrad.addColorStop(0, '#3b0764');
        bodyGrad.addColorStop(0.55, '#1e1b4b');
        bodyGrad.addColorStop(1, '#020108');
      } else if (archetypeId === 'teslaspark') {
        bodyGrad.addColorStop(0, '#ffffff');
        bodyGrad.addColorStop(0.35, '#cbd5e1');
        bodyGrad.addColorStop(0.75, '#475569');
        bodyGrad.addColorStop(1, '#0f172a');
      } else {
        bodyGrad.addColorStop(0, '#ffffff');
        bodyGrad.addColorStop(0.28, primaryColor);
        bodyGrad.addColorStop(1, '#0f172a');
      }
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      // Rotating surface detail beneath stationary overhead specular sheen
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 1.15);
      if (archetypeId === 'cyberstriker') {
        ctx.strokeStyle = 'rgba(207, 250, 254, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, 0);
        ctx.lineTo(r * 0.85, 0);
        ctx.moveTo(0, -r * 0.85);
        ctx.lineTo(0, r * 0.85);
        ctx.stroke();
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.55, -0.7, 0.9);
        ctx.stroke();
      } else if (archetypeId === 'moltenbrawler') {
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, -r * 0.25);
        ctx.lineTo(-r * 0.12, 0);
        ctx.lineTo(r * 0.32, -r * 0.42);
        ctx.lineTo(r * 0.78, -r * 0.08);
        ctx.moveTo(-r * 0.52, r * 0.48);
        ctx.lineTo(r * 0.1, r * 0.22);
        ctx.lineTo(r * 0.65, r * 0.44);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (archetypeId === 'voidphantom') {
        ctx.strokeStyle = 'rgba(216, 180, 254, 0.7)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 1.25);
        ctx.stroke();
        ctx.fillStyle = '#020108';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (archetypeId === 'teslaspark') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-r * 0.7, -r * 0.15);
        ctx.lineTo(-r * 0.15, r * 0.22);
        ctx.lineTo(r * 0.18, -r * 0.22);
        ctx.lineTo(r * 0.72, r * 0.12);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else if (legacySpec) {
        drawLegacyBallSurfaceMotif(ctx, r, legacySpec, size <= 64);
        ctx.rotate(-phase * 1.15);
        ctx.font = `${Math.round(r * 0.78)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = 0.92;
        ctx.fillText(emoji, 0, 1);
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, Math.PI * 0.85);
        ctx.stroke();
        ctx.font = `${Math.round(r * 0.82)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, 0, 1);
      }
      ctx.restore();

      // Stationary top-left 2.5D spherical specular sheen
      const specGrad = ctx.createRadialGradient(
        cx - r * 0.36,
        cy - r * 0.38,
        1,
        cx - r * 0.36,
        cy - r * 0.38,
        r * 0.56
      );
      specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
      specGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
      specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(cx - r * 0.36, cy - r * 0.38, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp outer rim stroke + selected/demo bright rim pulse
      ctx.strokeStyle = demoT >= 0 ? '#fde047' : stateRef.current.isSelected ? '#ffffff' : glowColor;
      ctx.lineWidth = demoT >= 0 ? 2.5 : stateRef.current.isSelected ? 2.2 : 1.7;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      if (shouldSpin || demoProgressRef.current >= 0) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [archetypeId, primaryColor, glowColor, emoji, size, animate, isSelected, isHovered, isDemoPlaying]);

  if (!interactivePreview) {
    return (
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block select-none pointer-events-none"
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      className="relative inline-flex items-center justify-center group/preview"
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        onClick={triggerPowerDemo}
        style={{ width: size, height: size }}
        className="block select-none cursor-pointer"
        title="Tap to preview Launch Burst + Autonomous Power"
      />
      <span
        role="button"
        tabIndex={0}
        onClick={triggerPowerDemo}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerPowerDemo(e);
          }
        }}
        aria-label="Preview ball launch burst and impact power"
        title="Preview Power"
        className={`absolute bottom-0 right-0 w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black border transition cursor-pointer ${
          isDemoPlaying
            ? 'bg-amber-400 text-slate-950 border-amber-200 scale-110 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
            : 'bg-slate-950/85 text-cyan-300 border-cyan-400/50 opacity-75 group-hover/preview:opacity-100 hover:bg-cyan-400 hover:text-slate-950'
        }`}
      >
        ▶
      </span>
    </div>
  );
};

export default ArchetypePreviewCanvas;
