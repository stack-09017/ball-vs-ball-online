/**
 * Zero-dependency 2D spatial menu focus navigator for full Keyboard (Arrow Keys / WASD + Enter / Esc)
 * and Gamepad (D-Pad / Stick + A / B) arcade-cabinet navigation across all menus, draft grids,
 * pause overlays, and post-match quick-swap strips.
 */

export type MenuNavDirection = 'up' | 'down' | 'left' | 'right';

const PRIORITY_CONTAINER_IDS = [
  'controls-cheat-sheet-modal',
  'fair-play-modal',
  'leaderboard-modal',
  'auth-overlay',
  'local-pause-overlay',
  'tab-pause-resume-overlay',
  'post-round-overlay',
  'emote-wheel-overlay',
  'lobby-character-select',
  'character-select',
  'library-screen',
  'main-menu',
  'splash-screen',
];

const FOCUSABLE_SELECTOR = [
  'button:not(:disabled):not([aria-hidden="true"])',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="radio"]:not(:disabled):not([aria-hidden="true"])',
  'select:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'a[href]',
].join(',');

export function isElementActuallyVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;
  if (el.closest('.view-hidden')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function getActiveMenuContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  for (let i = 0; i < PRIORITY_CONTAINER_IDS.length; i++) {
    const el = document.getElementById(PRIORITY_CONTAINER_IDS[i]);
    if (el && isElementActuallyVisible(el)) {
      return el;
    }
  }
  return null;
}

export function getFocusableControls(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const out: HTMLElement[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (isElementActuallyVisible(node)) {
      out.push(node);
    }
  }
  return out;
}

export function setInputModality(modality: 'keyboard' | 'gamepad' | 'pointer'): void {
  if (typeof document === 'undefined') return;
  if (modality === 'gamepad') {
    document.documentElement.setAttribute('data-input-modality', 'gamepad');
  } else {
    document.documentElement.removeAttribute('data-input-modality');
  }
}

export function focusElementForMenu(el: HTMLElement | null): void {
  if (!el) return;
  try {
    el.focus({ preventScroll: false });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch {
    // ignore focus errors on detached elements
  }
}

export function focusFirstMenuControl(container: HTMLElement | null): HTMLElement | null {
  if (!container) return null;
  const controls = getFocusableControls(container);
  if (controls.length === 0) return null;
  const target =
    controls.find((c) => c.dataset.navDefault === 'true') ||
    controls.find((c) => c.id === 'post-match-play-again-btn') ||
    controls[0];
  focusElementForMenu(target);
  return target;
}

export function isTextInputFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  if (active.isContentEditable) return true;
  const tag = active.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = ((active as HTMLInputElement).type || 'text').toLowerCase();
    return inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'button' && inputType !== 'submit';
  }
  return false;
}

/**
 * If focus is currently on a `<input type="range">` or `<select>`, left/right arrows can adjust the range cleanly.
 */
export function tryAdjustFocusedRange(dir: MenuNavDirection): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active || active.tagName.toUpperCase() !== 'INPUT') return false;
  const input = active as HTMLInputElement;
  if (input.type.toLowerCase() !== 'range') return false;
  if (dir !== 'left' && dir !== 'right') return false;

  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const step = Number(input.step || 1) || 1;
  const cur = Number(input.value || 0);
  const next = Math.max(min, Math.min(max, cur + (dir === 'right' ? step : -step)));
  if (next === cur) return true;

  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(input, String(next));
  } else {
    input.value = String(next);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/**
 * Moves focus to the spatially closest interactive control inside `container` in `direction`.
 */
export function navigateMenuFocus(
  container: HTMLElement | null,
  direction: MenuNavDirection
): HTMLElement | null {
  if (!container) return null;
  const controls = getFocusableControls(container);
  if (controls.length === 0) return null;

  const activeEl = document.activeElement as HTMLElement | null;
  const activeIdx = activeEl ? controls.indexOf(activeEl) : -1;

  if (activeIdx < 0 || !activeEl) {
    const preferred =
      controls.find((c) => c.dataset.navDefault === 'true') ||
      controls.find((c) => c.getAttribute('aria-checked') === 'true') ||
      controls[0];
    focusElementForMenu(preferred);
    return preferred;
  }

  const originRect = activeEl.getBoundingClientRect();
  const ox = originRect.left + originRect.width * 0.5;
  const oy = originRect.top + originRect.height * 0.5;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < controls.length; i++) {
    if (i === activeIdx) continue;
    const cand = controls[i];
    const rect = cand.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = cx - ox;
    const dy = cy - oy;

    let primary = 0;
    let secondary = 0;
    if (direction === 'right') {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'left') {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'down') {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Strongly favor candidates aligned on the same row/column before jumping diagonally
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestEl = cand;
    }
  }

  // Fallback linear wrap for left/right across grid rows or vertical list wrap
  if (!bestEl) {
    if (direction === 'right' || direction === 'down') {
      bestEl = controls[(activeIdx + 1) % controls.length];
    } else {
      bestEl = controls[(activeIdx - 1 + controls.length) % controls.length];
    }
  }

  focusElementForMenu(bestEl);
  return bestEl;
}

export function activateFocusedMenuElement(container: HTMLElement | null): boolean {
  if (!container) return false;
  const activeEl = document.activeElement as HTMLElement | null;
  if (activeEl && container.contains(activeEl) && isElementActuallyVisible(activeEl)) {
    const tag = activeEl.tagName.toUpperCase();
    if (tag === 'INPUT') {
      const inputType = ((activeEl as HTMLInputElement).type || 'text').toLowerCase();
      if (inputType === 'checkbox' || inputType === 'radio' || inputType === 'button' || inputType === 'submit') {
        activeEl.click();
        return true;
      }
      return false;
    }
    if (tag === 'SELECT') {
      activeEl.focus();
      return true;
    }
    activeEl.click();
    return true;
  }
  const focused = focusFirstMenuControl(container);
  if (focused) {
    focused.click();
    return true;
  }
  return false;
}
