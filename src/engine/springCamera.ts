import { ArenaBounds, clampPhysics } from '../physics/ballPhysics';
import { PHYSICS_CONFIG } from '../physics/physicsConfig';

/**
 * Second-order spring-damped 2D arena camera with safe viewport clamping.
 * Eliminates jarring camera jumps on Hit-Stop thaw or Deadlock Clash release,
 * and guarantees active arena walls and live balls never clip off-screen.
 */
export interface SpringCameraState {
  canvasW: number;
  canvasH: number;
  zoom: number;
  zoomVel: number;
  focusX: number;
  focusY: number;
  focusVx: number;
  focusVy: number;
  shakeX: number;
  shakeY: number;
  shakeVx: number;
  shakeVy: number;
}

export function createSpringCamera(canvasW: number, canvasH: number): SpringCameraState {
  return {
    canvasW,
    canvasH,
    zoom: 1.0,
    zoomVel: 0,
    focusX: canvasW * 0.5,
    focusY: canvasH * 0.5,
    focusVx: 0,
    focusVy: 0,
    shakeX: 0,
    shakeY: 0,
    shakeVx: 0,
    shakeVy: 0,
  };
}

export function resetSpringCamera(cam: SpringCameraState): void {
  cam.zoom = 1.0;
  cam.zoomVel = 0;
  cam.focusX = cam.canvasW * 0.5;
  cam.focusY = cam.canvasH * 0.5;
  cam.focusVx = 0;
  cam.focusVy = 0;
  cam.shakeX = 0;
  cam.shakeY = 0;
  cam.shakeVx = 0;
  cam.shakeVy = 0;
}

/**
 * Clears residual shake velocity/offset on round transitions while letting zoom
 * and focus smoothly spring-ease back to 1.0x center framing.
 */
export function clearSpringCameraShake(cam: SpringCameraState): void {
  cam.shakeX = 0;
  cam.shakeY = 0;
  cam.shakeVx = 0;
  cam.shakeVy = 0;
}

/**
 * Computes adaptive Sudden Death Climax Zoom as the active perimeter contracts inward.
 * Uses smoothstep easing capped cleanly at [1.0, maxClimaxZoom] (default 1.16x, within 1.12x–1.18x)
 * so late-round fighting fills the viewport prominently without ever feeling claustrophobic.
 */
export function computeSuddenDeathClimaxZoom(
  baseBounds: ArenaBounds,
  activeBounds: ArenaBounds,
  contractionProgress: number,
  maxClimaxZoom: number = PHYSICS_CONFIG.SUDDEN_DEATH_CAMERA_MAX_ZOOM
): number {
  const safeProg = clampPhysics(Number.isFinite(contractionProgress) ? contractionProgress : 0, 0, 1);
  if (safeProg <= 0.002) return 1.0;

  const baseW = Math.max(120, baseBounds.innerRight - baseBounds.innerLeft);
  const baseH = Math.max(120, baseBounds.innerBottom - baseBounds.innerTop);
  const actW = Math.max(120, activeBounds.innerRight - activeBounds.innerLeft);
  const actH = Math.max(120, activeBounds.innerBottom - activeBounds.innerTop);

  // Proportional contraction ratio gently blended with smoothstep progression
  const geoScale = Math.min(baseW / actW, baseH / actH);
  const easedProg = safeProg * safeProg * (3 - 2 * safeProg);
  const desiredCap = clampPhysics(maxClimaxZoom, 1.12, Math.min(1.18, PHYSICS_CONFIG.CAMERA_MAX_ZOOM));
  const rawZoom = 1.0 + Math.min(desiredCap - 1.0, (geoScale - 1.0) * 0.44 * (0.45 + 0.55 * easedProg) + easedProg * (desiredCap - 1.0) * 0.52);
  return clampPhysics(rawZoom, 1.0, desiredCap);
}

/**
 * Injects a directional or isotropic damped spring shake impulse scaled by
 * the player's comfort preference (Full = 1.0, Reduced = 0.35, Off = 0.0).
 */
export function addCameraShakeImpulse(
  cam: SpringCameraState,
  intensityPx: number,
  angleRad?: number,
  shakeMult: number = 1.0
): void {
  if (!Number.isFinite(intensityPx) || intensityPx <= 0 || shakeMult <= 0) return;
  const maxShake = Math.max(0, PHYSICS_CONFIG.MAX_SCREEN_SHAKE_PX) * shakeMult;
  if (maxShake <= 0.01) return;

  const clamped = Math.min(maxShake, intensityPx * shakeMult);
  const theta = typeof angleRad === 'number' && Number.isFinite(angleRad)
    ? angleRad
    : Math.random() * Math.PI * 2;

  // Give both a crisp initial displacement kick and spring velocity impulse
  const kickX = Math.cos(theta) * clamped;
  const kickY = Math.sin(theta) * clamped;
  cam.shakeX = clampPhysics(cam.shakeX + kickX * 0.48, -maxShake, maxShake);
  cam.shakeY = clampPhysics(cam.shakeY + kickY * 0.48, -maxShake, maxShake);
  cam.shakeVx = clampPhysics(cam.shakeVx + kickX * 14.5, -maxShake * 28, maxShake * 28);
  cam.shakeVy = clampPhysics(cam.shakeVy + kickY * 14.5, -maxShake * 28, maxShake * 28);
}

const _scratchClampedFocus = { x: 0, y: 0 };

function clampFocusInto(
  out: { x: number; y: number },
  canvasW: number,
  canvasH: number,
  reqLeft: number,
  reqRight: number,
  reqTop: number,
  reqBottom: number,
  fx: number,
  fy: number,
  z: number
): void {
  const halfVisW = canvasW / (2 * Math.max(1, z));
  const halfVisH = canvasH / (2 * Math.max(1, z));

  const canvasMinX = halfVisW;
  const canvasMaxX = canvasW - halfVisW;
  const canvasMinY = halfVisH;
  const canvasMaxY = canvasH - halfVisH;

  const reqCenterX = (reqLeft + reqRight) * 0.5;
  const reqCenterY = (reqTop + reqBottom) * 0.5;
  const encMinX = reqRight - halfVisW;
  const encMaxX = reqLeft + halfVisW;
  const encMinY = reqBottom - halfVisH;
  const encMaxY = reqTop + halfVisH;

  let clampedX = Number.isFinite(fx) ? fx : canvasW * 0.5;
  let clampedY = Number.isFinite(fy) ? fy : canvasH * 0.5;

  if (encMinX <= encMaxX) {
    clampedX = clampPhysics(clampedX, Math.max(canvasMinX, encMinX), Math.min(canvasMaxX, encMaxX));
  } else {
    clampedX = clampPhysics(reqCenterX, canvasMinX, canvasMaxX);
  }

  if (encMinY <= encMaxY) {
    clampedY = clampPhysics(clampedY, Math.max(canvasMinY, encMinY), Math.min(canvasMaxY, encMaxY));
  } else {
    clampedY = clampPhysics(reqCenterY, canvasMinY, canvasMaxY);
  }

  out.x = clampedX;
  out.y = clampedY;
}

/**
 * Advances the spring-damped zoom, focus pan, and shake oscillators, then strictly
 * clamps zoom and focus so both the active arena bounds (with wall margin) and
 * live balls always remain framed cleanly inside the logical 1280x720 viewport.
 * Zero per-frame heap allocations.
 */
export function stepSpringCamera(
  cam: SpringCameraState,
  rawTargetZoom: number,
  rawTargetFocusX: number,
  rawTargetFocusY: number,
  activeBounds: ArenaBounds,
  balls: ReadonlyArray<{ x: number; y: number; radius: number; isDead?: boolean }>,
  dt: number,
  shakeMult: number = 1.0,
  wallMarginPx: number = 34,
  bezelMarginX?: number,
  bezelMarginY?: number,
  viewportFillRatio: number = 0.96,
  maxZoomOverride?: number,
  focusTrackingOverride: boolean = false
): void {
  const safeDt = clampPhysics(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  if (safeDt <= 0) return;

  // Separate horizontal/vertical margins ensure left/right diegetic arena-frame score pips
  // (embedded along the outer bezel) and top/bottom containment walls never clip off-screen.
  const marginX = typeof bezelMarginX === 'number' && Number.isFinite(bezelMarginX) ? bezelMarginX : wallMarginPx;
  const marginY = typeof bezelMarginY === 'number' && Number.isFinite(bezelMarginY) ? bezelMarginY : wallMarginPx;

  // Compute bounding box that must remain safely inside the logical viewport
  let reqLeft = activeBounds.innerLeft - marginX;
  let reqRight = activeBounds.innerRight + marginX;
  let reqTop = activeBounds.innerTop - marginY;
  let reqBottom = activeBounds.innerBottom + marginY;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b || b.isDead || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    const pad = Math.max(24, b.radius + 18);
    if (b.x - pad < reqLeft) reqLeft = b.x - pad;
    if (b.x + pad > reqRight) reqRight = b.x + pad;
    if (b.y - pad < reqTop) reqTop = b.y - pad;
    if (b.y + pad > reqBottom) reqBottom = b.y + pad;
  }

  const reqW = Math.max(120, reqRight - reqLeft);
  const reqH = Math.max(120, reqBottom - reqTop);

  // Maximum zoom where the required bounding box (active walls + score-pip bezel + balls) still fits cleanly
  const safeFill = clampPhysics(Number.isFinite(viewportFillRatio) ? viewportFillRatio : 0.96, 0.84, 0.98);
  const maxSafeZoomW = (cam.canvasW * safeFill) / reqW;
  const maxSafeZoomH = (cam.canvasH * safeFill) / reqH;
  const isFinisherOverride =
    typeof maxZoomOverride === 'number' &&
    Number.isFinite(maxZoomOverride) &&
    maxZoomOverride > PHYSICS_CONFIG.CAMERA_MAX_ZOOM;
  const zoomCap = isFinisherOverride
    ? Math.min(1.3, maxZoomOverride as number)
    : PHYSICS_CONFIG.CAMERA_MAX_ZOOM;
  const maxSafeZoom = isFinisherOverride
    ? zoomCap
    : clampPhysics(
        Math.min(zoomCap, maxSafeZoomW, maxSafeZoomH),
        1.0,
        zoomCap
      );

  const targetZoom = clampPhysics(
    Number.isFinite(rawTargetZoom) ? rawTargetZoom : 1.0,
    1.0,
    maxSafeZoom
  );

  // During cinematic champion/KO focus override, keep the viewport strictly inside the 1536x864 canvas
  // while letting the camera glide onto the surviving champion without snapping back to full-arena center.
  const halfVisWTarget = cam.canvasW / (2 * Math.max(1, targetZoom));
  const halfVisHTarget = cam.canvasH / (2 * Math.max(1, targetZoom));
  let targetFocusX: number;
  let targetFocusY: number;
  if (focusTrackingOverride) {
    targetFocusX = clampPhysics(
      Number.isFinite(rawTargetFocusX) ? rawTargetFocusX : cam.canvasW * 0.5,
      halfVisWTarget,
      cam.canvasW - halfVisWTarget
    );
    targetFocusY = clampPhysics(
      Number.isFinite(rawTargetFocusY) ? rawTargetFocusY : cam.canvasH * 0.5,
      halfVisHTarget,
      cam.canvasH - halfVisHTarget
    );
  } else {
    // Zero-GC clamp into module-level scratch vector
    clampFocusInto(
      _scratchClampedFocus,
      cam.canvasW,
      cam.canvasH,
      reqLeft,
      reqRight,
      reqTop,
      reqBottom,
      rawTargetFocusX,
      rawTargetFocusY,
      targetZoom
    );
    targetFocusX = _scratchClampedFocus.x;
    targetFocusY = _scratchClampedFocus.y;
  }

  // Sub-step second-order spring integration (2 substeps for unconditional stability)
  const substeps = 2;
  const h = safeDt / substeps;
  const kZoom = focusTrackingOverride
    ? PHYSICS_CONFIG.CAMERA_ZOOM_STIFFNESS * 0.72
    : PHYSICS_CONFIG.CAMERA_ZOOM_STIFFNESS;
  const cZoom = focusTrackingOverride
    ? PHYSICS_CONFIG.CAMERA_ZOOM_DAMPING * 0.92
    : PHYSICS_CONFIG.CAMERA_ZOOM_DAMPING;
  const kPan = focusTrackingOverride
    ? PHYSICS_CONFIG.CAMERA_PAN_STIFFNESS * 0.68
    : PHYSICS_CONFIG.CAMERA_PAN_STIFFNESS;
  const cPan = focusTrackingOverride
    ? PHYSICS_CONFIG.CAMERA_PAN_DAMPING * 0.9
    : PHYSICS_CONFIG.CAMERA_PAN_DAMPING;
  const kShake = PHYSICS_CONFIG.CAMERA_SHAKE_STIFFNESS;
  const cShake = PHYSICS_CONFIG.CAMERA_SHAKE_DAMPING;

  for (let s = 0; s < substeps; s++) {
    // Zoom spring
    const aZoom = (targetZoom - cam.zoom) * kZoom - cam.zoomVel * cZoom;
    cam.zoomVel += aZoom * h;
    cam.zoom += cam.zoomVel * h;

    // Focus pan spring
    const aFx = (targetFocusX - cam.focusX) * kPan - cam.focusVx * cPan;
    const aFy = (targetFocusY - cam.focusY) * kPan - cam.focusVy * cPan;
    cam.focusVx += aFx * h;
    cam.focusVy += aFy * h;
    cam.focusX += cam.focusVx * h;
    cam.focusY += cam.focusVy * h;

    // Screen shake spring + smooth exponential damping envelope returning cleanly to (0, 0)
    if (shakeMult <= 0) {
      cam.shakeX = 0;
      cam.shakeY = 0;
      cam.shakeVx = 0;
      cam.shakeVy = 0;
    } else {
      const expDecay = Math.exp(-cShake * 0.65 * h);
      const aSx = -cam.shakeX * kShake - cam.shakeVx * cShake;
      const aSy = -cam.shakeY * kShake - cam.shakeVy * cShake;
      cam.shakeVx = (cam.shakeVx + aSx * h) * expDecay;
      cam.shakeVy = (cam.shakeVy + aSy * h) * expDecay;
      cam.shakeX = (cam.shakeX + cam.shakeVx * h) * expDecay;
      cam.shakeY = (cam.shakeY + cam.shakeVy * h) * expDecay;
    }
  }

  // Final hard safety clamps & NaN guard
  cam.zoom = clampPhysics(Number.isFinite(cam.zoom) ? cam.zoom : 1.0, 1.0, maxSafeZoom);
  if (focusTrackingOverride) {
    const halfVisW = cam.canvasW / (2 * Math.max(1, cam.zoom));
    const halfVisH = cam.canvasH / (2 * Math.max(1, cam.zoom));
    cam.focusX = clampPhysics(
      Number.isFinite(cam.focusX) ? cam.focusX : cam.canvasW * 0.5,
      halfVisW,
      cam.canvasW - halfVisW
    );
    cam.focusY = clampPhysics(
      Number.isFinite(cam.focusY) ? cam.focusY : cam.canvasH * 0.5,
      halfVisH,
      cam.canvasH - halfVisH
    );
  } else {
    clampFocusInto(
      _scratchClampedFocus,
      cam.canvasW,
      cam.canvasH,
      reqLeft,
      reqRight,
      reqTop,
      reqBottom,
      cam.focusX,
      cam.focusY,
      cam.zoom
    );
    cam.focusX = _scratchClampedFocus.x;
    cam.focusY = _scratchClampedFocus.y;
  }

  const maxShake = Math.max(0, PHYSICS_CONFIG.MAX_SCREEN_SHAKE_PX) * Math.max(0, shakeMult);
  if (!Number.isFinite(cam.shakeX) || !Number.isFinite(cam.shakeY) || maxShake <= 0.01) {
    cam.shakeX = 0;
    cam.shakeY = 0;
    cam.shakeVx = 0;
    cam.shakeVy = 0;
  } else {
    cam.shakeX = clampPhysics(cam.shakeX, -maxShake, maxShake);
    cam.shakeY = clampPhysics(cam.shakeY, -maxShake, maxShake);
    if (Math.hypot(cam.shakeX, cam.shakeY) < 0.08 && Math.hypot(cam.shakeVx, cam.shakeVy) < 0.45) {
      cam.shakeX = 0;
      cam.shakeY = 0;
      cam.shakeVx = 0;
      cam.shakeVy = 0;
    }
  }
}
