import React from 'react';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/stores/authStore';

export default function IndexGate() {
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const hasSeenIntro = useAuthStore((s) => s.hasSeenIntro);

  if (user) {
    if (user.role === 'student') return <Redirect href="/(student)/(tabs)/home" />;
    if (user.role === 'teacher') return <Redirect href="/(teacher)/(tabs)/home" />;
    if (user.role === 'admin') return <Redirect href="/(admin)/(tabs)/home" />;
  }

  if (school?.school_code) {
    return <Redirect href="/(auth)/login" />;
  }

  if (hasSeenIntro) {
    return <Redirect href="/(auth)/school" />;
  }

  return <Redirect href="/(auth)/intro" />;
}
