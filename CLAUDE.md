# Kodi Remote: notes for Claude

A small macOS remote control for Kodi. See README.md for features, layout and commands.

## Language

- Talk to the user in **German**.
- Code, comments, UI text, README and commit messages are in **English**.

## Hard constraints

- Talk to Kodi only via **JSON-RPC over WebSocket** (`ws://<host>:9090/jsonrpc`). Do not use Kodi's HTTP
  control or web interface (port 8080).
- The remote is `src/Kodi-Remote.html` (markup and CSS) plus one classic script, `src/kodi-remote.js`,
  loaded with `<script src="kodi-remote.js"></script>`. It must keep working when opened directly as a
  local file (`file://`) and inside the app. So: no build step, no framework, no ES modules
  (`import`/`export` and `type="module"` are blocked for `file://` in Chrome/Firefox), no CDN
  dependencies. Don't split the script into more files.
- Don't suggest hosting the page on a website: an HTTPS page may not open `ws://` connections to the LAN.

## Architecture of `src/kodi-remote.js` (keep it this way)

- `Media`: pure helpers without state or DOM. Keep them between the `// <media>` and `// </media>`
  markers. `tests/test_media.mjs` loads that code. New pure logic goes here, with a unit test.
- `KodiConnection`: WebSocket, retries, timeouts, JSON-RPC. Events: `status`, `notification`.
- Models (`Settings`, `Player`, `Volume`, `Queue`, `Remote`): state and Kodi commands, **no DOM access**.
  They subscribe to Kodi notifications themselves and report changes as events: `KodiConnection`,
  `Player`, `Volume` and `Queue` extend `Emitter` (an `EventTarget`); they send with `emit(...)`,
  others listen with `on(...)`. Each class declares its events and their `detail` types in a typedef.
- Views (`Toast`, `ConnectionView`, `NowPlayingView`, `VolumeView`, `RemoteView`, `LinkView`, `QueueView`):
  the **only** code that touches the DOM. They render their model and turn clicks and keys into model calls.
- `App`: creates and connects everything and runs the refresh timer.
- Private state uses `#fields`. Model commands throw on errors; views show them via `toast.run(...)`.
- Types: `// @ts-check` with JSDoc (`@typedef`, `@param`, `@type`), checked by `jsconfig.json`.
  Kodi's JSON-RPC answers are typedefs at the top; when reading the result of another method, add it
  to `KodiResults`. Get elements with `$(id)` or `$(id, HTMLInputElement)`, which throws for a wrong id,
  instead of `document.getElementById` with `!` or casts.

## macOS app (`macos/`)

- `main.js` is JXA, run by `osascript` from `macos/KodiRemote`. It opens a WKWebView with the HTML file.
- `ObjC.registerSubclass` must be called **without** `protocols` (JXA fails with "protocol does not exist").
- The menu bar would say "osascript"; `main.js` patches `CFBundleName` in memory before
  `NSApplication.sharedApplication`. Keep that order.
- Settings (Kodi address) are stored via NSUserDefaults, suite `local.kodi-remote`, through the
  `kodiStore` message handler and `window.__kodiSaved`.
- JXA has no tests here. After changing `macos/`, run the app and check it actually starts.

## After every change

1. Run the type check and the tests:
   - `npx -y -p typescript@6 tsc -p jsconfig.json --noEmit` must report no errors. Use `-p typescript@6`
     (the TypeScript version VS Code ships); plain `npx tsc` would install an unrelated npm package.
   - `node --test tests/test_media.mjs`
   - `python3 tests/test_ui.py` (needs `pip install websockets playwright` and `python3 -m playwright install chromium`)
2. If a file that goes into the app changed (anything in `src/` or `macos/`), run
   `./build.sh --install` so the installed app matches the repo, then tell the user to restart it (Cmd+Q, open again).
3. When the change uses a new Kodi JSON-RPC method or notification, extend `tests/mock_kodi.py` so it
   behaves like Kodi, and add a check to `tests/test_ui.py`.

## Git

- Commit only when the user asks for it (or when a multi-step change was agreed to land as separate commits).
- Use the user's git identity as configured; don't pass a different author.
- No `Co-Authored-By` or other Claude attribution lines in commits (also disabled in `.claude/settings.json`).
- Small, focused commits. Keep behavior-preserving refactors separate from feature changes.
- Commit messages in English: short imperative subject, body explaining what changed and why.
- `.github/modernize/` belongs to a VS Code extension and is git-ignored; leave it alone.
