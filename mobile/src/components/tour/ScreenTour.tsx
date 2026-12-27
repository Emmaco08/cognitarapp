import React, { useEffect, useState, useRef } from 'react';
import {
  Animated,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Storage from '@react-native-async-storage/async-storage';
import { useSegments } from 'expo-router';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { identity } from '../system/device';
import { findTarget, guideEvents, visibleSections } from './GuideTargets';
import { guideFor } from './guides';

type Box = { x: number; y: number; w: number; h: number };
const seen = new Set<string>();
export function ScreenTour({ ready }: { ready: boolean }) {
  const segments = useSegments() as string[];
  const role = segments[0]?.replace(/[()]/g, '') || '';
  const page = segments[segments.length - 1];
  const user = useAuthStore((s) => s.user);
  const busy = useUiStore((s) => s.notificationsOpen);
  const key =
    'ct.guide.v1.' +
    (user ? identity(user) : 'guest') +
    '.' +
    role +
    '.' +
    page;
  const valid = ready && !busy && (user ? role === user.role : role === 'auth');
  const steps = guideFor(role, page);
  const [state, set] = useState<{ key: string; index: number } | null>(null);
  const index = state?.key === key ? state.index : -1;
  const anchor = steps?.[index]?.[0];
  const [box, setBox] = useState<Box | null>(null);
  const { width: W, height: H } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const { colors: c, reduceMotion } = useTheme();
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    set(null);
    if (!valid || !steps) return;
    let alive = true;
    function open() {
      if (!alive) return;
      Keyboard.dismiss();
      setBox(null);
      set({ key, index: 0 });
    }
    guideEvents.replay = open;
    let keyboard: ReturnType<typeof Keyboard.addListener> | undefined;
    const timer = setTimeout(async () => {
      if (
        page === 'sit' ||
        seen.has(key) ||
        (await Storage.getItem(key).catch(() => null))
      )
        return;
      if (!alive || seen.has(key)) return;
      if (!Keyboard.isVisible()) open();
      else
        keyboard = Keyboard.addListener('keyboardDidHide', () => {
          keyboard?.remove();
          if (alive && !seen.has(key)) open();
        });
    }, 950);
    return () => {
      alive = false;
      keyboard?.remove();
      clearTimeout(timer);
      guideEvents.replay = () => {};
    };
  }, [key, valid, steps, page]);
  useEffect(() => {
    if (!anchor || !valid) return;
    let alive = true;
    const bottomEdge = H - bottom - 8;
    function show(x: number, y: number, w: number, h: number) {
      if (!alive) return;
      const left = Math.max(6, x - 4),
        right = Math.min(W - 6, x + w + 4);
      const start = Math.max(top + 3, y - 4),
        end = Math.min(bottomEdge, y + h + 4);
      if (
        right - left < 30 ||
        end - start < 28 ||
        Math.max(start - top, bottomEdge - end) < 210
      ) {
        const position =
          anchor === 'head'
            ? top + 8
            : anchor === 'foot' || anchor === 'nav'
              ? bottomEdge - 82
              : top + 86;
        setBox({
          x: 12,
          y: position,
          w: W - 24,
          h: Math.max(
            36,
            Math.min(
              130,
              H - position - bottom - 8,
              anchor === 'content' ? H * 0.19 : 74,
            ),
          ),
        });
      } else setBox({ x: left, y: start, w: right - left, h: end - start });
      fade.stopAnimation();
      fade.setValue(reduceMotion ? 1 : 0);
      if (!reduceMotion)
        Animated.timing(fade, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }).start();
    }
    const ref = findTarget(anchor);
    const choose = async () => {
      const rects = await visibleSections(top + 46, bottomEdge - 70);
      if (!rects.length) return show(0, 0, 0, 0);
      const [x, y, w, h] = rects[Math.min(index, rects.length - 1)];
      show(x, y, w, h);
    };
    if (ref)
      ref.measureInWindow((x, y, w, h) => {
        if (y + h < top + 20 || y > bottomEdge - 20 || h < 5) void choose();
        else show(x, y, w, h);
      });
    else if (anchor !== 'nav' && anchor !== 'head' && anchor !== 'foot')
      void choose();
    else show(0, 0, 0, 0);
    return () => {
      alive = false;
    };
  }, [key, anchor, index, W, H, top, bottom, valid, reduceMotion, fade]);
  if (!box || !steps || !valid || index < 0) return null;
  const close = () => {
    seen.add(key);
    void Storage.setItem(key, '1').catch(() => {});
    set(null);
  };
  const { x, y, w, h } = box;
  const below = H - bottom - y - h >= y - top;
  const last = index === steps.length - 1;
  const r = Math.min(20, h / 2, w / 2);
  const hole = `M${x + r},${y} h${w - 2 * r} q${r} 0 ${r} ${r} v${h - 2 * r} q0 ${r} -${r} ${r} h-${w - 2 * r} q-${r} 0 -${r} -${r} v-${h - 2 * r} q0 -${r} ${r} -${r}Z`;
  return (
    <Modal
      transparent
      visible
      statusBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={close}
    >
      <View accessibilityViewIsModal style={{ flex: 1, alignItems: 'center' }}>
        <Svg
          width={W}
          height={H}
          style={StyleSheet.absoluteFill}
          accessible={false}
        >
          <Path
            d={`M0 0H${W}V${H}H0Z ` + hole}
            fillRule="evenodd"
            fill="#07080a"
            fillOpacity={0.74}
          />
          <Rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={r}
            ry={r}
            fill="none"
            stroke="#fff"
            strokeWidth={1.6}
          />
        </Svg>
        <Animated.View
          style={{
            position: 'absolute',
            width: Math.min(W - 32, 410),
            borderRadius: 26,
            backgroundColor: c.paper,
            borderWidth: 1,
            borderColor: c.rule,
            maxHeight: Math.max(
              125,
              (below ? H - bottom - y - h : y - top) - 24,
            ),
            ...(below ? { top: y + h + 12 } : { bottom: H - y + 12 }),
            opacity: fade,
            transform: [
              {
                translateY: fade.interpolate({
                  inputRange: [0, 1],
                  outputRange: [below ? 6 : -6, 0],
                }),
              },
            ],
          }}
        >
          <ScrollView key={index} contentContainerStyle={{ padding: 20 }}>
            <View style={styles.row}>
              <View
                accessibilityLabel={`Step ${index + 1} of ${steps.length}`}
                style={{ flexDirection: 'row', gap: 5 }}
              >
                {steps.map((_, i) => (
                  <View
                    key={i}
                    style={{
                      height: 5,
                      width: i === index ? 24 : 8,
                      borderRadius: 4,
                      backgroundColor: i <= index ? c.ink : c.rule,
                    }}
                  />
                ))}
              </View>
              <Pressable
                accessibilityLabel="Skip tour"
                onPress={close}
                hitSlop={10}
                accessibilityRole="button"
              >
                <Text style={{ color: c.muted, fontFamily: fonts.medium }}>
                  Skip tour
                </Text>
              </Pressable>
            </View>
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
              style={{
                fontFamily: fonts.bold,
                fontSize: 22,
                letterSpacing: -0.65,
                color: c.ink,
                marginTop: 17,
              }}
            >
              {steps[index][1]}
            </Text>
            <Text
              style={{
                color: c.muted,
                fontFamily: fonts.medium,
                fontSize: 15,
                lineHeight: 22,
                marginTop: 7,
                marginBottom: 19,
              }}
            >
              {steps[index][2]}
            </Text>
            <View style={styles.row}>
              <Pressable
                disabled={!index}
                accessibilityRole="button"
                onPress={() => set({ key, index: index - 1 })}
                hitSlop={9}
              >
                <Text style={{ fontFamily: fonts.medium, color: c.muted }}>
                  {index ? 'Back' : `1 of ${steps.length}`}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  last ? close() : set({ key, index: index + 1 })
                }
                style={{
                  paddingHorizontal: 24,
                  paddingVertical: 13,
                  borderRadius: 24,
                  backgroundColor: c.ink,
                }}
              >
                <Text
                  style={{
                    color: c.paper,
                    fontFamily: fonts.bold,
                    fontSize: 15,
                  }}
                >
                  {last ? 'Done' : 'Next'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
