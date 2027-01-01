import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import { useTheme } from '../../src/theme/ThemeContext';

export default function StudentRootLayout() {
  const user = useAuthStore((s) => s.user);
  const { colors, reduceMotion } = useTheme();

  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== 'student') {
    if (user.role === 'teacher') return <Redirect href="/(teacher)/(tabs)/home" />;
    if (user.role === 'admin') return <Redirect href="/(admin)/(tabs)/home" />;
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.paper },
        animation: reduceMotion ? 'none' : 'slide_from_right',
        animationDuration: 260,
      }}
    >
      <Stack.Screen name="sit" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
