import { $ } from "./dom.ts";

/** The message line at the bottom; also runs UI commands and reports their errors. */
export class Toast {
  static SHOW_MS = 4000;
  #el = $("toast");
  #timer: number | null = null;

  show(message: string): void {
    this.#el.textContent = message;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => { this.#el.textContent = ""; }, Toast.SHOW_MS);
  }

  /** Runs fn; shows its error instead of throwing. Returns fn's result, or undefined on error. */
  async run<T>(fn: () => T | Promise<T>): Promise<T | undefined> {
    try { return await fn(); }
    catch (e) { this.show(e.message); return undefined; }
  }
}
