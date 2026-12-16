import React from 'react';
import { Tabs } from 'expo-router';
import { CustomBottomNav, NavTabItem } from '../../../src/components/ui';

const ADMIN_TABS: NavTabItem[] = [
  { name: 'home', label: 'Home', icon: 'home' },
  { name: 'papers', label: 'Papers', icon: 'doc' },
  { name: 'copilot', label: 'Copilot', icon: 'activity', isCopilot: true },
  { name: 'people', label: 'People', icon: 'users' },
  { name: 'profile', label: 'Profile', icon: 'user' },
];

export default function AdminTabsLayout() {
  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        lazy: false,
        freezeOnBlur: false,
      }}
      tabBar={(props) => <CustomBottomNav {...props} items={ADMIN_TABS} />}
    >
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="papers" options={{ title: 'Papers' }} />
      <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
      <Tabs.Screen name="people" options={{ title: 'People' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
