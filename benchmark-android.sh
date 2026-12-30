#!/usr/bin/env bash
set -euo pipefail

# Mide benchmarks reales en un teléfono Android conectado por ADB (USB o Wi-Fi)
SDK_DIR="${ANDROID_HOME:-$HOME/Android/Sdk}"
[ -d "$SDK_DIR/platform-tools" ] || SDK_DIR="/home/geovanih/Android/Sdk"
export PATH="$SDK_DIR/platform-tools:$PATH"
PKG="com.pasionistasreg.devocionario"
ACT="$PKG/.MainActivity"

if ! adb devices | grep -qE $'\tdevice$'; then
  echo "No hay ningún dispositivo Android conectado por ADB."
  echo "Conecta tu Samsung por USB (con Depuración USB activa) o usa: adb pair / adb connect <IP:PUERTO>"
  exit 1
fi

echo "=== DISPOSITIVO ==="
echo "Modelo  : $(adb shell getprop ro.product.manufacturer) $(adb shell getprop ro.product.model)"
echo "Android : $(adb shell getprop ro.build.version.release) (SDK $(adb shell getprop ro.build.version.sdk))"
echo "Versión : $(adb shell dumpsys package "$PKG" | grep -E 'versionCode|versionName' | tr '\n' ' ')"
echo ""

echo "=== 1. ARRANQUE EN FRÍO (3 corridas) ==="
adb shell dumpsys gfxinfo "$PKG" reset >/dev/null 2>&1 || true
for i in 1 2 3; do
  adb shell am force-stop "$PKG"
  sleep 1
  OUT=$(adb shell am start -W -S "$ACT" 2>/dev/null | grep -E 'TotalTime|WaitTime' | tr '\n' ' ')
  echo "  Corrida $i: $OUT"
  sleep 2
done

echo ""
echo "=== 2. MEMORIA RAM REAL (PSS) ==="
adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL PSS:|Java Heap:|Native Heap:|Code:|Graphics:|Views:" | head -n 10

echo ""
echo "=== 3. FLUIDEZ / FRAMES (gfxinfo) ==="
adb shell dumpsys gfxinfo "$PKG" | grep -E "Total frames rendered|Janky frames|50th percentile|90th percentile|95th percentile" || true

echo ""
echo "=== 4. SERVICIOS / WAKELOCKS ACTIVOS ==="
adb shell dumpsys activity services "$PKG" | grep -E "ServiceRecord|isForeground" || echo "  (sin servicio de audio activo en este momento)"
