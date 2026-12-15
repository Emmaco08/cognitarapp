# iOS Compatibility, Mac/Xcode & TestFlight Build Guide

CogniTara Mobile is built from a **single React Native + Expo Router codebase** designed for zero-rewrite Android and iOS parity.

## Provisional Identifiers (Update Before App Store / Play Store Submission)

- **Android Package:** `net.cognitara.mobile` (preview: `net.cognitara.mobile.preview`, dev: `net.cognitara.mobile.dev`)
- **iOS Bundle Identifier:** `net.cognitara.mobile` (preview: `net.cognitara.mobile.preview`, dev: `net.cognitara.mobile.dev`)
- **URL Scheme:** `cognitara`
- **EAS Project ID:** Provisional placeholder in `app.config.ts` (`EXPO_PUBLIC_EAS_PROJECT_ID` env var overrides at build time).

## iOS Platform Compatibility Measures Built In

1. **Safe Areas & Dynamic Island / Home Indicator:** `SafeAreaProvider` + `useSafeAreaInsets()` applied once on screen headers, bottom nav, sheets, and exam docks.
2. **Storage:** `expo-secure-store` maps to Android Keystore and iOS Keychain (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
3. **Typography:** Plus Jakarta Sans + Geist Mono bundled via `expo-font` config plugin; Georgia italic native on iOS (`fontFamily: 'Georgia'`, `fontStyle: 'italic'`).
4. **Inputs & Keyboard:** Every `<TextInput>` uses `fontSize >= 16`, `KeyboardAvoidingView` (`behavior={Platform.OS === 'ios' ? 'padding' : 'height'}`), and iOS interactive scroll-to-dismiss.
5. **Gestures & Back Navigation:** Hardware Android `BackHandler` isolated cleanly alongside iOS swipe-back gesture support in Expo Router `Stack`.
6. **Haptics & Reduced Motion:** `expo-haptics` wrapped in safe capability checks; `AccessibilityInfo.isReduceMotionEnabled()` honoured identically on both platforms.
7. **Permissions (`Info.plist`):** Configured in `app.config.ts` (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` for profile photos and exam diagram uploads; no location/tracking permissions).

## Building for iOS on macOS / Xcode or EAS Cloud

### Option A: Local macOS + Xcode 16
```bash
cd mobile
npm ci
npx expo prebuild --platform ios
cd ios && pod install && cd ..
open ios/CogniTara.xcworkspace
```
Select your Apple Developer Team under **Signing & Capabilities**, choose an iPhone 15 / SE Simulator (or physical device), and press **Run (`Cmd+R`)**.

### Option B: EAS Build -> TestFlight (Recommended for CI/Remote)
```bash
cd mobile
npx eas-cli login
npx eas-cli build --platform ios --profile preview     # Internal Ad-Hoc / Simulator
npx eas-cli build --platform ios --profile production  # App Store / TestFlight IPA
npx eas-cli submit --platform ios --latest             # Upload to App Store Connect (requires owner approval)
```

## iOS Testing Status (Reported Separately)
- Because this build environment runs Linux (`Ubuntu 24.04`), native Android APK/AAB compilation is executed and verified locally, while iOS compilation requires macOS/Xcode or EAS Cloud runners.
- All iOS config plugins, Info.plist strings, Keychain security options, KeyboardAvoidingView behaviors, safe area insets, and gesture handlers are type-checked and unit-tested in the shared codebase; physical iOS simulator / TestFlight verification should be run on macOS or EAS before App Store submission.
