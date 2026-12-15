import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Font from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';
import { useAuthStore } from '../src/stores/authStore';
import { useCopilotStore } from '../src/stores/copilotStore';
import { useTourStore } from '../src/stores/tourStore';
import { ToastNotice } from '../src/components/ui/ToastNotice';
import { OfflineGate } from '../src/components/system/OfflineGate';
import { NotificationSheet } from '../src/components/system/NotificationSheet';
import { AppTourOverlay } from '../src/components/tour/AppTourOverlay';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 25_000,
    },
  },
});

function AppShell() {
  const { isDark, colors } = useTheme();
  const hydrate = useAuthStore((s) => s.hydrate);
  const hydrated = useAuthStore((s) => s.hydrated);
  const user = useAuthStore((s) => s.user);
  const hydrateCopilot = useCopilotStore((s) => s.hydrateForAccount);
  const hydrateTour = useTourStore((s) => s.hydrateForAccount);
  const [fontsLoaded, setFontsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await Font.loadAsync({
          'PlusJakartaSans-Regular': require('../assets/fonts/PlusJakartaSans-Regular.ttf'),
          'PlusJakartaSans-Medium': require('../assets/fonts/PlusJakartaSans-Medium.ttf'),
          'PlusJakartaSans-SemiBold': require('../assets/fonts/PlusJakartaSans-SemiBold.ttf'),
          'PlusJakartaSans-Bold': require('../assets/fonts/PlusJakartaSans-Bold.ttf'),
          'PlusJakartaSans-ExtraBold': require('../assets/fonts/PlusJakartaSans-ExtraBold.ttf'),
          'GeistMono-Regular': require('../assets/fonts/GeistMono-Regular.ttf'),
          'GeistMono-Medium': require('../assets/fonts/GeistMono-Medium.ttf'),
          'GeistMono-SemiBold': require('../assets/fonts/GeistMono-SemiBold.ttf'),
          'GeistMono-Bold': require('../assets/fonts/GeistMono-Bold.ttf'),
        });
      } catch {
        // Fallback cleanly if font loader unavailable in Jest/headless env
      } finally {
        if (active) setFontsLoaded(true);
      }
      await hydrate();
    }
    init();
    return () => {
      active = false;
    };
  }, [hydrate]);

  useEffect(() => {
    if (fontsLoaded && hydrated) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, hydrated]);

  useEffect(() => {
    if (user) {
      hydrateTour(user.school_code, user.role, user.username).catch(() => {});
      if (user.role !== 'student') {
        hydrateCopilot(user.school_code, user.role, user.username).catch(() => {});
      }
    }
  }, [user, hydrateTour, hydrateCopilot]);

  if (!fontsLoaded || !hydrated) {
    return <View style={{ flex: 1, backgroundColor: colors.paper }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.paper} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          animation: Platform.OS === 'web' ? 'none' : 'slide_from_right',
        }}
      />
      <NotificationSheet />
      <AppTourOverlay />
      <OfflineGate />
      <ToastNotice />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AppShell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
