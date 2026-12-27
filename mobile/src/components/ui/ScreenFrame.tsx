import { useGuideTarget, GuideButton } from '../tour/GuideTargets';
import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import { useTourStore } from '../../stores/tourStore';
import {
  takeArrival,
  setNextNavIntent,
  useMotionNavStore,
} from '../../motion/navigationIntent';
import { remainingLaunchTrack } from '../../motion/coldLaunch';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import {
  EASE_CSS,
  EASE_JS,
  RiseView,
  sampleOffsets,
  ScreenFocusEpochContext,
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
  const isFocused = useSafeIsFocused();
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
        <Text accessibilityRole="header" numberOfLines={2} style={[styles.topTitle, { color: colors.ink }]}>
          {title}
        </Text>
      </RiseView>
      <View style={styles.rightSlot}><GuideButton />{right}</View>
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
        <Text accessibilityRole="header" style={[styles.pageTitle, { color: colors.ink, fontSize: isCompactWidth ? 27 : 31 }]}>
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.pageDesc, { color: colors.muted }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'flex-start', marginTop: 2, flexDirection:'row' }}>
        <GuideButton />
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
  const isFocused = useSafeIsFocused();
  const unreadAlerts = useUiStore((s) => s.unreadAlerts);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);
  const tourActive = useTourStore((s) => s.active);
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
    if (!isFocused || reduceMotion || tourActive || useTourStore.getState().active) {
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
      const track = remainingLaunchTrack(V11_DURATIONS.bootAvatarDelay, V11_DURATIONS.bootAvatar);
      if (useMotionNavStore.getState().bootComplete || !track.duration) {
        avatarMode.value = 0;
        avatarProg.value = 1;
        return;
      }
      avatarMode.value = 2;
      avatarProg.value = 0;
      avatarProg.value = withDelay(
        track.delay,
        withTiming(1, { duration: track.duration, easing: EASE_JS })
      );
    } else {
      avatarMode.value = 0;
      avatarProg.value = 1;
    }
  }, [isFocused, intent, intentNonce, reduceMotion, tourActive, avatarMode, avatarProg]);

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
        <Text accessibilityRole="header" numberOfLines={2} style={[styles.dashSchool, { color: colors.ink }]}>
          {schoolName}
        </Text>
        <Text numberOfLines={1} style={[styles.dashSub, { color: colors.muted }]}>
          {subtitle}
        </Text>
      </View>
      <GuideButton />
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
  const isFocused = useSafeIsFocused();
  const navigation = NavigationContext ? useContext(NavigationContext) : undefined;
  const inDock = hasBottomNav || navigation?.getState().type === 'tab';
  const pathname = usePathname();
  // usePathname() is global, even on hidden tabs. Different instances of
  // /paper (and different roles' /home routes) must not share scroll state.
  const routeKey = useContext(NavigationRouteContext)?.key ?? pathname;
  const tourActive = useTourStore((s) => s.active);

  const internalScrollRef = useRef<ScrollView>(null);
  const activeScrollRef = scrollRef ?? internalScrollRef;

  const saveScrollOffset = useMotionNavStore((s) => s.saveScrollOffset);
  const getScrollOffset = useMotionNavStore((s) => s.getScrollOffset);
  useEffect(() => () => useMotionNavStore.getState().forgetScrollOffset(routeKey), [routeKey]);

  const [focusEpoch, setFocusEpoch] = useState(0);
  const wasFocusedRef = useRef(isFocused);
  const hasBlurredOnceRef = useRef(false);

  // Detect stack pops from Android hardware Back / swipe-back gestures via React Navigation beforeRemove
  useEffect(() => {
    if (!navigation) return;
    const unsub = navigation.addListener('beforeRemove', (e: any) => {
      if (useTourStore.getState().active) return;
      const actionType = e?.data?.action?.type;
      if (actionType === 'GO_BACK' || actionType === 'POP' || actionType === 'POP_TO_TOP') {
        const nav = useMotionNavStore.getState();
        if (nav.intent !== 'back' || nav.intentNonce === nav.consumedNonce) {
          setNextNavIntent('back');
        }
      }
    });
    return unsub;
  }, [navigation]);

  // Track focus -> blur -> focus transitions for stack returns ONLY.
  // Never increment focusEpoch on bottom-nav tab switches so cards never blink, reset to opacity 0, or re-stagger.
  useEffect(() => {
    const prev = wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (prev && !isFocused) {
      hasBlurredOnceRef.current = true;
    } else if (!prev && isFocused && !inDock && !useTourStore.getState().active) {
      setFocusEpoch((ep) => ep + 1);
    }
  }, [isFocused, inDock]);

  const isQa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  const entryStart = useSharedValue({ x: 0, y: 0, opacity: 1 });
  const progress = useSharedValue(1);
  const screenX = useSharedValue(0);
  const screenY = useSharedValue(0);
  const screenOp = useSharedValue(1);

  const lastEntry = useRef<{ tabNonce: number } | null>(null);

  // Only an arriving screen can consume the intent. Neither a pathname
  // change on the departing screen nor a focus-epoch update can replay it.
  useLayoutEffect(() => {
    const settle = () => {
      progress.value = 1;
      screenX.value = 0;
      screenY.value = 0;
      screenOp.value = 1;
    };
    if (!isFocused) {
      lastEntry.current = null;
      settle();
      return;
    }
    const entered = lastEntry.current;
    const localSwitch = entered !== null && entered.tabNonce !== tabEntryNonce && tabEntryNonce > 0;
    lastEntry.current = { tabNonce: tabEntryNonce };
    const arrival = !entered ? takeArrival(hasBlurredOnceRef.current, hasBottomNav) : null;
    // Position is state, not an animation. It must survive Reduce Motion.
    if (arrival?.intent === 'back' && scroll) {
      const y = getScrollOffset(routeKey);
      if (y > 0) activeScrollRef.current?.scrollTo({ y, animated: false });
    }
    if (reduceMotion || isQa || transitionKind === 'none' || tourActive || useTourStore.getState().active) {
      settle();
      return;
    }
    if (!arrival && !localSwitch) return;
    settle();
    if (transitionKind === 'copilot-library' || transitionKind === 'copilot-toolbox') {
      const axis = transitionKind === 'copilot-library' ? screenX : screenY;
      axis.value = transitionKind === 'copilot-library' ? -Math.round(width * 0.7) : 100;
      screenOp.value = 0.3;
      axis.value = withTiming(0, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      screenOp.value = withTiming(1, { duration: V11_DURATIONS.copilotMenu, easing: EASE_JS });
      return;
    }

    // The tab navigator blends retained scenes, including their headers.
    // Don't erase the incoming body and animate it again on focus. Local
    // People/Classes filters are not route switches and retain their entry.
    if (inDock && arrival?.intent === 'tab') return;
    const intent = localSwitch ? 'tab' : arrival?.intent;
    if (!intent || intent === 'still' || (transitionKind === 'gate' && intent === 'boot')) return;

    // A single UI-thread clock keeps the body and its opacity in lockstep;
    // the header and bottom dock never inherit the page displacement.
    const bootHome = transitionKind === 'home' && intent === 'boot';
    const track = bootHome ? remainingLaunchTrack(V11_DURATIONS.bootBodyDelay, V11_DURATIONS.bootBody) : null;
    if (track && (useMotionNavStore.getState().bootComplete || !track.duration)) return;
    entryStart.value = bootHome
      ? { x: 0, y: 42, opacity: 0 }
      : intent === 'tab'
      ? { x: 0, y: 12, opacity: 0.12 }
      : { x: intent === 'back' ? -32 : 32, y: 0, opacity: 0.12 };
    progress.value = 0;
    const animation = withTiming(1, {
      duration: track?.duration ?? V11_DURATIONS.page,
      easing: EASE_JS,
    });
    progress.value = track?.delay ? withDelay(track.delay, animation) : animation;
  }, [
    isFocused, routeKey, tabEntryNonce, transitionKind, hasBottomNav, inDock,
    reduceMotion, tourActive, isQa, width, scroll, getScrollOffset, activeScrollRef,
    entryStart, progress, screenX, screenY, screenOp,
  ]);

  const bodyAnimStyle = useAnimatedStyle(() => {
    const remaining = 1 - progress.value;
    const { x, y, opacity } = entryStart.value;
    return {
      opacity: 1 - (1 - opacity) * remaining,
      transform: [{ translateX: x * remaining }, { translateY: y * remaining }],
    };
  });

  const screenAnimStyle = useAnimatedStyle(() => ({
    opacity: screenOp.value,
    transform: [{ translateX: screenX.value }, { translateY: screenY.value }],
  }));

  // Never show Android's native SwipeRefreshLayout white circle during automatic background fetches
  // or screen/tab entries; only show when the user explicitly pulls down to refresh.
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handlePullRefresh = useCallback(() => {
    if (!onRefresh || pullRefreshing) return;
    setPullRefreshing(true);
    const started = Date.now();
    const safety = setTimeout(() => {
      if (mountedRef.current) setPullRefreshing(false);
    }, 3200);
    Promise.resolve(onRefresh())
      .catch(() => {})
      .finally(() => {
        const elapsed = Date.now() - started;
        const remain = Math.max(0, 260 - elapsed);
        setTimeout(() => {
          clearTimeout(safety);
          if (mountedRef.current) setPullRefreshing(false);
        }, remain);
      });
  }, [onRefresh, pullRefreshing]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      saveScrollOffset(routeKey, y);
    },
    [routeKey, saveScrollOffset]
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
              refreshing={pullRefreshing}
              onRefresh={handlePullRefresh}
              tintColor={colors.ink}
              colors={[colors.ink]}
              progressBackgroundColor={colors.paper}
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

  const headTarget = useGuideTarget('head');
  const footTarget = useGuideTarget('foot');
  const inner = (
    <ScreenFocusEpochContext.Provider value={focusEpoch}>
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
        {header && <View ref={headTarget} collapsable={false}>{header}</View>}
        {body}
        {footer ? (
          <View ref={footTarget} collapsable={false}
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
    </ScreenFocusEpochContext.Provider>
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
    minWidth: 42, flexDirection:'row', alignItems:'center',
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
