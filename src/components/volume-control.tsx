import { useEffect, useRef, useState } from "react";
import { useModels } from "../react/models-context.tsx";
import { useModel } from "../react/use-model.ts";
import { useRemoteActions } from "../react/use-remote-actions.ts";
import styles from "./volume-control.module.css";

/**
 * Volume slider, number and mute symbol. The slider is not controlled by React: while the user
 * drags it, Kodi's reports must not move it, and after letting go it stays where the user left
 * it until Kodi reports the new volume.
 */
export function VolumeControl() {
  const { volume, toast } = useModels();
  useModel(volume);
  const { actions } = useRemoteActions();
  const slider = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);
  const [shown, setShown] = useState("–");

  // Show the volume Kodi reported: now and after every change
  useEffect(() => {
    const show = () => {
      const level = volume.volume;
      if (typeof level !== "number") return;
      if (!dragging.current) slider.current.value = String(level);
      setShown(String(Math.round(level)));
    };
    show();
    return volume.on("change", show);
  }, [volume]);

  // Native "input" while dragging and "change" on release (React's onChange fires on every input)
  useEffect(() => {
    const el = slider.current;
    const onInput = () => {
      dragging.current = true;
      setShown(el.value);
    };
    const onChange = async () => {
      await toast.run(() => volume.set(Number(el.value)));
      dragging.current = false;
    };
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    return () => {
      el.removeEventListener("input", onInput);
      el.removeEventListener("change", onChange);
    };
  }, [volume, toast]);

  return (
    <div className={styles.vol}>
      <button
        type="button"
        data-act="mute"
        id="muteBtn"
        title="Mute (M)"
        onClick={actions.mute}
      >
        {volume.muted === true ? "🔇" : "🔊"}
      </button>
      <button
        type="button"
        data-act="voldown"
        title="Volume down (−)"
        onClick={actions.voldown}
      >
        −
      </button>
      <input
        type="range"
        id="vol"
        aria-label="Volume"
        ref={slider}
        min="0"
        max="100"
        defaultValue="0"
      />
      <button
        type="button"
        data-act="volup"
        title="Volume up (+)"
        onClick={actions.volup}
      >
        +
      </button>
      <span id="volVal" className={styles.value}>
        {shown}
      </span>
    </div>
  );
}
