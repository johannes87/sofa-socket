type NativeStore = {
  postMessage(message: { key: string; value: string }): void;
};

/** The page's window, with what macos/main.js adds to it in the app. */
type AppWindow = Window & {
  __kodiSaved?: Record<string, unknown>;
  webkit?: { messageHandlers?: { kodiStore?: NativeStore } };
};

/**
 * Remembers values such as the Kodi address. In the Mac app the app stores them
 * (macos/main.js injects window.__kodiSaved and receives "kodiStore" messages);
 * in a browser localStorage is used.
 */
export class Settings {
  #saved: Record<string, unknown>;
  #native: NativeStore | undefined;

  constructor(win: AppWindow = window) {
    this.#saved = win.__kodiSaved || {};
    this.#native = win.webkit?.messageHandlers?.kodiStore;
  }

  /** The stored value, or fallback when nothing is stored. */
  get(key: string, fallback: string): string {
    if (this.#saved[key] !== undefined && this.#saved[key] !== null)
      return String(this.#saved[key]);
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  }

  set(key: string, value: string): void {
    this.#saved[key] = String(value);
    try {
      if (this.#native) this.#native.postMessage({ key, value: String(value) });
    } catch {
      /* ignore */
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }
}
