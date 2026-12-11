import type { AddMode, Queue } from "../models/queue.ts";
import { $ } from "./dom.ts";
import type { Toast } from "./toast.ts";

/** "Play a link on Kodi": URL field with Play now / Play next / Add to queue. */
export class LinkView {
  constructor(queue: Queue, toast: Toast) {
    const urlIn = $("urlIn", HTMLInputElement);
    const add = async (mode: AddMode) => {
      const url = urlIn.value.trim();
      if (!url) { urlIn.focus(); return; }
      try {
        await queue.add(url, mode);
        urlIn.value = "";
      } catch (e) { toast.show(e.message); }
    };
    $("urlPlayBtn").addEventListener("click", () => add("now"));
    $("urlNextBtn").addEventListener("click", () => add("next"));
    $("urlQueueBtn").addEventListener("click", () => add("queue"));
    urlIn.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      add(e.metaKey || e.ctrlKey ? "queue" : e.shiftKey ? "next" : "now");
    });
  }
}
