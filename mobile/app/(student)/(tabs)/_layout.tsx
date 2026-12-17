import React from 'react';
import { Tabs } from 'expo-router';
import { useDockTransition } from '../../../src/motion/dockTransition';
import { CustomBottomNav, NavTabItem } from '../../../src/components/ui';

const STUDENT_TABS: NavTabItem[] = [
  { name: 'home', label: 'Home', icon: 'home' },
  { name: 'exams', label: 'Exams', icon: 'doc' },
  { name: 'results', label: 'Results', icon: 'chart' },
  { name: 'profile', label: 'Profile', icon: 'user' },
];

export default function StudentTabsLayout() {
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
      tabBar={(props) => <CustomBottomNav {...props} items={STUDENT_TABS} />}
    >
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="exams" options={{ title: 'Exams' }} />
      <Tabs.Screen name="results" options={{ title: 'Results' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
