import { safeStorageGetItem, safeStorageRemoveItem, safeStorageSetItem } from './safeStorage';

/**
 * Local-Only "Match Mutators" (Custom Rules for Couch Play).
 * Strictly active in Local Solo, Local 2P, and 4P Bracket modes.
 * 100% disabled and hidden in Online mode and Gauntlet so competitive rules stay untouched.
 */

export type LocalMutatorId = 'turbo' | 'hyperSpin' | 'pinballChaos' | 'suddenDeathStart';

export interface LocalMutatorState {
  turbo: boolean;
  hyperSpin: boolean;
  pinballChaos: boolean;
  suddenDeathStart: boolean;
}

export interface LocalMutatorSpec {
  id: LocalMutatorId;
  label: string;
  shortPill: string;
  emoji: string;
  description: string;
  activeClass: string;
  pillClass: string;
}

export const DEFAULT_LOCAL_MUTATORS: Readonly<LocalMutatorState> = {
  turbo: false,
  hyperSpin: false,
  pinballChaos: false,
  suddenDeathStart: false,
};

export const LOCAL_MUTATOR_SPECS: readonly LocalMutatorSpec[] = [
  {
    id: 'turbo',
    label: 'Turbo',
    shortPill: '1.2× TURBO',
    emoji: '⚡',
    description: 'Scales launch & top velocity by 1.2× for high-octane rallies.',
    activeClass:
      'bg-cyan-500/25 text-cyan-200 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.3)]',
    pillClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60',
  },
  {
    id: 'hyperSpin',
    label: 'Hyper Spin',
    shortPill: '1.4× SPIN',
    emoji: '🌀',
    description: 'Amplifies Magnus curve force by 1.4× for wild trick shots.',
    activeClass:
      'bg-violet-500/25 text-violet-200 border-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.3)]',
    pillClass: 'bg-violet-500/20 text-violet-200 border-violet-400/60',
  },
  {
    id: 'pinballChaos',
    label: 'Pinball Chaos',
    shortPill: 'PINBALL+',
    emoji: '🎱',
    description: 'Boosts bumper restitution for rapid-fire bank chains.',
    activeClass:
      'bg-amber-500/25 text-amber-200 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.3)]',
    pillClass: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
  },
  {
    id: 'suddenDeathStart',
    label: 'Sudden Death Start',
    shortPill: 'SD START',
    emoji: '🔥',
    description: 'Starts every round immediately with the contracting perimeter active.',
    activeClass:
      'bg-rose-500/25 text-rose-200 border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.3)]',
    pillClass: 'bg-rose-500/20 text-rose-200 border-rose-400/60',
  },
];

const LOCAL_MUTATORS_STORAGE_KEY = 'bvb_local_mutators_v1';

export function loadLocalMutators(): LocalMutatorState {
  try {
    const raw = safeStorageGetItem(LOCAL_MUTATORS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_MUTATORS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_LOCAL_MUTATORS };
    return {
      turbo: Boolean(parsed.turbo),
      hyperSpin: Boolean(parsed.hyperSpin),
      pinballChaos: Boolean(parsed.pinballChaos),
      suddenDeathStart: Boolean(parsed.suddenDeathStart),
    };
  } catch {
    return { ...DEFAULT_LOCAL_MUTATORS };
  }
}

export function saveLocalMutators(state: LocalMutatorState): void {
  try {
    safeStorageSetItem(LOCAL_MUTATORS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/security errors
  }
}

export function resetLocalMutators(): LocalMutatorState {
  safeStorageRemoveItem(LOCAL_MUTATORS_STORAGE_KEY);
  return { ...DEFAULT_LOCAL_MUTATORS };
}

export function hasAnyActiveLocalMutator(state: LocalMutatorState | undefined | null): boolean {
  if (!state) return false;
  return Boolean(
    state.turbo || state.hyperSpin || state.pinballChaos || state.suddenDeathStart
  );
}

export function getActiveLocalMutatorSpecs(
  state: LocalMutatorState | undefined | null
): LocalMutatorSpec[] {
  if (!state) return [];
  return LOCAL_MUTATOR_SPECS.filter((spec) => Boolean(state[spec.id]));
}
