# Sourced by verify.sh after the disposable AVD visibly completes boot.

adb_shell_uid() {
  local uid
  uid="$(timeout 5 adb shell id -u 2>/dev/null)" || return 1
  [[ "$uid" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$uid"
}

ensure_emulator_root() {
  local uid attempt check message avd qemu
  [[ "${ANDROID_SERIAL:-}" == emulator-5554 ]] || return 1
  avd="$(timeout 5 adb emu avd name | head -1 | tr -d '\r')" || return 1
  qemu="$(timeout 5 adb shell getprop ro.kernel.qemu | tr -d '\r')" || return 1
  [[ "$avd" == cognitara_ci && "$qemu" == 1 ]] || return 1

  # AOSP or previously restarted adbd may already be root. An adb root request
  # closes the guest transport while adbd restarts; its exit status is not proof.
  for attempt in 1 2 3; do
    if uid="$(adb_shell_uid)"; then
      [[ "$uid" != 0 ]] || return 0
      if message="$(timeout 8 adb root 2>&1)"; then
        echo "AVD root request $attempt: $message"
      else
        echo "AVD root request $attempt interrupted: $message"
      fi
      if [[ "$message" == *'cannot run as root in production builds'* ]]; then
        return 1
      fi
    fi
    for check in {1..5}; do
      if timeout 4 adb wait-for-device >/dev/null 2>&1 && [[ "$(adb_shell_uid)" == 0 ]]; then
        return 0
      fi
      sleep 1
    done
  done
  return 1
}
