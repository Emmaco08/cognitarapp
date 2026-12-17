import { useMemo, useRef, useState } from 'react';
import { Easing, Platform } from 'react-native';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { useTheme } from '../theme/ThemeContext';
import { useTourStore } from '../stores/tourStore';

export const DOCK_DURATION = 220;

// Navigation owns the previous/current pair and reverses the same progress
// values if another tab is pressed. Only opacity and scale run on that clock.
export function dockTransition(disabled: boolean, interrupted = false): BottomTabNavigationOptions {
  if (disabled) return { animation: 'none' };
  return {
    transitionSpec: {
      animation: 'timing',
      config: { duration: DOCK_DURATION, easing: Easing.bezier(0.25, 0.65, 0.24, 1) },
    },
    sceneStyleInterpolator: ({ current: { progress } }) => ({
      sceneStyle: {
        // +/-1 is a parked scene; 0 is the selected one. Keep the outgoing
        // page opaque until its replacement covers it. Two linear fades
        // expose 25% of the background halfway through a switch. A wide
        // overlap also covers a third tap before the first settle finishes.
        opacity: interrupted ? 1 : progress.interpolate({
          inputRange: [-1, -0.75, 0.75, 1],
          outputRange: [0, 1, 1, 0],
          extrapolate: 'clamp',
        }),
        // A very small settle, never a slide across the edge of the screen.
        transform: [{
          scale: progress.interpolate({
            inputRange: [-1, 0, 1],
            outputRange: [1.014, 1, 1.014],
            extrapolate: 'clamp',
          }),
        }],
      },
    }),
  };
}

export function useDockTransition() {
  const { reduceMotion } = useTheme();
  const touring = useTourStore((state) => state.active);
  const qa = Platform.OS === 'web' && typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';
  const disabled = reduceMotion || touring || qa;
  // If A → B → C overtakes the first animation, Navigation may immediately
  // park A while B hasn't finished appearing. Keep the settle, but never
  // depend on either of those layers to cover C. No press is delayed.
  const running = useRef<string>();
  const [interrupted, setInterrupted] = useState(false);
  const listeners = useMemo(() => ({
    tabPress: () => setInterrupted(running.current !== undefined),
    transitionStart: ({ target }: { target?: string }) => { running.current = target; },
    transitionEnd: ({ target }: { target?: string }) => {
      if (running.current !== target) return; // superseded route
      running.current = undefined;
      setInterrupted(false);
    },
  }), []);
  const transition = useMemo(() => dockTransition(disabled, interrupted), [disabled, interrupted]);
  return { transition, listeners };
}
