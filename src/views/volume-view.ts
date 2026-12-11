import type { Volume } from "../models/volume.ts";
import { $ } from "./dom.ts";
import type { Toast } from "./toast.ts";

/** Volume slider, number and mute symbol. */
export class VolumeView {
  #volume: Volume;
  #dragging = false;   // don't move the slider under the user's mouse

  constructor(volume: Volume, toast: Toast) {
    this.#volume = volume;
    volume.on("change", () => this.#render());
    const slider = $("vol", HTMLInputElement);
    slider.addEventListener("input", () => { this.#dragging = true; $("volVal").textContent = slider.value; });
    slider.addEventListener("change", async () => {
      await toast.run(() => volume.set(Number(slider.value)));
      this.#dragging = false;
    });
  }

  #render(): void {
    const { volume: level, muted } = this.#volume;
    if (typeof level === "number" && !this.#dragging) $("vol", HTMLInputElement).value = String(level);
    if (typeof level === "number") $("volVal").textContent = String(Math.round(level));
    if (typeof muted === "boolean") $("muteBtn").textContent = muted ? "🔇" : "🔊";
  }
}
