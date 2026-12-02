import { useEffect, useRef } from 'react';
import { getArchetypePhysicsProfile } from '../physics/physicsConfig';
import { getBallPowerBadgeInfo } from '../physics/legacyBallSpecs';

export type ArchetypeRoleFilterId =
  | 'all'
  | 'favorites'
  | 'heavy_clash'
  | 'high_curve'
  | 'speedster';

export interface ArchetypeRoleFilterSpec {
  id: ArchetypeRoleFilterId;
  label: string;
  description: string;
}

export const ARCHETYPE_ROLE_FILTER_PILLS: ReadonlyArray<ArchetypeRoleFilterSpec> = [
  {
    id: 'all',
    label: 'All',
    description: 'Show all fighters across the full roster',
  },
  {
    id: 'favorites',
    label: '★ Favorites',
    description: 'Show your pinned favorite fighters',
  },
  {
    id: 'heavy_clash',
    label: 'Heavy Clash',
    description: 'High-mass brawlers and knockback anchors (derived from PHYSICS_CONFIG)',
  },
  {
    id: 'high_curve',
    label: 'High Curve',
    description: 'High Magnus spin and curve-shot specialists (derived from PHYSICS_CONFIG)',
  },
  {
    id: 'speedster',
    label: 'Speedster',
    description: 'High launch velocity and blitz fighters (derived from PHYSICS_CONFIG)',
  },
];

/**
 * Dynamically evaluates whether a ball matches a 1-click role filter pill
 * using its live PHYSICS_CONFIG archetype profile.
 */
export function matchesArchetypeRoleFilter(
  ballId: string,
  roleFilter: ArchetypeRoleFilterId,
  favoriteBallIds: readonly string[] = []
): boolean {
  if (roleFilter === 'all') return true;
  if (roleFilter === 'favorites') return favoriteBallIds.includes(ballId);

  const profile = getArchetypePhysicsProfile(ballId);
  const power = getBallPowerBadgeInfo(ballId, profile);

  if (roleFilter === 'heavy_clash') {
    return profile.massMult >= 1.08 || power.playstyleTag === 'HEAVY';
  }
  if (roleFilter === 'high_curve') {
    return profile.magnusMult >= 1.18 || power.playstyleTag === 'CURVE';
  }
  if (roleFilter === 'speedster') {
    return profile.launchSpeedMult >= 1.05 || power.playstyleTag === 'SPEED';
  }
  return true;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Returns true whenever keyboard focus or event target is inside an editable form field
 * (<input>, <textarea>, <select>, or contentEditable element).
 */
export function isEditableKeyboardTarget(e?: KeyboardEvent | null): boolean {
  if (typeof document === 'undefined') return false;
  const activeEl = document.activeElement as HTMLElement | null;
  const eventTarget = (e?.target as HTMLElement | null) ?? null;
  const checkEl = (el: HTMLElement | null): boolean => {
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  };
  return checkEl(activeEl) || checkEl(eventTarget);
}

/**
 * Provides automatic focus-trapping, Escape / Gamepad B dismissal, and
 * clean focus restoration back to the triggering button when a modal closes.
 */
export function useModalAccessibility(isOpen: boolean, onClose?: () => void) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef<(() => void) | undefined>(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    const triggerEl = document.activeElement as HTMLElement | null;
    const container = modalRef.current;

    const focusInitialTimer = window.setTimeout(() => {
      if (!container) return;
      const preferred =
        container.querySelector<HTMLElement>('[data-nav-default="true"]:not([disabled])') ||
        container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (preferred) {
        preferred.focus();
      } else {
        container.focus();
      }
    }, 16);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableKeyboardTarget(e)) {
        return;
      }
      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab' && container) {
        const focusable = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !container.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    // Edge-debounced Gamepad B / Circle (button 1) dismissal
    let gpRafId = 0;
    let prevBHeld = true;
    const pollGamepadCancel = () => {
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        let anyBHeld = false;
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (pad && pad.connected && pad.buttons[1]?.pressed) {
            anyBHeld = true;
            break;
          }
        }
        if (anyBHeld && !prevBHeld && onCloseRef.current) {
          onCloseRef.current();
          return;
        }
        prevBHeld = anyBHeld;
      }
      gpRafId = requestAnimationFrame(pollGamepadCancel);
    };
    gpRafId = requestAnimationFrame(pollGamepadCancel);

    return () => {
      window.clearTimeout(focusInitialTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (gpRafId) cancelAnimationFrame(gpRafId);
      if (triggerEl && typeof triggerEl.focus === 'function' && document.contains(triggerEl)) {
        try {
          triggerEl.focus();
        } catch {
          // Ignore focus errors if element became hidden
        }
      }
    };
  }, [isOpen]);

  return modalRef;
}
