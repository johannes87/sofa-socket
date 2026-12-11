import type { KodiConnection } from "../connection.ts";
import { Emitter } from "../emitter.ts";
import type { KodiItem, PlayerProperties, PlayerType } from "../kodi-types.ts";
import { type Description, Media } from "../media.ts";

/** The playing item; hasTitle: Kodi knows a real title. */
export type NowPlaying = Description & { hasTitle: boolean };
export type PlayerChangeDetail = {
  itemChanged: boolean;
  playlistChanged: boolean;
  positionChanged: boolean;
};
export type PlayerEvents = { change: PlayerChangeDetail; progress: undefined };

/**
 * What Kodi is playing: active player, the item, progress and the item's place in its queue.
 * Refreshes itself on Kodi's player notifications. No DOM access.
 *
 * Events:
 *   "change"   { itemChanged, playlistChanged, positionChanged }  after refresh()
 *   "progress"                                                    after refresh() and refreshProgress()
 */
export class Player extends Emitter<PlayerEvents> {
  static ITEM_PROPERTIES = [
    "title",
    "artist",
    "album",
    "showtitle",
    "season",
    "episode",
    "year",
    "file",
    "channel",
  ];
  static PROGRESS_PROPERTIES = ["time", "totaltime", "percentage", "speed"];
  static NOTIFICATIONS = new Set([
    "Player.OnPlay",
    "Player.OnAVStart",
    "Player.OnAVChange",
    "Player.OnPause",
    "Player.OnResume",
    "Player.OnSeek",
    "Player.OnSpeedChanged",
    "Player.OnStop",
    "Player.OnPropertyChanged",
  ]);

  playerId: number | null = null; // null while nothing plays
  type: PlayerType | null = null;
  // { title, sub, hasTitle } of the playing item
  nowPlaying: NowPlaying | null = null;
  // { time, totaltime, percentage, speed }
  progress: PlayerProperties | null = null;
  // queue the playing item belongs to (Media.VIDEO / Media.MUSIC), -1 if none
  playlistid = -1;
  position = -1; // index of the playing item in that queue

  #conn: KodiConnection;
  #refreshing = false;

  constructor(conn: KodiConnection) {
    super();
    this.#conn = conn;
    conn.on("notification", (e) => {
      if (Player.NOTIFICATIONS.has(e.detail.method)) this.refresh();
    });
  }

  get isPlaying(): boolean {
    return this.playerId !== null;
  }

  /** Re-reads everything from Kodi. Errors are ignored; the next refresh tries again. */
  async refresh(): Promise<void> {
    if (this.#refreshing) return;
    this.#refreshing = true;
    try {
      const players = await this.#conn.call("Player.GetActivePlayers");
      const p = players.find((x) => x.type === "video") || players[0];
      if (!p) {
        this.#setIdle();
        return;
      }
      const [res, props] = await Promise.all([
        this.#conn.call("Player.GetItem", {
          playerid: p.playerid,
          properties: Player.ITEM_PROPERTIES,
        }),
        this.#conn.call("Player.GetProperties", {
          playerid: p.playerid,
          properties: [...Player.PROGRESS_PROPERTIES, "playlistid", "position"],
        }),
      ]);
      const item: KodiItem = res.item || {};
      const desc = Media.describe(item, p.type);
      const itemChanged =
        !this.nowPlaying ||
        desc.title !== this.nowPlaying.title ||
        desc.sub !== this.nowPlaying.sub;
      const playlistChanged = props.playlistid !== this.playlistid;
      const positionChanged = props.position !== this.position;
      this.playerId = p.playerid;
      this.type = p.type;
      this.nowPlaying = { ...desc, hasTitle: Boolean(item.title) };
      this.progress = props;
      this.playlistid = props.playlistid;
      this.position = props.position;
      this.emit("progress");
      this.emit("change", { itemChanged, playlistChanged, positionChanged });
    } catch {
      /* the next run tries again */
    } finally {
      this.#refreshing = false;
    }
  }

  /** Only time, percentage and speed: cheap enough for every second. */
  async refreshProgress(): Promise<void> {
    if (!this.isPlaying) return;
    try {
      this.progress = await this.#conn.call("Player.GetProperties", {
        playerid: this.playerId,
        properties: Player.PROGRESS_PROPERTIES,
      });
      this.emit("progress");
    } catch {
      this.playerId = null;
    }
  }

  /** Forget everything, e.g. after the connection closed. */
  reset(): void {
    this.#setIdle();
  }

  playPause() {
    return this.#withPlayer((id) =>
      this.#conn.call("Player.PlayPause", { playerid: id, play: "toggle" }),
    );
  }
  stop() {
    return this.#withPlayer((id) =>
      this.#conn.call("Player.Stop", { playerid: id }),
    );
  }
  previous() {
    return this.#withPlayer((id) =>
      this.#conn.call("Player.GoTo", { playerid: id, to: "previous" }),
    );
  }
  next() {
    return this.#withPlayer((id) =>
      this.#conn.call("Player.GoTo", { playerid: id, to: "next" }),
    );
  }
  /** step: "smallforward" | "smallbackward" | …; percentage: 0…100 */
  seek(value: { step: string } | { percentage: number }) {
    return this.#withPlayer((id) =>
      this.#conn.call("Player.Seek", { playerid: id, value }),
    );
  }

  #setIdle(): void {
    const wasActive = this.playlistid !== -1 || this.nowPlaying !== null;
    this.playerId = null;
    this.type = null;
    this.nowPlaying = null;
    this.progress = null;
    this.playlistid = -1;
    this.position = -1;
    this.emit("progress");
    this.emit("change", {
      itemChanged: wasActive,
      playlistChanged: wasActive,
      positionChanged: wasActive,
    });
  }

  async #withPlayer(fn: (playerId: number) => Promise<unknown>): Promise<void> {
    if (!this.isPlaying) await this.refresh();
    if (!this.isPlaying) throw new Error("Nothing is playing");
    try {
      await fn(this.playerId);
    } finally {
      setTimeout(() => this.refresh(), 300);
    }
  }
}
