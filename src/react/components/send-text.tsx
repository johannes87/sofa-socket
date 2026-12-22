import { useState } from "react";
import { useModels } from "../hooks/models-context.tsx";
import common from "../../styles/common.module.css";

/** "Send text": types into an on-screen keyboard that is open in Kodi. */
export function SendText() {
  const { remote, toast } = useModels();
  const [text, setText] = useState("");

  const send = async () => {
    if (!text) return;
    const r = await toast.run(() => remote.sendText(text));
    if (r !== undefined) setText("");
  };

  return (
    <section className={common.card}>
      <details>
        <summary>Send text</summary>
        <div className={common.row}>
          <input
            id="textIn"
            type="text"
            placeholder="When an on-screen keyboard is open in Kodi"
            autoComplete="off"
            enterKeyHint="send"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
          />
          <button type="button" id="textBtn" onClick={send}>
            Send
          </button>
        </div>
      </details>
    </section>
  );
}
