import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';

export default function AuthLayout() {
  const { colors, reduceMotion } = useTheme();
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
