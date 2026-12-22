// App: creates the models, connects them and runs the refresh timer. No rendering: the React
// components get the App through ModelsProvider (react/hooks/models-context.tsx).
import { KodiConnection } from "./connection.ts";
import { KodiInfo } from "./models/kodi-info.ts";
import { Player } from "./models/player.ts";
import { Queue } from "./models/queue.ts";
import { Remote } from "./models/remote.ts";
import { Settings } from "./models/settings.ts";
import { Toast } from "./models/toast.ts";
import { Volume } from "./models/volume.ts";

export class App {
  // seconds; in between only the progress is read
  static PLAYER_REFRESH_EVERY = 10;
  // seconds; Kodi does not announce every queue change
  static QUEUE_REFRESH_EVERY = 5;

  readonly settings = new Settings();
  readonly conn = new KodiConnection();
  readonly kodiInfo = new KodiInfo();
  readonly player = new Player(this.conn);
  readonly volume = new Volume(this.conn);
  readonly queue = new Queue(this.conn, this.player);
  readonly remote = new Remote(this.conn);
  readonly toast = new Toast();

  #started = false;
  #timer: number | null = null;
  #tick = 0;

  constructor() {
    this.conn.on("status", (e) => {
      const { state, host, port } = e.detail;
      if (state === "open") this.#onOpen(host, port);
      else if (state === "retrying" || state === "closed") this.#onClose();
    });
    this.conn.on("notification", (e) => {
      if (
        ["System.OnQuit", "System.OnRestart", "System.OnSleep"].includes(
          e.detail.method,
        )
      ) {
        this.toast.show("Kodi is shutting down or going to sleep");
      }
    });
    this.queue.on("error", (e) => this.toast.show(e.detail.message));

    // Coming back to the window: catch up at once instead of waiting for the next tick, and
    // reconnect at once if the connection was lost in the meantime (phones cut it in standby)
    const catchUp = () => {
      if (this.conn.isOpen) {
        this.player.refresh();
        this.queue.refresh({ quiet: true });
      } else {
        this.conn.retryNow();
      }
    };
    window.addEventListener("focus", catchUp);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) catchUp();
    });
  }

  /**
   * Connects to the saved Kodi address, if there is one. RemoteApp calls this once its
   * components listen, so they see the first "connecting" status. Only the first call counts.
   */
  start(): void {
    if (this.#started) return;
    this.#started = true;
    const host = this.settings.get("kodi.host", "");
    if (host) this.conn.connect(host, this.settings.get("kodi.port", "9090"));
  }

  async #onOpen(host: string, port: string): Promise<void> {
    this.settings.set("kodi.host", host);
    this.settings.set("kodi.port", port);
    try {
      const [ver, app] = await Promise.all([
        this.conn.call("JSONRPC.Version"),
        this.conn.call("Application.GetProperties", {
          properties: ["name", "version", "volume", "muted"],
        }),
      ]);
      this.kodiInfo.set(host, app, ver.version);
      this.volume.update(app.volume, app.muted);
    } catch {
      /* status line just stays shorter */
    }
    this.player.refresh();
    this.#startTimer();
  }

  #onClose(): void {
    this.#stopTimer();
    this.player.reset();
    this.queue.reset();
  }

  #startTimer(): void {
    this.#stopTimer();
    this.#timer = setInterval(() => {
      this.#tick++;
      if (this.#tick % App.PLAYER_REFRESH_EVERY === 0) this.player.refresh();
      else this.player.refreshProgress();
      // Queue only reports real changes, so this does not redraw the list every time
      if (this.#tick % App.QUEUE_REFRESH_EVERY === 0)
        this.queue.refresh({ quiet: true });
    }, 1000);
  }

  #stopTimer(): void {
    clearInterval(this.#timer);
    this.#timer = null;
  }
}
