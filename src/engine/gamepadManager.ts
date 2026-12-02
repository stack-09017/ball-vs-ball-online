/**
 * Zero-dependency, zero-GC HTML5 Gamepad API input & dual-rumble manager.
 * Polls navigator.getGamepads() inside the frontend rAF loop with clean
 * button-down edge debouncing so holding A / Cross or RT / R2 never double-fires.
 * Supports 1 controller in Solo/Online and 2 controllers seamlessly in Local 2P Hotseat.
 */

export type GamepadRumblePreset =
  | 'launch_lock'
  | 'perfect_launch'
  | 'bank_shot'
  | 'wall_bounce'
  | 'near_miss_graze'
  | 'wall_whip'
  | 'heavy_impact'
  | 'deadlock'
  | 'deadlock_release'
  | 'ko';

export interface GamepadPollResult {
  p1LockTriggered: boolean;
  p2LockTriggered: boolean;
  p1CurveHeld: boolean;
  p2CurveHeld: boolean;
  pauseTriggered: boolean;
  connectedCount: number;
}

export interface GamepadMenuNavResult {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  connectedCount: number;
}

interface GamepadHapticActuatorLike {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    }
  ) => Promise<string> | void;
  reset?: () => Promise<string> | void;
}

function getActuator(pad: Gamepad): GamepadHapticActuatorLike | null {
  const maybe = (pad as unknown as { vibrationActuator?: GamepadHapticActuatorLike | null }).vibrationActuator;
  return maybe ?? null;
}

const MAX_GAMEPAD_SLOTS = 4;

// Pre-allocated state buffers (zero per-frame heap allocations in the 60-120Hz rAF loop)
const prevLockPressed: boolean[] = [false, false, false, false];
const prevStartPressed: boolean[] = [false, false, false, false];
const activePadIndices: number[] = [-1, -1, -1, -1];
let activePadCount = 0;

const _pollResult: GamepadPollResult = {
  p1LockTriggered: false,
  p2LockTriggered: false,
  p1CurveHeld: false,
  p2CurveHeld: false,
  pauseTriggered: false,
  connectedCount: 0,
};

// Pre-allocated menu navigation debounce state (D-Pad + Left Stick + A/B)
const _menuNavResult: GamepadMenuNavResult = {
  up: false,
  down: false,
  left: false,
  right: false,
  confirm: false,
  back: false,
  connectedCount: 0,
};
let prevMenuConfirmHeld = false;
let prevMenuBackHeld = false;
let heldMenuDirMask = 0; // bitmask: 1=up, 2=down, 4=left, 8=right
let nextMenuDirRepeatAtMs = 0;
const MENU_REPEAT_INITIAL_MS = 320;
const MENU_REPEAT_STEP_MS = 145;

const lastRumbleByPreset: Record<GamepadRumblePreset, number> = {
  launch_lock: 0,
  perfect_launch: 0,
  bank_shot: 0,
  wall_bounce: 0,
  near_miss_graze: 0,
  wall_whip: 0,
  heavy_impact: 0,
  deadlock: 0,
  deadlock_release: 0,
  ko: 0,
};

const RUMBLE_CONFIG: Record<
  GamepadRumblePreset,
  { duration: number; weak: number; strong: number; minIntervalMs: number }
> = {
  launch_lock: { duration: 40, weak: 0.25, strong: 0.1, minIntervalMs: 55 },
  perfect_launch: { duration: 80, weak: 0.45, strong: 0.5, minIntervalMs: 75 },
  // Light Tap: Bumper bounces & Near-Miss Grazes (weakMagnitude: 0.25, 40ms)
  wall_bounce: { duration: 40, weak: 0.25, strong: 0.0, minIntervalMs: 40 },
  near_miss_graze: { duration: 40, weak: 0.25, strong: 0.0, minIntervalMs: 45 },
  // Medium Thump: Solid ball-to-ball impacts & Wall Whips (strongMagnitude: 0.5, 80ms)
  wall_whip: { duration: 80, weak: 0.25, strong: 0.5, minIntervalMs: 75 },
  bank_shot: { duration: 80, weak: 0.35, strong: 0.5, minIntervalMs: 75 },
  heavy_impact: { duration: 80, weak: 0.35, strong: 0.5, minIntervalMs: 80 },
  deadlock: { duration: 80, weak: 0.35, strong: 0.5, minIntervalMs: 150 },
  // Heavy Surge: Deadlock Clash breaks & round-ending KOs (strongMagnitude: 0.9, 160ms)
  deadlock_release: { duration: 160, weak: 0.65, strong: 0.9, minIntervalMs: 140 },
  ko: { duration: 160, weak: 0.75, strong: 0.9, minIntervalMs: 180 },
};

const queuedRumbleTimers: number[] = [];

function clearQueuedRumbleTimers(): void {
  if (typeof window === 'undefined') {
    queuedRumbleTimers.length = 0;
    return;
  }
  for (let i = 0; i < queuedRumbleTimers.length; i++) {
    window.clearTimeout(queuedRumbleTimers[i]);
  }
  queuedRumbleTimers.length = 0;
}

function fireDualRumbleOnPads(
  duration: number,
  weakMagnitude: number,
  strongMagnitude: number,
  targetSlot: 'all' | 'p1' | 'p2'
): void {
  const pads = readRawGamepads();
  if (!pads) return;
  const maxCheck = Math.min(MAX_GAMEPAD_SLOTS, pads.length);
  let logicalSlot = 0;

  for (let i = 0; i < maxCheck; i++) {
    const pad = pads[i];
    if (!pad || !pad.connected) continue;
    const curLogical = logicalSlot++;
    if (targetSlot === 'p1' && curLogical !== 0) continue;
    if (targetSlot === 'p2' && curLogical !== 1) continue;

    const actuator = getActuator(pad);
    if (actuator && typeof actuator.playEffect === 'function') {
      try {
        const maybePromise = actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          weakMagnitude,
          strongMagnitude,
        });
        if (maybePromise && typeof (maybePromise as Promise<string>).catch === 'function') {
          (maybePromise as Promise<string>).catch(() => {
            // Ignore unsupported actuator rejection silently
          });
        }
      } catch {
        // Ignore restricted/unsupported controller rumble errors silently
      }
    }
  }
}

function readRawGamepads(): (Gamepad | null)[] | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  try {
    const pads = navigator.getGamepads();
    return pads ? (pads as unknown as (Gamepad | null)[]) : null;
  } catch {
    return null;
  }
}

function isLockButtonDown(pad: Gamepad): boolean {
  const buttons = pad.buttons;
  if (!buttons || buttons.length === 0) return false;
  // Standard mapping: buttons[0] = A (Xbox) / Cross (PS), buttons[7] = RT / R2
  const aBtn = buttons[0];
  if (aBtn && (aBtn.pressed || aBtn.value > 0.5)) return true;
  const rtBtn = buttons[7];
  if (rtBtn && (rtBtn.pressed || rtBtn.value > 0.45)) return true;
  return false;
}

function isCurveButtonHeld(pad: Gamepad): boolean {
  const buttons = pad.buttons;
  if (!buttons || buttons.length === 0) return false;
  // LB/L1 (4), RB/R1 (5), or LT/L2 (6) adds Magnus Curveball spin on launch lock
  const lb = buttons[4];
  if (lb && (lb.pressed || lb.value > 0.5)) return true;
  const rb = buttons[5];
  if (rb && (rb.pressed || rb.value > 0.5)) return true;
  const lt = buttons[6];
  if (lt && (lt.pressed || lt.value > 0.45)) return true;
  return false;
}

function isStartButtonDown(pad: Gamepad): boolean {
  const buttons = pad.buttons;
  if (!buttons || buttons.length <= 9) return false;
  // Standard mapping: buttons[9] = Start / Options / Menu
  const startBtn = buttons[9];
  return Boolean(startBtn && (startBtn.pressed || startBtn.value > 0.5));
}

/**
 * Resets rising-edge debounce latches so buttons held across round transitions never double-fire.
 */
export function resetGamepadEdgeState(): void {
  for (let i = 0; i < MAX_GAMEPAD_SLOTS; i++) {
    prevLockPressed[i] = false;
    prevStartPressed[i] = false;
    activePadIndices[i] = -1;
  }
  activePadCount = 0;
  _pollResult.p1LockTriggered = false;
  _pollResult.p2LockTriggered = false;
  _pollResult.p1CurveHeld = false;
  _pollResult.p2CurveHeld = false;
  _pollResult.pauseTriggered = false;
  _pollResult.connectedCount = 0;
  // Also latch current menu button state as held if reset happens mid-press so held A doesn't re-fire in match
  prevMenuConfirmHeld = false;
  prevMenuBackHeld = false;
  heldMenuDirMask = 0;
  nextMenuDirRepeatAtMs = 0;
}

/**
 * Polls connected Gamepads for arcade-cabinet menu navigation:
 * D-Pad (buttons 12..15) + Left Stick (axes 0..1) with crisp auto-repeat,
 * A / Cross (button 0) = Confirm, B / Circle (button 1) = Back / Cancel.
 */
export function pollGamepadMenuNavigation(nowMs: number = performance.now()): GamepadMenuNavResult {
  _menuNavResult.up = false;
  _menuNavResult.down = false;
  _menuNavResult.left = false;
  _menuNavResult.right = false;
  _menuNavResult.confirm = false;
  _menuNavResult.back = false;
  _menuNavResult.connectedCount = 0;

  const pads = readRawGamepads();
  if (!pads) {
    prevMenuConfirmHeld = false;
    prevMenuBackHeld = false;
    heldMenuDirMask = 0;
    return _menuNavResult;
  }

  let dirMask = 0;
  let confirmHeld = false;
  let backHeld = false;
  let connected = 0;
  const maxCheck = Math.min(MAX_GAMEPAD_SLOTS, pads.length);

  for (let i = 0; i < maxCheck; i++) {
    const pad = pads[i];
    if (!pad || !pad.connected) continue;
    connected++;

    const btns = pad.buttons;
    const axes = pad.axes;
    const axisX = axes && axes.length > 0 ? axes[0] : 0;
    const axisY = axes && axes.length > 1 ? axes[1] : 0;

    if ((btns?.[12]?.pressed) || axisY < -0.52) dirMask |= 1;
    if ((btns?.[13]?.pressed) || axisY > 0.52) dirMask |= 2;
    if ((btns?.[14]?.pressed) || axisX < -0.52) dirMask |= 4;
    if ((btns?.[15]?.pressed) || axisX > 0.52) dirMask |= 8;

    if (btns?.[0] && (btns[0].pressed || btns[0].value > 0.5)) confirmHeld = true;
    if (btns?.[1] && (btns[1].pressed || btns[1].value > 0.5)) backHeld = true;
  }

  _menuNavResult.connectedCount = connected;
  if (connected === 0) {
    prevMenuConfirmHeld = false;
    prevMenuBackHeld = false;
    heldMenuDirMask = 0;
    return _menuNavResult;
  }

  if (confirmHeld && !prevMenuConfirmHeld) {
    _menuNavResult.confirm = true;
  }
  prevMenuConfirmHeld = confirmHeld;

  if (backHeld && !prevMenuBackHeld) {
    _menuNavResult.back = true;
  }
  prevMenuBackHeld = backHeld;

  if (dirMask !== 0) {
    if (dirMask !== heldMenuDirMask) {
      // Fresh direction press
      const newBits = dirMask & ~heldMenuDirMask;
      const fireBits = newBits !== 0 ? newBits : dirMask;
      _menuNavResult.up = (fireBits & 1) !== 0;
      _menuNavResult.down = (fireBits & 2) !== 0;
      _menuNavResult.left = (fireBits & 4) !== 0;
      _menuNavResult.right = (fireBits & 8) !== 0;
      heldMenuDirMask = dirMask;
      nextMenuDirRepeatAtMs = nowMs + MENU_REPEAT_INITIAL_MS;
    } else if (nowMs >= nextMenuDirRepeatAtMs) {
      _menuNavResult.up = (dirMask & 1) !== 0;
      _menuNavResult.down = (dirMask & 2) !== 0;
      _menuNavResult.left = (dirMask & 4) !== 0;
      _menuNavResult.right = (dirMask & 8) !== 0;
      nextMenuDirRepeatAtMs = nowMs + MENU_REPEAT_STEP_MS;
    }
  } else {
    heldMenuDirMask = 0;
  }

  return _menuNavResult;
}

/**
 * Polls connected HTML5 Gamepads once per animation frame (zero heap allocations).
 * - Solo / vs Bot / Online: first connected controller drives the local player.
 * - Local 2P Hotseat: controller #1 drives P1, controller #2 drives P2 seamlessly.
 */
export function pollGamepads(isLocal2P: boolean, localIsP1: boolean): GamepadPollResult {
  _pollResult.p1LockTriggered = false;
  _pollResult.p2LockTriggered = false;
  _pollResult.p1CurveHeld = false;
  _pollResult.p2CurveHeld = false;
  _pollResult.pauseTriggered = false;
  _pollResult.connectedCount = 0;
  activePadCount = 0;

  const pads = readRawGamepads();
  if (!pads) {
    for (let i = 0; i < MAX_GAMEPAD_SLOTS; i++) {
      prevLockPressed[i] = false;
      prevStartPressed[i] = false;
      activePadIndices[i] = -1;
    }
    return _pollResult;
  }

  const maxCheck = Math.min(MAX_GAMEPAD_SLOTS, pads.length);
  for (let i = 0; i < maxCheck; i++) {
    const pad = pads[i];
    if (!pad || !pad.connected) {
      prevLockPressed[i] = false;
      prevStartPressed[i] = false;
      continue;
    }

    const logicalSlot = activePadCount;
    activePadIndices[logicalSlot] = i;
    activePadCount++;

    const pressedNow = isLockButtonDown(pad);
    const risingEdge = pressedNow && !prevLockPressed[i];
    prevLockPressed[i] = pressedNow;
    const startNow = isStartButtonDown(pad);
    if (startNow && !prevStartPressed[i]) {
      _pollResult.pauseTriggered = true;
    }
    prevStartPressed[i] = startNow;
    const curveHeld = isCurveButtonHeld(pad);

    if (isLocal2P) {
      if (logicalSlot === 0) {
        if (risingEdge) _pollResult.p1LockTriggered = true;
        if (curveHeld) _pollResult.p1CurveHeld = true;
      } else if (logicalSlot === 1) {
        if (risingEdge) _pollResult.p2LockTriggered = true;
        if (curveHeld) _pollResult.p2CurveHeld = true;
      }
    } else if (logicalSlot === 0) {
      if (localIsP1) {
        if (risingEdge) _pollResult.p1LockTriggered = true;
        if (curveHeld) _pollResult.p1CurveHeld = true;
      } else {
        if (risingEdge) _pollResult.p2LockTriggered = true;
        if (curveHeld) _pollResult.p2CurveHeld = true;
      }
    }
  }

  // Clear unused slots so stale disconnects reset cleanly
  for (let i = maxCheck; i < MAX_GAMEPAD_SLOTS; i++) {
    prevLockPressed[i] = false;
    prevStartPressed[i] = false;
  }
  for (let i = activePadCount; i < MAX_GAMEPAD_SLOTS; i++) {
    activePadIndices[i] = -1;
  }

  _pollResult.connectedCount = activePadCount;
  return _pollResult;
}

export function getConnectedGamepadCount(): number {
  const pads = readRawGamepads();
  if (!pads) return 0;
  let count = 0;
  const maxCheck = Math.min(MAX_GAMEPAD_SLOTS, pads.length);
  for (let i = 0; i < maxCheck; i++) {
    if (pads[i]?.connected) count++;
  }
  return count;
}

/**
 * Triggers a brief, crisp differentiated dual-rumble pulse on connected gamepads via vibrationActuator.
 * Caller (haptics.ts) enforces the player's Haptics toggle in Comfort Controls.
 */
export function triggerGamepadRumble(
  preset: GamepadRumblePreset,
  targetSlot: 'all' | 'p1' | 'p2' = 'all'
): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cfg = RUMBLE_CONFIG[preset];
  if (!cfg || now - lastRumbleByPreset[preset] < cfg.minIntervalMs) return;

  const pads = readRawGamepads();
  if (!pads) return;

  lastRumbleByPreset[preset] = now;
  fireDualRumbleOnPads(cfg.duration, cfg.weak, cfg.strong, targetSlot);

  // Differentiated multi-pulse patterns for Deadlock Clash Break ([20, 25, 45]) & KO Shatter ([50, 30, 25])
  if (typeof window !== 'undefined') {
    if (preset === 'deadlock_release') {
      const tid = window.setTimeout(() => {
        fireDualRumbleOnPads(45, 0.9, 1.0, targetSlot);
      }, 45);
      queuedRumbleTimers.push(tid);
    } else if (preset === 'ko') {
      const tid = window.setTimeout(() => {
        fireDualRumbleOnPads(28, 0.45, 0.55, targetSlot);
      }, 80);
      queuedRumbleTimers.push(tid);
    }
  }
}

/**
 * Immediately stops any active dual-rumble effect on all connected controllers.
 */
export function stopAllGamepadRumble(): void {
  clearQueuedRumbleTimers();
  const pads = readRawGamepads();
  if (!pads) return;
  const maxCheck = Math.min(MAX_GAMEPAD_SLOTS, pads.length);
  for (let i = 0; i < maxCheck; i++) {
    const pad = pads[i];
    if (!pad || !pad.connected) continue;
    const actuator = getActuator(pad);
    if (actuator && typeof actuator.reset === 'function') {
      try {
        const p = actuator.reset();
        if (p && typeof (p as Promise<string>).catch === 'function') {
          (p as Promise<string>).catch(() => {});
        }
      } catch {
        // Ignore reset failures
      }
    }
  }
}
