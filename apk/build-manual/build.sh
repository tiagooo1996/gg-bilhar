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
#
# Versão 2.44: o APK inclui os anúncios reais — plugin do AdMob
# (@capacitor-community/admob, Java + Kotlin) e o plugin UnityAds
# (Java, em android/app/src/main/java/com/ggbilhar/unityads). As
# fontes Kotlin do AdMob são compiladas com o kotlinc baixado em
# tools/ (kotlin-compiler-embeddable, do Maven Central); as fontes
# Java continuam no javac. Os AARs dos anúncios trazem assets
# (Unity Ads) e .so nativos (coherencelib), empacotados no passo 5.
set -euo pipefail

MANUAL="$(cd "$(dirname "$0")" && pwd)"
APKDIR="$(dirname "$MANUAL")"
SPACE="$(cd "$APKDIR/.." && pwd)"
WORK="$MANUAL/work"
DEPS="$MANUAL/deps"
TOOLS="$MANUAL/tools"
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

# Dedupe: o resolve_deps.py baixa a maior versão de cada artefato, mas
# não apaga os arquivos antigos; duas versões do mesmo artefato no
# classpath/dex quebram o build (classes duplicadas). Mantém só a
# maior versão de cada (grupo, artefato).
python3 - "$DEPS" <<'EOF'
import os, re, sys
from collections import defaultdict
def ver_key(v):
    parts = re.split(r"[.\-_]", v or "0")
    return [(0, int(p), "") if p.isdigit() else (1, 0, p) for p in parts]
groups = defaultdict(list)
for f in os.listdir(sys.argv[1]):
    m = re.match(r"^(.+?)--(.+?)--(.+?)\.(aar|jar)$", f)
    if m:
        groups[(m.group(1), m.group(2))].append((ver_key(m.group(3)), f))
for k, v in groups.items():
    if len(v) > 1:
        v.sort()
        for _, f in v[:-1]:
            print(f"  dedupe: removendo versão antiga {f} (fica {v[-1][1]})")
            os.remove(os.path.join(sys.argv[1], f))
EOF

# kotlinc (para as fontes Kotlin do plugin do AdMob). Baixa uma vez do
# Maven Central; o compilador não vai para dentro do APK.
KOTLIN_VERSION="2.1.21"
mkdir -p "$TOOLS"
if [ ! -s "$TOOLS/kotlin-compiler-embeddable-$KOTLIN_VERSION.jar" ]; then
  echo "== baixando kotlinc $KOTLIN_VERSION (Maven Central) =="
  curl -sL -o "$TOOLS/kotlin-compiler-embeddable-$KOTLIN_VERSION.jar" \
    "https://repo.maven.apache.org/maven2/org/jetbrains/kotlin/kotlin-compiler-embeddable/$KOTLIN_VERSION/kotlin-compiler-embeddable-$KOTLIN_VERSION.jar"
  curl -sL -o "$TOOLS/kotlin-script-runtime-$KOTLIN_VERSION.jar" \
    "https://repo.maven.apache.org/maven2/org/jetbrains/kotlin/kotlin-script-runtime/$KOTLIN_VERSION/kotlin-script-runtime-$KOTLIN_VERSION.jar"
  curl -sL -o "$TOOLS/trove4j-1.0.20200330.jar" \
    "https://repo.maven.apache.org/maven2/org/jetbrains/intellij/deps/trove4j/1.0.20200330/trove4j-1.0.20200330.jar"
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
# Recursos do plugin do AdMob (não é um AAR: as fontes vivem em
# node_modules). O layout bridge_layout_main e os values entram no
# link como qualquer biblioteca.
# Conflito: o res do AdMob traz um bridge_layout_main.xml com o
# mesmo nome do res do Capacitor (só muda a classe da WebView) e
# nenhum dos dois é referenciado pelo código (o BridgeActivity usa
# capacitor_bridge_layout_main). Compila-se uma cópia sem ele.
rm -rf "$WORK/admob-res"
cp -r "$APKDIR/node_modules/@capacitor-community/admob/android/src/main/res" "$WORK/admob-res"
rm -f "$WORK/admob-res/layout/bridge_layout_main.xml"
"$AAPT2" compile --dir "$WORK/admob-res" -o "$WORK/compiled/admob.zip"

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
# Namespace do plugin do AdMob (declarado no build.gradle dele): o
# aapt2 gera a classe R dele a partir do admob.zip compilado acima.
pkgs.append("com.getcapacitor.community.admob.admob")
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
  --version-code 5 --version-name "2.47" \
  $(ls "$WORK"/compiled/*.zip | grep -v -e '/app.zip' -e '/capacitor.zip') \
  "$WORK/compiled/capacitor.zip" "$WORK/compiled/app.zip"

echo "== [3/7] javac (app + capacitor sources + generated R) =="
CP="$ANDROID_JAR"
for j in "$WORK"/aars/*/classes.jar "$WORK"/aars/*/libs/*.jar "$DEPS"/*.jar; do
  [ -f "$j" ] && CP="$CP:$j"
done
find "$APKDIR/android/app/src/main/java" \
     "$APKDIR/node_modules/@capacitor/android/capacitor/src/main/java" \
     "$WORK/gen" -name "*.java" > "$WORK/sources.txt"
"$JAVAC" -source 17 -target 17 -encoding UTF-8 -nowarn \
  -cp "$CP" -d "$WORK/classes" @"$WORK/sources.txt"

echo "== [3b/7] kotlinc (plugin do AdMob: fontes Kotlin) =="
# O plugin @capacitor-community/admob mistura .java e .kt; o javac não
# compila Kotlin. ATENÇÃO: o kotlinc NÃO emite classes para os .java —
# ele só os lê para resolver símbolos. Por isso o AdMob.class (e os
# executores Java) nunca foram parar no APK e o anúncio real nunca
# carregou no app: o kotlinc compila só os .kt aqui; os .java vão no
# javac no passo [3c/7] abaixo, com as classes do kotlinc no classpath.
find "$APKDIR/node_modules/@capacitor-community/admob/android/src/main/java" \
     -name "*.java" -o -name "*.kt" > "$WORK/admob-sources.txt"
KOTLIN_CP="$ANDROID_JAR"
for j in "$WORK"/aars/*/classes.jar "$WORK"/aars/*/libs/*.jar "$DEPS"/*.jar; do
  [ -f "$j" ] && KOTLIN_CP="$KOTLIN_CP:$j"
done
KOTLIN_CP="$KOTLIN_CP:$WORK/classes"
KOTLIN_HOME_CP="$TOOLS/kotlin-compiler-embeddable-$KOTLIN_VERSION.jar:$TOOLS/kotlin-script-runtime-$KOTLIN_VERSION.jar:$TOOLS/trove4j-1.0.20200330.jar"
for j in "$DEPS"/org.jetbrains.kotlin--kotlin-stdlib--*.jar "$DEPS"/org.jetbrains--annotations--*.jar "$DEPS"/org.jetbrains.kotlinx--kotlinx-coroutines-core-jvm--*.jar "$DEPS"/org.jetbrains.kotlinx--kotlinx-coroutines-android--*.jar; do
  [ -f "$j" ] && KOTLIN_HOME_CP="$KOTLIN_HOME_CP:$j"
done
"$JDK_DIR/bin/java" -cp "$KOTLIN_HOME_CP" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -jvm-target 17 -no-stdlib -no-reflect \
  -cp "$KOTLIN_CP" -d "$WORK/classes" @"$WORK/admob-sources.txt"

echo "== [3c/7] javac (plugin do AdMob: fontes Java) =="
# Ver [3b/7]: o kotlinc não compila .java. Os 10 arquivos Java do
# plugin (AdMob, executores, helpers) vão no javac, com as classes
# já compiladas no classpath — os executores Java referenciam os
# callbacks Kotlin, e o kotlinc já deixou essas classes em
# $WORK/classes. Sem este passo o APK nasce sem o plugin do AdMob e
# todo anúncio cai na prévia simulada.
grep '\.java$' "$WORK/admob-sources.txt" > "$WORK/admob-java-sources.txt"
JAVAC_ADMOB_CP="$ANDROID_JAR"
for j in "$WORK"/aars/*/classes.jar "$WORK"/aars/*/libs/*.jar "$DEPS"/*.jar; do
  [ -f "$j" ] && JAVAC_ADMOB_CP="$JAVAC_ADMOB_CP:$j"
done
JAVAC_ADMOB_CP="$JAVAC_ADMOB_CP:$WORK/classes"
"$JAVAC" -source 17 -target 17 -encoding UTF-8 -nowarn \
  -cp "$JAVAC_ADMOB_CP" -d "$WORK/classes" @"$WORK/admob-java-sources.txt"
# Confere que o plugin nasceu de verdade: sem AdMob.class o APK não
# presta para anúncios reais.
[ -f "$WORK/classes/com/getcapacitor/community/admob/AdMob.class" ] || { echo "ERRO: AdMob.class não foi gerado — ver passo [3c/7]"; exit 1; }
[ -f "$WORK/classes/com/getcapacitor/community/admob/rewarded/AdRewardExecutor.class" ] || { echo "ERRO: AdRewardExecutor.class não foi gerado — ver passo [3c/7]"; exit 1; }

echo "== [4/7] d8 (dex everything) =="
"$JDK_DIR/bin/jar" cf "$WORK/app-classes.jar" -C "$WORK/classes" .
DEX_INPUTS=("$WORK/app-classes.jar")
for j in "$WORK"/aars/*/classes.jar "$WORK"/aars/*/libs/*.jar "$DEPS"/*.jar; do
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
# Assets dos AARs (ex.: Unity Ads traz os .js do OM SDK em assets/) e
# bibliotecas nativas .so (ex.: coherencelib, dependência do Unity Ads).
# O AGP empacota os dois; aqui copiamos à mão. Os .so vão sem compressão
# (zip -0), como o AGP faz, para o carregador nativo lê-los direto.
for d in "$WORK"/aars/*/; do
  if [ -d "$d/assets" ] && [ -n "$(find "$d/assets" -type f -print -quit)" ]; then
    cp -r "$d/assets/." "$STAGE/assets/"
  fi
  if [ -d "$d/jni" ]; then
    for abi in "$d/jni"/*/; do
      [ -d "$abi" ] || continue
      mkdir -p "$STAGE/lib/$(basename "$abi")"
      cp "$abi"/*.so "$STAGE/lib/$(basename "$abi")/" 2>/dev/null || true
    done
  fi
done
(cd "$STAGE" && zip -q -r "$WORK/unsigned.apk" classes*.dex assets)
if [ -d "$STAGE/lib" ] && [ -n "$(find "$STAGE/lib" -name '*.so' -print -quit)" ]; then
  (cd "$STAGE" && zip -q -0 -r "$WORK/unsigned.apk" lib)
fi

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
