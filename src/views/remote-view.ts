import type { KodiConnection } from "../connection.ts";
import type { Player } from "../models/player.ts";
import type { Remote } from "../models/remote.ts";
import type { Volume } from "../models/volume.ts";
import { $ } from "./dom.ts";
import type { Toast } from "./toast.ts";

/** All command buttons (data-act / data-input), keyboard shortcuts and "Send text". */
export class RemoteView {
  constructor({ conn, player, volume, remote, toast }: {
    conn: KodiConnection; player: Player; volume: Volume; remote: Remote; toast: Toast;
  }) {
    const run = (fn: () => Promise<unknown>) => () => toast.run(fn);
    const input = (name: string) => run(() => remote.input(name));
    const actions: Record<string, () => void> = {
      playpause:  run(() => player.playPause()),
      stop:       run(() => player.stop()),
      prev:       run(() => player.previous()),
      next:       run(() => player.next()),
      back:       run(() => player.seek({ step: "smallbackward" })),
      fwd:        run(() => player.seek({ step: "smallforward" })),
      mute:       run(() => volume.toggleMute()),
      volup:      run(() => volume.up()),
      voldown:    run(() => volume.down()),
      fullscreen: run(() => remote.toggleFullscreen()),
    };
    document.querySelectorAll<HTMLElement>("[data-act]").forEach((b) => b.addEventListener("click", actions[b.dataset.act]));
    document.querySelectorAll<HTMLElement>("[data-input]").forEach((b) => b.addEventListener("click", input(b.dataset.input)));

    // Keyboard control (not while typing in a field)
    const keymap: Record<string, () => void> = {
      ArrowUp: input("Up"), ArrowDown: input("Down"), ArrowLeft: input("Left"), ArrowRight: input("Right"),
      Enter: input("Select"), Escape: input("Back"), Backspace: input("Back"),
      " ": actions.playpause, x: actions.stop, m: actions.mute,
      "+": actions.volup, "=": actions.volup, "-": actions.voldown,
      h: input("Home"), i: input("Info"), c: input("ContextMenu"), o: input("ShowOSD"), f: actions.fullscreen,
    };
    document.addEventListener("keydown", (e) => {
      if (e.target instanceof Element && e.target.matches("input[type=text], input[type=number]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!conn.isOpen) return;
      const fn = keymap[e.key] || keymap[e.key.toLowerCase()];
      if (fn) { e.preventDefault(); fn(); }
    });

    const textIn = $("textIn", HTMLInputElement);
    const sendText = async () => {
      const text = textIn.value;
      if (!text) return;
      const r = await toast.run(() => remote.sendText(text));
      if (r !== undefined) textIn.value = "";
    };
    $("textBtn").addEventListener("click", sendText);
    textIn.addEventListener("keydown", (e) => { if (e.key === "Enter") sendText(); });
  }
}
