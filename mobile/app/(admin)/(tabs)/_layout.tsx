import React from 'react';
import { Tabs } from 'expo-router';
import { useDockTransition } from '../../../src/motion/dockTransition';
import { CustomBottomNav, NavTabItem } from '../../../src/components/ui';

const ADMIN_TABS: NavTabItem[] = [
  { name: 'home', label: 'Home', icon: 'home' },
  { name: 'papers', label: 'Papers', icon: 'doc' },
  { name: 'copilot', label: 'Copilot', icon: 'activity', isCopilot: true },
  { name: 'people', label: 'People', icon: 'users' },
  { name: 'profile', label: 'Profile', icon: 'user' },
];

export default function AdminTabsLayout() {
  const { transition, listeners } = useDockTransition();
  return (
    <Tabs
      detachInactiveScreens={false}
      screenListeners={listeners}
      screenOptions={{
        headerShown: false,
        lazy: false,
        freezeOnBlur: false,
        ...transition,
      }}
      tabBar={(props) => <CustomBottomNav {...props} items={ADMIN_TABS} adminTourDock />}
    >
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="papers" options={{ title: 'Papers' }} />
      <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
      <Tabs.Screen name="people" options={{ title: 'People' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
