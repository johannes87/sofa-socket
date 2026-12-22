// Entry point. esbuild bundles this and everything it imports into dist/kodi-remote.js,
// a classic script (IIFE) that Kodi-Remote.html loads at the end of <body>.
// Global styles first, so the component styles that follow can build on them
import "./styles/tokens.css";
import "./styles/base.css";
import { createRoot } from "react-dom/client";
import { connectAndroidApp } from "./android-bridge.ts";
import { App } from "./app.ts";
import { RemoteApp } from "./components/remote-app.tsx";
import { ModelsProvider } from "./react/models-context.tsx";

const app = new App();
connectAndroidApp(app);
createRoot(document.getElementById("root")).render(
  <ModelsProvider app={app}>
    <RemoteApp />
  </ModelsProvider>,
);
