import React from 'react';
import { Tabs } from 'expo-router';
import { CustomBottomNav, NavTabItem } from '../../../src/components/ui';

const TEACHER_TABS: NavTabItem[] = [
  { name: 'home', label: 'Home', icon: 'home' },
  { name: 'papers', label: 'Papers', icon: 'doc' },
  { name: 'copilot', label: 'Copilot', icon: 'activity', isCopilot: true },
  { name: 'classes', label: 'Classes', icon: 'users' },
  { name: 'profile', label: 'Profile', icon: 'user' },
];

export default function TeacherTabsLayout() {
  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        lazy: false,
        freezeOnBlur: false,
      }}
      tabBar={(props) => <CustomBottomNav {...props} items={TEACHER_TABS} />}
    >
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="papers" options={{ title: 'Papers' }} />
      <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
      <Tabs.Screen name="classes" options={{ title: 'Classes' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
