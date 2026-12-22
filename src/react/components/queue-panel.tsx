import { useEffect, useState } from "react";
import type { KodiItem } from "../../kodi-types.ts";
import { type Description, Media } from "../../media.ts";
import type { NowPlaying, Player } from "../../models/player.ts";
import type { Queue } from "../../models/queue.ts";
import { useModels } from "../hooks/models-context.tsx";
import { useModel } from "../hooks/use-model.ts";
import common from "../../styles/common.module.css";
import styles from "./queue-panel.module.css";

/** The queue card: Video/Music tabs, list with play/move/remove, refresh and clear. */
export function QueuePanel() {
  const { queue, player, toast } = useModels();
  useModel(queue);
  const tab = (playlistid: number, label: string) => (
    <button
      type="button"
      data-pl={playlistid}
      aria-pressed={queue.shown === playlistid}
      onClick={() => queue.show(playlistid)}
    >
      {label}
    </button>
  );

  return (
    <section className={common.card}>
      <div className={styles.head}>
        <h2>Queue</h2>
        <div className={styles.seg} id="qSeg">
          {tab(Media.VIDEO, "Video")}
          {tab(Media.MUSIC, "Music")}
        </div>
        <button
          type="button"
          id="qRefresh"
          className={styles.small}
          title="Refresh queue"
          onClick={() => {
            player.refresh();
            queue.refresh({ force: true });
          }}
        >
          ↻
        </button>
        <button
          type="button"
          id="qClear"
          className={styles.small}
          title="Remove all items from this queue"
          onClick={() => toast.run(() => queue.clear())}
        >
          Clear
        </button>
      </div>
      <QueueList />
    </section>
  );
}

type ListState = {
  items: KodiItem[];
  current: number;
  music: boolean;
  now: NowPlaying | null;
};

/** What the list shows: the shown queue's items, the playing entry and the playing item's title. */
function readList(queue: Queue, player: Player): ListState {
  return {
    items: queue.items,
    current: queue.currentIndex,
    music: queue.shown === Media.MUSIC,
    now: player.nowPlaying,
  };
}

/**
 * The list itself. It changes only on the queue's "change" event, which Queue fires only when
 * something visible changed; switching tabs does not redraw it until the new items are there.
 */
function QueueList() {
  const { queue, player, toast } = useModels();
  const [{ items, current, music, now }, setList] = useState(() =>
    readList(queue, player),
  );
  useEffect(
    () => queue.on("change", () => setList(readList(queue, player))),
    [queue, player],
  );

  const run = (fn: () => Promise<unknown>) => toast.run(fn);
  const describe = (item: KodiItem, isCurrent: boolean): Description => {
    // Kodi often only knows the real title once an item plays; use it for the current entry
    if (isCurrent && !item.title && now?.hasTitle) return now;
    return Media.describe(item, music ? "audio" : "video");
  };

  return (
    <>
      <ul id="queue" className={styles.list}>
        {items.map((it, i) => {
          const isCurrent = i === current;
          const { title, sub } = describe(it, isCurrent);
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: Kodi queue entries have no ID and the same file may be queued twice; the position is what tells them apart
              key={`${i}:${it.file}`}
              aria-current={isCurrent ? "true" : undefined}
            >
              {/* Most of the row is one button, so it works with the */}
              {/* keyboard and screen readers too */}
              <button
                type="button"
                className={styles.play}
                data-testid="play"
                title={isCurrent ? "Playing now" : "Click to play"}
                onClick={() => run(() => queue.play(i))}
              >
                <span className={styles.num}>
                  {isCurrent ? "▶" : String(i + 1)}
                </span>
                <span className={styles.text}>
                  <span className={styles.title} data-testid="title">
                    {title}
                  </span>
                  {sub && <span className={styles.sub}>{sub}</span>}
                </span>
                <span className={styles.duration}>
                  {Media.fmtSeconds(it.duration || it.runtime)}
                </span>
              </button>
              {/* the playing item can't be moved or removed, */}
              {/* and nothing can jump over it */}
              <QueueButton
                label="↑"
                tip="Move up"
                disabled={i === 0 || isCurrent || i - 1 === current}
                onClick={() => run(() => queue.move(i, i - 1))}
              />
              <QueueButton
                label="↓"
                tip="Move down"
                disabled={
                  i === items.length - 1 || isCurrent || i + 1 === current
                }
                onClick={() => run(() => queue.move(i, i + 1))}
              />
              <QueueButton
                label="✕"
                tip="Remove"
                disabled={isCurrent}
                onClick={() => run(() => queue.remove(i))}
              />
            </li>
          );
        })}
      </ul>
      <div
        className={styles.empty}
        id="qEmpty"
        style={{ display: items.length ? "none" : undefined }}
      >
        The queue is empty.
      </div>
    </>
  );
}

function QueueButton({
  label,
  tip,
  disabled,
  onClick,
}: {
  label: string;
  tip: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.button}
      title={tip}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
