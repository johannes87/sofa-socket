import type { KodiConnection } from "../connection.ts";

/** Navigation and other one-shot commands: arrows, OK, menus, text input, fullscreen. No DOM access. */
export class Remote {
  #conn: KodiConnection;
  constructor(conn: KodiConnection) {
    this.#conn = conn;
  }

  /** name: "Up", "Down", "Left", "Right", "Select", "Back", "Home", "Info", "ContextMenu", "ShowOSD", … */
  input(name: string) {
    return this.#conn.call(`Input.${name}`);
  }
  /** Types into an on-screen keyboard that is open in Kodi. */
  sendText(text: string) {
    return this.#conn.call("Input.SendText", { text, done: true });
  }
  toggleFullscreen() {
    return this.#conn.call("GUI.SetFullscreen", { fullscreen: "toggle" });
  }
}
