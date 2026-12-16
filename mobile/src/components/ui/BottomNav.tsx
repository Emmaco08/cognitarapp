import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { setNextNavIntent } from '../../motion/navigationIntent';
import { EASE_CSS, useV11PressScale, V11_DURATIONS } from '../../motion/v11Motion';
import { Icon } from './Icon';

const WAVE_HEIGHTS = [8, 16, 22, 17, 10] as const;

/**
 * Exact V11 `.waveIcon i` (`listen 1.4s ease-in-out calc(var(--j)*-.27s) infinite alternate`,
 * `100% { transform: scaleY(0.52) }`):
 * Uses one shared monotonic clock so every bar begins already at its exact negative phase offset `-270i ms`.
 */
const WaveBar: React.FC<{
  height: number;
  color: string;
  index: number;
  clockSec: SharedValue<number>;
  active: boolean;
}> = ({ height, color, index, clockSec, active }) => {
  const animStyle = useAnimatedStyle(() => {
    if (!active) {
      return { transform: [{ scaleY: 1 }] };
    }
    // CSS alternate 1.4s half-period (2.8s full cycle) with -0.27s * index negative delay
    const phaseTime = clockSec.value + index * 0.27;
    const cyclePos = (phaseTime % 2.8) / 1.4; // [0, 2)
    const u = cyclePos <= 1 ? cyclePos : 2 - cyclePos; // triangle 0 -> 1 -> 0
    // Smooth ease-in-out cosine approximation matching CSS ease-in-out
    const eased = 0.5 - 0.5 * Math.cos(u * Math.PI);
    const sy = 1 - 0.48 * eased; // 1 -> 0.52
    return {
      transform: [{ scaleY: sy }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.waveBar,
        {
          height,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
};

export const WaveIcon: React.FC<{ color: string; animate?: boolean }> = ({
  color,
  animate = true,
}) => {
  const { reduceMotion, isAppActive } = useTheme();
  const shouldAnimate = animate && !reduceMotion && isAppActive;
  const clockSec = useSharedValue(0);

  useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    clockSec.value += (dt > 64 ? 16.67 : dt) * 0.001;
  }, shouldAnimate);

  return (
    <View style={styles.waveRow} accessible={false}>
      {WAVE_HEIGHTS.map((h, idx) => (
        <WaveBar
          key={idx}
          height={h}
          color={color}
          index={idx}
          clockSec={clockSec}
          active={shouldAnimate}
        />
      ))}
    </View>
  );
};

export interface NavTabItem {
  name: string;
  label: string;
  icon: string;
  isCopilot?: boolean;
}

const NavTabButton: React.FC<{
  item: NavTabItem;
  focused: boolean;
  onPress: () => void;
}> = ({ item, focused, onPress }) => {
  const { colors, reduceMotion } = useTheme();
  const { animStyle: pressStyle, onPressIn, onPressOut } = useV11PressScale(false);

  // Crisp, non-blinking active icon lift
  const popProgress = useSharedValue(1);

  useEffect(() => {
    if (!focused || reduceMotion) {
      popProgress.value = 1;
      return;
    }
    popProgress.value = 0;
    popProgress.value = withTiming(1, {
      duration: 190,
      easing: EASE_CSS,
    });
  }, [focused, reduceMotion, popProgress]);

  const iconPopStyle = useAnimatedStyle(() => ({
    opacity: 0.76 + 0.24 * popProgress.value,
    transform: [{ scale: 0.92 + 0.08 * popProgress.value }],
  }));

  return (
    <Animated.View style={[styles.tabWrap, pressStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={item.label}
        style={styles.tabItem}
      >
        {item.isCopilot ? (
          <View
            style={[
              styles.copRing,
              {
                backgroundColor: colors.paper,
                borderRadius: focused ? 28 : 21,
                transform: [{ translateY: focused ? -2 : 0 }],
              },
            ]}
          >
            <View
              style={[
                styles.copMedallion,
                {
                  backgroundColor: colors.ink,
                  borderRadius: focused
                    ? components.bottomNav.copilotMedallionActiveRadius
                    : components.bottomNav.copilotMedallionRadius,
                },
              ]}
            >
              <WaveIcon color={colors.paper} />
            </View>
          </View>
        ) : (
          <Animated.View style={iconPopStyle}>
            <Icon
              name={item.icon}
              size={22}
              color={focused ? colors.ink : colors.muted}
              strokeWidth={focused ? 2.25 : 1.75}
            />
          </Animated.View>
        )}
        <Text
          numberOfLines={1}
          style={[
            styles.tabLabel,
            {
              color: focused ? colors.ink : colors.muted,
              fontFamily: focused ? fonts.extrabold : fonts.medium,
            },
          ]}
        >
          {item.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

export const CustomBottomNav: React.FC<BottomTabBarProps & { items: NavTabItem[] }> = ({
  state,
  navigation,
  items,
}) => {
  const { colors, width, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const activeRouteName = state.routes[state.index]?.name;
  const [pendingRouteName, setPendingRouteName] = useState<string | null>(null);

  useEffect(() => {
    setPendingRouteName(null);
  }, [activeRouteName]);

  const visualRouteName = pendingRouteName ?? activeRouteName;
  const activePos = Math.max(
    0,
    items.findIndex((item) => item.name === visualRouteName)
  );
  const isCopilotActive = items[activePos]?.isCopilot === true;

  // Exact V11 formula (appmotion.md line 61): left = 10 + (barWidth - 20) * place - 13.5
  const barWidth = Math.max(260, width);
  const place = (activePos + 0.5) / Math.max(items.length, 1);
  const targetLeft =
    10 + (barWidth - 20) * place - components.bottomNav.indicatorWidth / 2;

  const indicatorX = useSharedValue(targetLeft);
  const indicatorOpacity = useSharedValue(isCopilotActive ? 0 : 1);

  useEffect(() => {
    if (reduceMotion) {
      indicatorX.value = targetLeft;
      indicatorOpacity.value = isCopilotActive ? 0 : 1;
      return;
    }
    indicatorX.value = withTiming(targetLeft, {
      duration: 235,
      easing: EASE_CSS,
    });
    indicatorOpacity.value = withTiming(isCopilotActive ? 0 : 1, {
      duration: 165,
      easing: EASE_CSS,
    });
  }, [targetLeft, isCopilotActive, reduceMotion, indicatorX, indicatorOpacity]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    transform: [{ translateX: indicatorX.value }],
  }));

  return (
    <View
      pointerEvents={keyboardOpen ? 'none' : 'auto'}
      style={[
        styles.navBar,
        {
          backgroundColor: colors.paper,
          borderTopColor: colors.rule,
          paddingBottom: Math.max(16, insets.bottom + 10),
        },
        keyboardOpen
          ? {
              height: 0,
              overflow: 'hidden',
              paddingTop: 0,
              paddingBottom: 0,
              borderTopWidth: 0,
              opacity: 0,
            }
          : null,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.indicator,
          {
            backgroundColor: colors.ink,
          },
          indicatorStyle,
        ]}
      />

      {items.map((item, itemIndex) => {
        const route = state.routes.find((r) => r.name === item.name);
        if (!route) return null;
        const focused = route.name === visualRouteName;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (route.name !== activeRouteName && !event.defaultPrevented) {
            const dir: -1 | 0 | 1 =
              itemIndex > activePos ? 1 : itemIndex < activePos ? -1 : 0;
            setPendingRouteName(route.name);
            setNextNavIntent('tab', dir);
            navigation.navigate(route.name);
          }
        };

        return (
          <NavTabButton
            key={item.name}
            item={item}
            focused={focused}
            onPress={onPress}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  navBar: {
    flexDirection: 'row',
    paddingTop: 9,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    position: 'relative',
    overflow: 'visible',
    zIndex: 20,
  },
  indicator: {
    position: 'absolute',
    top: -1,
    left: 0,
    width: components.bottomNav.indicatorWidth,
    height: components.bottomNav.indicatorHeight,
    borderRadius: 14,
  },
  tabWrap: {
    flex: 1,
    overflow: 'visible',
  },
  tabItem: {
    width: '100%',
    minHeight: components.bottomNav.itemMinHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    overflow: 'visible',
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: -0.1,
  },
  // Exact 5px outer paper ring matching v5.css `.nav .copNav { width:45px;height:38px;margin-top:-15px;box-shadow:0 0 0 5px var(--paper) }`
  copRing: {
    padding: 5,
    marginTop: -21,
    marginBottom: -3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copMedallion: {
    width: components.bottomNav.copilotMedallionWidth,
    height: components.bottomNav.copilotMedallionHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    height: 24,
    width: 24,
  },
  waveBar: {
    width: 2.4,
    borderRadius: 4,
  },
});
