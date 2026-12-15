import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts, motionMs } from '../../theme/tokens';
import { getInitials } from '../../utils/rbac';
import { Icon } from './Icon';

function usePressScale(disabled?: boolean) {
  const { reduceMotion } = useTheme();
  const scale = useSharedValue(1);

  const onPressIn = () => {
    if (disabled || reduceMotion) return;
    scale.value = withTiming(motionMs.pressScale, {
      duration: 110,
      easing: Easing.bezier(0.2, 0.85, 0.23, 1),
    });
  };

  const onPressOut = () => {
    if (disabled || reduceMotion) return;
    scale.value = withSpring(1, { damping: 16, stiffness: 320, mass: 0.7 });
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { animStyle, onPressIn, onPressOut };
}

export interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  icon?: string;
  iconPosition?: 'right' | 'left';
  variant?: 'default' | 'gate' | 'compact' | 'inverted';
  pill?: boolean;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  title,
  onPress,
  icon = 'arrow',
  iconPosition = 'right',
  variant = 'default',
  pill = false,
  compact = false,
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
  testID,
}) => {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  const { animStyle, onPressIn, onPressOut } = usePressScale(isDisabled);

  const bg = variant === 'inverted' ? '#ffffff' : colors.ink;
  const fg = variant === 'inverted' ? '#141414' : colors.paper;
  const minHeight =
    variant === 'gate'
      ? components.primary.gateMinHeight
      : compact || variant === 'compact' || variant === 'inverted'
      ? components.primary.compactMinHeight
      : components.primary.minHeight;
  const borderRadius = pill
    ? 40
    : variant === 'gate'
    ? components.primary.gateRadius
    : variant === 'inverted'
    ? 40
    : compact || variant === 'compact'
    ? components.primary.compactRadius
    : components.primary.radius;

  const handlePress = () => {
    if (isDisabled) return;
    Haptics.selectionAsync().catch(() => {});
    onPress();
  };

  return (
    <Animated.View
      style={[
        animStyle,
        variant === 'compact' || variant === 'inverted'
          ? { alignSelf: 'flex-start' }
          : { width: '100%' },
        style,
      ]}
    >
      <Pressable
        onPress={handlePress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        testID={testID}
        style={[
          styles.primaryBase,
          {
            backgroundColor: bg,
            minHeight,
            borderRadius,
            opacity: isDisabled ? 0.42 : 1,
            paddingHorizontal: variant === 'compact' || variant === 'inverted' ? 16 : 18,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : (
          <>
            {icon && iconPosition === 'left' ? (
              <Icon name={icon} size={variant === 'compact' || variant === 'inverted' ? 17 : 19} color={fg} />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                styles.primaryText,
                {
                  color: fg,
                  fontSize: variant === 'compact' || variant === 'inverted' ? 13 : 15,
                },
              ]}
            >
              {title}
            </Text>
            {icon && iconPosition === 'right' ? (
              <Icon name={icon} size={variant === 'compact' || variant === 'inverted' ? 17 : 20} color={fg} />
            ) : null}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
};

export interface SecondaryButtonProps {
  title: string;
  onPress: () => void;
  icon?: string;
  compact?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export const SecondaryButton: React.FC<SecondaryButtonProps> = ({
  title,
  onPress,
  icon,
  compact = false,
  disabled = false,
  style,
  accessibilityLabel,
  testID,
}) => {
  const { colors } = useTheme();
  const { animStyle, onPressIn, onPressOut } = usePressScale(disabled);

  return (
    <Animated.View
      style={[
        animStyle,
        compact ? { alignSelf: 'flex-start' } : { width: '100%' },
        style,
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        testID={testID}
        style={[
          styles.primaryBase,
          {
            backgroundColor: colors.wash,
            minHeight: compact ? components.primary.compactMinHeight : components.primary.minHeight,
            borderRadius: compact ? components.primary.compactRadius : components.primary.radius,
            opacity: disabled ? 0.42 : 1,
            paddingHorizontal: compact ? 14 : 18,
          },
        ]}
      >
        {icon ? <Icon name={icon} size={compact ? 16 : 18} color={colors.ink} /> : null}
        <Text
          numberOfLines={1}
          style={[
            styles.primaryText,
            {
              color: colors.ink,
              fontSize: compact ? 13 : 15,
            },
          ]}
        >
          {title}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

export interface CircleButtonProps {
  icon: string;
  onPress: () => void;
  accessibilityLabel: string;
  size?: number;
  iconSize?: number;
  showDot?: boolean;
  inverted?: boolean;
  paperBg?: boolean;
  transparent?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const CircleButton: React.FC<CircleButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 42,
  iconSize = 20,
  showDot = false,
  inverted = false,
  paperBg = false,
  transparent = false,
  disabled = false,
  style,
  testID,
}) => {
  const { colors } = useTheme();
  const { animStyle, onPressIn, onPressOut } = usePressScale(disabled);
  const bg = transparent ? 'transparent' : inverted ? colors.ink : paperBg ? colors.paper : colors.wash;
  const fg = inverted ? colors.paper : colors.ink;

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: bg,
            opacity: disabled ? 0.42 : 1,
          },
        ]}
      >
        <Icon name={icon} size={iconSize} color={fg} />
        {showDot ? (
          <View
            style={[
              styles.dot,
              {
                backgroundColor: colors.ink,
                borderColor: transparent ? colors.paper : colors.wash,
              },
            ]}
          />
        ) : null}
      </Pressable>
    </Animated.View>
  );
};

export interface LinkButtonProps {
  title: string;
  onPress: () => void;
  icon?: string;
  iconPosition?: 'left' | 'right';
  muted?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const LinkButton: React.FC<LinkButtonProps> = ({
  title,
  onPress,
  icon,
  iconPosition = 'right',
  muted = false,
  size = 13,
  style,
  testID,
}) => {
  const { colors } = useTheme();
  const fg = muted ? colors.muted : colors.ink;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID}
      style={({ pressed }) => [
        styles.linkBtn,
        { opacity: pressed ? 0.65 : 1 },
        style,
      ]}
    >
      {icon && iconPosition === 'left' ? <Icon name={icon} size={17} color={fg} /> : null}
      <Text style={[styles.linkText, { color: fg, fontSize: size }]}>{title}</Text>
      {icon && iconPosition === 'right' ? <Icon name={icon} size={16} color={fg} /> : null}
    </Pressable>
  );
};

export const TileIcon: React.FC<{
  icon: string;
  size?: number;
  inverted?: boolean;
  paperBg?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ icon, size = 45, inverted = false, paperBg = false, style }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.34),
          backgroundColor: inverted ? colors.ink : paperBg ? colors.paper : colors.wash,
        },
        style,
      ]}
    >
      <Icon
        name={icon}
        size={Math.round(size * 0.49)}
        color={inverted ? colors.paper : colors.ink}
      />
    </View>
  );
};

export const Avatar: React.FC<{
  name: string;
  photoUrl?: string | null;
  size?: number;
  invertedOnDark?: boolean;
  onDarkCard?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ name, photoUrl, size = 42, onDarkCard = false, style }) => {
  const { colors } = useTheme();
  if (photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.wash,
          },
          style as any,
        ]}
      />
    );
  }
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: onDarkCard ? '#ffffff' : colors.ink,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.avatarText,
          {
            color: onDarkCard ? '#161616' : colors.paper,
            fontSize: Math.round(size * 0.31),
          },
        ]}
      >
        {getInitials(name)}
      </Text>
    </View>
  );
};

/**
 * Animated sheet medallion matching v5.css lines 48-51:
 * Two concentric rings scaling 0.82 -> 1.39 fading 1 -> 0 over 2s, staggered by 600ms.
 */
export const Medallion: React.FC<{ icon: string; style?: StyleProp<ViewStyle> }> = ({
  icon,
  style,
}) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      ring1.value = 0.3;
      ring2.value = 0.6;
      return;
    }
    ring1.value = withRepeat(
      withTiming(1, { duration: 2000, easing: Easing.out(Easing.quad) }),
      -1,
      false
    );
    ring2.value = withDelay(
      600,
      withRepeat(
        withTiming(1, { duration: 2000, easing: Easing.out(Easing.quad) }),
        -1,
        false
      )
    );
  }, [reduceMotion, isAppActive, ring1, ring2]);

  const r1Style = useAnimatedStyle(() => ({
    opacity: 1 - ring1.value,
    transform: [{ scale: 0.82 + ring1.value * 0.57 }],
  }));

  const r2Style = useAnimatedStyle(() => ({
    opacity: 1 - ring2.value,
    transform: [{ scale: 0.82 + ring2.value * 0.57 }],
  }));

  return (
    <View style={[styles.medallionWrap, style]}>
      <Animated.View style={[styles.medallionRing, { borderColor: colors.shade }, r1Style]} />
      <Animated.View style={[styles.medallionRing, { borderColor: colors.shade }, r2Style]} />
      <View style={[styles.medallionCore, { backgroundColor: colors.ink }]}>
        <Icon name={icon} size={27} color={colors.paper} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  primaryBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  primaryText: {
    fontFamily: fonts.bold,
    letterSpacing: -0.3,
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dot: {
    position: 'absolute',
    right: 9,
    top: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 4,
  },
  linkText: {
    fontFamily: fonts.bold,
    letterSpacing: -0.2,
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.bold,
    letterSpacing: -0.4,
  },
  medallionWrap: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginBottom: 14,
  },
  medallionRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 34,
    borderWidth: 1,
  },
  medallionCore: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
