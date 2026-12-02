/**
 * Persistent Offscreen Floor Scorch & Skid Marks Layer.
 * Stamps faint skid streaks, slam impact scorches, and Deadlock Clash burn rings
 * onto a single offscreen canvas that is composited once per frame under the balls
 * with virtually zero FPS cost.
 */
export interface CoolingFloorEmber {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

const MAX_COOLING_FLOOR_EMBERS = 28;

export class FloorMarkLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private fadeAccum = 0;
  private hasMarks = false;
  private readonly coolingEmbers: CoolingFloorEmber[];
  private emberWriteHead = 0;
  private activeEmberCount = 0;

  // Zero-GC pre-allocated dual caustic water ring pool for abyssal_tide (damps cleanly over 1.8s)
  private static readonly MAX_CAUSTIC_RINGS = 16;
  private readonly causticX = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private readonly causticY = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private readonly causticAge = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private readonly causticMaxAge = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private readonly causticMaxR = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private readonly causticInt = new Float32Array(FloorMarkLayer.MAX_CAUSTIC_RINGS);
  private causticCount = 0;

  // Zero-GC pre-allocated cooling molten ember seam pool for volcanic_core & solar_foundry
  private static readonly MAX_EMBER_SEAMS = 20;
  private readonly seamX = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamY = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamAngle = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamLen = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamAge = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamMaxAge = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private readonly seamSeed = new Float32Array(FloorMarkLayer.MAX_EMBER_SEAMS);
  private seamCount = 0;

  width: number;
  height: number;
  dpr: number;

  constructor(width: number, height: number, dpr: number = 1) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(2, Math.max(1, Number.isFinite(dpr) ? dpr : 1));
    this.coolingEmbers = new Array<CoolingFloorEmber>(MAX_COOLING_FLOOR_EMBERS);
    for (let i = 0; i < MAX_COOLING_FLOOR_EMBERS; i++) {
      this.coolingEmbers[i] = {
        active: false,
        x: 0,
        y: 0,
        radius: 10,
        life: 0,
        maxLife: 2.8,
      };
    }
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = Math.round(width * this.dpr);
      c.height = Math.round(height * this.dpr);
      this.canvas = c;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this.ctx = ctx;
    }
  }

  /**
   * Synchronizes the offscreen floor scorch layer with a new logical size or DPR
   * on viewport/DPI changes while preserving existing scorch marks with minimal overhead.
   */
  resize(width: number, height: number, nextDpr: number): void {
    const clampedDpr = Math.min(2, Math.max(1, Number.isFinite(nextDpr) ? nextDpr : 1));
    const targetW = Math.round(width * clampedDpr);
    const targetH = Math.round(height * clampedDpr);
    if (
      this.canvas &&
      this.width === width &&
      this.height === height &&
      Math.abs(this.dpr - clampedDpr) < 0.001 &&
      this.canvas.width === targetW &&
      this.canvas.height === targetH
    ) {
      return;
    }

    const prevCanvas = this.canvas;
    const prevHadMarks = this.hasMarks && prevCanvas !== null && prevCanvas.width > 0 && prevCanvas.height > 0;

    this.width = width;
    this.height = height;
    this.dpr = clampedDpr;

    if (typeof document === 'undefined') return;
    const nextCanvas = document.createElement('canvas');
    nextCanvas.width = targetW;
    nextCanvas.height = targetH;
    const nextCtx = nextCanvas.getContext('2d');
    if (nextCtx) {
      nextCtx.setTransform(clampedDpr, 0, 0, clampedDpr, 0, 0);
      if (prevHadMarks && prevCanvas) {
        nextCtx.drawImage(prevCanvas, 0, 0, width, height);
      }
    }
    this.canvas = nextCanvas;
    this.ctx = nextCtx;
  }

  /**
   * Stamps a subtle friction skid mark between two positions (e.g. stagger drag,
   * high-spin corner drift, or hard braking).
   */
  stampSkidMark(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    tintColor: string = '#0f172a',
    lineWidth: number = 6,
    alpha: number = 0.22
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (Math.hypot(x2 - x1, y2 - y1) < 1.2) return;

    this.hasMarks = true;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.globalAlpha = Math.max(0.04, Math.min(0.45, alpha));
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Subtle colored ember/energy edge trace
    ctx.strokeStyle = tintColor;
    ctx.globalAlpha = Math.max(0.03, Math.min(0.28, alpha * 0.55));
    ctx.lineWidth = Math.max(1.5, lineWidth * 0.36);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Stamps a charred radial impact scorch mark at a heavy ball clash, bumper hit,
   * or high-velocity wall slam.
   */
  stampImpactScorch(
    x: number,
    y: number,
    radius: number,
    emberColor: string = '#f97316',
    intensity: number = 0.85
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.hasMarks = true;
    const clamped = Math.max(0.25, Math.min(1.5, intensity));
    const r = Math.max(14, radius * (0.85 + clamped * 0.35));

    ctx.save();
    const grad = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
    grad.addColorStop(0, `rgba(2, 6, 23, ${(0.42 * clamped).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(15, 23, 42, ${(0.24 * clamped).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Faint seared ember rim & radial micro-streaks
    ctx.strokeStyle = emberColor;
    ctx.globalAlpha = Math.min(0.26, 0.14 * clamped);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    const spokes = 6;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.34)';
    ctx.globalAlpha = Math.min(0.4, 0.22 * clamped);
    ctx.lineWidth = 2.0;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + (x + y) * 0.017;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r * 0.2), y + Math.sin(a) * (r * 0.2));
      ctx.lineTo(x + Math.cos(a) * (r * 0.92), y + Math.sin(a) * (r * 0.92));
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Arena-themed zero-GC battle scar dispatcher for heavy braking, wall slams, and clashes:
   * - cyber_grid / hyper_arena / default: dark carbon skid marks & subtle scorch arcs
   * - cryo_vault: crystalline ice fracture lines radiating from impact points
   * - abyssal_tide: expanding dual caustic water rings damping over 1.8s
   * - volcanic_core & solar_foundry: glowing ember seams cooling from molten orange to dark basalt
   */
  stampArenaBattleScar(
    arenaId: string | undefined,
    x: number,
    y: number,
    radius: number,
    dirAngle: number,
    accentColor: string = '#38bdf8',
    intensity: number = 0.85
  ): void {
    const clamped = Math.max(0.28, Math.min(1.4, intensity));

    if (arenaId === 'abyssal_tide') {
      let slot = this.causticCount;
      if (slot >= FloorMarkLayer.MAX_CAUSTIC_RINGS) {
        let oldestIdx = 0;
        let oldestAge = -1;
        for (let i = 0; i < FloorMarkLayer.MAX_CAUSTIC_RINGS; i++) {
          if (this.causticAge[i] > oldestAge) {
            oldestAge = this.causticAge[i];
            oldestIdx = i;
          }
        }
        slot = oldestIdx;
      } else {
        this.causticCount++;
      }
      this.causticX[slot] = x;
      this.causticY[slot] = y;
      this.causticAge[slot] = 0;
      this.causticMaxAge[slot] = 1.8;
      this.causticMaxR[slot] = Math.max(46, Math.min(118, radius * 2.0 + clamped * 28));
      this.causticInt[slot] = clamped;
      return;
    }

    if (arenaId === 'cryo_vault') {
      const ctx = this.ctx;
      if (!ctx) return;
      this.hasMarks = true;
      const r = Math.max(18, Math.min(64, radius * 1.15));
      const seed = ((x * 17 + y * 11) % 360) * (Math.PI / 180);
      ctx.save();
      const frost = ctx.createRadialGradient(x, y, 1, x, y, r * 0.85);
      frost.addColorStop(0, `rgba(224, 242, 254, ${(0.28 * clamped).toFixed(3)})`);
      frost.addColorStop(0.55, `rgba(56, 189, 248, ${(0.12 * clamped).toFixed(3)})`);
      frost.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = frost;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      ctx.fill();

      const rays = 7;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < rays; i++) {
        const a = seed + (i / rays) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.11);
        const len = r * (0.55 + ((i * 23) % 10) * 0.048);
        const midX = x + Math.cos(a + 0.08) * (len * 0.52);
        const midY = y + Math.sin(a + 0.08) * (len * 0.52);
        ctx.moveTo(x, y);
        ctx.lineTo(midX, midY);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        const brA = a + (i % 2 === 0 ? 0.42 : -0.42);
        ctx.moveTo(midX, midY);
        ctx.lineTo(midX + Math.cos(brA) * (len * 0.34), midY + Math.sin(brA) * (len * 0.34));
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(2, 132, 199, 0.42)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.36, seed, seed + Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (arenaId === 'volcanic_core' || arenaId === 'solar_foundry') {
      this.stampImpactScorch(x, y, radius * 0.88, '#fb923c', clamped * 0.88);
      let slot = this.seamCount;
      if (slot >= FloorMarkLayer.MAX_EMBER_SEAMS) {
        let oldestIdx = 0;
        let oldestAge = -1;
        for (let i = 0; i < FloorMarkLayer.MAX_EMBER_SEAMS; i++) {
          if (this.seamAge[i] > oldestAge) {
            oldestAge = this.seamAge[i];
            oldestIdx = i;
          }
        }
        slot = oldestIdx;
      } else {
        this.seamCount++;
      }
      this.seamX[slot] = x;
      this.seamY[slot] = y;
      this.seamAngle[slot] = Number.isFinite(dirAngle) ? dirAngle : 0;
      this.seamLen[slot] = Math.max(24, Math.min(60, radius * 1.2 + clamped * 14));
      this.seamAge[slot] = 0;
      this.seamMaxAge[slot] = 3.4;
      this.seamSeed[slot] = ((x * 7 + y * 13) % 100) * 0.1;
      return;
    }

    // cyber_grid / hyper_arena / default: dark carbon skid/scorch arc
    this.stampImpactScorch(x, y, radius, accentColor, clamped * 0.9);
    const ctx = this.ctx;
    if (!ctx) return;
    const arcR = Math.max(14, Math.min(44, radius * 0.72));
    ctx.save();
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.lineWidth = 4.2 + clamped * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, arcR, dirAngle - 0.72, dirAngle + 0.72);
    ctx.stroke();

    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = Math.min(0.24, 0.12 * clamped);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, arcR, dirAngle - 0.56, dirAngle + 0.56);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Molten Brawler Impact Signature:
   * Splatters 3–5 glowing molten ember marks onto the offscreen floor scorch layer
   * and registers cooling ember hotspots that shift from white-gold -> magma orange -> dark basalt over ~2.8s.
   */
  stampMoltenEmberSplatter(
    x: number,
    y: number,
    count: number = 4,
    intensity: number = 1.0,
    rng: () => number = Math.random
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.hasMarks = true;
    const clampedCount = Math.max(3, Math.min(5, Math.round(count)));
    const clampedIntensity = Math.max(0.4, Math.min(1.5, intensity));

    ctx.save();
    for (let i = 0; i < clampedCount; i++) {
      const angle = (i / clampedCount) * Math.PI * 2 + (rng() - 0.5) * 0.85;
      const dist = 16 + rng() * (34 + clampedIntensity * 22);
      const ex = x + Math.cos(angle) * dist;
      const ey = y + Math.sin(angle) * dist;
      const er = 8 + rng() * (8 + clampedIntensity * 5);

      // Stamp permanent charred basalt crater + initial molten core onto offscreen scorch layer
      const craterGrad = ctx.createRadialGradient(ex, ey, er * 0.1, ex, ey, er * 1.65);
      craterGrad.addColorStop(0, 'rgba(251, 146, 60, 0.45)');
      craterGrad.addColorStop(0.45, 'rgba(124, 45, 18, 0.38)');
      craterGrad.addColorStop(0.8, 'rgba(2, 6, 23, 0.36)');
      craterGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = craterGrad;
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Register in zero-alloc cooling ember ring buffer for live glow-to-cool transition
      const slot = this.coolingEmbers[this.emberWriteHead];
      this.emberWriteHead = (this.emberWriteHead + 1) % MAX_COOLING_FLOOR_EMBERS;
      if (!slot.active) {
        this.activeEmberCount++;
      }
      slot.active = true;
      slot.x = ex;
      slot.y = ey;
      slot.radius = er;
      slot.life = 0;
      slot.maxLife = 2.4 + rng() * 0.9;
    }
    ctx.restore();
  }

  /**
   * Stamps concentric seared burn rings underneath an active Deadlock Clash.
   */
  stampDeadlockBurnRing(x: number, y: number, radius: number, intensity: number = 1.0): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.hasMarks = true;
    const clamped = Math.max(0.3, Math.min(1.4, intensity));
    ctx.save();
    // Outer charred halo
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.globalAlpha = 0.35 * clamped;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Glowing amber sear ring
    ctx.strokeStyle = '#fb923c';
    ctx.globalAlpha = 0.22 * clamped;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Smoothly fades accumulated floor marks over ~6.0s and advances zero-GC
   * cooling molten embers, ember seams, and Abyssal Tide dual caustic rings.
   */
  fade(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    if (this.activeEmberCount > 0) {
      let stillActive = 0;
      for (let i = 0; i < MAX_COOLING_FLOOR_EMBERS; i++) {
        const em = this.coolingEmbers[i];
        if (!em.active) continue;
        em.life += safeDt;
        if (em.life >= em.maxLife) {
          em.active = false;
        } else {
          stillActive++;
        }
      }
      this.activeEmberCount = stillActive;
    }

    for (let i = this.causticCount - 1; i >= 0; i--) {
      this.causticAge[i] += safeDt;
      if (this.causticAge[i] >= this.causticMaxAge[i]) {
        const last = this.causticCount - 1;
        if (i !== last) {
          this.causticX[i] = this.causticX[last];
          this.causticY[i] = this.causticY[last];
          this.causticAge[i] = this.causticAge[last];
          this.causticMaxAge[i] = this.causticMaxAge[last];
          this.causticMaxR[i] = this.causticMaxR[last];
          this.causticInt[i] = this.causticInt[last];
        }
        this.causticCount--;
      }
    }

    for (let i = this.seamCount - 1; i >= 0; i--) {
      this.seamAge[i] += safeDt;
      if (this.seamAge[i] >= this.seamMaxAge[i]) {
        const last = this.seamCount - 1;
        if (i !== last) {
          this.seamX[i] = this.seamX[last];
          this.seamY[i] = this.seamY[last];
          this.seamAngle[i] = this.seamAngle[last];
          this.seamLen[i] = this.seamLen[last];
          this.seamAge[i] = this.seamAge[last];
          this.seamMaxAge[i] = this.seamMaxAge[last];
          this.seamSeed[i] = this.seamSeed[last];
        }
        this.seamCount--;
      }
    }

    const ctx = this.ctx;
    if (!ctx || !this.hasMarks) return;
    this.fadeAccum += safeDt;
    // 0.15s cadence with 0.088 alpha dissolves marks cleanly over ~6.0s
    if (this.fadeAccum < 0.15) return;
    this.fadeAccum = 0;

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.088)';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  /**
   * Composites the persistent floor mark layer plus zero-GC caustic water rings,
   * cooling ember seams, and cooling molten ember splatters.
   */
  composite(targetCtx: CanvasRenderingContext2D): void {
    if (this.canvas && this.hasMarks) {
      targetCtx.drawImage(this.canvas, 0, 0, this.width, this.height);
    }

    // Abyssal Tide: expanding dual caustic water rings damping over 1.8s
    if (this.causticCount > 0) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.causticCount; i++) {
        const t = Math.min(1, this.causticAge[i] / Math.max(0.05, this.causticMaxAge[i]));
        const ease = 1 - Math.pow(1 - t, 2.2);
        const fade = (1 - t) * (1 - t);
        const x = this.causticX[i];
        const y = this.causticY[i];
        const maxR = this.causticMaxR[i];
        const intensity = this.causticInt[i];

        const r1 = 10 + ease * maxR;
        targetCtx.strokeStyle = '#67e8f9';
        targetCtx.globalAlpha = Math.min(0.68, fade * 0.56 * intensity);
        targetCtx.lineWidth = Math.max(0.9, 2.8 * (1 - t * 0.65));
        targetCtx.beginPath();
        targetCtx.arc(x, y, r1, 0, Math.PI * 2);
        targetCtx.stroke();

        const r2 = 6 + ease * maxR * 0.62;
        targetCtx.strokeStyle = '#bae6fd';
        targetCtx.globalAlpha = Math.min(0.55, fade * 0.44 * intensity);
        targetCtx.lineWidth = Math.max(0.7, 1.8 * (1 - t * 0.5));
        targetCtx.beginPath();
        targetCtx.arc(x, y, r2, 0, Math.PI * 2);
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // Volcanic Core & Solar Foundry: molten orange ember seams cooling to dark basalt
    if (this.seamCount > 0) {
      targetCtx.save();
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      for (let i = 0; i < this.seamCount; i++) {
        const t = Math.min(1, this.seamAge[i] / Math.max(0.1, this.seamMaxAge[i]));
        const fade = t < 0.78 ? 1 : Math.max(0, 1 - (t - 0.78) / 0.22);
        const cool = Math.min(1, t * 1.25);
        const cx = this.seamX[i];
        const cy = this.seamY[i];
        const ang = this.seamAngle[i];
        const halfLen = this.seamLen[i] * 0.5;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const px = -sinA;
        const py = cosA;
        const jag = Math.sin(this.seamSeed[i] * 5.7) * 6.5;

        const x0 = cx - cosA * halfLen;
        const y0 = cy - sinA * halfLen;
        const xm = cx + px * jag;
        const ym = cy + py * jag;
        const x1 = cx + cosA * halfLen;
        const y1 = cy + sinA * halfLen;

        targetCtx.globalCompositeOperation = 'source-over';
        targetCtx.strokeStyle = '#1c1917';
        targetCtx.globalAlpha = 0.65 * fade;
        targetCtx.lineWidth = 4.6;
        targetCtx.beginPath();
        targetCtx.moveTo(x0, y0);
        targetCtx.lineTo(xm, ym);
        targetCtx.lineTo(x1, y1);
        targetCtx.stroke();

        const rCol = Math.round(251 * (1 - cool) + 41 * cool);
        const gCol = Math.round(146 * (1 - cool) + 37 * cool);
        const bCol = Math.round(60 * (1 - cool) + 36 * cool);
        targetCtx.globalCompositeOperation = cool < 0.6 ? 'lighter' : 'source-over';
        targetCtx.strokeStyle = `rgb(${rCol},${gCol},${bCol})`;
        targetCtx.globalAlpha = (0.88 - cool * 0.42) * fade;
        targetCtx.lineWidth = Math.max(1.2, 2.5 - cool * 1.1);
        targetCtx.beginPath();
        targetCtx.moveTo(x0, y0);
        targetCtx.lineTo(xm, ym);
        targetCtx.lineTo(x1, y1);
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    if (this.activeEmberCount > 0) {
      targetCtx.save();
      for (let i = 0; i < MAX_COOLING_FLOOR_EMBERS; i++) {
        const em = this.coolingEmbers[i];
        if (!em.active) continue;
        const progress = Math.min(1, em.life / Math.max(0.1, em.maxLife));
        const heatAlpha = Math.max(0, 1 - progress * progress);
        const curR = em.radius * (1 - progress * 0.28);

        // Outer magma cooling crust
        targetCtx.globalAlpha = heatAlpha * 0.72;
        targetCtx.fillStyle = progress < 0.45 ? '#f97316' : progress < 0.78 ? '#ea580c' : '#7c2d12';
        targetCtx.beginPath();
        targetCtx.arc(em.x, em.y, curR, 0, Math.PI * 2);
        targetCtx.fill();

        // Inner incandescent ember core (fades out as it cools)
        if (progress < 0.72) {
          targetCtx.globalAlpha = Math.max(0, (0.72 - progress) / 0.72) * 0.9;
          targetCtx.fillStyle = progress < 0.28 ? '#fef08a' : '#fb923c';
          targetCtx.beginPath();
          targetCtx.arc(em.x, em.y, curR * 0.52, 0, Math.PI * 2);
          targetCtx.fill();
        }
      }
      targetCtx.restore();
    }
  }

  /**
   * Re-initializes the offscreen floor scorch canvas safely after a browser canvas
   * context loss / mobile memory reclaim event so rendering resumes without crashing.
   */
  reinitializeAfterContextLoss(nextDpr?: number): void {
    const resolvedDpr =
      typeof nextDpr === 'number' && Number.isFinite(nextDpr)
        ? Math.min(2, Math.max(1, nextDpr))
        : this.dpr;
    this.dpr = resolvedDpr;
    this.hasMarks = false;
    this.fadeAccum = 0;
    for (let i = 0; i < MAX_COOLING_FLOOR_EMBERS; i++) {
      this.coolingEmbers[i].active = false;
    }
    this.activeEmberCount = 0;
    this.emberWriteHead = 0;
    if (typeof document === 'undefined') {
      this.canvas = null;
      this.ctx = null;
      return;
    }
    try {
      const nextCanvas = document.createElement('canvas');
      nextCanvas.width = Math.max(1, Math.round(this.width * this.dpr));
      nextCanvas.height = Math.max(1, Math.round(this.height * this.dpr));
      const nextCtx = nextCanvas.getContext('2d');
      if (nextCtx) {
        nextCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this.canvas = nextCanvas;
      this.ctx = nextCtx;
    } catch {
      this.canvas = null;
      this.ctx = null;
    }
  }

  /**
   * Wipes all accumulated scorch & skid marks instantaneously between rounds.
   */
  clear(): void {
    for (let i = 0; i < MAX_COOLING_FLOOR_EMBERS; i++) {
      this.coolingEmbers[i].active = false;
    }
    this.activeEmberCount = 0;
    this.emberWriteHead = 0;
    this.causticCount = 0;
    this.seamCount = 0;
    if (!this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, Math.round(this.width * this.dpr), Math.round(this.height * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.fadeAccum = 0;
    this.hasMarks = false;
  }
}
