/**
 * Safe localStorage wrapper with automatic in-memory fallback.
 * Prevents crashes in strict incognito windows, blocked third-party storage,
 * or sandboxed iframes where accessing `window.localStorage` throws SecurityError.
 */

const memoryFallback = new Map<string, string>();

function getNativeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

export function safeStorageGetItem(key: string): string | null {
  try {
    const storage = getNativeStorage();
    if (storage) {
      const value = storage.getItem(key);
      if (value !== null) {
        memoryFallback.set(key, value);
        return value;
      }
    }
  } catch {
    // Fall through to in-memory fallback
  }
  return memoryFallback.has(key) ? memoryFallback.get(key)! : null;
}

export function safeStorageSetItem(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    const storage = getNativeStorage();
    if (storage) {
      storage.setItem(key, value);
    }
  } catch {
    // QuotaExceededError / SecurityError — safely retained in memoryFallback
  }
}

export function safeStorageRemoveItem(key: string): void {
  memoryFallback.delete(key);
  try {
    const storage = getNativeStorage();
    if (storage) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage restriction errors
  }
}
