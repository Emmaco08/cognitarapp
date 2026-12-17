# Android preview verification

The preview workflow checks the exact ARM APK, not a debug or Expo Go build. Only
the isolated `publish-preview` job can create a prerelease, after both the build
and candidate device smoke pass. Failure to start an emulator is not a passing test.

1. TypeScript and the complete Jest suite run before the Android build. To rerun
   the core synthetic reconnect and role checks locally, from `mobile/`:
   `npm test -- --runInBand exam_recovery sitting_and_auth rbac backendContracts`.
   These simulate requests and check pending edits, account isolation, role
   restrictions, hidden grades, late responses and duplicate submissions.
2. The APK must include the bundled JS and native libraries for **both** ARM ABIs,
   no partial x86 variants, the preview package ID and a valid signature. Only the
   preview build enables [compressed JNI packaging](https://developer.android.com/guide/topics/manifest/application-element#extractNativeLibs).
   The Android package manager extracts the selected ARM libraries for SoLoader.
   Without extraction, the translated x86 emulator's SoLoader looks under the
   host ABI inside the APK instead and cannot start Hermes.
3. A disposable Android 11 Google APIs x86_64 emulator with
   [ARM translation](https://android-developers.googleblog.com/2020/03/run-arm-apps-on-android-emulator.html)
   exercises Skip → School ID → scroll → Help → Back → process restart.
   School credentials are never entered. The script refuses a physical device or
   an existing preview installation. No real student, school or Copilot data is used.
4. The `Android-smoke-<commit>` run artifact includes `candidate/metrics.json`,
   raw frame stats and, when available, the equivalent `baseline/` measurements
   from the SHA-256-pinned prior preview. The prior preview can fail in ARM
   translation because it did not extract its JNI libraries; no comparative
   performance claim is made without an observed baseline.
   `activity_total_ms` is Android's `am start -W` launch measurement, null when
   the preview activity was not timed by the OS even though its UI appeared. The
   observed-label timings are **upper bounds** including ADB and UIAutomator
   overhead. `navigation` and `scroll` report median and p95 frame durations
   and frames over 50 ms from [HWUI](https://developer.android.com/tools/dumpsys).
   These include other animations on the screen and are not touch latency or a
   physical phone benchmark. Reproduce on real ARM devices before a stable rollout.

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
