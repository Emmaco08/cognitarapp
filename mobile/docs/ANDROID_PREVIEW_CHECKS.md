# Android preview verification

The preview workflow builds two **release** APKs from the same checkout. The
signed ARM APK is the only download. The second x86_64 APK exists only to
exercise actual Android UI in CI. The run requires both validations; tests of
one binary are not represented as launching the other.

1. TypeScript and the complete Jest suite run before the Android build. To rerun
   the core synthetic reconnect and role checks locally, from `mobile/`:
   `npm test -- --runInBand exam_recovery sitting_and_auth rbac backendContracts`.
   These simulate requests and check pending edits, account isolation, role
   restrictions, hidden grades, late responses and duplicate submissions.
2. The download must include the bundled JS and native libraries for **both**
   ARM ABIs, no partial x86 variants, the preview package ID and a valid
   signature. The separate QA artifact must contain complete x86_64 libraries
   only and a valid signature. Checksums are verified after download. The APKs
   must have byte-identical Hermes bundles and merged Android manifests.
3. A disposable x86_64 Android emulator loads the QA build **natively** and
   exercises Skip → School ID → scroll → Help → Back → process restart.
   Only the anonymous app is opened; both IP families are blocked for its
   synthetic app UID. The script refuses a physical device or an existing
   preview installation. No school, account, or Copilot data is used. An
   accessibility hierarchy checks intro, school, and restart. Android's stock
   UiAutomator dump cannot idle on the animated help sheet, so opening and
   dismissal are also checked with local OCR of fresh emulator screenshots
   bracketed by top-resumed activity and input-focus checks. OCR is single-threaded
   with bounded retries and checks the content and Help regions of the same
   screenshot. A timed-out or mismatched capture is never counted as success.
4. The `Android-smoke-<commit>` artifact includes the comparison of the bundled
   files, `x86_64-qa/metrics.json`, raw Android frame stats, and screenshots
   of the open sheet, its dismissal, and the school screen after process restart.
   `activity_total_ms` is Android's `am start -W` launch measurement, null when
   the OS did not time the preview activity even though its UI appeared.
   Observed-label timings include ADB and UIAutomator overhead.
   Navigation and scroll report median and p95 durations from
   [HWUI](https://developer.android.com/tools/dumpsys). These are emulator
   observations, not touch latency or a comparison to the previous ARM release.

Direct execution of the ARM APK is still unverified. The ARM-translation
environment found a real test-infrastructure limit: after JNI extraction
restored loading, the Android 11 x86_64 image halted in the system
`libndk_translation.so` ARM SIMD instruction decoder. A newer or native ARM
environment and real ARM-phone smoke remain useful before a stable rollout.

## Play release blocker: 16 KB page sizes

The reference preview `abb538f41502` has aligned ARM64 ZIP offsets but **16 of
17** ARM64 libraries still contain 4 KB aligned ELF LOAD segments. This preview
targets 4 KB test devices. Repacking or zipalign alone cannot fix those binaries.
The CI preview warns. For a store build use strict mode (Linux, Python 3, binutils):

```sh
python3 scripts/android-preview/check_alignment.py path/to/app.apk
"$ANDROID_HOME/build-tools/35.0.0/zipalign" -c -P 16 -v 4 path/to/app.apk
```

Use a separate native migration branch. Upgrade React Native and **all** bundled
native dependencies together; [RN 0.77](https://reactnative.dev/blog/2025/01/21/version-0.77)
introduced core support, but upgrading only RN does not certify Skia, Reanimated,
Expo modules or their transitives. Follow the
[Expo upgrade steps](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/)
one SDK at a time, regenerate the native projects, and rerun both Android and iOS
checks at each step. Account for changes to React, the native architecture,
gesture handling, storage, fonts, and Skia rendering. Use AGP 8.5.1+ and NDK r28+
or equivalent 16 KB-aware builds, and recheck every precompiled library per
[Android's guidance](https://developer.android.com/guide/practices/page-sizes).
Check the packaged AAB and device-specific APKs. Launch and run the actual
exam, role and recovery workflows on both 4 KB and 16 KB ARM devices, checking
`adb shell getconf PAGE_SIZE` before each run. An emulator pass here does not
replace these gates, Play signing or a real staging-school exercise.
