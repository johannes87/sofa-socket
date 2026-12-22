# Sofa Socket: notes for Claude

A small remote control for Kodi, as a macOS app and an Android app. See README.md for features, layout and commands.

## Name and license

- The name is *Sofa Socket*. Kodi is a trademark: mention it only to describe what the app controls,
  never in the app's name or ID, and don't use Kodi's logo. Keep the notes in the README and
  the app (`TrademarkNote`): "Kodi®" at the first mention, "registered trademark of the XBMC
  Foundation", not affiliated.
- App ID on both platforms: `io.github.johannes87.sofasocket`. It must not change once published.
- MIT license. When a dependency is added or removed, update `THIRD_PARTY_NOTICES.txt`.

## Language

- Talk to the user in **German**.
- Code, comments, UI text, README and commit messages are in **English**.

## Hard constraints

- Talk to Kodi only via **JSON-RPC over WebSocket** (`ws://<host>:9090/jsonrpc`). Do not use Kodi's HTTP
  control or web interface (port 8080).
- The code is TypeScript and React (TSX) in `src/` (ES modules, imports name the `.ts`/`.tsx` file).
  esbuild bundles `src/main.ts`, React included, into **one classic script** `dist/remote.js`
  (`--format=iife`) plus `dist/remote.css`, which `remote.html` loads with
  `<script src="remote.js"></script>` and `<link rel="stylesheet" href="remote.css">`.
  The built page must keep working when opened directly as a local file (`file://`) and inside the
  Mac and Android apps. So: keep the IIFE format, never `type="module"` in the HTML (blocked for `file://`), no CDN.
  The only runtime dependencies are `react` and `react-dom`. All packages are pinned to exact
  versions in `package.json`; ask before adding another package.
- `dist/` and `node_modules/` are git-ignored build output; never edit or commit them.
- Only use TypeScript syntax that Node can strip (`erasableSyntaxOnly`: no `enum`, `namespace` or
  constructor parameter properties), because `tests/test_media.mjs` imports `src/media.ts` directly.
- Don't suggest hosting the page on a website: an HTTPS page may not open `ws://` connections to the LAN.

## Architecture of `src/` (keep it this way)

- `kodi-types.ts`: types of Kodi's JSON-RPC answers and notifications. When reading the result of
  another method, add its type to `KodiResults` so `KodiConnection.call()` returns it.
- `media.ts` (`Media`): pure helpers without state or DOM. New pure logic goes here, with a unit test
  in `tests/test_media.mjs`. It may only import types, so Node can run it without a build.
- `connection.ts` (`KodiConnection`): WebSocket, retries, timeouts, JSON-RPC. Events: `status`, `notification`.
- `models/` (`Settings`, `Player`, `Volume`, `Queue`, `Remote`, `Toast`, `KodiInfo`): state and Kodi
  commands, **no DOM access and no React**. They subscribe to Kodi notifications themselves and report
  changes as events: `KodiConnection` and the models with state extend `Emitter<Events>` (`emitter.ts`,
  an `EventTarget`); they send with `emit(...)`, others listen with `on(...)`, which returns an
  unsubscribe function. `Events` maps each event name to its `detail` type.
- `app.ts` (`App`): creates the models, wires them together and runs the refresh timer. No rendering.
  `start()` connects to the saved address; `RemoteApp` calls it once all components listen.
- `android-bridge.ts`: the page's side of the bridge to the Android app (see below). It must do nothing
  when `window.kodiAndroid` is missing (browser, Mac app).
- `main.ts`: the entry point. Creates the `App` and passes it to `render()`.
- `react/`: **everything that uses React**, and nothing else. No other file may import React (Biome's
  `noRestrictedImports` checks it); `main.ts` only calls `render()` from `react/render.tsx`.
- `react/hooks/`: connects the components to the models. `ModelsProvider`/`useModels()` give every
  component the `App` (no passing models through props). `useModel(model)` re-renders a component
  after each event of that model (via `useSyncExternalStore` on `Emitter.revision`).
  `useRemoteActions()` holds the commands behind buttons and keyboard shortcuts.
- Accessibility: everything that works with the mouse must work with the keyboard and have an
  accessible name. Use real `<button>`s (with `type="button"`) for actions, not clickable `div`/`li`.
  The global shortcuts (`useKeyboardShortcuts`) leave keys to the focused element where it handles
  them itself: text fields, arrows on sliders, Enter/Space on buttons reached with Tab.
- `react/components/` (`RemoteApp`, `ConnectionPanel`, `NowPlaying`, `VolumeControl`, `RemotePad`, `SendText`,
  `PlayLink`, `QueuePanel`, `ToastLine`, `TrademarkNote`): the **only** code that renders. Function components with
  hooks. Read model state while rendering; use `useEffect(() => model.on(...), [model])` for one-off
  reactions to events. Keep the element IDs, `data-act`/`data-input` attributes and titles:
  `tests/test_ui.py` relies on them.
- Styles: plain CSS with native nesting, no preprocessor and no CSS-in-JS.
  - `styles/tokens.css`: colours, radii and spacing as CSS variables. Use them instead of literal
    values; add a token when a new value is needed in more than one place.
  - `styles/base.css`: global element styles only (`body`, `button`, `input`, `details`, `kbd`).
  - `styles/common.module.css`: shared classes (`card`, `row`, `hint`).
  - Each component has its own `xyz.module.css` next to it (CSS Modules, class names are made unique
    by esbuild). Style through classes, not IDs; express state with ARIA attributes or native
    states (`aria-current`, `aria-pressed`, `:disabled`) and select on them in CSS.
  - Touch screens: nothing may need a mouse or a keyboard. Put `:hover` styles that would stick after a
    tap into `@media (hover: hover)`, and what touch needs into `@media (hover: none)`; tap targets
    there are at least `--touch-target` (44 px). `test_phone` checks this.
  - Tests must not depend on class names: use IDs, ARIA attributes, `data-testid`, titles or `data-*`.
- One class or component per file (small helper components may share a file). Private state uses
  `#fields`. Model commands throw on errors; components show them via `toast.run(...)`. Use
  `import type` for imports that are only types.
- `tsconfig.json` has `strict: false` for now.

## macOS app (`macos/`)

- `main.js` is JXA, run by `osascript` from `macos/launch`. It opens a WKWebView with the HTML file.
- `ObjC.registerSubclass` must be called **without** `protocols` (JXA fails with "protocol does not exist").
- The menu bar would say "osascript"; `main.js` patches `CFBundleName` in memory before
  `NSApplication.sharedApplication`. Keep that order.
- Settings (Kodi address) are stored via NSUserDefaults, suite
  `io.github.johannes87.sofasocket`, through the
  `kodiStore` message handler and `window.__kodiSaved`.
- JXA has no tests here. After changing `macos/`, run the app and check it actually starts.

## Android app (`android/`)

- Kotlin, one `ComponentActivity` with a WebView that shows `dist/`. The UI stays the React page: no
  Compose, no AppCompat, no Capacitor, no Trusted Web Activity. The only libraries are
  `androidx.activity` and `androidx.webkit`; ask before adding another one.
- minSdk 26, targetSdk and compileSdk 37. All versions are pinned, stable releases, in
  `gradle/libs.versions.toml` (Gradle itself in `gradle/wrapper/gradle-wrapper.properties`).
- Load the page as `file:///android_asset/web/remote.html`, never through `WebViewAssetLoader`
  or another `https://` address: an HTTPS page may not open `ws://`.
- `res/xml/network_security_config.xml` must allow cleartext, or the WebView blocks `ws://`.
- `ACCESS_LOCAL_NETWORK` is a runtime permission from API 37 on: ask before loading the page, show the
  hint when it is denied, and don't ask below API 37.
- Edge-to-edge: `MainActivity` pads the WebView by the window insets (system bars, cutout, keyboard),
  because older WebViews report system bars as `env(safe-area-inset-*)` = 0. It consumes the insets,
  so the page's own `env()` padding (for phone browsers) does not add up.
- Don't handle the Back key (no `onBackPressed`, no `KEYCODE_BACK`), so that Android's predictive back
  animation works. Android may keep the app in the background after Back.
- Bridge to the page: `WebViewCompat.addWebMessageListener` with the origin rule `file://`, never
  `addJavascriptInterface`. The page sends `{"type":"status","connected":…}`, the app answers with
  `volumeUp` / `volumeDown`. Without `WEB_MESSAGE_LISTENER` the volume keys stay with the phone.
- Kodi's address is kept in `localStorage`; it survives restarts, so there is no native store.
- `app/src/main/assets/web/` is copied from `dist/` by the build; never edit or commit it. The launcher
  icon in `res/drawable/` is generated by `tools/make_icon.py`.
- The release key is never in the repo: `android/keystore.properties` (git-ignored) points to it. Without
  that file `./build-android.sh --release` writes an unsigned APK.
- There are no automated tests here. After changing `android/`, run `./build-android.sh` and
  `./gradlew lintDebug` (in `android/`, must report nothing), and check the app in an emulator with
  `tests/mock_kodi.py` (address `10.0.2.2`).

## After every change

1. Format, then run the type check and the tests (after `npm ci` if `node_modules/` is missing):
   - `npm run format` formats `src/` and `tests/` with Biome (2 spaces, 80 columns, double quotes)
     and sorts the imports.
     Biome does not wrap comments or strings; put a comment that would make a code line longer
     than 80 columns on its own line above it. Formatting can move code away from a
     `biome-ignore` comment; `npm run lint` then reports the suppression as unused.
   - `npm run typecheck` must report no errors (TypeScript 7; VS Code checks with its own TypeScript 6).
   - `npm run lint` (Biome lint, format and import order check, same rules as the editor via `biome.jsonc`) must
     report no errors. Rules set to `"warn"` there are known findings waiting to be fixed; don't
     add new ones.
   - `npm test` (unit tests for `Media`)
   - `npm run test:ui` (builds first; needs `pip install websockets playwright` and
     `python3 -m playwright install chromium`). It includes an accessibility check with axe-core;
     `KNOWN_A11Y_VIOLATIONS` in `tests/test_ui.py` lists rules that still fail. Don't add to it.
2. If a file that goes into the app changed (anything in `src/` or `macos/`), run
   `./build-macos.sh --install` so the installed app matches the repo, then tell the user to restart it (Cmd+Q, open again).
   If anything in `src/` or `android/` changed, also run `./build-android.sh` and tell the user to
   install the new APK.
3. When the change uses a new Kodi JSON-RPC method or notification, extend `tests/mock_kodi.py` so it
   behaves like Kodi, and add a check to `tests/test_ui.py`.

## Git

- Commit only when the user asks for it (or when a multi-step change was agreed to land as separate commits).
- Use the user's git identity as configured; don't pass a different author.
- No `Co-Authored-By` or other Claude attribution lines in commits (also disabled in `.claude/settings.json`).
- Small, focused commits. Keep behavior-preserving refactors separate from feature changes.
- Commit messages in English: short imperative subject, body explaining what changed and why.
- `.github/modernize/` belongs to a VS Code extension and is git-ignored; leave it alone.
