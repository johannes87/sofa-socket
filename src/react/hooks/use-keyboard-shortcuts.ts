import { useEffect } from "react";
import { useModels } from "./models-context.tsx";
import { type Action, useRemoteActions } from "./use-remote-actions.ts";

/**
 * Keyboard control of Kodi, while connected. Keys that the focused element handles itself are left
 * to it: typing in a text field, arrows on a slider, and Enter and Space on a button the user moved
 * to with Tab. After a mouse click some browsers keep the focus on the clicked button; Enter and
 * Space still go to Kodi then, as before.
 */
export function useKeyboardShortcuts(): void {
  const { conn } = useModels();
  const { actions, input } = useRemoteActions();

  useEffect(() => {
    const keymap: Record<string, Action> = {
      ArrowUp: input("Up"),
      ArrowDown: input("Down"),
      ArrowLeft: input("Left"),
      ArrowRight: input("Right"),
      Enter: input("Select"),
      Escape: input("Back"),
      Backspace: input("Back"),
      " ": actions.playpause,
      x: actions.stop,
      m: actions.mute,
      "+": actions.volup,
      "=": actions.volup,
      "-": actions.voldown,
      h: input("Home"),
      i: input("Info"),
      c: input("ContextMenu"),
      o: input("ShowOSD"),
      f: actions.fullscreen,
    };
    // Whether the focus was last moved with Tab (true) or by a mouse or touch press (false).
    // :focus-visible can't tell: browsers switch it on for a clicked button once any key is pressed.
    let focusByTab = false;
    const onPointerDown = () => {
      focusByTab = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        focusByTab = true;
        return;
      }
      const t = e.target;
      if (t instanceof Element) {
        if (t.matches("input[type=text], input[type=number]")) return;
        if (
          e.key.startsWith("Arrow") &&
          t.matches("input[type=range], [role=slider]")
        )
          return;
        if (
          (e.key === "Enter" || e.key === " ") &&
          focusByTab &&
          t.matches("button, summary")
        )
          return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!conn.isOpen) return;
      const fn = keymap[e.key] || keymap[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [conn, actions, input]);
}
