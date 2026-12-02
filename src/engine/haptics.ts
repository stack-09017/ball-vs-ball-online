/**
 * Lightweight Mobile Haptic Feedback (navigator.vibrate) & HTML5 Gamepad Dual-Rumble Utility.
 * Safely guards unsupported browsers/desktops, honors the player's saved Haptics toggle in
 * Comfort Controls, and throttles rapid multi-bounces so cues feel crisp and never jam queues.
 */
import { stopAllGamepadRumble, triggerGamepadRumble } from './gamepadManager';

let hapticsEnabled = true;
let lastWallHapticMs = 0;
let lastGrazeHapticMs = 0;
let lastWallWhipHapticMs = 0;
let lastBankHapticMs = 0;
let lastImpactHapticMs = 0;
let lastDeadlockHapticMs = 0;
let lastKoHapticMs = 0;

export function isHapticsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  );
}

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = Boolean(enabled);
  if (!hapticsEnabled) {
    if (isHapticsSupported()) {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore cancel errors on restricted contexts
      }
    }
    stopAllGamepadRumble();
  }
}

export function getHapticsEnabled(): boolean {
  return hapticsEnabled;
}

function safeVibrate(pattern: number | number[]): void {
  if (!hapticsEnabled || !isHapticsSupported()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore restricted/unsupported vibration calls silently
  }
}

/** Light Tap (40ms, weakMagnitude: 0.25 on Gamepad; 12ms on mobile) for bumper & wall bounces */
export function triggerWallBounceHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastWallHapticMs < 40) return;
  lastWallHapticMs = now;
  safeVibrate(12);
  triggerGamepadRumble('wall_bounce', 'all');
}

/** Light Tap (40ms, weakMagnitude: 0.25 on Gamepad; 10ms on mobile) for Near-Miss Grazes */
export function triggerNearMissGrazeHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastGrazeHapticMs < 45) return;
  lastGrazeHapticMs = now;
  safeVibrate(10);
  triggerGamepadRumble('near_miss_graze', 'all');
}

/** Medium Thump (80ms, strongMagnitude: 0.5 on Gamepad; 22ms on mobile) for high-speed Wall Whips */
export function triggerWallWhipHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastWallWhipHapticMs < 75) return;
  lastWallWhipHapticMs = now;
  safeVibrate(22);
  triggerGamepadRumble('wall_whip', 'all');
}

/** Crisp 12ms micro-tap when banking off a wall into a Bank Shot multiplier (min 40ms cooldown) */
export function triggerBankShotHaptic(targetSlot: 'all' | 'p1' | 'p2' = 'all'): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastBankHapticMs < 40) return;
  lastBankHapticMs = now;
  safeVibrate(12);
  triggerGamepadRumble('bank_shot', targetSlot);
}

/** Medium Thump (80ms, strongMagnitude: 0.5 on Gamepad; 28ms on mobile) for solid ball-to-ball impacts */
export function triggerHeavyImpactHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastImpactHapticMs < 80) return;
  lastImpactHapticMs = now;
  safeVibrate(28);
  triggerGamepadRumble('heavy_impact', 'all');
}

/** Heavy Surge (160ms, strongMagnitude: 0.9 on Gamepad; [50, 30, 25] on mobile) for round-ending KOs */
export function triggerKoHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastKoHapticMs < 180) return;
  lastKoHapticMs = now;
  safeVibrate([50, 30, 25]);
  triggerGamepadRumble('ko', 'all');
}

let lastDefeatHapticMs = 0;

/** Crisp double-thud defeat haptic pulse ([42, 65, 68] on mobile + staggered dual gamepad thump) when local player is knocked out */
export function triggerDefeatDoubleThudHaptic(): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastDefeatHapticMs < 240) return;
  lastDefeatHapticMs = now;
  safeVibrate([42, 65, 68]);
  triggerGamepadRumble('heavy_impact', 'all');
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      if (hapticsEnabled) {
        triggerGamepadRumble('ko', 'all');
      }
    }, 105);
  }
}

/** Heavy Surge (160ms, strongMagnitude: 0.9 on Gamepad) on Deadlock Clash Break; subtle grind tick during clash */
export function triggerDeadlockRumbleHaptic(isRelease: boolean = false): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (!isRelease && now - lastDeadlockHapticMs < 150) return;
  lastDeadlockHapticMs = now;
  safeVibrate(isRelease ? [20, 25, 45] : 14);
  triggerGamepadRumble(isRelease ? 'deadlock_release' : 'deadlock', 'all');
}

/** Crisp 12ms pulse on Perfect Launch (subtle 10ms click on standard launch lock) */
export function triggerLaunchLockHaptic(
  isPerfect: boolean = false,
  targetSlot: 'all' | 'p1' | 'p2' = 'all'
): void {
  if (!hapticsEnabled) return;
  safeVibrate(isPerfect ? 12 : 10);
  triggerGamepadRumble(isPerfect ? 'perfect_launch' : 'launch_lock', targetSlot);
}

let lastSweetSpotSnapHapticMs = 0;

/** Crisp 12ms haptic tick when entering the ±0.105 rad sweet-spot lock bracket (throttled to avoid edge-sweep chatter) */
export function triggerSweetSpotSnapHaptic(targetSlot: 'all' | 'p1' | 'p2' = 'all'): void {
  if (!hapticsEnabled) return;
  const now = performance.now();
  if (now - lastSweetSpotSnapHapticMs < 140) return;
  lastSweetSpotSnapHapticMs = now;
  safeVibrate(12);
  triggerGamepadRumble('launch_lock', targetSlot);
}

let lastUiTapHapticMs = 0;

/** Subtle 8ms mobile haptic tap on UI button/toggle press (throttled to 35ms) */
export function triggerUiTapHaptic(): void {
  if (!hapticsEnabled) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastUiTapHapticMs < 35) return;
  lastUiTapHapticMs = now;
  safeVibrate(8);
}

