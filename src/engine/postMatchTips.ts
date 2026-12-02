import { safeStorageGetItem, safeStorageSetItem } from './safeStorage';

/**
 * Contextual 1-line post-match coaching micro-tip selector.
 * Driven strictly by client-side telemetry; rotates smoothly across matches.
 */

export interface PostMatchTipTelemetry {
  perfectLaunches?: number;
  bestBankChain?: number;
  isLocalWinner: boolean;
  scoreDiff: number;
  collisions: number;
  usedCurve?: boolean;
}

const TIP_ROTATION_KEY = 'bvb_tip_idx_v1';

const PERFECT_LAUNCH_TIPS = [
  'Tip: Lock in while the aim ring flashes green for bonus launch speed & impact weight.',
  'Tip: Time your release inside the emerald sweet-spot window to win the opening clash.',
];

const BANK_CHAIN_TIPS = [
  'Tip: Ricochet off arena corners or gold bumpers before hitting rivals to stack ×N Bank Chain damage.',
  'Tip: Angle shots off the side walls first — each clean bounce charges your Bank Chain multiplier.',
];

const CLOSE_LOSS_TIPS = [
  'Tip: Hold Shift or drag sideways during Launch Phase to bend a Magnus curve around center bumpers.',
  'Tip: Press Q / Guard Parry right before heavy head-on clashes to flip momentum cleanly.',
];

const DEADLOCK_AND_CONTROL_TIPS = [
  'Tip: When edges lock in a Deadlock Clash, mash Space or tap rapidly to win the pushback burst.',
  'Tip: Save your Quick Dash (Shift / O) to dodge mid-rally hazards or finish low-HP opponents.',
  'Tip: High-speed grazes recharge pace cleanly — chain wall banks into active abilities for surprise KOs.',
];

export function selectPostMatchMicroTip(telemetry: PostMatchTipTelemetry): string {
  const candidates: string[] = [];

  if ((telemetry.perfectLaunches ?? 0) === 0) {
    candidates.push(...PERFECT_LAUNCH_TIPS);
  }
  if ((telemetry.bestBankChain ?? 0) < 2) {
    candidates.push(...BANK_CHAIN_TIPS);
  }
  if (!telemetry.isLocalWinner && Math.abs(telemetry.scoreDiff) <= 1) {
    candidates.push(...CLOSE_LOSS_TIPS);
  }
  if (!telemetry.usedCurve && telemetry.collisions >= 2) {
    candidates.push(CLOSE_LOSS_TIPS[0]);
  }
  if (candidates.length === 0) {
    candidates.push(...DEADLOCK_AND_CONTROL_TIPS, ...BANK_CHAIN_TIPS);
  }

  let idx = 0;
  try {
    const raw = safeStorageGetItem(TIP_ROTATION_KEY);
    const parsed = raw !== null ? parseInt(raw, 10) : 0;
    idx = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    safeStorageSetItem(TIP_ROTATION_KEY, String((idx + 1) % 997));
  } catch {
    idx = 0;
  }

  return candidates[idx % candidates.length];
}
