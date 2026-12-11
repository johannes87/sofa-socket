import { Emitter } from "../emitter.ts";

/**
 * The message line at the bottom. Runs UI commands and reports their errors. No DOM access.
 * Events: "change" when the message appears or disappears.
 */
export class Toast extends Emitter<{ change: undefined }> {
  static SHOW_MS = 4000;
  message = "";
  #timer: number | null = null;

  show(message: string): void {
    this.message = message;
    this.emit("change");
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.message = "";
      this.emit("change");
    }, Toast.SHOW_MS);
  }

  /** Runs fn; shows its error instead of throwing. Returns fn's result, or undefined on error. */
  async run<T>(fn: () => T | Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (e) {
      this.show(e.message);
      return undefined;
    }
  }
}
