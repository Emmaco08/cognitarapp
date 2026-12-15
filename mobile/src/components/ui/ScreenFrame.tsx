import React, { useCallback, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import {
  setNextNavIntent,
  useMotionNavStore,
} from '../../motion/navigationIntent';
import {
  EASE_CSS,
  EASE_JS,
  RiseView,
  sampleOffsets,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { Avatar, CircleButton } from './Button';

export const TopBar: React.FC<{
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
  bordered?: boolean;
}> = ({ title, onBack, right, bordered = false }) => {
  const { colors, edge } = useTheme();
  const router = useRouter();
  const isFocused = useIsFocused();
  const handleBack = () => {
    setNextNavIntent('back');
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
  };

  return (
    <View
      style={[
        styles.topBar,
        {
          paddingHorizontal: edge,
          backgroundColor: colors.paper,
          borderBottomWidth: bordered ? 1 : 0,
          borderBottomColor: colors.rule,
        },
      ]}
    >
      <CircleButton icon="chevron-left" onPress={handleBack} accessibilityLabel="Back" />
      <RiseView
        y={15}
        duration={V11_DURATIONS.topTitle}
        curve="css"
        triggerKey={isFocused ? title : 'blur'}
        style={styles.topTitleWrap}
      >
        <Text numberOfLines={1} style={[styles.topTitle, { color: colors.ink }]}>
          {title}
        </Text>
      </RiseView>
      <View style={styles.rightSlot}>{right ?? <View style={{ width: 42 }} />}</View>
    </View>
  );
};

export const PageHead: React.FC<{
  title: string;
  description?: string;
  right?: React.ReactNode;
}> = ({ title, description, right }) => {
  const { colors, edge, isCompactWidth } = useTheme();
  const unreadAlerts = useUiStore((s) => s.unreadAlerts);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);

  return (
    <View
      style={[
        styles.pageHead,
        {
          paddingHorizontal: edge,
          minHeight: isCompactWidth ? 88 : components.topBar.pageHeadMinHeight,
          backgroundColor: colors.paper,
        },
      ]}
    >
      <View style={styles.grow}>
        <Text style={[styles.pageTitle, { color: colors.ink, fontSize: isCompactWidth ? 27 : 31 }]}>
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.pageDesc, { color: colors.muted }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'flex-start', marginTop: 2 }}>
        {right ?? (
          <CircleButton
            icon="bell"
            accessibilityLabel="Notifications"
            showDot={unreadAlerts}
            onPress={() => setNotificationsOpen(true)}
          />
        )}
      </View>
    </View>
  );
};

export const DashHead: React.FC<{
  userName: string;
  photoUrl?: string | null;
  schoolName: string;
  subtitle: string;
  onProfilePress: () => void;
}> = ({ userName, photoUrl, schoolName, subtitle, onProfilePress }) => {
  const { colors, edge, reduceMotion } = useTheme();
  const isFocused = useIsFocused();
  const unreadAlerts = useUiStore((s) => s.unreadAlerts);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);
  const registerAnchor = useMotionNavStore((s) => s.registerAnchor);
  const intent = useMotionNavStore((s) => s.intent);
  const intentNonce = useMotionNavStore((s) => s.intentNonce);

  const avatarWrapRef = useRef<View>(null);
  const avatarProg = useSharedValue(1);
  // 0 = idle, 1 = login arrival (.25 -> 1.13 @ .70 -> 1), 2 = boot replay (.2 -> 1.12 @ .75 -> 1)
  const avatarMode = useSharedValue(0);
  const lastAvatarNonceRef = useRef<number>(-1);

  const measureAvatar = useCallback(() => {
    avatarWrapRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        registerAnchor('dashAvatar', { x, y, width: w, height: h });
      }
    });
  }, [registerAnchor]);

  useEffect(() => {
    if (!isFocused) return;
    const t = setTimeout(measureAvatar, 32);
    return () => clearTimeout(t);
  }, [isFocused, measureAvatar]);

  useEffect(() => {
    if (!isFocused || reduceMotion) {
      avatarMode.value = 0;
      avatarProg.value = 1;
      return;
    }
    if (lastAvatarNonceRef.current === intentNonce) return;
    if (intent === 'login') {
      lastAvatarNonceRef.current = intentNonce;
      avatarMode.value = 1;
      avatarProg.value = 0;
      avatarProg.value = withDelay(
        V11_DURATIONS.loginAvatarDelay,
        withTiming(1, { duration: V11_DURATIONS.loginAvatar, easing: EASE_JS })
      );
    } else if (intent === 'boot') {
      lastAvatarNonceRef.current = intentNonce;
      avatarMode.value = 2;
      avatarProg.value = 0;
      avatarProg.value = withDelay(
        V11_DURATIONS.bootAvatarDelay,
        withTiming(1, { duration: V11_DURATIONS.bootAvatar, easing: EASE_JS })
      );
    } else {
      avatarMode.value = 0;
      avatarProg.value = 1;
    }
  }, [isFocused, intent, intentNonce, reduceMotion, avatarMode, avatarProg]);

  const avatarAnimStyle = useAnimatedStyle(() => {
    const mode = avatarMode.value;
    const p = avatarProg.value;
    if (mode === 1) {
      // Login arrival: scale .25 -> 1.13 @ .70 -> 1, opacity 0 -> 1 @ .70 -> 1
      const sc = sampleOffsets(p, [0, 0.7, 1], [0.25, 1.13, 1]);
      const op = sampleOffsets(p, [0, 0.7, 1], [0, 1, 1]);
      return { opacity: op, transform: [{ scale: sc }] };
    }
    if (mode === 2) {
      // Returning launch: scale .2 -> 1.12 @ .75 -> 1
      const sc = sampleOffsets(p, [0, 0.75, 1], [0.2, 1.12, 1]);
      return { opacity: 1, transform: [{ scale: sc }] };
    }
    return { opacity: 1, transform: [{ scale: 1 }] };
  });

  return (
    <View style={[styles.dashTop, { paddingHorizontal: edge, backgroundColor: colors.paper }]}>
      <View ref={avatarWrapRef} collapsable={false} onLayout={measureAvatar}>
        <Animated.View style={avatarAnimStyle}>
          <Pressable
            onPress={() => {
              setNextNavIntent('tab');
              onProfilePress();
            }}
            accessibilityRole="button"
            accessibilityLabel="Profile"
          >
            <Avatar name={userName} photoUrl={photoUrl} size={42} />
          </Pressable>
        </Animated.View>
      </View>
      <View style={styles.grow}>
        <Text numberOfLines={1} style={[styles.dashSchool, { color: colors.ink }]}>
          {schoolName}
        </Text>
        <Text numberOfLines={1} style={[styles.dashSub, { color: colors.muted }]}>
          {subtitle}
        </Text>
      </View>
      <CircleButton
        icon="bell"
        accessibilityLabel="Notifications"
        showDot={unreadAlerts}
        onPress={() => setNotificationsOpen(true)}
      />
    </View>
  );
};

export interface ScreenFrameProps {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  hasBottomNav?: boolean;
  noPadding?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAware?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  scrollRef?: React.RefObject<ScrollView>;
  /** Controls special V11 entrance overrides ('home' supports boot/login, copilot menus slide full screen) */
  transitionKind?: 'default' | 'home' | 'gate' | 'copilot-library' | 'copilot-toolbox' | 'none';
  /** Increment to trigger an in-place vertical tab entrance (Teacher Classes / Admin People switches) */
  tabEntryNonce?: number;
}

export const ScreenFrame: React.FC<ScreenFrameProps> = ({
  header,
  footer,
  children,
  scroll = true,
  hasBottomNav = false,
  noPadding = false,
  refreshing = false,
  onRefresh,
  keyboardAware = false,
  contentStyle,
  scrollRef,
  transitionKind = 'default',
  tabEntryNonce = 0,
}) => {
  const { colors, edge, width, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const pathname = usePathname();

  const internalScrollRef = useRef<ScrollView>(null);
  const activeScrollRef = scrollRef ?? internalScrollRef;

  const intent = useMotionNavStore((s) => s.intent);
  const intentNonce = useMotionNavStore((s) => s.intentNonce);
  const saveScrollOffset = useMotionNavStore((s) => s.saveScrollOffset);
  const getScrollOffset = useMotionNavStore((s) => s.getScrollOffset);

  const isQa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  const bodyX = useSharedValue(0);
  const bodyY = useSharedValue(0);
  const bodyOp = useSharedValue(1);
  const screenX = useSharedValue(0);
  const screenY = useSharedValue(0);
  const screenOp = useSharedValue(1);

  const lastPlayedRef = useRef<string>('');

  // Run exact V11 body-only (or Copilot full-screen menu) entrance on focus
  useEffect(() => {
    if (!isFocused) return;
    if (reduceMotion || isQa || transitionKind === 'none') {
      bodyX.value = 0;
      bodyY.value = 0;
      bodyOp.value = 1;
      screenX.value = 0;
      screenY.value = 0;
      screenOp.value = 1;
      return;
    }

    const playKey = `${pathname}:${intentNonce}:${tabEntryNonce}`;
    if (lastPlayedRef.current === playKey) return;
    lastPlayedRef.current = playKey;

    const currentIntent = useMotionNavStore.getState().intent;

    // Restore caller's previous scroll offset before paint on Back
    if (currentIntent === 'back' && scroll) {
      const savedY = getScrollOffset(pathname);
      if (savedY > 0) {
        requestAnimationFrame(() => {
          activeScrollRef.current?.scrollTo({ y: savedY, animated: false });
        });
      }
    }

    // Special full-screen Copilot menus (appmotion.md line 152)
    if (transitionKind === 'copilot-library') {
      screenX.value = -Math.round(width * 0.7);
      screenY.value = 0;
      screenOp.value = 0.3;
      screenX.value = withTiming(0, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      screenOp.value = withTiming(1, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      bodyX.value = 0;
      bodyY.value = 0;
      bodyOp.value = 1;
      return;
    }
    if (transitionKind === 'copilot-toolbox') {
      screenX.value = 0;
      screenY.value = 100;
      screenOp.value = 0.3;
      screenY.value = withTiming(0, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      screenOp.value = withTiming(1, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      bodyX.value = 0;
      bodyY.value = 0;
      bodyOp.value = 1;
      return;
    }

    screenX.value = 0;
    screenY.value = 0;
    screenOp.value = 1;

    // Returning Home cold boot (appmotion.md line 105): y +42, opacity 0 @ 1460ms over 710ms JS
    if (transitionKind === 'home' && currentIntent === 'boot') {
      bodyX.value = 0;
      bodyY.value = 42;
      bodyOp.value = 0;
      bodyY.value = withDelay(
        V11_DURATIONS.bootBodyDelay,
        withTiming(0, { duration: V11_DURATIONS.bootBody, easing: EASE_JS })
      );
      bodyOp.value = withDelay(
        V11_DURATIONS.bootBodyDelay,
        withTiming(1, { duration: V11_DURATIONS.bootBody, easing: EASE_JS })
      );
      return;
    }

    // Explicit local tab entry (e.g. Teacher Classes / Admin People)
    if (tabEntryNonce > 0) {
      bodyX.value = 0;
      bodyY.value = 12;
      bodyOp.value = 0.12;
      bodyY.value = withTiming(0, { duration: V11_DURATIONS.page, easing: EASE_JS });
      bodyOp.value = withTiming(1, { duration: V11_DURATIONS.page, easing: EASE_JS });
      return;
    }

    if (currentIntent === 'still' || (transitionKind === 'gate' && currentIntent === 'boot')) {
      bodyX.value = 0;
      bodyY.value = 0;
      bodyOp.value = 1;
      return;
    }

    // Determine exact body displacement from V11 navigation table (appmotion.md lines 49-53)
    let startX = 0;
    let startY = 0;
    if (currentIntent === 'back') {
      startX = -32;
    } else if (currentIntent === 'tab' || (hasBottomNav && currentIntent !== 'login')) {
      startY = 12;
    } else {
      // 'push' or 'login' (login arrival uses forward +32x per appmotion.md line 113)
      startX = 32;
    }

    bodyX.value = startX;
    bodyY.value = startY;
    bodyOp.value = 0.12;
    bodyX.value = withTiming(0, { duration: V11_DURATIONS.page, easing: EASE_JS });
    bodyY.value = withTiming(0, { duration: V11_DURATIONS.page, easing: EASE_JS });
    bodyOp.value = withTiming(1, { duration: V11_DURATIONS.page, easing: EASE_JS });
  }, [
    isFocused,
    pathname,
    intent,
    intentNonce,
    tabEntryNonce,
    transitionKind,
    hasBottomNav,
    reduceMotion,
    isQa,
    width,
    scroll,
    getScrollOffset,
    activeScrollRef,
    bodyX,
    bodyY,
    bodyOp,
    screenX,
    screenY,
    screenOp,
  ]);

  const bodyAnimStyle = useAnimatedStyle(() => ({
    opacity: bodyOp.value,
    transform: [{ translateX: bodyX.value }, { translateY: bodyY.value }],
  }));

  const screenAnimStyle = useAnimatedStyle(() => ({
    opacity: screenOp.value,
    transform: [{ translateX: screenX.value }, { translateY: screenY.value }],
  }));

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      saveScrollOffset(pathname, e.nativeEvent.contentOffset.y);
    },
    [pathname, saveScrollOffset]
  );

  const body = scroll ? (
    <Animated.View style={[styles.bodyFlex, bodyAnimStyle]}>
      <ScrollView
        ref={activeScrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          {
            paddingHorizontal: noPadding ? 0 : edge,
            paddingBottom: footer || hasBottomNav ? 22 : Math.max(24, insets.bottom + 18),
          },
          contentStyle,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        scrollEventThrottle={64}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.ink}
              colors={[colors.ink]}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </Animated.View>
  ) : (
    <Animated.View
      style={[
        styles.nonScrollBody,
        {
          paddingHorizontal: noPadding ? 0 : edge,
          paddingBottom: footer || hasBottomNav ? 0 : insets.bottom,
        },
        contentStyle,
        bodyAnimStyle,
      ]}
    >
      {children}
    </Animated.View>
  );

  const inner = (
    <Animated.View
      style={[
        styles.root,
        {
          backgroundColor: colors.paper,
          paddingTop: insets.top,
        },
        screenAnimStyle,
      ]}
    >
      {header}
      {body}
      {footer ? (
        <View
          style={[
            styles.foot,
            {
              backgroundColor: colors.paper,
              borderTopColor: colors.rule,
              paddingHorizontal: edge,
              paddingBottom: hasBottomNav ? 12 : Math.max(20, insets.bottom + 12),
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </Animated.View>
  );

  if (keyboardAware) {
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {inner}
      </KeyboardAvoidingView>
    );
  }

  return inner;
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bodyFlex: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  nonScrollBody: {
    flex: 1,
  },
  topBar: {
    minHeight: components.topBar.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
  },
  topTitleWrap: {
    flex: 1,
  },
  topTitle: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.35,
  },
  rightSlot: {
    minWidth: 42,
    alignItems: 'flex-end',
  },
  pageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 18,
    paddingBottom: 16,
  },
  pageTitle: {
    fontFamily: fonts.bold,
    lineHeight: 37,
    letterSpacing: -1.45,
  },
  pageDesc: {
    fontFamily: fonts.medium,
    fontSize: 14,
    marginTop: 5,
    lineHeight: 20,
  },
  dashTop: {
    minHeight: components.topBar.dashMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    paddingBottom: 12,
  },
  dashSchool: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    letterSpacing: -0.25,
    lineHeight: 18,
  },
  dashSub: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    lineHeight: 16,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
});
