import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { Icon } from './Icon';

const WAVE_HEIGHTS = [8, 16, 22, 17, 10] as const;

const WaveBar: React.FC<{ height: number; color: string; index: number; active: boolean }> = ({
  height,
  color,
  index,
  active,
}) => {
  const scaleY = useSharedValue(1);

  useEffect(() => {
    if (!active) {
      scaleY.value = 1;
      return;
    }
    scaleY.value = withDelay(
      index * 160,
      withRepeat(
        withSequence(
          withTiming(0.52, { duration: 700, easing: Easing.inOut(Easing.sin) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      )
    );
  }, [active, index, scaleY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scaleY.value }],
  }));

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

  return (
    <View style={styles.waveRow} accessible={false}>
      {WAVE_HEIGHTS.map((h, idx) => (
        <WaveBar key={idx} height={h} color={color} index={idx} active={shouldAnimate} />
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

export const CustomBottomNav: React.FC<BottomTabBarProps & { items: NavTabItem[] }> = ({
  state,
  navigation,
  items,
}) => {
  const { colors, width, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const activeRouteName = state.routes[state.index]?.name;
  const activePos = Math.max(
    0,
    items.findIndex((item) => item.name === activeRouteName)
  );
  const isCopilotActive = items[activePos]?.isCopilot === true;

  const innerWidth = Math.max(240, width - 20);
  const slotWidth = innerWidth / Math.max(items.length, 1);
  const targetLeft =
    10 + (activePos + 0.5) * slotWidth - components.bottomNav.indicatorWidth / 2;

  const indicatorX = useSharedValue(targetLeft);
  const indicatorOpacity = useSharedValue(isCopilotActive ? 0 : 1);

  useEffect(() => {
    if (reduceMotion) {
      indicatorX.value = targetLeft;
      indicatorOpacity.value = isCopilotActive ? 0 : 1;
      return;
    }
    indicatorX.value = withTiming(targetLeft, {
      duration: 420,
      easing: Easing.bezier(0.2, 0.85, 0.23, 1),
    });
    indicatorOpacity.value = withTiming(isCopilotActive ? 0 : 1, { duration: 180 });
  }, [targetLeft, isCopilotActive, reduceMotion, indicatorX, indicatorOpacity]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    transform: [{ translateX: indicatorX.value }],
  }));

  return (
    <View
      style={[
        styles.navBar,
        {
          backgroundColor: colors.paper,
          borderTopColor: colors.rule,
          paddingBottom: Math.max(16, insets.bottom + 10),
        },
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

      {items.map((item) => {
        const route = state.routes.find((r) => r.name === item.name);
        if (!route) return null;
        const focused = route.name === activeRouteName;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <Pressable
            key={item.name}
            onPress={onPress}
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
              <Icon
                name={item.icon}
                size={22}
                color={focused ? colors.ink : colors.muted}
                strokeWidth={focused ? 2.25 : 1.75}
              />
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
  tabItem: {
    flex: 1,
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
