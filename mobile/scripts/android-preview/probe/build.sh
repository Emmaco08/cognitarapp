#!/usr/bin/env bash
# Build one helper for the CI emulator, never the user APK.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
sdk="$1"
out="$2"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
mkdir -p "$out/classes" "$out/dex"
javac --release 8 -cp "$platform" -d "$out/classes" "$HERE/Snapshot.java"
jar cf "$out/probe.jar" -C "$out/classes" .
"$tools/d8" --min-api 26 --lib "$platform" --output "$out/dex" "$out/probe.jar"
"$tools/aapt2" link --manifest "$HERE/AndroidManifest.xml" -I "$platform" \
  --min-sdk-version 26 --target-sdk-version 35 -o "$out/unsigned.apk"
zip -j -q "$out/unsigned.apk" "$out/dex/classes.dex"
"$tools/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/probe.jks" -storepass android -keypass android \
  -alias probe -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=Disposable Android CI' -noprompt
"$tools/apksigner" sign --ks "$out/probe.jks" --ks-pass pass:android --key-pass pass:android \
  --out "$out/probe.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/probe.apk"
