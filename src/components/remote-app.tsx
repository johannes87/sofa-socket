import { useEffect, useState } from "react";
import { useModels } from "../react/models-context.tsx";
import { useKeyboardShortcuts } from "../react/use-keyboard-shortcuts.ts";
import { ConnectionPanel } from "./connection-panel.tsx";
import { NowPlaying } from "./now-playing.tsx";
import { PlayLink } from "./play-link.tsx";
import { QueuePanel } from "./queue-panel.tsx";
import { RemotePad } from "./remote-pad.tsx";
import { SendText } from "./send-text.tsx";
import { ToastLine } from "./toast-line.tsx";

/** The whole remote. The controls are disabled while not connected. */
export function RemoteApp() {
  const app = useModels();
  const [enabled, setEnabled] = useState(false);
  useKeyboardShortcuts();

  useEffect(() => app.conn.on("status", (e) => {
    const { state } = e.detail;
    if (state === "open") setEnabled(true);
    else if (state === "retrying" || state === "closed") setEnabled(false);
  }), [app]);

  // Effects of child components run first, so every component already listens when this connects
  useEffect(() => app.start(), [app]);

  return (
    <>
      <ConnectionPanel />
      <div id="controls" className={enabled ? "controls" : "controls disabled"}
        style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <NowPlaying />
        <RemotePad />
        <SendText />
        <PlayLink />
        <QueuePanel />
      </div>
      <ToastLine />
    </>
  );
}
