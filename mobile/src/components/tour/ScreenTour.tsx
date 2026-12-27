import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSegments } from 'expo-router';
import Svg, { Path, Rect as Ring } from 'react-native-svg';
import Storage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { identity } from '../system/device';
import {
  useGuideReady,
  findTarget,
  guideEvents,
  viewport,
} from './GuideTargets';
import { guideFor, GuideStep, Rect, visibleBox } from './guides';

const seen = new Set<string>();
function readRect(view: View | null | undefined): Promise<Rect | null> {
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 180);
    view.measureInWindow((x, y, w, h) => {
      clearTimeout(timer);
      resolve(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });
}

export function ScreenTour({ ready }: { ready: boolean }) {
  const user = useAuthStore((s) => s.user);
  const busy = useUiStore((s) => s.notificationsOpen);
  const segments = useSegments() as string[];
  const page = segments[segments.length - 1];
  const steps =
    user && segments[0] === '(' + user.role + ')' && guideFor(user.role, page);
  const available = useGuideReady(steps || undefined);
  if (!available || !ready || !steps || !user || busy) return null;
  const token = 'ct.staff-guide.v2.' + identity(user) + '.' + page;
  return <Guide key={token} token={token} steps={steps} />;
}
function Guide({ token, steps }: { token: string; steps: GuideStep[] }) {
  const [index, setIndex] = useState(-1);
  const [frame, setFrame] = useState<{
    box: Rect;
    host: Rect;
    index: number;
  } | null>(null);
  const hostRef = useRef<View>(null);
  const { width, height } = useWindowDimensions();
  const { colors: c, reduceMotion } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(1)).current;
  const direction = useRef(1);
  const opened = useRef(false);
  const originalOffset = useRef<number>();
  const close = useCallback(() => {
    if (opened.current) {
      seen.add(token);
      void Storage.setItem(token, '1').catch(() => {});
    }
    opened.current = false;
    const area = viewport.current;
    if (
      area &&
      originalOffset.current !== undefined &&
      Math.abs(area.offset() - originalOffset.current) > 2
    ) {
      area.ref.current?.scrollTo({
        y: originalOffset.current,
        animated: !reduceMotion,
      });
    }
    setFrame(null);
    setIndex(-1);
  }, [token, reduceMotion]);
  const step = steps[index];
  useEffect(() => {
    let alive = true;
    const start = () => {
      if (!alive) return;
      Keyboard.dismiss();
      originalOffset.current = viewport.current?.offset();
      direction.current = 1;
      setIndex(0);
    };
    guideEvents.replay = start;
    const timer = setTimeout(async () => {
      if (seen.has(token) || (await Storage.getItem(token).catch(() => null)))
        return;
      if (
        !seen.has(token) &&
        !opened.current &&
        !Keyboard.isVisible() &&
        !viewport.current?.offset()
      )
        start();
    }, 850);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (guideEvents.replay === start) guideEvents.replay = () => {};
    };
  }, [token]);
  useEffect(() => {
    if (index < 0) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [index, close]);
  useEffect(() => {
    if (!step) return;
    let alive = true,
      attempts = 0,
      scrolled = false,
      shown = false;
    let previous: Rect | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function next(delay: number) {
      timer = setTimeout(check, delay);
    }
    function missing() {
      if (!alive) return;
      if (shown) {
        close();
        return;
      }
      if (++attempts < (opened.current ? 4 : 11)) {
        next(115);
        return;
      }
      const nextIndex = index + direction.current;
      if (!steps[nextIndex]) close();
      else setIndex(nextIndex);
    }
    async function check() {
      if (!alive) return;
      const region = viewport.current;
      const target = findTarget(step.id);
      const [host, rect, body] = await Promise.all([
        readRect(hostRef.current),
        readRect(target),
        readRect(region?.bounds.current),
      ]);
      if (!alive) return;
      if (
        !host ||
        !rect ||
        !target ||
        target !== findTarget(step.id) ||
        (!step.pinned && !body)
      )
        return missing();
      const bounds = step.pinned ? host : body!;
      const box = visibleBox(rect, bounds, host);
      if (!box) {
        if (!scrolled && !step.pinned && region && rect.h <= bounds.h) {
          scrolled = true;
          const y = Math.max(
            0,
            region.offset() + rect.y - bounds.y - (bounds.h - rect.h) / 2,
          );
          region.ref.current?.scrollTo({ y, animated: false });
          next(75);
          return;
        }
        return missing();
      }
      if (
        !shown &&
        (!previous ||
          Math.abs(previous.x - box.x) > 1 ||
          Math.abs(previous.w - box.w) > 1 ||
          Math.abs(previous.y - box.y) > 1 ||
          Math.abs(previous.h - box.h) > 1)
      ) {
        previous = box;
        next(55);
        return;
      }
      if (Math.max(box.y - top, host.h - box.y - box.h - bottom) < 144)
        return missing();
      if (
        !shown ||
        !previous ||
        previous.x !== box.x ||
        previous.y !== box.y ||
        previous.w !== box.w ||
        previous.h !== box.h
      ) {
        previous = box;
        if (!shown) {
          fade.stopAnimation();
          fade.setValue(reduceMotion ? 1 : 0);
          if (!reduceMotion)
            Animated.timing(fade, {
              toValue: 1,
              duration: 160,
              useNativeDriver: true,
            }).start();
        }
        setFrame({ host, box, index });
        opened.current = true;
        shown = true;
      }
      // Only the active spotlight needs to follow asynchronous layout changes.
      next(430);
    }
    next(20);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    step,
    index,
    width,
    height,
    top,
    bottom,
    reduceMotion,
    close,
    fade,
    steps,
  ]);
  if (!step) return null;
  const active = frame?.index === index ? frame : null;
  return (
    <View
      ref={hostRef}
      collapsable={false}
      style={[StyleSheet.absoluteFill, { zIndex: 1000 }]}
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityViewIsModal
    >
      {active &&
        (() => {
          const { x, y, w, h } = active.box,
            { w: W, h: H } = active.host;
          const r = Math.min(18, h / 2, w / 2);
          const below = H - y - h - bottom >= y - top;
          const cardWidth = Math.min(350, W - 28);
          const left = Math.min(
            W - cardWidth - 14,
            Math.max(14, x + w / 2 - cardWidth / 2),
          );
          const point = Math.min(
            cardWidth - 28,
            Math.max(28, x + w / 2 - left),
          );
          const last = index === steps.length - 1;
          const hole = `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} -${r} ${r}h-${w - 2 * r}q-${r} 0 -${r} -${r}v-${h - 2 * r}q0 -${r} ${r} -${r}Z`;
          return (
            <>
              <View
                style={StyleSheet.absoluteFill}
                onStartShouldSetResponder={() => true}
              >
                <Svg width={W} height={H} accessible={false}>
                  <Path
                    d={`M0 0H${W}V${H}H0Z ` + hole}
                    fillRule="evenodd"
                    fill="#050607"
                    fillOpacity={0.7}
                  />
                  <Ring
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={r}
                    ry={r}
                    fill="none"
                    stroke="white"
                    strokeWidth={1.5}
                  />
                </Svg>
              </View>
              <Animated.View
                style={{
                  position: 'absolute',
                  left,
                  width: cardWidth,
                  maxHeight: (below ? H - y - h - bottom : y - top) - 24,
                  ...(below ? { top: y + h + 14 } : { bottom: H - y + 14 }),
                  opacity: fade,
                  borderRadius: 23,
                  backgroundColor: c.paper,
                  transform: [
                    {
                      translateY: fade.interpolate({
                        inputRange: [0, 1],
                        outputRange: [below ? 4 : -4],
                      }),
                    },
                  ],
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    backgroundColor: c.paper,
                    width: 16,
                    height: 16,
                    left: point - 8,
                    ...(below ? { top: -7 } : { bottom: -7 }),
                    transform: [{ rotate: '45deg' }],
                  }}
                />
                <ScrollView key={index} contentContainerStyle={{ padding: 19 }}>
                  <View style={styles.row}>
                    <Text
                      style={{
                        color: c.muted,
                        fontFamily: fonts.semibold,
                        fontSize: 13,
                      }}
                    >
                      {index + 1} of {steps.length}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={close}
                      hitSlop={10}
                    >
                      <Text
                        style={{ color: c.muted, fontFamily: fonts.semibold }}
                      >
                        Skip tour
                      </Text>
                    </Pressable>
                  </View>
                  <Text
                    accessibilityRole="header"
                    accessibilityLiveRegion="polite"
                    style={{
                      fontFamily: fonts.bold,
                      fontSize: 21,
                      color: c.ink,
                      marginTop: 12,
                      letterSpacing: -0.6,
                    }}
                  >
                    {step.title}
                  </Text>
                  <Text
                    style={{
                      fontSize: 15,
                      lineHeight: 22,
                      fontFamily: fonts.medium,
                      color: c.muted,
                      marginTop: 6,
                      marginBottom: 15,
                    }}
                  >
                    {step.text}
                  </Text>
                  <View style={styles.row}>
                    {index > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={12}
                        onPress={() => {
                          direction.current = -1;
                          setFrame(null);
                          setIndex(index - 1);
                        }}
                      >
                        <Text
                          style={{ fontFamily: fonts.semibold, color: c.ink }}
                        >
                          Back
                        </Text>
                      </Pressable>
                    ) : (
                      <View />
                    )}
                    <Pressable
                      accessibilityRole="button"
                      style={{
                        backgroundColor: c.ink,
                        paddingHorizontal: 24,
                        paddingVertical: 13,
                        borderRadius: 24,
                      }}
                      onPress={() => {
                        if (last) return close();
                        direction.current = 1;
                        setFrame(null);
                        setIndex(index + 1);
                      }}
                    >
                      <Text
                        style={{
                          color: c.paper,
                          fontSize: 15,
                          fontFamily: fonts.bold,
                        }}
                      >
                        {last ? 'Done' : 'Next'}
                      </Text>
                    </Pressable>
                  </View>
                </ScrollView>
              </Animated.View>
            </>
          );
        })()}
    </View>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
