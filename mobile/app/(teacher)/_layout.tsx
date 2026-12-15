import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import { useTheme } from '../../src/theme/ThemeContext';

export default function TeacherRootLayout() {
  const user = useAuthStore((s) => s.user);
  const { colors } = useTheme();

  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== 'teacher') {
    return <Redirect href={user.role === 'student' ? '/(student)/(tabs)/home' : '/(admin)/(tabs)/home'} />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.paper },
        animation: 'none',
      }}
    />
  );
}
