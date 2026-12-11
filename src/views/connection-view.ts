import type { KodiConnection, StatusDetail } from "../connection.ts";
import type { ApplicationProperties, JsonRpcVersion } from "../kodi-types.ts";
import { $ } from "./dom.ts";

/** Colour of the status dot */
type StatusColour = "" | "ok" | "warn" | "err";

/** Address fields, connect button and status line. */
export class ConnectionView {
  #conn: KodiConnection;

  constructor(conn: KodiConnection) {
    this.#conn = conn;
    conn.on("status", (e) => this.#onStatus(e.detail));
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
  restore(host: string, port: string): void {
    $("host", HTMLInputElement).value = host;
    $("port", HTMLInputElement).value = port;
    if (host) this.connect();
  }

  /** Starts a new connection using the values from the input fields. */
  connect(): void {
    const host = $("host", HTMLInputElement).value.trim().replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
    const port = $("port", HTMLInputElement).value.trim() || "9090";
    if (!host) { this.setStatus("err", "Please enter the IP address of your Kodi"); $("host").focus(); return; }
    this.#conn.connect(host, port);
  }

  /** Longer status line once we know which Kodi we talk to. */
  showKodi(host: string, app: ApplicationProperties, apiVersion: JsonRpcVersion): void {
    const v: Partial<ApplicationProperties["version"]> = app.version || {};
    const kodi = `${app.name || "Kodi"} ${v.major ?? ""}${v.minor !== undefined ? "." + v.minor : ""}`;
    this.setStatus("ok", `Connected to ${kodi} at ${host} (API ${apiVersion.major}.${apiVersion.minor})`);
  }

  setStatus(state: StatusColour, text: string): void {
    $("dot").className = "dot " + state;
    $("statusText").textContent = text;
  }

  #onStatus({ state, host, port }: StatusDetail): void {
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
