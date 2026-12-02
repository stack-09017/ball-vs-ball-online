/**
 * Offscreen Glow & Drop-Shadow Sprite Cache.
 * Pre-renders expensive radial gradients and soft drop shadows onto tiny offscreen
 * canvases once and stamps them with ctx.drawImage() during the 60-144 FPS render loop,
 * eliminating per-frame ctx.shadowBlur and radial gradient creation overhead.
 */

const MAX_CACHE_ENTRIES = 96;
const glowSpriteCache = new Map<string, HTMLCanvasElement>();
let softShadowSprite: HTMLCanvasElement | null = null;
let darkContrastHaloSprite: HTMLCanvasElement | null = null;
let deadlockSeamSprite: HTMLCanvasElement | null = null;
let cachedSpriteDprTier: number = 1; // 1 for standard/low-quality DPR (<=1.35), 2 for HiDPI/Retina (>1.35)

function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function normalizeColorKey(color: string): string {
  return (color || '#ffffff').trim().toLowerCase();
}

function parseHexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#ffffff').trim().replace('#', '');
  let r = 255;
  let g = 255;
  let b = 255;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16) || 255;
    g = parseInt(clean[1] + clean[1], 16) || 255;
    b = parseInt(clean[2] + clean[2], 16) || 255;
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16) || 255;
    g = parseInt(clean.slice(2, 4), 16) || 255;
    b = parseInt(clean.slice(4, 6), 16) || 255;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

/**
 * Returns (or builds once) a 128x128 radial glow sprite with hot white core fading
 * through innerColor and outerColor to transparent edges.
 */
export function getRadialGlowSprite(
  innerColor: string,
  outerColor: string = innerColor,
  hotCore: boolean = true
): HTMLCanvasElement | null {
  const key = `${normalizeColorKey(innerColor)}|${normalizeColorKey(outerColor)}|${hotCore ? 1 : 0}`;
  const existing = glowSpriteCache.get(key);
  if (existing) return existing;

  const size = cachedSpriteDprTier >= 2 ? 160 : 128;
  const canvas = createOffscreenCanvas(size);
  if (!canvas) return null;
  const gCtx = canvas.getContext('2d');
  if (!gCtx) return null;

  const half = size * 0.5;
  const grad = gCtx.createRadialGradient(half, half, hotCore ? 2 : 6, half, half, half);
  if (hotCore) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.24, parseHexToRgba(innerColor, 0.85));
    grad.addColorStop(0.58, parseHexToRgba(outerColor, 0.42));
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    grad.addColorStop(0, parseHexToRgba(innerColor, 0.78));
    grad.addColorStop(0.45, parseHexToRgba(outerColor, 0.36));
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }

  gCtx.fillStyle = grad;
  gCtx.fillRect(0, 0, size, size);

  if (glowSpriteCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = glowSpriteCache.keys().next().value;
    if (firstKey !== undefined) {
      glowSpriteCache.delete(firstKey);
    }
  }
  glowSpriteCache.set(key, canvas);
  return canvas;
}

/**
 * Returns (or builds once) a reusable soft dark drop-shadow sprite (96x96) to replace
 * expensive per-frame ctx.shadowBlur on balls, bumpers, speed pads, and micro-debris.
 */
export function getSoftShadowSprite(): HTMLCanvasElement | null {
  if (softShadowSprite) return softShadowSprite;
  const size = 96;
  const canvas = createOffscreenCanvas(size);
  if (!canvas) return null;
  const sCtx = canvas.getContext('2d');
  if (!sCtx) return null;

  const half = size * 0.5;
  const grad = sCtx.createRadialGradient(half, half, size * 0.14, half, half, half);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.85)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.46)');
  grad.addColorStop(0.82, 'rgba(2, 6, 23, 0.14)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');

  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, size, size);
  softShadowSprite = canvas;
  return canvas;
}

/**
 * Returns (or builds once) a reusable soft dark contrast under-halo ring sprite (128x128)
 * rendered directly beneath each ball body (above floor/particles, below sphere body) so both
 * balls always separate cleanly from overlapping shockwaves, sparks, and Speed Pad glows.
 */
export function getDarkContrastHaloSprite(): HTMLCanvasElement | null {
  if (darkContrastHaloSprite) return darkContrastHaloSprite;
  const size = cachedSpriteDprTier >= 2 ? 160 : 128;
  const canvas = createOffscreenCanvas(size);
  if (!canvas) return null;
  const hCtx = canvas.getContext('2d');
  if (!hCtx) return null;

  const half = size * 0.5;
  const grad = hCtx.createRadialGradient(half, half, half * 0.42, half, half, half);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.78)');
  grad.addColorStop(0.56, 'rgba(2, 6, 23, 0.62)');
  grad.addColorStop(0.80, 'rgba(2, 6, 23, 0.24)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');

  hCtx.fillStyle = grad;
  hCtx.fillRect(0, 0, size, size);
  darkContrastHaloSprite = canvas;
  return canvas;
}

/**
 * Returns (or builds once) the golden-white Deadlock Clash energy seam sprite.
 */
export function getDeadlockSeamSprite(): HTMLCanvasElement | null {
  if (deadlockSeamSprite) return deadlockSeamSprite;
  const size = 128;
  const canvas = createOffscreenCanvas(size);
  if (!canvas) return null;
  const dCtx = canvas.getContext('2d');
  if (!dCtx) return null;

  const half = size * 0.5;
  const grad = dCtx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(253, 224, 71, 0.92)');
  grad.addColorStop(0.68, 'rgba(249, 115, 22, 0.45)');
  grad.addColorStop(1, 'rgba(249, 115, 22, 0)');

  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, size, size);
  deadlockSeamSprite = canvas;
  return canvas;
}

/**
 * Stamps a pre-rendered radial glow sprite centered at (x, y) using ctx.drawImage().
 */
export function drawCachedGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  innerColor: string,
  outerColor: string = innerColor,
  alpha: number = 0.75,
  additive: boolean = true,
  hotCore: boolean = true
): void {
  if (radius <= 0.5 || alpha <= 0.005) return;
  const sprite = getRadialGlowSprite(innerColor, outerColor, hotCore);
  if (!sprite) return;

  ctx.save();
  if (additive) {
    ctx.globalCompositeOperation = 'lighter';
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const d = radius * 2;
  ctx.drawImage(sprite, x - radius, y - radius, d, d);
  ctx.restore();
}

/**
 * Stamps a pre-rendered soft elliptical drop shadow centered at (x, y) without ctx.shadowBlur.
 */
export function drawCachedShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number = radiusX,
  alpha: number = 0.6
): void {
  if (radiusX <= 0.5 || radiusY <= 0.5 || alpha <= 0.005) return;
  const sprite = getSoftShadowSprite();
  if (!sprite) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite, x - radiusX, y - radiusY, radiusX * 2, radiusY * 2);
  ctx.restore();
}

/**
 * Zero-allocation dark contrast under-halo stamp beneath a ball body to guarantee crisp
 * silhouette separation during intense VFX chaos (Deadlock Clashes, pinball chains, Speed Pads).
 */
export function drawCachedContrastHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number = 0.54
): void {
  if (radius <= 0.5 || alpha <= 0.005) return;
  const sprite = getDarkContrastHaloSprite();
  if (!sprite) return;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const d = radius * 2;
  ctx.drawImage(sprite, x - radius, y - radius, d, d);
  ctx.restore();
}

/**
 * Stamps a pre-rendered soft elliptical drop shadow rotated along a velocity heading (angle in radians),
 * giving grounded 2.5D motion stretch at high speeds with zero per-frame shadowBlur cost.
 */
export function drawCachedShadowRotated(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  angle: number,
  alpha: number = 0.55
): void {
  if (radiusX <= 0.5 || radiusY <= 0.5 || alpha <= 0.005) return;
  const sprite = getSoftShadowSprite();
  if (!sprite) return;

  ctx.save();
  ctx.translate(x, y);
  if (Math.abs(angle) > 0.0005) {
    ctx.rotate(angle);
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite, -radiusX, -radiusY, radiusX * 2, radiusY * 2);
  ctx.restore();
}

/**
 * Pre-renders (and caches) a crisp 128x128 radial-gradient 3D ball body sprite so Ball.draw
 * stamps it with ctx.drawImage() instead of calling ctx.createRadialGradient() every frame.
 */
const MAX_SPHERE_CACHE_ENTRIES = 80;
const ballSphereSpriteCache = new Map<string, HTMLCanvasElement>();

export function getBallSphereSprite(
  mode: 'normal' | 'damage' | 'frozen' | 'perfect',
  baseColor: string,
  glowColor: string,
  heatBucket: number
): HTMLCanvasElement | null {
  const bHeat = Math.max(0, Math.min(7, Math.round(heatBucket)));
  const key =
    mode === 'normal'
      ? `n|${normalizeColorKey(baseColor)}|${normalizeColorKey(glowColor)}|${bHeat}`
      : mode;
  const existing = ballSphereSpriteCache.get(key);
  if (existing) return existing;

  const size = cachedSpriteDprTier >= 2 ? 160 : 128;
  const canvas = createOffscreenCanvas(size);
  if (!canvas) return null;
  const sCtx = canvas.getContext('2d');
  if (!sCtx) return null;

  const half = size * 0.5;
  const radius = half - 2;
  const heat = bHeat / 7;
  const grad = sCtx.createRadialGradient(
    half - radius * 0.32,
    half - radius * 0.32,
    radius * (0.1 + (mode === 'normal' ? heat * 0.25 : 0)),
    half,
    half,
    radius
  );

  if (mode === 'perfect') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, '#fef08a');
    grad.addColorStop(1, '#ffffff');
  } else if (mode === 'damage') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#f87171');
    grad.addColorStop(1, '#991b1b');
  } else if (mode === 'frozen') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.3, '#bae6fd');
    grad.addColorStop(0.7, '#38bdf8');
    grad.addColorStop(1, '#0284c7');
  } else {
    grad.addColorStop(0, '#ffffff');
    if (heat > 0.1) {
      grad.addColorStop(0.15 + heat * 0.45, '#ffffff');
    }
    grad.addColorStop(Math.min(0.9, 0.2 + heat * 0.55), baseColor || '#38bdf8');
    grad.addColorStop(1, heat > 0.72 ? '#fef08a' : glowColor || '#0284c7');
  }

  sCtx.fillStyle = grad;
  sCtx.beginPath();
  sCtx.arc(half, half, radius, 0, Math.PI * 2);
  sCtx.fill();

  if (ballSphereSpriteCache.size >= MAX_SPHERE_CACHE_ENTRIES) {
    const firstKey = ballSphereSpriteCache.keys().next().value;
    if (firstKey !== undefined) {
      ballSphereSpriteCache.delete(firstKey);
    }
  }
  ballSphereSpriteCache.set(key, canvas);
  return canvas;
}

export function drawCachedBallSphere(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  mode: 'normal' | 'damage' | 'frozen' | 'perfect',
  baseColor: string,
  glowColor: string,
  heat: number
): boolean {
  if (radius <= 0.5) return false;
  const sprite = getBallSphereSprite(mode, baseColor, glowColor, Math.round(Math.max(0, Math.min(1, heat)) * 7));
  if (!sprite) return false;
  // Sprite circle has radius (size/2 - 2) inside size x size so scale draw rect by half / (half - 2)
  const half = sprite.width * 0.5;
  const drawR = radius * (half / Math.max(1, half - 2));
  ctx.drawImage(sprite, x - drawR, y - drawR, drawR * 2, drawR * 2);
  return true;
}

/**
 * Synchronizes pre-rendered glow & sphere sprite cache resolution cleanly when
 * devicePixelRatio or Adaptive FPS Quality scaling transitions tiers, then re-warms
 * core sprites synchronously so no mid-frame hitch occurs.
 */
export function syncGlowCacheForDpr(dpr: number): void {
  const nextTier = Number.isFinite(dpr) && dpr > 1.35 ? 2 : 1;
  if (nextTier === cachedSpriteDprTier && glowSpriteCache.size > 0) {
    return;
  }
  cachedSpriteDprTier = nextTier;
  glowSpriteCache.clear();
  ballSphereSpriteCache.clear();
  softShadowSprite = null;
  darkContrastHaloSprite = null;
  deadlockSeamSprite = null;
  warmGlowCache();
}

/**
 * Forces clean rebuild of all offscreen glow, shadow, contrast halo, and sphere sprites
 * after a browser `contextlost` / memory-reclaim recovery event.
 */
export function resetGlowCacheForContextRecovery(dpr?: number): void {
  if (typeof dpr === 'number' && Number.isFinite(dpr)) {
    cachedSpriteDprTier = dpr > 1.35 ? 2 : 1;
  }
  glowSpriteCache.clear();
  ballSphereSpriteCache.clear();
  softShadowSprite = null;
  darkContrastHaloSprite = null;
  deadlockSeamSprite = null;
  calloutFontsPrewarmed = false;
  warmGlowCache();
  prewarmCanvasCalloutFonts();
}

/**
 * Pre-warms the offscreen sprite cache at canvas startup for core arena, archetype, mirror-match,
 * bumper, speed-pad, ball sphere body, and impact flash colors so the very first launch, bounce,
 * or clash frame never pauses to build a gradient canvas.
 */
export function warmGlowCache(): void {
  getSoftShadowSprite();
  getDarkContrastHaloSprite();
  getDeadlockSeamSprite();
  // Pre-warm common ball body sphere states (zero createRadialGradient in Ball.draw hot loop)
  getBallSphereSprite('damage', '#f87171', '#991b1b', 0);
  getBallSphereSprite('frozen', '#38bdf8', '#0284c7', 0);
  getBallSphereSprite('perfect', '#fef08a', '#ffffff', 0);
  const spherePairs: [string, string][] = [
    ['#38bdf8', '#0284c7'],
    ['#f97316', '#ea580c'],
    ['#a855f7', '#6d28d9'],
    ['#facc15', '#f59e0b'],
    ['#f472b6', '#db2777'],
    ['#34d399', '#059669'],
  ];
  for (const [c1, c2] of spherePairs) {
    getBallSphereSprite('normal', c1, c2, 0);
    getBallSphereSprite('normal', c1, c2, 4);
    getBallSphereSprite('normal', c1, c2, 7);
  }
  const basePairs: [string, string, boolean][] = [
    // Featured archetypes (Cyber-Striker, Molten Brawler, Void Phantom, Apex Titan)
    ['#38bdf8', '#0284c7', true],
    ['#38bdf8', '#0284c7', false],
    ['#22d3ee', '#06b6d4', true],
    ['#22d3ee', '#06b6d4', false],
    ['#f97316', '#ea580c', true],
    ['#f97316', '#ea580c', false],
    ['#ef4444', '#b91c1c', true],
    ['#a855f7', '#6d28d9', true],
    ['#a855f7', '#6d28d9', false],
    ['#c084fc', '#7e22ce', true],
    ['#facc15', '#f59e0b', true],
    ['#facc15', '#f97316', true],
    ['#fde047', '#f59e0b', true],
    ['#fde047', '#f59e0b', false],
    // Mirror-match alternate accents & colorblind-safe P1/P2 hues
    ['#f472b6', '#db2777', true],
    ['#f472b6', '#db2777', false],
    ['#34d399', '#059669', true],
    ['#34d399', '#059669', false],
    ['#fbbf24', '#d97706', true],
    ['#60a5fa', '#2563eb', true],
    // Clash blends, speed pads, pinball bumpers & impact hot cores
    ['#22d3ee', '#e879f9', true],
    ['#ffffff', '#38bdf8', true],
    ['#ffffff', '#f97316', true],
    ['#ffffff', '#facc15', true],
    ['#ffffff', '#a855f7', true],
    ['#ffffff', '#ffffff', true],
  ];
  for (const [c1, c2, hot] of basePairs) {
    getRadialGlowSprite(c1, c2, hot);
  }
}

let calloutFontsPrewarmed = false;
let idlePrewarmScheduled = false;

/**
 * Performs a single offscreen dummy draw across our kinetic impact callout font stacks
 * so the browser rasterizes and caches font glyphs before Round 1 begins (zero first-callout hiccup).
 */
export function prewarmCanvasCalloutFonts(): void {
  if (calloutFontsPrewarmed || typeof document === 'undefined') return;
  calloutFontsPrewarmed = true;
  try {
    const canvas = createOffscreenCanvas(192);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#020617';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 3;

    const specs: Array<[string, string]> = [
      ['900 18px "Russo One", "Orbitron", system-ui, -apple-system, sans-serif', '2× BANK · DIRECT HIT'],
      ['900 16px system-ui, -apple-system, sans-serif', 'DEADLOCK · CLUTCH · KO'],
      ['900 13px ui-monospace, SFMono-Regular, Menlo, monospace', '142 KM/H · MATCH POINT'],
    ];
    for (let i = 0; i < specs.length; i++) {
      ctx.font = specs[i][0];
      ctx.strokeText(specs[i][1], 96, 36 + i * 44);
      ctx.fillText(specs[i][1], 96, 36 + i * 44);
    }
  } catch {
    // Ignore offscreen font rasterization errors in restricted environments
  }
}

/**
 * Schedules offscreen glow sprite, contrast under-halo, and kinetic callout font pre-warming
 * on browser idle time (requestIdleCallback with setTimeout fallback) so first paint stays instant.
 */
export function scheduleIdleCanvasPrewarm(onExtraIdleWork?: () => void): () => void {
  if (idlePrewarmScheduled || typeof window === 'undefined') {
    if (onExtraIdleWork) {
      try {
        onExtraIdleWork();
      } catch {
        // Ignore
      }
    }
    return () => {};
  }
  idlePrewarmScheduled = true;

  const runWarmup = () => {
    try {
      const rawDpr = Math.max(1, window.devicePixelRatio || 1);
      cachedSpriteDprTier = rawDpr > 1.35 ? 2 : 1;
      warmGlowCache();
      prewarmCanvasCalloutFonts();
      onExtraIdleWork?.();
    } catch {
      // Ignore non-critical pre-warm errors
    }
  };

  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(runWarmup, { timeout: 600 });
    return () => {
      if (typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(id);
      }
    };
  }

  const timerId = window.setTimeout(runWarmup, 120);
  return () => {
    window.clearTimeout(timerId);
  };
}
