import { useEffect, useRef, useState } from "react";
import { useModels } from "../react/models-context.tsx";
import { useModel } from "../react/use-model.ts";
import common from "../styles/common.module.css";
import styles from "./connection-panel.module.css";

/** Colour of the status dot */
type StatusColour = "" | "ok" | "warn" | "err";
type Status = { colour: StatusColour; text: string };

/** Address fields, connect button and status line. */
export function ConnectionPanel() {
  const { conn, settings, kodiInfo } = useModels();
  useModel(conn);
  const [host, setHost] = useState(() => settings.get("kodi.host", ""));
  const [port, setPort] = useState(() => settings.get("kodi.port", "9090"));
  const [status, setStatus] = useState<Status>({
    colour: "",
    text: "Not connected",
  });
  const hostField = useRef<HTMLInputElement>(null);

  useEffect(
    () =>
      conn.on("status", (e) => {
        const { state, host, port } = e.detail;
        switch (state) {
          case "connecting":
            setStatus({
              colour: "warn",
              text: `Connecting to ${host}:${port} …`,
            });
            break;
          case "open":
            setStatus({ colour: "ok", text: `Connected to ${host}` });
            break;
          case "invalid":
            setStatus({ colour: "err", text: "Invalid address" });
            break;
          case "retrying":
            setStatus({
              colour: "err",
              text: `Cannot reach ${host}:${port}. Retrying in 5 s … (Remote control allowed in Kodi? Same network?)`,
            });
            break;
          case "closed":
            setStatus({ colour: "", text: "Disconnected" });
            break;
        }
      }),
    [conn],
  );

  // Longer status line once we know which Kodi we talk to
  useEffect(
    () =>
      kodiInfo.on("change", () => {
        const { app, api } = kodiInfo;
        const v = app.version || { major: undefined, minor: undefined };
        const kodi = `${app.name || "Kodi"} ${v.major ?? ""}${v.minor !== undefined ? `.${v.minor}` : ""}`;
        setStatus({
          colour: "ok",
          text: `Connected to ${kodi} at ${kodiInfo.host} (API ${api.major}.${api.minor})`,
        });
      }),
    [kodiInfo],
  );

  /** Starts a new connection using the values from the input fields. */
  const connect = () => {
    const h = host
      .trim()
      .replace(/^wss?:\/\//, "")
      .replace(/\/.*$/, "");
    const p = port.trim() || "9090";
    if (!h) {
      setStatus({
        colour: "err",
        text: "Please enter the IP address of your Kodi",
      });
      hostField.current.focus();
      return;
    }
    conn.connect(h, p);
  };

  /** Typing a new address cancels pending attempts (an open connection stays). */
  const onAddressInput = () => {
    if (conn.isActive && !conn.isOpen) {
      conn.disconnect();
      setStatus({
        colour: "",
        text: "Address changed – press Enter or “Connect” to connect",
      });
    }
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    connect();
    // On a phone the on-screen keyboard would keep covering the remote
    if (host.trim() && matchMedia("(hover: none)").matches)
      e.currentTarget.blur();
  };

  return (
    <section className={common.card}>
      <h1 className={styles.title}>WebSocket Remote for Kodi</h1>
      <div className={common.row}>
        <input
          id="host"
          className={styles.host}
          ref={hostField}
          type="text"
          aria-label="Kodi IP address"
          placeholder="IP address, e.g. 192.168.1.50"
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="go"
          spellCheck={false}
          value={host}
          onChange={(e) => {
            setHost(e.target.value);
            onAddressInput();
          }}
          onKeyDown={onKeyDown}
        />
        <input
          id="port"
          className={styles.port}
          type="number"
          aria-label="Port"
          min="1"
          max="65535"
          enterKeyHint="go"
          title="WebSocket port (default 9090)"
          value={port}
          onChange={(e) => {
            setPort(e.target.value);
            onAddressInput();
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          id="connectBtn"
          className={conn.isActive ? undefined : styles.primary}
          onClick={() => (conn.isActive ? conn.disconnect() : connect())}
        >
          {conn.isActive ? "Disconnect" : "Connect"}
        </button>
      </div>
      <div className={styles.status}>
        <span
          id="dot"
          className={
            status.colour
              ? `${styles.dot} ${styles[status.colour]}`
              : styles.dot
          }
        ></span>
        <span id="statusText">{status.text}</span>
      </div>
    </section>
  );
}
