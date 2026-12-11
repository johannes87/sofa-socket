import { Media } from "../media.ts";
import type { Player } from "../models/player.ts";
import { $ } from "./dom.ts";
import type { Toast } from "./toast.ts";

/** Title, subtitle, progress bar and play/pause symbol. Clicking the bar seeks. */
export class NowPlayingView {
  #player: Player;

  constructor(player: Player, toast: Toast) {
    this.#player = player;
    player.on("change", () => this.#renderItem());
    player.on("progress", () => this.#renderProgress());
    const bar = $("progress");
    bar.addEventListener("click", (e) => {
      const r = bar.getBoundingClientRect();
      const percentage = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
      toast.run(() => player.seek({ percentage }));
    });
  }

  #renderItem(): void {
    const now = this.#player.nowPlaying;
    $("nowTitle").textContent = now ? now.title : "Nothing playing";
    $("nowSub").textContent = now ? now.sub : "";
  }

  #renderProgress(): void {
    const p = this.#player.progress;
    if (!p) {
      $("progressBar").style.width = "0";
      $("tCur").textContent = "0:00";
      $("tTot").textContent = "0:00";
      $("ppBtn").textContent = "⏯";
      return;
    }
    $("progressBar").style.width = Math.max(0, Math.min(100, p.percentage || 0)) + "%";
    $("tCur").textContent = Media.fmtTime(p.time);
    $("tTot").textContent = Media.fmtTime(p.totaltime);
    $("ppBtn").textContent = p.speed === 0 ? "▶" : "⏸";
  }
}
