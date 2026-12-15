import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, motionMs } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';

export const ToastNotice: React.FC = () => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const message = useUiStore((s) => s.toastMessage);
  const nonce = useUiStore((s) => s.toastNonce);
  const clearToast = useUiStore((s) => s.clearToast);

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;

  useEffect(() => {
    if (!message) return;
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
    } else {
      opacity.setValue(0);
      translateY.setValue(18);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 280, useNativeDriver: true }),
      ]).start();
    }

    const timer = setTimeout(() => {
      if (reduceMotion) {
        clearToast();
      } else {
        Animated.parallel([
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 12, duration: 220, useNativeDriver: true }),
        ]).start(() => clearToast());
      }
    }, motionMs.toastDuration);

    return () => clearTimeout(timer);
  }, [message, nonce, reduceMotion, opacity, translateY, clearToast]);

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        {
          bottom: 92 + insets.bottom,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <Animated.View style={[styles.pill, { backgroundColor: colors.ink }]}>
        <Text style={[styles.text, { color: colors.paper }]}>{message}</Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 60,
  },
  pill: {
    paddingHorizontal: 19,
    paddingVertical: 13,
    borderRadius: 18,
    maxWidth: '94%',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
});
