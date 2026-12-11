import { useMemo } from "react";
import { useModels } from "./models-context.tsx";

export type Action = () => void;

/**
 * The commands behind the buttons (data-act / data-input) and the keyboard shortcuts.
 * Errors are shown in the toast.
 */
export function useRemoteActions() {
  const { player, volume, remote, toast } = useModels();
  return useMemo(() => {
    const run = (fn: () => Promise<unknown>): Action => () => { toast.run(fn); };
    /** name: "Up", "Down", "Left", "Right", "Select", "Back", "Home", "Info", "ContextMenu", "ShowOSD", … */
    const input = (name: string) => run(() => remote.input(name));
    const actions = {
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
    return { actions, input };
  }, [player, volume, remote, toast]);
}
