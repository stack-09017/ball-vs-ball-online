import { safeStorageGetItem, safeStorageRemoveItem, safeStorageSetItem } from './safeStorage';

export type SkillDrillId = 'curve_master' | 'pinball_architect' | 'launch_rhythm';

export interface SkillDrillSpec {
  id: SkillDrillId;
  title: string;
  badge: string;
  goalSummary: string;
  hint: string;
  timeLimitSec: number;
  targetCount: number;
}

export const SKILL_DRILL_SPECS: readonly SkillDrillSpec[] = [
  {
    id: 'curve_master',
    title: 'Curve Master',
    badge: 'MAGNUS BEND',
    goalSummary: 'Curve around the center bumper into the right target ring.',
    hint: 'Add side-spin before locking so the arc bends cleanly past center.',
    timeLimitSec: 30,
    targetCount: 1,
  },
  {
    id: 'pinball_architect',
    title: 'Pinball Architect',
    badge: '3× BANK CHAIN',
    goalSummary: 'Ricochet off 3 surfaces in a single shot.',
    hint: 'Thread into the bumper cluster at a steep angle for fast multi-banks.',
    timeLimitSec: 30,
    targetCount: 3,
  },
  {
    id: 'launch_rhythm',
    title: 'Launch Rhythm',
    badge: '3× SWEET SPOT',
    goalSummary: 'Hit 3 consecutive Perfect Launches inside 30s.',
    hint: 'Lock right as the sweeping reticle flashes gold in the center band.',
    timeLimitSec: 30,
    targetCount: 3,
  },
];

const SKILL_DRILLS_KEY = 'bvb_skill_drills_v1';
const VALID_DRILL_IDS = new Set<SkillDrillId>([
  'curve_master',
  'pinball_architect',
  'launch_rhythm',
]);

export function loadCompletedSkillDrills(): SkillDrillId[] {
  try {
    const raw = safeStorageGetItem(SKILL_DRILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<SkillDrillId>();
    const out: SkillDrillId[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && VALID_DRILL_IDS.has(item as SkillDrillId)) {
        const id = item as SkillDrillId;
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function markSkillDrillCompleted(id: SkillDrillId): SkillDrillId[] {
  const current = loadCompletedSkillDrills();
  if (current.includes(id)) return current;
  const next = [...current, id];
  try {
    safeStorageSetItem(SKILL_DRILLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/security errors
  }
  return next;
}

export function resetSkillDrillProgress(): SkillDrillId[] {
  safeStorageRemoveItem(SKILL_DRILLS_KEY);
  return [];
}
