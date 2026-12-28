#!/usr/bin/env bash
set -euo pipefail

# Compila y firma la APK de lanzamiento del Devocionario Pasionista
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/35.0.0:$PATH"

VERSION=$(grep -oE 'versionName\s+"[^"]+"' "$ROOT_DIR/android/app/build.gradle" | head -n 1 | cut -d'"' -f2)

cd "$ROOT_DIR"
npx cap sync android
cd "$ROOT_DIR/android"
./gradlew assembleRelease --no-daemon

mkdir -p "$ROOT_DIR/dist"
OUT_APK="$ROOT_DIR/dist/Devocionario-Pasionista-v${VERSION}.apk"
cp "$ROOT_DIR/android/app/build/outputs/apk/release/app-release.apk" "$OUT_APK"

apksigner verify --verbose "$OUT_APK" | head -n 6
ls -lh "$OUT_APK"
echo "APK lista en: $OUT_APK"
