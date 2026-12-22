#!/bin/sh
# Builds the page and the Android app (debug APK) and prints where the APK is.
# Needs Node.js with the packages from "npm ci", a JDK and the Android SDK (see README.md).
set -eu

cd "$(dirname "$0")"
STUDIO_JDK="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
APK="android/app/build/outputs/apk/debug/app-debug.apk"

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
(cd android && ./gradlew --console=plain --quiet assembleDebug)

echo "Built $PWD/$APK"
