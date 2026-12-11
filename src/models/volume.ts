import type { KodiConnection } from "../connection.ts";
import { Emitter } from "../emitter.ts";

/**
 * Kodi's volume (0…100) and mute state. Follows Application.OnVolumeChanged. No DOM access.
 * Events: "change" whenever volume or muted changed.
 */
export class Volume extends Emitter<{ change: undefined }> {
  volume: number | null = null; // null until Kodi reported it
  muted: boolean | null = null;
  #conn: KodiConnection;

  constructor(conn: KodiConnection) {
    super();
    this.#conn = conn;
    conn.on("notification", (e) => {
      const { method, params } = e.detail;
      if (method === "Application.OnVolumeChanged" && params.data)
        this.update(params.data.volume, params.data.muted);
    });
  }

  /**
   * Takes values reported by Kodi: volume a number 0…100, muted a boolean. Missing values or
   * values of another type keep the old state.
   */
  update(volume?: unknown, muted?: unknown): void {
    if (typeof volume === "number") this.volume = volume;
    if (typeof muted === "boolean") this.muted = muted;
    this.emit("change");
  }

  /** volume: 0…100 */
  set(volume: number) {
    return this.#conn.call("Application.SetVolume", { volume });
  }
  up() {
    return this.#conn.call("Application.SetVolume", { volume: "increment" });
  }
  down() {
    return this.#conn.call("Application.SetVolume", { volume: "decrement" });
  }
  toggleMute() {
    return this.#conn.call("Application.SetMute", { mute: "toggle" });
  }
}
