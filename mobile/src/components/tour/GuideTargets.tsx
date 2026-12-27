import React, { useEffect, useRef } from 'react';
import { Pressable, View, Text } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { fonts } from '../../theme/tokens';

const targets = new Map<string, React.RefObject<View>>();
export const findTarget = (name: string) => targets.get(name)?.current;
export function useGuideTarget(name: string) {
  const focused = useSafeIsFocused();
  const ref = useRef<View>(null);
  useEffect(() => {
    if (!focused) return;
    targets.set(name, ref);
    return () => {
      if (targets.get(name) === ref) targets.delete(name);
    };
  }, [focused, name]);
  return ref;
}
export const guideEvents = { replay: () => {} };
export function GuideButton() {
  const { colors: c } = useTheme();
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

const sections = new Set<React.RefObject<View>>();
export function useGuideSection() {
  const focused = useSafeIsFocused();
  const ref = useRef<View>(null);
  useEffect(() => {
    if (!focused) return;
    sections.add(ref);
    return () => {
      sections.delete(ref);
    };
  }, [focused]);
  return ref;
}
export function visibleSections(top: number, bottom: number) {
  return Promise.all(
    Array.from(sections)
      .slice(0, 32)
      .map(
        (ref) =>
          new Promise<number[]>((resolve) => {
            if (!ref.current) return resolve([]);
            const fallback = setTimeout(() => resolve([]), 120);
            ref.current.measureInWindow((x, y, w, h) => {
              clearTimeout(fallback);
              resolve(
                y >= top && y + h < bottom && w > 40 && h > 10
                  ? [x, y, w, h]
                  : [],
              );
            });
          }),
      ),
  ).then((rects) => rects.filter((r) => r.length).sort((a, b) => a[1] - b[1]));
}
