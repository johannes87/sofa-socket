// App: creates models and views, connects them and runs the refresh timer.
import { KodiConnection } from "./connection.ts";
import { Player } from "./models/player.ts";
import { Queue } from "./models/queue.ts";
import { Remote } from "./models/remote.ts";
import { Settings } from "./models/settings.ts";
import { Volume } from "./models/volume.ts";
import { ConnectionView } from "./views/connection-view.ts";
import { $ } from "./views/dom.ts";
import { LinkView } from "./views/link-view.ts";
import { NowPlayingView } from "./views/now-playing-view.ts";
import { QueueView } from "./views/queue-view.ts";
import { RemoteView } from "./views/remote-view.ts";
import { Toast } from "./views/toast.ts";
import { VolumeView } from "./views/volume-view.ts";

export class App {
  static PLAYER_REFRESH_EVERY = 10;   // seconds; in between only the progress is read
  static QUEUE_REFRESH_EVERY = 5;     // seconds; Kodi does not announce every queue change

  readonly settings: Settings;
  readonly conn: KodiConnection;
  readonly player: Player;
  readonly volume: Volume;
  readonly queue: Queue;
  readonly remote: Remote;
  readonly toast: Toast;
  readonly connectionView: ConnectionView;

  #timer: number | null = null;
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

    this.conn.on("status", (e) => {
      const { state, host, port } = e.detail;
      if (state === "open") this.#onOpen(host, port);
      else if (state === "retrying" || state === "closed") this.#onClose();
    });
    this.conn.on("notification", (e) => {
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

  start(): void {
    this.connectionView.restore(this.settings.get("kodi.host", ""), this.settings.get("kodi.port", "9090"));
  }

  async #onOpen(host: string, port: string): Promise<void> {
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

  #onClose(): void {
    this.#stopTimer();
    $("controls").classList.add("disabled");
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
      if (this.#tick % App.QUEUE_REFRESH_EVERY === 0) this.queue.refresh({ quiet: true });
    }, 1000);
  }

  #stopTimer(): void { clearInterval(this.#timer); this.#timer = null; }
}
