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
  version: "1.8.2",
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
    buildNumber: "7",
    infoPlist: {
      NSCameraUsageDescription:
        "CogniTara uses the camera when you choose to take a profile photo or capture a question diagram.",
      NSPhotoLibraryUsageDescription:
        "CogniTara accesses your photo library when you upload a profile photo, school crest or question diagram.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: isDev || isPreview ? bundleId : "net.cognitara.app",
    allowBackup: false,
    versionCode: 10,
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
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_AUDIO",
      "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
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
    ["expo-local-authentication", {faceIDPermission:"Unlock your CogniTara staff account with Face ID."}],
    "expo-notifications",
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
    baseUrl: "/campus",
  },
  extra: {
    apiBaseUrl:
      process.env.EXPO_PUBLIC_API_BASE_URL || "https://portal.cognitara.net",
    appVariant: variant,
    ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
      ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
      : {}),
  },
});
