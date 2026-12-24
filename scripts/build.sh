#!/usr/bin/env bash
# Build 大肥鱼 APK without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

JAVA_HOME="${JAVA_HOME:-$ROOT/toolchain/jdk-17.0.21.1+2}"
ANDROID_JAR="${ANDROID_JAR:-$ROOT/toolchain/sdk/platforms/android-36/android.jar}"
BT="${BUILD_TOOLS:-$ROOT/toolchain/sdk/build-tools/36.0.0}"
PY="${PYTHON:-python}"
VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0.0}"
OUT="$ROOT/build/dafeiyu-${VERSION_NAME}.apk"

BUILD="$ROOT/build"
rm -rf "$BUILD/res.zip" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$BUILD/sources.txt" "$BUILD/classes.txt" "$BUILD/base.apk" "$BUILD/unaligned.apk"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

echo "==> aapt2 compile"
"$BT/aapt2.exe" compile --dir "$ROOT/app/res" -o "$BUILD/res.zip"

echo "==> aapt2 link"
"$BT/aapt2.exe" link \
  -o "$BUILD/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/app/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  -A "$ROOT/app/assets" \
  --min-sdk-version 29 \
  --target-sdk-version 36 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

echo "==> javac"
find "$ROOT/app/java" "$BUILD/gen" -name '*.java' | sed "s|$ROOT/||" > "$BUILD/sources.txt"
"$JAVA_HOME/bin/javac.exe" --release 8 -encoding UTF-8 -nowarn -cp "$ANDROID_JAR" -d "$BUILD/classes" "@$(cygpath -w "$BUILD/sources.txt")"

echo "==> d8"
find "$BUILD/classes" -name '*.class' | sed "s|$ROOT/||" > "$BUILD/classes.txt"
"$JAVA_HOME/bin/java.exe" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 \
  --min-api 29 --lib "$ANDROID_JAR" --output "$BUILD/dex" "@$(cygpath -w "$BUILD/classes.txt")"

echo "==> add classes.dex"
"$PY" - "$BUILD/base.apk" "$BUILD/dex/classes.dex" <<'PYEOF'
import sys, zipfile, shutil, os
apk, dex = sys.argv[1], sys.argv[2]
tmp = apk + '.tmp'
with zipfile.ZipFile(apk, 'r') as zin, zipfile.ZipFile(tmp, 'w') as zout:
    for item in zin.infolist():
        if item.filename == 'classes.dex':
            continue
        data = zin.read(item.filename)
        zi = zipfile.ZipInfo(item.filename, date_time=item.date_time)
        zi.compress_type = item.compress_type
        zi.external_attr = item.external_attr
        zout.writestr(zi, data)
    zout.write(dex, 'classes.dex', compress_type=zipfile.ZIP_DEFLATED)
os.replace(tmp, apk)
print('added classes.dex')
PYEOF

echo "==> zipalign"
"$BT/zipalign.exe" -f -p 4 "$BUILD/base.apk" "$BUILD/unaligned.apk"

echo "==> sign"
# Signing credentials are never stored in the repository. Provide the password through
# the KS_PASS environment variable (KEY_PASS defaults to KS_PASS).
#   KS_PASS=your-password bash scripts/build.sh
# If signing/dafeiyu-release.jks does not exist, a new key is generated there — back it up!
KS="${KEYSTORE:-$ROOT/signing/dafeiyu-release.jks}"
KS_ALIAS="${KEY_ALIAS:-dafeiyu}"
if [ -z "${KS_PASS:-}" ]; then
  echo "ERROR: 请设置签名口令环境变量 KS_PASS 后再构建，例如：KS_PASS=你的口令 bash scripts/build.sh"
  echo "       首次使用会在 $KS 生成新的签名密钥（请立即备份，换钥匙后旧版本无法覆盖升级）。"
  exit 1
fi
KEY_PASS="${KEY_PASS:-$KS_PASS}"
if [ ! -f "$KS" ]; then
  mkdir -p "$(dirname "$KS")"
  "$JAVA_HOME/bin/keytool.exe" -genkeypair -v \
    -keystore "$KS" -storetype PKCS12 -alias "$KS_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass "$KS_PASS" -keypass "$KEY_PASS" \
    -dname "CN=DaFeiYu, OU=Personal, O=DaFeiYu, L=Beijing, ST=Beijing, C=CN"
fi
"$JAVA_HOME/bin/java.exe" -jar "$BT/lib/apksigner.jar" sign \
  --ks "$KS" --ks-key-alias "$KS_ALIAS" \
  --ks-pass "pass:$KS_PASS" --key-pass "pass:$KEY_PASS" \
  --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT" "$BUILD/unaligned.apk"

echo "==> verify"
"$JAVA_HOME/bin/java.exe" -jar "$BT/lib/apksigner.jar" verify --verbose --print-certs "$OUT" | head -20
"$BT/aapt2.exe" dump badging "$OUT" | head -6
ls -l "$OUT"
echo "OK: $OUT"
