#!/usr/bin/env bash
# Use only on a disposable GitHub Actions runner. No login, school lookup or real account data.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'Use a disposable CI runner.' >&2; exit 1; }
candidate="${1:?candidate APK}"
mkdir -p native-check
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK not set}}"
export PATH="$sdk/platform-tools:$sdk/cmdline-tools/latest/bin:$sdk/emulator:$PATH"
export ANDROID_SERIAL=emulator-5554 ANDROID_AVD_HOME="$RUNNER_TEMP/cognitara-avd"
mkdir -p "$ANDROID_AVD_HOME"
[[ -c /dev/kvm ]] || { echo '::error::Hardware acceleration (/dev/kvm) unavailable.'; exit 1; }
if [[ ! -w /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
fi
image='system-images;android-35;google_apis;x86_64'
(set +o pipefail; yes | sdkmanager --licenses >/dev/null)
sdkmanager 'platform-tools' 'emulator' 'build-tools;35.0.0' 'platforms;android-35' "$image" > native-check/sdk.log
printf 'no\n' | avdmanager create avd -n cognitara_ci -k "$image" -d pixel_2
adb start-server
emulator -avd cognitara_ci -port 5554 -gpu swiftshader_indirect -memory 3072 -cores 2 \
  -no-audio -no-window -no-snapshot -no-boot-anim -no-metrics \
  -dns-server 127.0.0.1 > native-check/emulator.log 2>&1 &
emu_pid=$!
trap 'kill "$emu_pid" 2>/dev/null || true' EXIT
timeout 180 adb wait-for-device
for _ in {1..120}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  kill -0 "$emu_pid" || { tail -50 native-check/emulator.log; exit 1; }
  sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]] || { echo '::error::AVD failed to boot.'; exit 1; }
# Give the booted guest its root namespace before applying the smoke-only firewall.
source mobile/scripts/android-preview/emulator_root.sh
if ! ensure_emulator_root; then
  echo '::error::Cannot confirm UID 0 on the disposable AVD; no app installed or started.'
  exit 1
fi
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell wm size 720x1200
adb shell wm density 360
sleep 4

"$sdk/build-tools/35.0.0/apksigner" verify "$candidate"
"$sdk/build-tools/35.0.0/aapt2" dump badging "$candidate" | grep "^package: name='net.cognitara.mobile.preview' "
bash mobile/scripts/android-preview/probe/build.sh "$sdk" "$RUNNER_TEMP/cognitara-probe"
adb install -t "$RUNNER_TEMP/cognitara-probe/probe.apk"
python3 mobile/scripts/android-preview/smoke.py "$candidate" native-check/x86_64-qa
