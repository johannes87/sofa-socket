(() => {
  "use strict";

  // ---------- Media: pure helpers (no state, no DOM) ----------
  // tests/test_media.mjs runs the code between the two marker lines in Node.
  // <media>
  const Media = {
    MUSIC: 0,   // Kodi playlist ids
    VIDEO: 1,
    AUDIO_EXT: /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|wma|alac|aiff?|ape|mka)$/i,

    /** Kodi time object {hours, minutes, seconds} → "1:02:03" / "2:03". */
    fmtTime(t) {
      if (!t) return "0:00";
      const s = String(t.seconds).padStart(2, "0");
      return t.hours > 0 ? `${t.hours}:${String(t.minutes).padStart(2, "0")}:${s}` : `${t.minutes}:${s}`;
    },

    /** Seconds → "1:02:03" / "2:03"; empty string for 0 or unknown. */
    fmtSeconds(sec) {
      if (!sec) return "";
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, "0");
      return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
    },

    /** Readable name for an item without a title, built from its file/URL. */
    fileLabel(file) {
      if (!file) return "Unknown";
      const yt = file.match(/plugin\.video\.youtube\/play\/\?video_id=([\w-]{11})/);
      if (yt) return "YouTube video " + yt[1];
      const addon = file.match(/^plugin:\/\/plugin\.(?:video|audio)\.([^/?#]+)/);
      if (addon) return addon[1] + " (add-on item)";
      try { return decodeURIComponent(file.replace(/[?#].*$/, "").split("/").filter(Boolean).pop() || file); }
      catch { return file; }
    },

    /** Title and subtitle line for a Kodi item. type: player type ("video" | "audio"). */
    describe(it, type) {
      // Without a real title Kodi derives the label from the URL path. For add-on URLs
      // (plugin://…/play/?video_id=…) that is meaningless ("play"), so build our own name.
      const isAddonUrl = typeof it.file === "string" && it.file.startsWith("plugin://");
      const useLabel = it.label && it.label !== it.file && !isAddonUrl;
      const title = it.title || (useLabel ? it.label : "") || Media.fileLabel(it.file);
      let sub = "";
      if (it.type === "episode" && it.showtitle) {
        const se = it.season >= 0 && it.episode >= 0 ? `S${String(it.season).padStart(2, "0")}E${String(it.episode).padStart(2, "0")}` : "";
        sub = [it.showtitle, se].filter(Boolean).join(" · ");
      } else if (it.type === "song" || type === "audio") {
        sub = [(it.artist || []).join(", "), it.album].filter(Boolean).join(" – ");
      } else if (it.type === "movie" && it.year) {
        sub = String(it.year);
      } else if (it.type === "channel" || it.channel) {
        sub = it.channel || "Live TV";
      }
      return { title, sub };
    },

    /** What to hand to Kodi for a link: YouTube links become YouTube add-on URLs. */
    toKodiFile(url) {
      const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/);
      if (yt) return "plugin://plugin.video.youtube/play/?video_id=" + yt[1];
      return url;
    },

    /** Which Kodi queue a file belongs to: audio files → music, everything else → video. */
    playlistFor(file) {
      return Media.AUDIO_EXT.test(file.replace(/[?#].*$/, "")) ? Media.MUSIC : Media.VIDEO;
    },
  };
  // </media>

  // ---------- Settings ----------
  /**
   * Remembers values such as the Kodi address. In the Mac app the app stores them
   * (macos/main.js injects window.__kodiSaved and receives "kodiStore" messages);
   * in a browser localStorage is used.
   */
  class Settings {
    #saved;
    #native;

    constructor(win = window) {
      this.#saved = win.__kodiSaved || {};
      this.#native = win.webkit && win.webkit.messageHandlers && win.webkit.messageHandlers.kodiStore;
    }

    get(key, fallback) {
      if (this.#saved[key] !== undefined && this.#saved[key] !== null) return String(this.#saved[key]);
      try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
    }

    set(key, value) {
      this.#saved[key] = String(value);
      try { if (this.#native) this.#native.postMessage({ key, value: String(value) }); } catch { /* ignore */ }
      try { localStorage.setItem(key, value); } catch { /* ignore */ }
    }
  }

  // ---------- KodiConnection: JSON-RPC over WebSocket ----------
  /**
   * Owns the WebSocket to Kodi: connecting, retrying, timeouts and matching
   * JSON-RPC responses to their requests. Knows nothing about the UI.
   *
   * Events (CustomEvent, data in event.detail):
   *   "status"       { state, host, port }  state: "connecting" | "open" | "retrying" | "closed" | "invalid"
   *   "notification" { method, params }     messages Kodi sends on its own (Player.OnPlay, …)
   */
  class KodiConnection extends EventTarget {
    static CALL_TIMEOUT_MS = 8000;
    static CONNECT_TIMEOUT_MS = 6000;   // give up a hanging attempt (e.g. wrong IP)
    static RETRY_MS = 5000;

    #ws = null;
    #nextId = 1;
    #pending = new Map();      // request id → { resolve, reject, timer, method }
    #target = null;            // { host, port } of the last connection the user started
    #wanted = false;           // true from connect() until disconnect()
    #retryTimer = null;
    #connectTimer = null;

    get isOpen() { return this.#ws !== null && this.#ws.readyState === WebSocket.OPEN; }
    /** True while connected or trying to connect, including the pauses between retries. */
    get isActive() { return this.#wanted; }

    /** Connects to host:port. Automatic retries reuse this address. */
    connect(host, port) {
      this.#target = { host, port };
      this.#open();
    }

    disconnect() {
      this.#wanted = false;
      clearTimeout(this.#retryTimer);
      clearTimeout(this.#connectTimer);
      if (this.#ws) this.#ws.close();     // onclose then reports "closed"
      else this.#emitStatus("closed");
    }

    /** Sends a JSON-RPC request. Resolves with the result; rejects on a Kodi error, timeout or lost connection. */
    call(method, params) {
      return new Promise((resolve, reject) => {
        if (!this.isOpen) { reject(new Error("Not connected")); return; }
        const id = this.#nextId++;
        const timer = setTimeout(() => {
          this.#pending.delete(id);
          reject(new Error("Timeout: " + method));
        }, KodiConnection.CALL_TIMEOUT_MS);
        this.#pending.set(id, { resolve, reject, timer, method });
        const msg = { jsonrpc: "2.0", method, id };
        if (params !== undefined) msg.params = params;
        this.#ws.send(JSON.stringify(msg));
      });
    }

    #open() {
      const { host, port } = this.#target;
      this.#wanted = true;
      clearTimeout(this.#retryTimer);
      clearTimeout(this.#connectTimer);
      if (this.#ws) { this.#ws.onclose = null; this.#ws.close(); this.#ws = null; }
      this.#emitStatus("connecting");

      let sock;
      try { sock = new WebSocket(`ws://${host}:${port}/jsonrpc`); }
      catch { this.#wanted = false; this.#emitStatus("invalid"); return; }
      this.#ws = sock;
      this.#connectTimer = setTimeout(() => {
        if (sock.readyState === WebSocket.CONNECTING) sock.close();
      }, KodiConnection.CONNECT_TIMEOUT_MS);

      sock.onopen = () => {
        clearTimeout(this.#connectTimer);
        this.#emitStatus("open");
      };
      sock.onmessage = (ev) => this.#handleMessage(ev.data);
      sock.onclose = () => {
        if (this.#ws !== sock) return;     // an older socket we already replaced
        clearTimeout(this.#connectTimer);
        this.#ws = null;
        this.#failPending();
        if (this.#wanted) {
          this.#retryTimer = setTimeout(() => this.#open(), KodiConnection.RETRY_MS);
          this.#emitStatus("retrying");
        } else {
          this.#emitStatus("closed");
        }
      };
    }

    #handleMessage(data) {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      for (const m of Array.isArray(msg) ? msg : [msg]) {
        if (m.id !== undefined && this.#pending.has(m.id)) {
          const p = this.#pending.get(m.id);
          this.#pending.delete(m.id);
          clearTimeout(p.timer);
          if (m.error) {
            const detail = m.error.data && m.error.data.message ? ` (${m.error.data.message})` : "";
            p.reject(new Error(`${p.method}: ${m.error.message}${detail}`));
          } else {
            p.resolve(m.result);
          }
        } else if (m.method) {
          this.#emit("notification", { method: m.method, params: m.params || {} });
        }
      }
    }

    #failPending() {
      for (const [, p] of this.#pending) { clearTimeout(p.timer); p.reject(new Error("Connection closed")); }
      this.#pending.clear();
    }

    #emitStatus(state) { this.#emit("status", { state, ...this.#target }); }
    #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  }

  // ---------- Player ----------
  /**
   * What Kodi is playing: active player, the item, progress and the item's place in its queue.
   * Refreshes itself on Kodi's player notifications. No DOM access.
   *
   * Events:
   *   "change"   { itemChanged, playlistChanged, positionChanged }  after refresh()
   *   "progress"                                                    after refresh() and refreshProgress()
   */
  class Player extends EventTarget {
    static ITEM_PROPERTIES = ["title", "artist", "album", "showtitle", "season", "episode", "year", "file", "channel"];
    static PROGRESS_PROPERTIES = ["time", "totaltime", "percentage", "speed"];
    static NOTIFICATIONS = new Set([
      "Player.OnPlay", "Player.OnAVStart", "Player.OnAVChange", "Player.OnPause", "Player.OnResume",
      "Player.OnSeek", "Player.OnSpeedChanged", "Player.OnStop", "Player.OnPropertyChanged",
    ]);

    playerId = null;     // null while nothing plays
    type = null;         // "video" | "audio" | "picture"
    nowPlaying = null;   // { title, sub, hasTitle } of the playing item
    progress = null;     // { time, totaltime, percentage, speed }
    playlistid = -1;     // queue the playing item belongs to (Media.VIDEO / Media.MUSIC), -1 if none
    position = -1;       // index of the playing item in that queue

    #conn;
    #refreshing = false;

    constructor(conn) {
      super();
      this.#conn = conn;
      conn.addEventListener("notification", (e) => {
        if (Player.NOTIFICATIONS.has(e.detail.method)) this.refresh();
      });
    }

    get isPlaying() { return this.playerId !== null; }

    /** Re-reads everything from Kodi. Errors are ignored; the next refresh tries again. */
    async refresh() {
      if (this.#refreshing) return;
      this.#refreshing = true;
      try {
        const players = await this.#conn.call("Player.GetActivePlayers");
        const p = players.find((x) => x.type === "video") || players[0];
        if (!p) { this.#setIdle(); return; }
        const [res, props] = await Promise.all([
          this.#conn.call("Player.GetItem", { playerid: p.playerid, properties: Player.ITEM_PROPERTIES }),
          this.#conn.call("Player.GetProperties", {
            playerid: p.playerid, properties: [...Player.PROGRESS_PROPERTIES, "playlistid", "position"],
          }),
        ]);
        const item = res.item || {};
        const desc = Media.describe(item, p.type);
        const itemChanged = !this.nowPlaying || desc.title !== this.nowPlaying.title || desc.sub !== this.nowPlaying.sub;
        const playlistChanged = props.playlistid !== this.playlistid;
        const positionChanged = props.position !== this.position;
        this.playerId = p.playerid;
        this.type = p.type;
        this.nowPlaying = { ...desc, hasTitle: Boolean(item.title) };
        this.progress = props;
        this.playlistid = props.playlistid;
        this.position = props.position;
        this.#emit("progress");
        this.#emit("change", { itemChanged, playlistChanged, positionChanged });
      } catch { /* the next run tries again */ }
      finally { this.#refreshing = false; }
    }

    /** Only time, percentage and speed: cheap enough for every second. */
    async refreshProgress() {
      if (!this.isPlaying) return;
      try {
        this.progress = await this.#conn.call("Player.GetProperties", {
          playerid: this.playerId, properties: Player.PROGRESS_PROPERTIES,
        });
        this.#emit("progress");
      } catch { this.playerId = null; }
    }

    /** Forget everything, e.g. after the connection closed. */
    reset() { this.#setIdle(); }

    playPause() { return this.#withPlayer((id) => this.#conn.call("Player.PlayPause", { playerid: id, play: "toggle" })); }
    stop() { return this.#withPlayer((id) => this.#conn.call("Player.Stop", { playerid: id })); }
    previous() { return this.#withPlayer((id) => this.#conn.call("Player.GoTo", { playerid: id, to: "previous" })); }
    next() { return this.#withPlayer((id) => this.#conn.call("Player.GoTo", { playerid: id, to: "next" })); }
    /** value: { step: "smallforward" | "smallbackward" | … } or { percentage: 0…100 } */
    seek(value) { return this.#withPlayer((id) => this.#conn.call("Player.Seek", { playerid: id, value })); }

    #setIdle() {
      const wasActive = this.playlistid !== -1 || this.nowPlaying !== null;
      this.playerId = null;
      this.type = null;
      this.nowPlaying = null;
      this.progress = null;
      this.playlistid = -1;
      this.position = -1;
      this.#emit("progress");
      this.#emit("change", { itemChanged: wasActive, playlistChanged: wasActive, positionChanged: wasActive });
    }

    async #withPlayer(fn) {
      if (!this.isPlaying) await this.refresh();
      if (!this.isPlaying) throw new Error("Nothing is playing");
      try { await fn(this.playerId); }
      finally { setTimeout(() => this.refresh(), 300); }
    }

    #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  }

  // ---------- Volume ----------
  /**
   * Kodi's volume (0…100) and mute state. Follows Application.OnVolumeChanged. No DOM access.
   * Events: "change" whenever volume or muted changed.
   */
  class Volume extends EventTarget {
    volume = null;
    muted = null;
    #conn;

    constructor(conn) {
      super();
      this.#conn = conn;
      conn.addEventListener("notification", (e) => {
        const { method, params } = e.detail;
        if (method === "Application.OnVolumeChanged" && params.data) this.update(params.data.volume, params.data.muted);
      });
    }

    /** Takes values reported by Kodi; missing values keep their old state. */
    update(volume, muted) {
      if (typeof volume === "number") this.volume = volume;
      if (typeof muted === "boolean") this.muted = muted;
      this.dispatchEvent(new Event("change"));
    }

    set(volume) { return this.#conn.call("Application.SetVolume", { volume }); }
    up() { return this.#conn.call("Application.SetVolume", { volume: "increment" }); }
    down() { return this.#conn.call("Application.SetVolume", { volume: "decrement" }); }
    toggleMute() { return this.#conn.call("Application.SetMute", { mute: "toggle" }); }
  }

  // ---------- Queue ----------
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
  class Queue extends EventTarget {
    static ITEM_PROPERTIES = ["title", "artist", "album", "showtitle", "season", "episode", "duration", "runtime", "file"];
    static NOTIFICATIONS = new Set(["Playlist.OnAdd", "Playlist.OnRemove", "Playlist.OnClear"]);
    static REFRESH_DELAY_MS = 150;   // collects bursts of notifications into one request

    shown = Media.VIDEO;
    items = [];

    #conn;
    #player;
    #timer = null;
    #lastKey = "";

    constructor(conn, player) {
      super();
      this.#conn = conn;
      this.#player = player;
      conn.addEventListener("notification", (e) => {
        if (Queue.NOTIFICATIONS.has(e.detail.method)) this.scheduleRefresh();
      });
      player.addEventListener("change", (e) => this.#onPlayerChange(e.detail));
    }

    /** Index of the playing item in the shown queue, -1 if it plays from elsewhere or nothing plays. */
    get currentIndex() {
      return this.#player.playlistid === this.shown ? this.#player.position : -1;
    }

    show(playlistid) {
      this.shown = playlistid;
      this.dispatchEvent(new Event("shown"));
      this.scheduleRefresh();
    }

    scheduleRefresh() {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.refresh(), Queue.REFRESH_DELAY_MS);
    }

    /**
     * Re-reads the shown queue. quiet: background refresh, errors are not reported.
     * force: report "change" even if nothing changed (manual refresh).
     */
    async refresh({ quiet = false, force = false } = {}) {
      if (force) this.#lastKey = "";
      if (!this.#conn.isOpen) { this.#setItems([]); return; }
      const playlistid = this.shown;
      try {
        const res = await this.#conn.call("Playlist.GetItems", { playlistid, properties: Queue.ITEM_PROPERTIES });
        if (playlistid === this.shown) this.#setItems(res.items || []); // tab may have changed meanwhile
      } catch (e) {
        if (!quiet) this.dispatchEvent(new CustomEvent("error", { detail: { message: e.message } }));
      }
    }

    reset() { this.#setItems([]); }

    /**
     * Adds a link. mode: "now" (play it right away), "next" (after the current item)
     * or "queue" (at the end). Audio files go to the music queue, everything else to video.
     */
    async add(url, mode) {
      const file = Media.toKodiFile(url);
      const pl = Media.playlistFor(file);
      const player = this.#player;
      const call = (method, params) => this.#conn.call(method, params);
      const playingHere = player.isPlaying && player.playlistid === pl && player.position >= 0;
      if (mode === "queue") {
        await call("Playlist.Add", { playlistid: pl, item: { file } });
        if (!player.isPlaying) {
          // nothing playing: start with the newly added item
          const { limits } = await call("Playlist.GetItems", { playlistid: pl });
          await call("Player.Open", { item: { playlistid: pl, position: Math.max(0, limits.total - 1) } });
        }
      } else if (playingHere) {
        await call("Playlist.Insert", { playlistid: pl, position: player.position + 1, item: { file } });
        if (mode === "now") await call("Player.GoTo", { playerid: player.playerId, to: "next" });
      } else if (mode === "next" && player.isPlaying) {
        // something else is playing (other queue or single file): put it first in its queue
        await call("Playlist.Insert", { playlistid: pl, position: 0, item: { file } });
      } else {
        await call("Playlist.Insert", { playlistid: pl, position: 0, item: { file } });
        await call("Player.Open", { item: { playlistid: pl, position: 0 } });
      }
      this.show(pl);
      setTimeout(() => player.refresh(), 600);
    }

    /** Plays the item at index i of the shown queue. */
    async play(i) {
      const player = this.#player;
      try {
        if (player.isPlaying && player.playlistid === this.shown) {
          await this.#conn.call("Player.GoTo", { playerid: player.playerId, to: i });
        } else {
          await this.#conn.call("Player.Open", { item: { playlistid: this.shown, position: i } });
        }
      } finally {
        setTimeout(() => player.refresh(), 500);
      }
    }

    async move(from, to) {
      try { await this.#conn.call("Playlist.Swap", { playlistid: this.shown, position1: from, position2: to }); }
      finally { this.scheduleRefresh(); }
    }

    async remove(i) {
      try { await this.#conn.call("Playlist.Remove", { playlistid: this.shown, position: i }); }
      finally { this.scheduleRefresh(); }
    }

    async clear() {
      if (!this.items.length) return;
      try { await this.#conn.call("Playlist.Clear", { playlistid: this.shown }); }
      finally { this.scheduleRefresh(); }
    }

    #onPlayerChange({ itemChanged, playlistChanged, positionChanged }) {
      const player = this.#player;
      if (!player.isPlaying) { this.scheduleRefresh(); return; }
      // when playback switches to another queue, show that queue (manual tab choice is kept otherwise)
      const pl = player.playlistid;
      if (playlistChanged && (pl === Media.MUSIC || pl === Media.VIDEO) && pl !== this.shown) {
        this.show(pl);
      } else if (playlistChanged || positionChanged) {
        this.scheduleRefresh();
      } else if (itemChanged) {
        this.#setItems(this.items); // e.g. an add-on just resolved the real title
      }
    }

    // Reports "change" only when something visible changed. This keeps hover buttons
    // and the scroll position stable during the regular background refresh.
    #setItems(items) {
      this.items = items;
      const key = JSON.stringify([this.shown, this.currentIndex, this.#player.nowPlaying, items]);
      if (key === this.#lastKey) return;
      this.#lastKey = key;
      this.dispatchEvent(new Event("change"));
    }
  }

  // ---------- Remote ----------
  /** Navigation and other one-shot commands: arrows, OK, menus, text input, fullscreen. No DOM access. */
  class Remote {
    #conn;
    constructor(conn) { this.#conn = conn; }

    /** name: "Up", "Down", "Left", "Right", "Select", "Back", "Home", "Info", "ContextMenu", "ShowOSD", … */
    input(name) { return this.#conn.call("Input." + name); }
    /** Types into an on-screen keyboard that is open in Kodi. */
    sendText(text) { return this.#conn.call("Input.SendText", { text, done: true }); }
    toggleFullscreen() { return this.#conn.call("GUI.SetFullscreen", { fullscreen: "toggle" }); }
  }

  // =====================================================================
  // Views: the only code that touches the DOM. Each view reads its model,
  // listens to the model's events and turns clicks and keys into model calls.
  // =====================================================================
  const $ = (id) => document.getElementById(id);

  /** The message line at the bottom; also runs UI commands and reports their errors. */
  class Toast {
    static SHOW_MS = 4000;
    #el = $("toast");
    #timer = null;

    show(message) {
      this.#el.textContent = message;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => { this.#el.textContent = ""; }, Toast.SHOW_MS);
    }

    /** Runs fn; shows its error instead of throwing. Returns fn's result, or undefined on error. */
    async run(fn) {
      try { return await fn(); }
      catch (e) { this.show(e.message); return undefined; }
    }
  }

  /** Address fields, connect button and status line. */
  class ConnectionView {
    #conn;

    constructor(conn) {
      this.#conn = conn;
      conn.addEventListener("status", (e) => this.#onStatus(e.detail));
      $("connectBtn").addEventListener("click", () => (conn.isActive ? conn.disconnect() : this.connect()));
      for (const id of ["host", "port"]) {
        $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") this.connect(); });
        // Typing a new address cancels pending attempts (an open connection stays)
        $(id).addEventListener("input", () => {
          if (conn.isActive && !conn.isOpen) {
            conn.disconnect();
            this.setStatus("", "Address changed – press Enter or “Connect” to connect");
          }
        });
      }
    }

    /** Puts a saved address into the fields; connects if there is one. */
    restore(host, port) {
      $("host").value = host;
      $("port").value = port;
      if (host) this.connect();
    }

    /** Starts a new connection using the values from the input fields. */
    connect() {
      const host = $("host").value.trim().replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
      const port = $("port").value.trim() || "9090";
      if (!host) { this.setStatus("err", "Please enter the IP address of your Kodi"); $("host").focus(); return; }
      this.#conn.connect(host, port);
    }

    /** Longer status line once we know which Kodi we talk to. */
    showKodi(host, app, apiVersion) {
      const v = app.version || {};
      const kodi = `${app.name || "Kodi"} ${v.major ?? ""}${v.minor !== undefined ? "." + v.minor : ""}`;
      this.setStatus("ok", `Connected to ${kodi} at ${host} (API ${apiVersion.major}.${apiVersion.minor})`);
    }

    /** state: "" | "ok" | "warn" | "err" (colour of the dot) */
    setStatus(state, text) {
      $("dot").className = "dot " + state;
      $("statusText").textContent = text;
    }

    #onStatus({ state, host, port }) {
      $("connectBtn").textContent = this.#conn.isActive ? "Disconnect" : "Connect";
      $("connectBtn").classList.toggle("primary", !this.#conn.isActive);
      switch (state) {
        case "connecting": this.setStatus("warn", `Connecting to ${host}:${port} …`); break;
        case "open":       this.setStatus("ok", `Connected to ${host}`); break;
        case "invalid":    this.setStatus("err", "Invalid address"); break;
        case "retrying":
          this.setStatus("err", `Cannot reach ${host}:${port}. Retrying in 5 s … (Remote control allowed in Kodi? Same network?)`);
          break;
        case "closed":     this.setStatus("", "Disconnected"); break;
      }
    }
  }

  /** Title, subtitle, progress bar and play/pause symbol. Clicking the bar seeks. */
  class NowPlayingView {
    #player;

    constructor(player, toast) {
      this.#player = player;
      player.addEventListener("change", () => this.#renderItem());
      player.addEventListener("progress", () => this.#renderProgress());
      $("progress").addEventListener("click", (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const percentage = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
        toast.run(() => player.seek({ percentage }));
      });
    }

    #renderItem() {
      const now = this.#player.nowPlaying;
      $("nowTitle").textContent = now ? now.title : "Nothing playing";
      $("nowSub").textContent = now ? now.sub : "";
    }

    #renderProgress() {
      const p = this.#player.progress;
      if (!p) {
        $("progressBar").style.width = "0";
        $("tCur").textContent = "0:00";
        $("tTot").textContent = "0:00";
        $("ppBtn").textContent = "⏯";
        return;
      }
      $("progressBar").style.width = Math.max(0, Math.min(100, p.percentage || 0)) + "%";
      $("tCur").textContent = Media.fmtTime(p.time);
      $("tTot").textContent = Media.fmtTime(p.totaltime);
      $("ppBtn").textContent = p.speed === 0 ? "▶" : "⏸";
    }
  }

  /** Volume slider, number and mute symbol. */
  class VolumeView {
    #volume;
    #dragging = false;   // don't move the slider under the user's mouse

    constructor(volume, toast) {
      this.#volume = volume;
      volume.addEventListener("change", () => this.#render());
      $("vol").addEventListener("input", () => { this.#dragging = true; $("volVal").textContent = $("vol").value; });
      $("vol").addEventListener("change", async () => {
        await toast.run(() => volume.set(Number($("vol").value)));
        this.#dragging = false;
      });
    }

    #render() {
      const { volume: level, muted } = this.#volume;
      if (typeof level === "number" && !this.#dragging) $("vol").value = level;
      if (typeof level === "number") $("volVal").textContent = Math.round(level);
      if (typeof muted === "boolean") $("muteBtn").textContent = muted ? "🔇" : "🔊";
    }
  }

  /** All command buttons (data-act / data-input), keyboard shortcuts and "Send text". */
  class RemoteView {
    constructor({ conn, player, volume, remote, toast }) {
      const run = (fn) => () => toast.run(fn);
      const input = (name) => run(() => remote.input(name));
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
      document.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", actions[b.dataset.act]));
      document.querySelectorAll("[data-input]").forEach((b) => b.addEventListener("click", input(b.dataset.input)));

      // Keyboard control (not while typing in a field)
      const keymap = {
        ArrowUp: input("Up"), ArrowDown: input("Down"), ArrowLeft: input("Left"), ArrowRight: input("Right"),
        Enter: input("Select"), Escape: input("Back"), Backspace: input("Back"),
        " ": actions.playpause, x: actions.stop, m: actions.mute,
        "+": actions.volup, "=": actions.volup, "-": actions.voldown,
        h: input("Home"), i: input("Info"), c: input("ContextMenu"), o: input("ShowOSD"), f: actions.fullscreen,
      };
      document.addEventListener("keydown", (e) => {
        if (e.target.matches("input[type=text], input[type=number]")) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (!conn.isOpen) return;
        const fn = keymap[e.key] || keymap[e.key.toLowerCase()];
        if (fn) { e.preventDefault(); fn(); }
      });

      const sendText = async () => {
        const text = $("textIn").value;
        if (!text) return;
        const r = await toast.run(() => remote.sendText(text));
        if (r !== undefined) $("textIn").value = "";
      };
      $("textBtn").addEventListener("click", sendText);
      $("textIn").addEventListener("keydown", (e) => { if (e.key === "Enter") sendText(); });
    }
  }

  /** "Play a link on Kodi": URL field with Play now / Play next / Add to queue. */
  class LinkView {
    constructor(queue, toast) {
      // mode: "now" | "next" | "queue"
      const add = async (mode) => {
        const url = $("urlIn").value.trim();
        if (!url) { $("urlIn").focus(); return; }
        try {
          await queue.add(url, mode);
          $("urlIn").value = "";
        } catch (e) { toast.show(e.message); }
      };
      $("urlPlayBtn").addEventListener("click", () => add("now"));
      $("urlNextBtn").addEventListener("click", () => add("next"));
      $("urlQueueBtn").addEventListener("click", () => add("queue"));
      $("urlIn").addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        add(e.metaKey || e.ctrlKey ? "queue" : e.shiftKey ? "next" : "now");
      });
    }
  }

  /** The queue card: Video/Music tabs, list with play/move/remove, refresh and clear. */
  class QueueView {
    #queue;
    #player;
    #toast;

    constructor(queue, player, toast) {
      this.#queue = queue;
      this.#player = player;
      this.#toast = toast;
      queue.addEventListener("shown", () => this.#renderTabs());
      queue.addEventListener("change", () => this.#renderList());
      queue.addEventListener("error", (e) => toast.show(e.detail.message));
      document.querySelectorAll("#qSeg button").forEach((b) =>
        b.addEventListener("click", () => queue.show(Number(b.dataset.pl))));
      $("qRefresh").addEventListener("click", () => { player.refresh(); queue.refresh({ force: true }); });
      $("qClear").addEventListener("click", () => toast.run(() => queue.clear()));
    }

    #renderTabs() {
      document.querySelectorAll("#qSeg button").forEach((b) =>
        b.classList.toggle("on", Number(b.dataset.pl) === this.#queue.shown));
    }

    #renderList() {
      const queue = this.#queue, run = (fn) => this.#toast.run(fn);
      const items = queue.items;
      const ul = $("queue");
      ul.textContent = "";
      $("qEmpty").style.display = items.length ? "none" : "";
      const cur = queue.currentIndex;
      items.forEach((it, i) => {
        const { title, sub } = this.#describe(it, i === cur);
        const li = document.createElement("li");
        if (i === cur) li.classList.add("current");
        li.title = i === cur ? "Playing now" : "Click to play";

        const num = this.#el("span", "qnum", i === cur ? "▶" : String(i + 1));
        const text = this.#el("div", "qtext");
        text.append(this.#el("div", "qtitle", title));
        if (sub) text.append(this.#el("div", "qsub", sub));
        const dur = this.#el("span", "qdur", Media.fmtSeconds(it.duration || it.runtime));

        // the playing item can't be moved or removed, and nothing can jump over it
        const up = this.#button("↑", "Move up", i === 0 || i === cur || i - 1 === cur, () => run(() => queue.move(i, i - 1)));
        const down = this.#button("↓", "Move down", i === items.length - 1 || i === cur || i + 1 === cur, () => run(() => queue.move(i, i + 1)));
        const del = this.#button("✕", "Remove", i === cur, () => run(() => queue.remove(i)));

        li.append(num, text, dur, up, down, del);
        li.addEventListener("click", () => run(() => queue.play(i)));
        ul.append(li);
      });
    }

    #describe(item, isCurrent) {
      const now = this.#player.nowPlaying;
      // Kodi often only knows the real title once an item plays; use it for the current entry
      if (isCurrent && !item.title && now && now.hasTitle) return now;
      return Media.describe(item, this.#queue.shown === Media.MUSIC ? "audio" : "video");
    }

    #el(tag, className, text) {
      const el = document.createElement(tag);
      el.className = className;
      if (text !== undefined) el.textContent = text;
      return el;
    }

    #button(label, tip, disabled, onClick) {
      const b = this.#el("button", "qbtn", label);
      b.title = tip;
      b.disabled = disabled;
      b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
      return b;
    }
  }

  // =====================================================================
  // App: creates models and views, connects them and runs the refresh timer.
  // =====================================================================
  class App {
    static PLAYER_REFRESH_EVERY = 10;   // seconds; in between only the progress is read
    static QUEUE_REFRESH_EVERY = 5;     // seconds; Kodi does not announce every queue change

    #timer = null;
    #tick = 0;

    constructor() {
      this.settings = new Settings();
      this.conn = new KodiConnection();
      this.player = new Player(this.conn);
      this.volume = new Volume(this.conn);
      this.queue = new Queue(this.conn, this.player);
      this.remote = new Remote(this.conn);

      this.toast = new Toast();
      this.connectionView = new ConnectionView(this.conn);
      new NowPlayingView(this.player, this.toast);
      new VolumeView(this.volume, this.toast);
      new RemoteView(this);
      new LinkView(this.queue, this.toast);
      new QueueView(this.queue, this.player, this.toast);

      this.conn.addEventListener("status", (e) => {
        const { state, host, port } = e.detail;
        if (state === "open") this.#onOpen(host, port);
        else if (state === "retrying" || state === "closed") this.#onClose();
      });
      this.conn.addEventListener("notification", (e) => {
        if (["System.OnQuit", "System.OnRestart", "System.OnSleep"].includes(e.detail.method)) {
          this.toast.show("Kodi is shutting down or going to sleep");
        }
      });

      // Coming back to the window: catch up at once instead of waiting for the next tick
      const catchUp = () => {
        if (this.conn.isOpen) { this.player.refresh(); this.queue.refresh({ quiet: true }); }
      };
      window.addEventListener("focus", catchUp);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) catchUp(); });
    }

    start() {
      this.connectionView.restore(this.settings.get("kodi.host", ""), this.settings.get("kodi.port", "9090"));
    }

    async #onOpen(host, port) {
      this.settings.set("kodi.host", host);
      this.settings.set("kodi.port", port);
      $("controls").classList.remove("disabled");
      try {
        const [ver, app] = await Promise.all([
          this.conn.call("JSONRPC.Version"),
          this.conn.call("Application.GetProperties", { properties: ["name", "version", "volume", "muted"] }),
        ]);
        this.connectionView.showKodi(host, app, ver.version);
        this.volume.update(app.volume, app.muted);
      } catch { /* status line just stays shorter */ }
      this.player.refresh();
      this.#startTimer();
    }

    #onClose() {
      this.#stopTimer();
      $("controls").classList.add("disabled");
      this.player.reset();
      this.queue.reset();
    }

    #startTimer() {
      this.#stopTimer();
      this.#timer = setInterval(() => {
        this.#tick++;
        if (this.#tick % App.PLAYER_REFRESH_EVERY === 0) this.player.refresh();
        else this.player.refreshProgress();
        // Queue only reports real changes, so this does not redraw the list every time
        if (this.#tick % App.QUEUE_REFRESH_EVERY === 0) this.queue.refresh({ quiet: true });
      }, 1000);
    }

    #stopTimer() { clearInterval(this.#timer); this.#timer = null; }
  }

  new App().start();
})();
