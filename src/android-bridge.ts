// The page's side of the bridge to the Android app (android/app/src/main/java/…/VolumeBridge.kt).
// The app injects window.kodiAndroid (WebViewCompat.addWebMessageListener). It is missing in a
// browser and in the Mac app; nothing happens there.
import type { App } from "./app.ts";

/** What the app needs to know: whether the volume keys should control Kodi. */
type StatusMessage = { type: "status"; connected: boolean };
type VolumeKey = "volumeUp" | "volumeDown";

type AndroidBridge = {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};

/**
 * Tells the Android app on every "status" event whether Kodi is connected, and turns its
 * volume keys into volume commands. Call it before app.start(), so no status is missed.
 */
export function connectAndroidApp(
  app: App,
  bridge = (window as Window & { kodiAndroid?: AndroidBridge }).kodiAndroid,
): void {
  if (!bridge) return;

  const report = () => {
    const message: StatusMessage = {
      type: "status",
      connected: app.conn.isOpen,
    };
    bridge.postMessage(JSON.stringify(message));
  };
  app.conn.on("status", report);
  report(); // also tells the app where to send the keys

  // A held key repeats faster than Kodi may answer: skip repeats while a step is under way
  let busy = false;
  const step = async (key: VolumeKey) => {
    if (busy) return;
    busy = true;
    await app.toast.run(() =>
      key === "volumeUp" ? app.volume.up() : app.volume.down(),
    );
    busy = false;
  };
  bridge.onmessage = (event) => {
    if (event.data === "volumeUp" || event.data === "volumeDown")
      step(event.data);
  };
}
