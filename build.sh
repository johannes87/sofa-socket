#!/bin/sh
# Builds "Kodi Remote.app" from the sources in this repo.
#   ./build.sh            -> build/Kodi Remote.app
#   ./build.sh --install  -> additionally replaces ~/Applications/Kodi Remote.app
# Needs Node.js and the packages from "npm ci".
set -eu

cd "$(dirname "$0")"
APP_NAME="Kodi Remote"
APP="build/$APP_NAME.app"

if [ ! -d node_modules ]; then
  echo "node_modules is missing. Run \"npm ci\" first." >&2
  exit 1
fi
npm run --silent build    # src/ -> dist/kodi-remote.js and dist/kodi-remote.css, plus dist/Kodi-Remote.html

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cp macos/Info.plist        "$APP/Contents/Info.plist"
cp macos/KodiRemote        "$APP/Contents/MacOS/KodiRemote"
cp macos/main.js           "$APP/Contents/Resources/main.js"
cp macos/AppIcon.icns      "$APP/Contents/Resources/AppIcon.icns"
cp dist/Kodi-Remote.html   "$APP/Contents/Resources/Kodi-Remote.html"
cp dist/kodi-remote.js     "$APP/Contents/Resources/kodi-remote.js"
cp dist/kodi-remote.css    "$APP/Contents/Resources/kodi-remote.css"
cp dist/LICENSE dist/THIRD_PARTY_NOTICES.txt "$APP/Contents/Resources/"
chmod 755 "$APP/Contents/MacOS/KodiRemote"

echo "Built $APP"

if [ "${1:-}" = "--install" ]; then
  DEST="$HOME/Applications/$APP_NAME.app"
  if pgrep -f "$DEST/Contents/MacOS/" >/dev/null 2>&1; then
    echo "Note: $APP_NAME is running. Quit it (Cmd+Q) and start it again to use the new build."
  fi
  mkdir -p "$HOME/Applications"
  rm -rf "$DEST"
  cp -R "$APP" "$DEST"
  echo "Installed to $DEST"
fi
