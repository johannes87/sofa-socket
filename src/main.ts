// Entry point. esbuild bundles this and everything it imports into dist/remote.js,
// a classic script (IIFE) that remote.html loads at the end of <body>.
// Global styles first, so the component styles that follow can build on them
import "./styles/tokens.css";
import "./styles/base.css";
import { connectAndroidApp } from "./android-bridge.ts";
import { App } from "./app.ts";
import { render } from "./react/render.tsx";

const app = new App();
connectAndroidApp(app);
render(app, document.getElementById("root"));
