#!/bin/bash
# GG Bilhar — compilação manual do APK SEM Gradle e SEM daemon.
#
# Por que existe: o cliente do Gradle (com ou sem --no-daemon) sempre
# abre um processo daemon separado e fala com ele por socket TCP local
# (127.0.0.1). No ambiente de build da Sol essa conexão local é negada
# pela permissão other_tcp, então o Gradle não compila lá de jeito
# nenhum. Esta pipeline chama diretamente as mesmas ferramentas que o
# Android Gradle Plugin usa por baixo — aapt2, javac, d8, zipalign,
# apksigner — sem nenhum processo se conectar em outro.
#
# Uso:
#   python3 resolve_deps.py   # baixa as dependências (AndroidX/Cordova)
#   ./build.sh                # gera ../gg-bilhar-teste.apk
#
# Pré-requisitos: JDK 17, Android SDK 35 (build-tools 35.0.0) e os
# AARs/JARs de resolve_deps.py. Ajuste JDK_DIR/SDK_DIR se estiverem
# em outro lugar.
set -euo pipefail

MANUAL="$(cd "$(dirname "$0")" && pwd)"
APKDIR="$(dirname "$MANUAL")"
SPACE="$(cd "$APKDIR/.." && pwd)"
WORK="$MANUAL/work"
DEPS="$MANUAL/deps"
JDK_DIR="${JDK_DIR:-$HOME/jdk17}"
SDK_DIR="${SDK_DIR:-$HOME/android-sdk}"
BT="$SDK_DIR/build-tools/35.0.0"
ANDROID_JAR="$SDK_DIR/platforms/android-35/android.jar"
JAVAC="$JDK_DIR/bin/javac"
KEYTOOL="$JDK_DIR/bin/keytool"
AAPT2="$BT/aapt2"
export PATH="$JDK_DIR/bin:$PATH"   # d8/apksigner shell out to `java`

if [ ! -d "$DEPS" ] || [ -z "$(ls "$DEPS" 2>/dev/null)" ]; then
  python3 "$MANUAL/resolve_deps.py"
fi

rm -rf "$WORK"
mkdir -p "$WORK/compiled" "$WORK/gen" "$WORK/classes" "$WORK/dex" "$WORK/aars"
cp "$MANUAL/AndroidManifest.xml" "$WORK/AndroidManifest.xml"
for f in "$DEPS"/*.aar; do
  n=$(basename "$f" .aar)
  mkdir -p "$WORK/aars/$n"
  unzip -o -q "$f" -d "$WORK/aars/$n"
done

echo "== [1/7] aapt2 compile (app + capacitor + library resources) =="
"$AAPT2" compile --dir "$APKDIR/android/app/src/main/res" -o "$WORK/compiled/app.zip"
# Capacitor's res defines style/AppTheme.NoActionBar, which the app also
# defines; under AGP the app's definition wins. Reproduce that priority by
# compiling a copy of the library res without the duplicated style.
rm -rf "$WORK/cap-res"
cp -r "$APKDIR/node_modules/@capacitor/android/capacitor/src/main/res" "$WORK/cap-res"
rm "$WORK/cap-res/values/styles.xml"
"$AAPT2" compile --dir "$WORK/cap-res" -o "$WORK/compiled/capacitor.zip"
for d in "$WORK"/aars/*/; do
  if [ -d "$d/res" ] && [ -n "$(find "$d/res" -type f -print -quit)" ]; then
    "$AAPT2" compile --dir "$d/res" -o "$WORK/compiled/$(basename "$d").zip"
  fi
done

echo "== [2/7] aapt2 link (final resource IDs + R classes for every package) =="
EXTRA_PKGS=$(python3 - "$WORK" <<'EOF'
import glob, os, re, sys
pkgs = []
for m in glob.glob(os.path.join(sys.argv[1], "aars", "*", "AndroidManifest.xml")):
    d = os.path.dirname(m)
    if not os.path.exists(os.path.join(d, "R.txt")):
        continue
    with open(m, encoding="utf-8", errors="ignore") as f:
        mm = re.search(r'package="([^"]+)"', f.read())
    if mm:
        pkgs.append(mm.group(1))
pkgs.append("com.getcapacitor.android")
print(":".join(sorted(set(pkgs))))
EOF
)
"$AAPT2" link \
  -o "$WORK/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$WORK/AndroidManifest.xml" \
  --java "$WORK/gen" \
  --extra-packages "$EXTRA_PKGS" \
  --output-text-symbols "$WORK/symbols.txt" \
  --auto-add-overlay \
  --min-sdk-version 23 --target-sdk-version 35 \
  --version-code 1 --version-name "1.0" \
  $(ls "$WORK"/compiled/*.zip | grep -v -e '/app.zip' -e '/capacitor.zip') \
  "$WORK/compiled/capacitor.zip" "$WORK/compiled/app.zip"

echo "== [3/7] javac (app + capacitor sources + generated R) =="
CP="$ANDROID_JAR"
for j in "$WORK"/aars/*/classes.jar "$DEPS"/*.jar; do
  [ -f "$j" ] && CP="$CP:$j"
done
find "$APKDIR/android/app/src/main/java" \
     "$APKDIR/node_modules/@capacitor/android/capacitor/src/main/java" \
     "$WORK/gen" -name "*.java" > "$WORK/sources.txt"
"$JAVAC" -source 17 -target 17 -encoding UTF-8 -nowarn \
  -cp "$CP" -d "$WORK/classes" @"$WORK/sources.txt"

echo "== [4/7] d8 (dex everything) =="
"$JDK_DIR/bin/jar" cf "$WORK/app-classes.jar" -C "$WORK/classes" .
DEX_INPUTS=("$WORK/app-classes.jar")
for j in "$WORK"/aars/*/classes.jar "$DEPS"/*.jar; do
  [ -f "$j" ] || continue
  # Since Kotlin 1.8 the jdk7/jdk8 stdlib classes ship inside kotlin-stdlib
  # itself; Gradle's kotlin-bom alignment drops these legacy jars. Dexing
  # both copies fails with duplicate classes, so leave them out.
  case "$j" in
    *kotlin-stdlib-jdk7*|*kotlin-stdlib-jdk8*) continue ;;
  esac
  DEX_INPUTS+=("$j")
done
"$BT/d8" --lib "$ANDROID_JAR" --min-api 23 --output "$WORK/dex" "${DEX_INPUTS[@]}"

echo "== [5/7] package (dex + web assets into the APK) =="
cp "$WORK/base.apk" "$WORK/unsigned.apk"
STAGE="$WORK/stage"
rm -rf "$STAGE"; mkdir -p "$STAGE/assets"
# Web game: refresh assets/public from the current game build (= cap sync),
# keep the Capacitor config/cordova placeholders from the android project.
cp -r "$APKDIR/android/app/src/main/assets/." "$STAGE/assets/"
rm -rf "$STAGE/assets/public"
mkdir -p "$STAGE/assets/public"
cp -r "$SPACE/client/dist/." "$STAGE/assets/public/"
cp "$APKDIR/node_modules/@capacitor/android/capacitor/src/main/assets/native-bridge.js" "$STAGE/assets/"
cp "$WORK"/dex/*.dex "$STAGE"/   # multidex: classes.dex, classes2.dex, ...
(cd "$STAGE" && zip -q -r "$WORK/unsigned.apk" classes*.dex assets)

echo "== [6/7] zipalign + sign (debug key) =="
if [ ! -f "$MANUAL/debug.keystore" ]; then
  "$KEYTOOL" -genkeypair -v -keystore "$MANUAL/debug.keystore" \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass android -keypass android \
    -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi
"$BT/zipalign" -f -p 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
"$BT/apksigner" sign --ks "$MANUAL/debug.keystore" \
  --ks-pass pass:android --key-pass pass:android \
  --out "$APKDIR/gg-bilhar-teste.apk" "$WORK/aligned.apk"

echo "== [7/7] verify =="
"$BT/apksigner" verify --verbose --print-certs "$APKDIR/gg-bilhar-teste.apk" | head -8
"$AAPT2" dump badging "$APKDIR/gg-bilhar-teste.apk" | head -4
ls -la "$APKDIR/gg-bilhar-teste.apk"
echo "BUILD OK -> $APKDIR/gg-bilhar-teste.apk"
