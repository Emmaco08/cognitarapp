import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { Icon } from './Icon';

export const WaveIcon: React.FC<{ color: string; animate?: boolean }> = ({ color, animate = true }) => {
  const { reduceMotion, isAppActive } = useTheme();
  const heights = [8, 15, 20, 13, 9];
  const anims = useRef(heights.map(() => new Animated.Value(1))).current;

  useEffect(() => {
    if (!animate || reduceMotion || !isAppActive) {
      anims.forEach((a) => a.setValue(1));
      return;
    }
    const loops = anims.map((anim, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 140),
          Animated.timing(anim, { toValue: 0.52, duration: 700, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [animate, reduceMotion, isAppActive, anims]);

  return (
    <View style={styles.waveRow} accessible={false}>
      {heights.map((h, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.waveBar,
            {
              height: h,
              backgroundColor: color,
              transform: [{ scaleY: anims[idx] }],
            },
          ]}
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
  const targetLeft = 10 + (activePos + 0.5) * slotWidth - components.bottomNav.indicatorWidth / 2;

  const indicatorX = useRef(new Animated.Value(targetLeft)).current;

  useEffect(() => {
    if (reduceMotion) {
      indicatorX.setValue(targetLeft);
      return;
    }
    Animated.timing(indicatorX, {
      toValue: targetLeft,
      duration: 340,
      useNativeDriver: true,
    }).start();
  }, [targetLeft, reduceMotion, indicatorX]);

  return (
    <View
      style={[
        styles.navBar,
        {
          backgroundColor: colors.paper,
          borderTopColor: colors.rule,
          paddingBottom: Math.max(14, insets.bottom + 8),
        },
      ]}
    >
      {!isCopilotActive ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              backgroundColor: colors.ink,
              transform: [{ translateX: indicatorX }],
            },
          ]}
        />
      ) : null}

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
                  styles.copMedallion,
                  {
                    backgroundColor: colors.ink,
                    borderColor: colors.paper,
                    borderRadius: focused
                      ? components.bottomNav.copilotMedallionActiveRadius
                      : components.bottomNav.copilotMedallionRadius,
                    transform: [{ translateY: focused ? -2 : 0 }],
                  },
                ]}
              >
                <WaveIcon color={colors.paper} />
              </View>
            ) : (
              <Icon
                name={item.icon}
                size={22}
                color={focused ? colors.ink : colors.muted}
                strokeWidth={focused ? 2.2 : 1.75}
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
    gap: 4,
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: -0.1,
  },
  copMedallion: {
    width: components.bottomNav.copilotMedallionWidth,
    height: components.bottomNav.copilotMedallionHeight,
    marginTop: -15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    height: 22,
    width: 24,
  },
  waveBar: {
    width: 2.4,
    borderRadius: 4,
  },
});
