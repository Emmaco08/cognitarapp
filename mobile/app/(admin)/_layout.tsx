import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import { useTheme } from '../../src/theme/ThemeContext';

export default function AdminRootLayout() {
  const user = useAuthStore((s) => s.user);
  const { colors, reduceMotion } = useTheme();

  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== 'admin') {
    if (user.role === 'student') return <Redirect href="/(student)/(tabs)/home" />;
    if (user.role === 'teacher') return <Redirect href="/(teacher)/(tabs)/home" />;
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
    />
  );
}
