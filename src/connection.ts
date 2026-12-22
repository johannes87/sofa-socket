// KodiConnection: JSON-RPC over WebSocket
import { Emitter } from "./emitter.ts";
import type {
  KodiMessage,
  KodiNotification,
  KodiResults,
} from "./kodi-types.ts";

export type ConnectionState =
  | "connecting"
  | "open"
  | "retrying"
  | "closed"
  | "invalid";
export type StatusDetail = {
  state: ConnectionState;
  host: string;
  port: string;
};
export type ConnectionEvents = {
  status: StatusDetail;
  notification: KodiNotification;
};

type PendingCall = {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
  method: string;
};

/**
 * Owns the WebSocket to Kodi: connecting, retrying, timeouts and matching
 * JSON-RPC responses to their requests. Knows nothing about the UI.
 *
 * Events (data in event.detail):
 *   "status"       { state, host, port }  state: "connecting" | "open" | "retrying" | "closed" | "invalid"
 *   "notification" { method, params }     messages Kodi sends on its own (Player.OnPlay, …)
 */
export class KodiConnection extends Emitter<ConnectionEvents> {
  static CALL_TIMEOUT_MS = 8000;
  static CONNECT_TIMEOUT_MS = 6000; // give up a hanging attempt (e.g. wrong IP)
  static RETRY_MS = 5000;

  #ws: WebSocket | null = null;
  #nextId = 1;
  // request id → { resolve, reject, timer, method }
  #pending = new Map<number, PendingCall>();
  // address of the last connection the user started
  #target: { host: string; port: string } | null = null;
  #wanted = false; // true from connect() until disconnect()
  #retryTimer: number | null = null;
  #connectTimer: number | null = null;

  get isOpen(): boolean {
    return this.#ws !== null && this.#ws.readyState === WebSocket.OPEN;
  }
  /** True while connected or trying to connect, including the pauses between retries. */
  get isActive(): boolean {
    return this.#wanted;
  }

  /** Connects to host:port. Automatic retries reuse this address. */
  connect(host: string, port: string): void {
    this.#target = { host, port };
    this.#open();
  }

  /** While waiting for the next automatic retry: tries at once. Otherwise does nothing. */
  retryNow(): void {
    if (this.#wanted && !this.#ws) this.#open();
  }

  disconnect(): void {
    this.#wanted = false;
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#connectTimer);
    // with a socket, its onclose reports "closed"
    if (this.#ws) this.#ws.close();
    else this.#emitStatus("closed");
  }

  /** Sends a JSON-RPC request. Resolves with the result; rejects on a Kodi error, timeout or lost connection. */
  call<M extends string>(
    method: M,
    params?: object,
  ): Promise<M extends keyof KodiResults ? KodiResults[M] : unknown> {
    return new Promise((resolve, reject) => {
      if (!this.isOpen) {
        reject(new Error("Not connected"));
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Timeout: ${method}`));
      }, KodiConnection.CALL_TIMEOUT_MS);
      this.#pending.set(id, { resolve, reject, timer, method });
      const msg: {
        jsonrpc: string;
        method: string;
        id: number;
        params?: object;
      } = { jsonrpc: "2.0", method, id };
      if (params !== undefined) msg.params = params;
      this.#ws.send(JSON.stringify(msg));
    });
  }

  #open(): void {
    const { host, port } = this.#target;
    this.#wanted = true;
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#connectTimer);
    if (this.#ws) {
      this.#ws.onclose = null;
      this.#ws.close();
      this.#ws = null;
    }
    this.#emitStatus("connecting");

    let sock: WebSocket;
    try {
      sock = new WebSocket(`ws://${host}:${port}/jsonrpc`);
    } catch {
      this.#wanted = false;
      this.#emitStatus("invalid");
      return;
    }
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
      if (this.#ws !== sock) return; // an older socket we already replaced
      clearTimeout(this.#connectTimer);
      this.#ws = null;
      this.#failPending();
      if (this.#wanted) {
        this.#retryTimer = setTimeout(
          () => this.#open(),
          KodiConnection.RETRY_MS,
        );
        this.#emitStatus("retrying");
      } else {
        this.#emitStatus("closed");
      }
    };
  }

  #handleMessage(data: string): void {
    let msg: KodiMessage | KodiMessage[];
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      if (m.id !== undefined && this.#pending.has(m.id)) {
        const p = this.#pending.get(m.id);
        this.#pending.delete(m.id);
        clearTimeout(p.timer);
        if (m.error) {
          const detail = m.error.data?.message
            ? ` (${m.error.data.message})`
            : "";
          p.reject(new Error(`${p.method}: ${m.error.message}${detail}`));
        } else {
          p.resolve(m.result);
        }
      } else if (m.method) {
        this.emit("notification", { method: m.method, params: m.params || {} });
      }
    }
  }

  #failPending(): void {
    for (const [, p] of this.#pending) {
      clearTimeout(p.timer);
      p.reject(new Error("Connection closed"));
    }
    this.#pending.clear();
  }

  #emitStatus(state: ConnectionState): void {
    this.emit("status", { state, ...this.#target });
  }
}
