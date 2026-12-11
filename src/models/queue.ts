import type { KodiConnection } from "../connection.ts";
import { Emitter } from "../emitter.ts";
import type { KodiItem } from "../kodi-types.ts";
import { Media } from "../media.ts";
import type { Player, PlayerChangeDetail } from "./player.ts";

export type QueueEvents = {
  shown: undefined;
  change: undefined;
  error: { message: string };
};
/** "now": play it right away, "next": after the current item, "queue": at the end */
export type AddMode = "now" | "next" | "queue";

/**
 * Kodi's queues (Kodi calls them playlists): which one is shown, its items and the
 * commands to change them. Refreshes itself on Playlist.* notifications and when
 * the player moves on. No DOM access.
 *
 * Events:
 *   "shown"   the shown queue switched (Media.VIDEO / Media.MUSIC)
 *   "change"  items, current entry or the playing title changed; not fired by refreshes that find nothing new
 *   "error"   { message } a refresh failed (not for quiet background refreshes)
 */
export class Queue extends Emitter<QueueEvents> {
  static ITEM_PROPERTIES = [
    "title",
    "artist",
    "album",
    "showtitle",
    "season",
    "episode",
    "duration",
    "runtime",
    "file",
  ];
  static NOTIFICATIONS = new Set([
    "Playlist.OnAdd",
    "Playlist.OnRemove",
    "Playlist.OnClear",
  ]);
  // collects bursts of notifications into one request
  static REFRESH_DELAY_MS = 150;

  shown = Media.VIDEO;
  items: KodiItem[] = [];

  #conn: KodiConnection;
  #player: Player;
  #timer: number | null = null;
  #lastKey = "";

  constructor(conn: KodiConnection, player: Player) {
    super();
    this.#conn = conn;
    this.#player = player;
    conn.on("notification", (e) => {
      if (Queue.NOTIFICATIONS.has(e.detail.method)) this.scheduleRefresh();
    });
    player.on("change", (e) => this.#onPlayerChange(e.detail));
  }

  /** Index of the playing item in the shown queue, -1 if it plays from elsewhere or nothing plays. */
  get currentIndex(): number {
    return this.#player.playlistid === this.shown ? this.#player.position : -1;
  }

  /** playlistid: Media.VIDEO or Media.MUSIC */
  show(playlistid: number): void {
    this.shown = playlistid;
    this.emit("shown");
    this.scheduleRefresh();
  }

  scheduleRefresh(): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.refresh(), Queue.REFRESH_DELAY_MS);
  }

  /**
   * Re-reads the shown queue. quiet: background refresh, errors are not reported.
   * force: report "change" even if nothing changed (manual refresh).
   */
  async refresh({
    quiet = false,
    force = false,
  }: {
    quiet?: boolean;
    force?: boolean;
  } = {}): Promise<void> {
    if (force) this.#lastKey = "";
    if (!this.#conn.isOpen) {
      this.#setItems([]);
      return;
    }
    const playlistid = this.shown;
    try {
      const res = await this.#conn.call("Playlist.GetItems", {
        playlistid,
        properties: Queue.ITEM_PROPERTIES,
      });
      // the tab may have changed meanwhile
      if (playlistid === this.shown) this.#setItems(res.items || []);
    } catch (e) {
      if (!quiet) this.emit("error", { message: e.message });
    }
  }

  reset(): void {
    this.#setItems([]);
  }

  /** Adds a link. Audio files go to the music queue, everything else to video. */
  async add(url: string, mode: AddMode): Promise<void> {
    const file = Media.toKodiFile(url);
    const pl = Media.playlistFor(file);
    const player = this.#player;
    const call: KodiConnection["call"] = (method, params) =>
      this.#conn.call(method, params);
    const playingHere =
      player.isPlaying && player.playlistid === pl && player.position >= 0;
    if (mode === "queue") {
      await call("Playlist.Add", { playlistid: pl, item: { file } });
      if (!player.isPlaying) {
        // nothing playing: start with the newly added item
        const { limits } = await call("Playlist.GetItems", { playlistid: pl });
        await call("Player.Open", {
          item: { playlistid: pl, position: Math.max(0, limits.total - 1) },
        });
      }
    } else if (playingHere) {
      await call("Playlist.Insert", {
        playlistid: pl,
        position: player.position + 1,
        item: { file },
      });
      if (mode === "now")
        await call("Player.GoTo", { playerid: player.playerId, to: "next" });
    } else if (mode === "next" && player.isPlaying) {
      // something else is playing (other queue or single file): put it first in its queue
      await call("Playlist.Insert", {
        playlistid: pl,
        position: 0,
        item: { file },
      });
    } else {
      await call("Playlist.Insert", {
        playlistid: pl,
        position: 0,
        item: { file },
      });
      await call("Player.Open", { item: { playlistid: pl, position: 0 } });
    }
    this.show(pl);
    setTimeout(() => player.refresh(), 600);
  }

  /** Plays the item at index i of the shown queue. */
  async play(i: number): Promise<void> {
    const player = this.#player;
    try {
      if (player.isPlaying && player.playlistid === this.shown) {
        await this.#conn.call("Player.GoTo", {
          playerid: player.playerId,
          to: i,
        });
      } else {
        await this.#conn.call("Player.Open", {
          item: { playlistid: this.shown, position: i },
        });
      }
    } finally {
      setTimeout(() => player.refresh(), 500);
    }
  }

  /** Swaps the items at the two indexes of the shown queue. */
  async move(from: number, to: number): Promise<void> {
    try {
      await this.#conn.call("Playlist.Swap", {
        playlistid: this.shown,
        position1: from,
        position2: to,
      });
    } finally {
      this.scheduleRefresh();
    }
  }

  async remove(i: number): Promise<void> {
    try {
      await this.#conn.call("Playlist.Remove", {
        playlistid: this.shown,
        position: i,
      });
    } finally {
      this.scheduleRefresh();
    }
  }

  async clear(): Promise<void> {
    if (!this.items.length) return;
    try {
      await this.#conn.call("Playlist.Clear", { playlistid: this.shown });
    } finally {
      this.scheduleRefresh();
    }
  }

  #onPlayerChange({
    itemChanged,
    playlistChanged,
    positionChanged,
  }: PlayerChangeDetail): void {
    const player = this.#player;
    if (!player.isPlaying) {
      this.scheduleRefresh();
      return;
    }
    // when playback switches to another queue, show that queue (manual tab choice is kept otherwise)
    const pl = player.playlistid;
    if (
      playlistChanged &&
      (pl === Media.MUSIC || pl === Media.VIDEO) &&
      pl !== this.shown
    ) {
      this.show(pl);
    } else if (playlistChanged || positionChanged) {
      this.scheduleRefresh();
    } else if (itemChanged) {
      this.#setItems(this.items); // e.g. an add-on just resolved the real title
    }
  }

  // Reports "change" only when something visible changed. This keeps hover buttons
  // and the scroll position stable during the regular background refresh.
  #setItems(items: KodiItem[]): void {
    this.items = items;
    const key = JSON.stringify([
      this.shown,
      this.currentIndex,
      this.#player.nowPlaying,
      items,
    ]);
    if (key === this.#lastKey) return;
    this.#lastKey = key;
    this.emit("change");
  }
}
