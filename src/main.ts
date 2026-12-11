// Entry point. esbuild bundles this and everything it imports into dist/kodi-remote.js,
// a classic script (IIFE) that Kodi-Remote.html loads at the end of <body>.
import { App } from "./app.ts";

new App().start();
