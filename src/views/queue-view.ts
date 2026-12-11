import type { KodiItem } from "../kodi-types.ts";
import { type Description, Media } from "../media.ts";
import type { Player } from "../models/player.ts";
import type { Queue } from "../models/queue.ts";
import { $ } from "./dom.ts";
import type { Toast } from "./toast.ts";

/** The queue card: Video/Music tabs, list with play/move/remove, refresh and clear. */
export class QueueView {
  #queue: Queue;
  #player: Player;
  #toast: Toast;

  constructor(queue: Queue, player: Player, toast: Toast) {
    this.#queue = queue;
    this.#player = player;
    this.#toast = toast;
    queue.on("shown", () => this.#renderTabs());
    queue.on("change", () => this.#renderList());
    queue.on("error", (e) => toast.show(e.detail.message));
    $("qSeg").querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", () => queue.show(Number(b.dataset.pl))));
    $("qRefresh").addEventListener("click", () => { player.refresh(); queue.refresh({ force: true }); });
    $("qClear").addEventListener("click", () => toast.run(() => queue.clear()));
  }

  #renderTabs(): void {
    $("qSeg").querySelectorAll("button").forEach((b) =>
      b.classList.toggle("on", Number(b.dataset.pl) === this.#queue.shown));
  }

  #renderList(): void {
    const queue = this.#queue, run = (fn: () => Promise<unknown>) => this.#toast.run(fn);
    const items = queue.items;
    const ul = $("queue");
    ul.textContent = "";
    $("qEmpty").style.display = items.length ? "none" : "";
    const cur = queue.currentIndex;
    items.forEach((it, i) => {
      const { title, sub } = this.#describe(it, i === cur);
      const li = document.createElement("li");
      if (i === cur) li.classList.add("current");
      li.title = i === cur ? "Playing now" : "Click to play";

      const num = this.#el("span", "qnum", i === cur ? "▶" : String(i + 1));
      const text = this.#el("div", "qtext");
      text.append(this.#el("div", "qtitle", title));
      if (sub) text.append(this.#el("div", "qsub", sub));
      const dur = this.#el("span", "qdur", Media.fmtSeconds(it.duration || it.runtime));

      // the playing item can't be moved or removed, and nothing can jump over it
      const up = this.#button("↑", "Move up", i === 0 || i === cur || i - 1 === cur, () => run(() => queue.move(i, i - 1)));
      const down = this.#button("↓", "Move down", i === items.length - 1 || i === cur || i + 1 === cur, () => run(() => queue.move(i, i + 1)));
      const del = this.#button("✕", "Remove", i === cur, () => run(() => queue.remove(i)));

      li.append(num, text, dur, up, down, del);
      li.addEventListener("click", () => run(() => queue.play(i)));
      ul.append(li);
    });
  }

  #describe(item: KodiItem, isCurrent: boolean): Description {
    const now = this.#player.nowPlaying;
    // Kodi often only knows the real title once an item plays; use it for the current entry
    if (isCurrent && !item.title && now && now.hasTitle) return now;
    return Media.describe(item, this.#queue.shown === Media.MUSIC ? "audio" : "video");
  }

  #el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  #button(label: string, tip: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
    const b = this.#el("button", "qbtn", label);
    b.title = tip;
    b.disabled = disabled;
    b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
    return b;
  }
}
