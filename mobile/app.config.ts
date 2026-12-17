import type { ConfigContext, ExpoConfig } from "expo/config";

const variant = (process.env.APP_VARIANT || "production").toLowerCase();
const isDev = variant === "development";
const isPreview = variant === "preview";

const appName = isDev
  ? "CogniTara Dev"
  : isPreview
  ? "CogniTara Preview"
  : "CogniTara";

const bundleId = isDev
  ? "net.cognitara.mobile.dev"
  : isPreview
  ? "net.cognitara.mobile.preview"
  : "net.cognitara.mobile";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appName,
  slug: "cognitara-mobile",
  version: "1.5.0",
  orientation: "portrait",
  scheme: "cognitara",
  userInterfaceStyle: "automatic",
  newArchEnabled: false,
  icon: "./assets/icon.png",
  splash: {
    image: isPreview ? "./assets/adaptive-icon.png" : "./assets/splash-transparent.png",
    resizeMode: "contain",
    backgroundColor: "#121212",
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: bundleId,
    buildNumber: "2",
    infoPlist: {
      NSCameraUsageDescription:
        "CogniTara uses the camera when you choose to take a profile photo or capture a question diagram.",
      NSPhotoLibraryUsageDescription:
        "CogniTara accesses your photo library when you upload a profile photo, school crest or question diagram.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: bundleId,
    versionCode: 5,
    backgroundColor: "#121212",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#121212",
    },
    softwareKeyboardLayoutMode: "resize",
    permissions: [
      "android.permission.INTERNET",
      "android.permission.ACCESS_NETWORK_STATE",
    ],
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.VIBRATE",
    ],
  },
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#121212",
        image: isPreview ? "./assets/adaptive-icon.png" : "./assets/splash-transparent.png",
        imageWidth: isPreview ? 160 : 1,
        dark: {
          backgroundColor: "#121212",
          image: isPreview ? "./assets/adaptive-icon.png" : "./assets/splash-transparent.png",
          imageWidth: isPreview ? 160 : 1,
        },
      },
    ],
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/PlusJakartaSans-Regular.ttf",
          "./assets/fonts/PlusJakartaSans-Medium.ttf",
          "./assets/fonts/PlusJakartaSans-SemiBold.ttf",
          "./assets/fonts/PlusJakartaSans-Bold.ttf",
          "./assets/fonts/PlusJakartaSans-ExtraBold.ttf",
          "./assets/fonts/GeistMono-Regular.ttf",
          "./assets/fonts/GeistMono-Medium.ttf",
          "./assets/fonts/GeistMono-SemiBold.ttf",
          "./assets/fonts/GeistMono-Bold.ttf",
        ],
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    apiBaseUrl:
      process.env.EXPO_PUBLIC_API_BASE_URL || "https://portal.cognitara.net",
    appVariant: variant,
    referenceVersion: "Flight",
    referenceSha: "3385a0a112a4aa30f97e2ce4141a0864843c8fc9",
    eas: {
      // Provisional identifier; replace via EXPO_PUBLIC_EAS_PROJECT_ID before EAS submission
      projectId:
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
        "00000000-0000-0000-0000-000000000000",
    },
  },
});
