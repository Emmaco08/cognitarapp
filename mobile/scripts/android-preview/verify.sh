#!/usr/bin/env bash
# Use only on a disposable GitHub Actions runner. No login, school lookup or real account data.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'Use a disposable CI runner.' >&2; exit 1; }
candidate="${1:?candidate APK}"
baseline="${2:-}"
mkdir -p native-check
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK not set}}"
export PATH="$sdk/platform-tools:$sdk/cmdline-tools/latest/bin:$sdk/emulator:$PATH"
export ANDROID_SERIAL=emulator-5554 ANDROID_AVD_HOME="$RUNNER_TEMP/cognitara-avd"
mkdir -p "$ANDROID_AVD_HOME"
[[ -c /dev/kvm ]] || { echo '::error::Hardware acceleration (/dev/kvm) unavailable.'; exit 1; }
if [[ ! -w /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
fi
image='system-images;android-30;google_apis;x86_64'
(set +o pipefail; yes | sdkmanager --licenses >/dev/null)
sdkmanager 'platform-tools' 'emulator' 'build-tools;35.0.0' "$image" > native-check/sdk.log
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
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell wm size 720x1200
adb shell wm density 360
sleep 4

check_apk() {
  local target="$1"
  "$sdk/build-tools/35.0.0/apksigner" verify "$target"
  "$sdk/build-tools/35.0.0/aapt2" dump badging "$target" | grep "^package: name='net.cognitara.mobile.preview' "
}
check_apk "$candidate"
python3 mobile/scripts/android-preview/smoke.py "$candidate" native-check/candidate
if [[ -n "$baseline" && -s "$baseline" ]]; then
  check_apk "$baseline"
  if ! python3 mobile/scripts/android-preview/smoke.py "$baseline" native-check/baseline; then
    echo '::warning::Old preview smoke unavailable. No baseline comparison.'
  fi
fi
