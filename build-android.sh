#!/bin/sh
# Builds the page and the Android app and prints where the APK is.
#   ./build-android.sh            -> debug APK, for trying it out
#   ./build-android.sh --release  -> release APK, signed if android/keystore.properties exists
# Needs Node.js with the packages from "npm ci", a JDK and the Android SDK (see README.md).
set -eu

cd "$(dirname "$0")"
STUDIO_JDK="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
OUT="android/app/build/outputs/apk"

case "${1:-}" in
  "") TASK=assembleDebug; APK="$OUT/debug/app-debug.apk" ;;
  --release)
    TASK=assembleRelease
    if [ -f android/keystore.properties ]; then
      APK="$OUT/release/app-release.apk"
    else
      APK="$OUT/release/app-release-unsigned.apk"
    fi ;;
  *) echo "Usage: $0 [--release]" >&2; exit 2 ;;
esac

if [ ! -d node_modules ]; then
  echo "node_modules is missing. Run \"npm ci\" first." >&2
  exit 1
fi

# Prefer the JDK that comes with Android Studio: it always fits the Android build tools
if [ -d "$STUDIO_JDK" ]; then
  export JAVA_HOME="$STUDIO_JDK"
fi
if [ -z "${ANDROID_HOME:-}" ] && [ ! -f android/local.properties ]; then
  export ANDROID_HOME="$HOME/Library/Android/sdk"
fi

npm run --silent build
(cd android && ./gradlew --console=plain --quiet "$TASK")

echo "Built $PWD/$APK"
