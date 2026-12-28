import { NavigationRouteContext } from '@react-navigation/native';
import { ScrollView } from 'react-native';
import { useAuthStore } from '../../stores/authStore';
import { guideFor } from './guides';

import React, { useEffect, useRef, useContext } from 'react';
import { Pressable, View, Text } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { fonts } from '../../theme/tokens';

const targets = new Map<string, React.RefObject<View>>();
export const findTarget = (name: string) => targets.get(name)?.current;
const listeners = new Set<() => void>();
function observe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const ignore = () => () => {};
export function useGuideReady(steps?: { id: string }[]) {
  return React.useSyncExternalStore(
    steps ? observe : ignore,
    () => Boolean(steps?.some((step) => findTarget(step.id))),
    () => false,
  );
}
export function useGuideTarget(name: string) {
  const focused = useSafeIsFocused();
  const ref = useRef<View>(null);
  useEffect(() => {
    if (!focused) return;
    targets.set(name, ref);
    listeners.forEach((listener) => listener());
    return () => {
      if (targets.get(name) === ref) {
        targets.delete(name);
        listeners.forEach((listener) => listener());
      }
    };
  }, [focused, name]);
  return ref;
}
export const guideEvents = { replay: () => {} };
export function GuideButton() {
  const { colors: c } = useTheme();
  const role = useAuthStore((s) => s.user?.role);
  const page = useContext(NavigationRouteContext)?.name;
  const focused = useSafeIsFocused();
  const available = useGuideReady(
    focused && role && page ? guideFor(role, page) : undefined,
  );
  if (!available) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Replay screen tour"
      onPress={() => guideEvents.replay()}
      hitSlop={3}
      style={({ pressed }) => ({
        width: 38,
        height: 42,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <View
        style={{
          width: 21,
          height: 21,
          borderRadius: 11,
          borderWidth: 1.55,
          borderColor: c.ink,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          allowFontScaling={false}
          style={{
            color: c.ink,
            fontFamily: fonts.bold,
            fontSize: 14,
            lineHeight: 17,
          }}
        >
          ?
        </Text>
      </View>
    </Pressable>
  );
}

type Viewport = {
  bounds: React.RefObject<View>;
  ref: React.RefObject<ScrollView>;
  offset: () => number;
};
export const viewport: { current: Viewport | null } = { current: null };
export function useViewport(
  focused: boolean,
  ref: React.RefObject<ScrollView>,
  offset: () => number,
  bounds: React.RefObject<View>,
) {
  useEffect(() => {
    if (!focused) return;
    const owner = { ref, offset, bounds };
    viewport.current = owner;
    return () => {
      if (viewport.current === owner) viewport.current = null;
    };
  }, [ref, focused, offset, bounds]);
}
