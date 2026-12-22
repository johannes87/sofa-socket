import { Media } from "../../media.ts";
import common from "../../styles/common.module.css";
import { useModels } from "../hooks/models-context.tsx";
import { useModel } from "../hooks/use-model.ts";
import { useRemoteActions } from "../hooks/use-remote-actions.ts";
import styles from "./now-playing.module.css";
import { VolumeControl } from "./volume-control.tsx";

/** Title, subtitle, progress bar (click to seek), transport buttons and volume. */
export function NowPlaying() {
  const { player, toast } = useModels();
  useModel(player);
  const { actions } = useRemoteActions();
  const now = player.nowPlaying;
  const p = player.progress;

  const percentage = p ? Math.max(0, Math.min(100, p.percentage || 0)) : 0;

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const target = Math.max(
      0,
      Math.min(100, ((e.clientX - r.left) / r.width) * 100),
    );
    toast.run(() => player.seek({ percentage: target }));
  };
  // With the keyboard the bar works like the rewind / fast forward buttons
  const seekKey = (e: React.KeyboardEvent) => {
    const action = {
      ArrowLeft: actions.back,
      ArrowDown: actions.back,
      ArrowRight: actions.fwd,
      ArrowUp: actions.fwd,
    }[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };

  return (
    <section className={common.card}>
      <div id="nowTitle" className={styles.title}>
        {now ? now.title : "Nothing playing"}
      </div>
      <div id="nowSub" className={styles.sub}>
        {now ? now.sub : ""}
      </div>
      <div
        className={styles.progress}
        id="progress"
        title="Click to seek"
        onClick={seek}
        onKeyDown={seekKey}
        role="slider"
        aria-label="Position"
        tabIndex={p ? 0 : -1}
        aria-disabled={!p}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percentage)}
        aria-valuetext={
          p
            ? `${Media.fmtTime(p.time)} of ${Media.fmtTime(p.totaltime)}`
            : undefined
        }
      >
        <div
          id="progressBar"
          style={{ width: p ? `${percentage}%` : "0" }}
        ></div>
      </div>
      <div className={styles.times}>
        <span id="tCur">{p ? Media.fmtTime(p.time) : "0:00"}</span>
        <span id="tTot">{p ? Media.fmtTime(p.totaltime) : "0:00"}</span>
      </div>
      <div className={styles.transport}>
        <button
          type="button"
          data-act="prev"
          title="Previous"
          onClick={actions.prev}
        >
          ⏮
        </button>
        <button
          type="button"
          data-act="back"
          title="Rewind"
          onClick={actions.back}
        >
          ⏪
        </button>
        <button
          type="button"
          data-act="playpause"
          title="Play/Pause (Space)"
          id="ppBtn"
          onClick={actions.playpause}
        >
          {p ? (p.speed === 0 ? "▶" : "⏸") : "⏯"}
        </button>
        <button
          type="button"
          data-act="stop"
          title="Stop (X)"
          onClick={actions.stop}
        >
          ⏹
        </button>
        <button
          type="button"
          data-act="fwd"
          title="Fast forward"
          onClick={actions.fwd}
        >
          ⏩
        </button>
        <button
          type="button"
          data-act="next"
          title="Next"
          onClick={actions.next}
        >
          ⏭
        </button>
      </div>
      <VolumeControl />
    </section>
  );
}
