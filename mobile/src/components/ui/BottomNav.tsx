import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { setNextNavIntent, useMotionNavStore } from '../../motion/navigationIntent';
import { DOCK_DURATION } from '../../motion/dockTransition';
import { EASE_CSS, useV11PressScale } from '../../motion/v11Motion';
import { useCopilotStore } from '../../stores/copilotStore';
import { CopilotNavEmblem } from './CopilotEmblem';
import { Icon } from './Icon';
import { adminTourAnchor, adminTourIndex, type AdminTourTab } from '../tour/adminTourGeometry';

export interface NavTabItem {
  name: string;
  label: string;
  icon: string;
  isCopilot?: boolean;
}

const NavTabButton: React.FC<{
  item: NavTabItem;
  focused: boolean;
  selected: boolean;
  onLongPress: () => void;
  copilotBusy?: boolean;
  compactEmblem?: boolean;
  adminTourDock?: boolean;
  viewportWidth: number;
  viewportHeight: number;
  onPress: () => void;
}> = ({ item, focused, selected, onLongPress, copilotBusy = false, compactEmblem = false, adminTourDock = false, viewportWidth, viewportHeight, onPress }) => {
  const { colors, reduceMotion } = useTheme();
  const pressable = useRef<View>(null);
  const raised = useRef<View>(null);
  const measure = useRef(0);
  const reportTourAnchor = useCallback(() => {
    if (!adminTourDock || adminTourIndex(item.name) < 0) return;
    cancelAnimationFrame(measure.current);
    measure.current = requestAnimationFrame(() => {
      const target = item.isCopilot ? raised.current : pressable.current;
      target?.measureInWindow((x, y, width, height) => {
        if (width <= 0 || height <= 0) return;
        useMotionNavStore.getState().registerAnchor(adminTourAnchor(item.name as AdminTourTab), { x, y, width, height });
      });
    });
  }, [adminTourDock, item.name, item.isCopilot]);
  useEffect(() => {
    reportTourAnchor();
    return () => cancelAnimationFrame(measure.current);
  }, [reportTourAnchor, viewportWidth, viewportHeight]);

  const { animStyle: pressStyle, onPressIn, onPressOut } = useV11PressScale(false);

  // Retarget from the current scale on interrupted taps, never fade out the
  // icon the user just selected. Both resting states retain their exact size.
  const iconScale = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) {
      iconScale.value = 1;
    } else if (focused) {
      iconScale.value = withSequence(
        withTiming(1.075, { duration: 80, easing: EASE_CSS }),
        withTiming(1, { duration: DOCK_DURATION - 80, easing: EASE_CSS })
      );
    } else {
      iconScale.value = withTiming(1, { duration: 90, easing: EASE_CSS });
    }
  }, [focused, reduceMotion, iconScale]);

  const iconPopStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  return (
    <Animated.View style={[styles.tabWrap, pressStyle]}>
      <Pressable
        ref={adminTourDock ? pressable : undefined}
        onLayout={adminTourDock ? reportTourAnchor : undefined}
        collapsable={!adminTourDock}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="tab"
        accessibilityState={{ selected, busy: copilotBusy }}
        aria-selected={selected}
        aria-busy={copilotBusy}
        accessibilityLabel={item.label}
        style={styles.tabItem}
      >
        {item.isCopilot ? (
          <CopilotNavEmblem busy={copilotBusy} compact={compactEmblem}
            tourRef={adminTourDock ? raised : undefined}
            onTourLayout={adminTourDock ? reportTourAnchor : undefined} />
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
          numberOfLines={2}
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

export const CustomBottomNav: React.FC<BottomTabBarProps & { items: NavTabItem[]; adminTourDock?: boolean }> = ({
  state,
  navigation,
  items,
  adminTourDock = false,
}) => {
  const { colors, width, height, reduceMotion } = useTheme();
  const copilotBusy = useCopilotStore((s) => s.isBusy);
  const triggerCenterRetap = useCopilotStore((s) => s.triggerCenterRetap);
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

  const visibleItems = items.filter((item) => state.routes.some((r) => r.name === item.name));
  const activeRouteName = state.routes[state.index]?.name;
  // Drive the marker and the accessibility selection from the same committed
  // route. A cancelled/redirected navigation must not leave a ghost selection.
  const activePos = Math.max(
    0,
    visibleItems.findIndex((item) => item.name === activeRouteName)
  );
  const isCopilotActive = visibleItems[activePos]?.isCopilot === true;

  // Exact V11 formula (appmotion.md line 61): left = 10 + (barWidth - 20) * place - 13.5
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const barWidth = (measuredWidth || width) - insets.left - insets.right;
  const place = (activePos + 0.5) / Math.max(visibleItems.length, 1);
  const targetLeft =
    insets.left + 10 + (barWidth - 20) * place - components.bottomNav.indicatorWidth / 2;

  const indicatorX = useSharedValue(targetLeft);
  const indicatorOpacity = useSharedValue(isCopilotActive ? 0 : 1);

  useEffect(() => {
    if (reduceMotion) {
      indicatorX.value = targetLeft;
      indicatorOpacity.value = isCopilotActive ? 0 : 1;
      return;
    }
    indicatorX.value = withTiming(targetLeft, {
      duration: DOCK_DURATION,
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
      accessibilityRole="tablist"
      accessibilityLabel="Main navigation"
      accessibilityElementsHidden={keyboardOpen}
      importantForAccessibility={keyboardOpen ? 'no-hide-descendants' : 'auto'}
      onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}
      pointerEvents={keyboardOpen ? 'none' : 'auto'}
      style={[
        styles.navBar,
        {
          backgroundColor: colors.paper,
          borderTopColor: colors.rule,
          paddingBottom: Math.max(16, insets.bottom + 10),
          paddingLeft: 10 + insets.left,
          paddingRight: 10 + insets.right,
        },
        keyboardOpen ? { display: 'none' } : null,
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

      {visibleItems.map((item, itemIndex) => {
        const route = state.routes.find((r) => r.name === item.name);
        if (!route) return null;
        const focused = route.name === activeRouteName;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (event.defaultPrevented) return;
          if (route.name === activeRouteName && item.isCopilot) {
            triggerCenterRetap();
            return;
          }
          if (route.name !== activeRouteName) {
            const dir: -1 | 0 | 1 =
              itemIndex > activePos ? 1 : itemIndex < activePos ? -1 : 0;
            setNextNavIntent('tab', dir);
            navigation.navigate(route.name);
          }
        };

        return (
          <NavTabButton
            key={item.name}
            item={item}
            focused={focused}
            selected={route.name === activeRouteName}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            copilotBusy={item.isCopilot ? copilotBusy : false}
            compactEmblem={height <= 670}
            viewportWidth={width}
            viewportHeight={height}
            adminTourDock={adminTourDock && !keyboardOpen}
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
    gap: 4,
    overflow: 'visible',
  },
  tabLabel: {
    textAlign: 'center',
    maxWidth: '100%',
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: -0.1,
  },
});
