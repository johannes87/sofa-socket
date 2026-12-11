import { useEffect } from "react";
import { useModels } from "./models-context.tsx";
import { type Action, useRemoteActions } from "./use-remote-actions.ts";

/** Keyboard control of Kodi, while connected and not while typing in a field. */
export function useKeyboardShortcuts(): void {
  const { conn } = useModels();
  const { actions, input } = useRemoteActions();

  useEffect(() => {
    const keymap: Record<string, Action> = {
      ArrowUp: input("Up"), ArrowDown: input("Down"), ArrowLeft: input("Left"), ArrowRight: input("Right"),
      Enter: input("Select"), Escape: input("Back"), Backspace: input("Back"),
      " ": actions.playpause, x: actions.stop, m: actions.mute,
      "+": actions.volup, "=": actions.volup, "-": actions.voldown,
      h: input("Home"), i: input("Info"), c: input("ContextMenu"), o: input("ShowOSD"), f: actions.fullscreen,
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.matches("input[type=text], input[type=number]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!conn.isOpen) return;
      const fn = keymap[e.key] || keymap[e.key.toLowerCase()];
      if (fn) { e.preventDefault(); fn(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [conn, actions, input]);
}
