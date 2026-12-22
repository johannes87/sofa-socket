import { useRef, useState } from "react";
import type { AddMode } from "../../models/queue.ts";
import { useModels } from "../hooks/models-context.tsx";
import common from "../../styles/common.module.css";
import styles from "./play-link.module.css";

/** "Play a link on Kodi": URL field with Play now / Play next / Add to queue. */
export function PlayLink() {
  const { queue, toast } = useModels();
  const [url, setUrl] = useState("");
  const field = useRef<HTMLInputElement>(null);

  const add = async (mode: AddMode) => {
    const u = url.trim();
    if (!u) {
      field.current.focus();
      return;
    }
    try {
      await queue.add(u, mode);
      setUrl("");
    } catch (e) {
      toast.show(e.message);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add(e.metaKey || e.ctrlKey ? "queue" : e.shiftKey ? "next" : "now");
  };

  return (
    <section className={common.card}>
      <details open>
        <summary>Play a link on Kodi</summary>
        <div className={common.row}>
          <input
            id="urlIn"
            ref={field}
            type="text"
            placeholder="https://… (video/audio file or YouTube)"
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="go"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className={styles.buttons}>
          <button
            type="button"
            id="urlPlayBtn"
            title="Enter"
            onClick={() => add("now")}
          >
            Play now
          </button>
          <button
            type="button"
            id="urlNextBtn"
            title="Shift+Enter"
            onClick={() => add("next")}
          >
            Play next
          </button>
          <button
            type="button"
            id="urlQueueBtn"
            title="Cmd+Enter"
            onClick={() => add("queue")}
          >
            Add to queue
          </button>
        </div>
        <div className={common.hint}>
          YouTube links require the YouTube add-on in Kodi. Audio files go to
          the music queue, everything else to the video queue.
        </div>
      </details>
    </section>
  );
}
