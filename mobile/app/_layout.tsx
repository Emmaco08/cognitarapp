import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Font from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { appQueryClient, prefetchRoleWorkspace } from '../src/api/queryClient';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';
import { useAuthStore } from '../src/stores/authStore';
import { useCopilotStore } from '../src/stores/copilotStore';
import { useTourStore } from '../src/stores/tourStore';
import { ToastNotice } from '../src/components/ui/ToastNotice';
import { OfflineGate } from '../src/components/system/OfflineGate';
import { NotificationSheet } from '../src/components/system/NotificationSheet';
import { AppTourOverlay } from '../src/components/tour/AppTourOverlay';
import { AdminNavTour } from '../src/components/tour/AdminNavTour';
import { chooseColdLaunch, type ColdLaunchMode } from '../src/motion/coldLaunch';
import { LaunchOverlay } from '../src/components/art/LaunchOverlay';
import { ArtworkBridgeOverlay } from '../src/components/art/ArtworkBridgeOverlay';
import { useMotionNavStore } from '../src/motion/navigationIntent';

// The custom animation owns the visual transition; do not cover its first
// frames with Expo Android's default 400ms native fade.
SplashScreen.setOptions({ duration: 0, fade: false });
SplashScreen.preventAutoHideAsync().catch(() => {});

function AppShell() {
  const { isDark, colors, themeHydrated, isAppActive } = useTheme();
  const hydrate = useAuthStore((s) => s.hydrate);
  const hydrated = useAuthStore((s) => s.hydrated);
  const user = useAuthStore((s) => s.user);
  const hydrateCopilot = useCopilotStore((s) => s.hydrateForAccount);
  const hydrateTour = useTourStore((s) => s.hydrateForAccount);
  const setNavIntent = useMotionNavStore((s) => s.setIntent);
  const markBootComplete = useMotionNavStore((s) => s.markBootComplete);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [bootPrepared, setBootPrepared] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [rootLaidOut, setRootLaidOut] = useState(false);
  const [splashReleased, setSplashReleased] = useState(false);
  const [launchMode, setLaunchMode] = useState<ColdLaunchMode>('none');
  const bootLaunchedRef = useRef(false);
  const hideRequest = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      void Font.loadAsync({
        'PlusJakartaSans-Regular': require('../assets/fonts/PlusJakartaSans-Regular.ttf'),
        'PlusJakartaSans-Medium': require('../assets/fonts/PlusJakartaSans-Medium.ttf'),
        'PlusJakartaSans-SemiBold': require('../assets/fonts/PlusJakartaSans-SemiBold.ttf'),
        'PlusJakartaSans-Bold': require('../assets/fonts/PlusJakartaSans-Bold.ttf'),
        'PlusJakartaSans-ExtraBold': require('../assets/fonts/PlusJakartaSans-ExtraBold.ttf'),
        'GeistMono-Regular': require('../assets/fonts/GeistMono-Regular.ttf'),
        'GeistMono-Medium': require('../assets/fonts/GeistMono-Medium.ttf'),
        'GeistMono-SemiBold': require('../assets/fonts/GeistMono-SemiBold.ttf'),
        'GeistMono-Bold': require('../assets/fonts/GeistMono-Bold.ttf'),
      })
        .catch(() => {
          // Fallback cleanly if font loader unavailable in Jest/headless env
        })
        .finally(() => {
          if (active) setFontsLoaded(true);
        });

      // Font I/O, local session hydration, and the native splash hand-off can overlap.
      // hydrate() still verifies the live session before protected screens are mounted.
      await hydrate();
      if (active) setSessionChecked(true);
    }
    void init();
    return () => { active = false; };
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated || bootLaunchedRef.current) return;
    const mode = chooseColdLaunch(useAuthStore.getState(), sessionChecked);
    if (mode === null) return;
    bootLaunchedRef.current = true;
    setNavIntent(mode === 'none' ? 'still' : 'boot');
    if (mode === 'none') markBootComplete();
    setLaunchMode(mode);
    setBootPrepared(true);
  }, [hydrated, sessionChecked, setNavIntent, markBootComplete]);

  // Hide the native splash only after a real branded React view has laid out.
  // Begin the animation after dismissal, never beneath an opaque native splash.
  useEffect(() => {
    if (!rootLaidOut || !themeHydrated || !isAppActive || splashReleased) return;
    let live = true;
    const frame = requestAnimationFrame(() => {
      hideRequest.current ??= SplashScreen.hideAsync().catch(() => {});
      void hideRequest.current.then(() => { if (live) setSplashReleased(true); });
    });
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [rootLaidOut, themeHydrated, isAppActive, splashReleased]);

  const routesReady = fontsLoaded && sessionChecked && bootPrepared && splashReleased;
  const launchAvailable = bootPrepared && themeHydrated && splashReleased;
  const resetCopilotSession = useCopilotStore((s) => s.resetAccountSession);

  useEffect(() => {
    if (!sessionChecked) return;
    if (user) {
      hydrateTour(user.school_code, user.role, user.username).catch(() => {});
      if (user.role !== 'student') {
        hydrateCopilot(user.school_code, user.role, user.username).catch(() => {});
      } else {
        resetCopilotSession();
      }
      prefetchRoleWorkspace(user.role);
    } else {
      resetCopilotSession();
    }
  }, [sessionChecked, user?.school_code, user?.role, user?.username, hydrateTour, hydrateCopilot, resetCopilotSession]);

  return (
    <View onLayout={() => setRootLaidOut(true)} style={{ flex: 1, backgroundColor: colors.paper }}>
      {!routesReady && (
        <View accessibilityLabel="Opening CogniTara" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#121212' }]}>
          <Image accessible={false} source={require('../assets/adaptive-icon.png')} style={{ width: 160, height: 160 }} resizeMode="contain" />
          {splashReleased && launchMode === 'none' && <View style={{ alignItems: 'center' }}>
            <ActivityIndicator color="#ffffff" size="small" />
            <Text style={{ color: '#ffffff', marginTop: 8 }}>Opening workspace…</Text>
          </View>}
        </View>
      )}
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.paper} />
      {routesReady && <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          animation: 'none',
        }}
      />}
      {routesReady && <ArtworkBridgeOverlay />}
      {launchAvailable && <LaunchOverlay
        mode={launchMode}
        onComplete={() => {
          setLaunchMode('none');
          markBootComplete();
        }}
      />}
      {routesReady && <>
      <NotificationSheet />
      <AppTourOverlay />
      {user?.role === 'admin' && <AdminNavTour ready={launchMode === 'none'} school={user.school_code} username={user.username} />}
      <OfflineGate />
      <ToastNotice />
      </>}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={appQueryClient}>
          <ThemeProvider>
            <AppShell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
