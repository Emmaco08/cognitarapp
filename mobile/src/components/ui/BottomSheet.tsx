import React, { useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts, motionMs } from '../../theme/tokens';
import { CircleButton, Medallion } from './Button';

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  medallionIcon?: string;
  dismissible?: boolean;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  visible,
  title,
  onClose,
  medallionIcon,
  dismissible = true,
  children,
}) => {
  const { colors, edge, height, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(280);
  const scale = useSharedValue(0.92);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        translateY.value = 0;
        scale.value = 1;
        backdropOpacity.value = 1;
      } else {
        translateY.value = 220;
        scale.value = 0.92;
        backdropOpacity.value = 0;
        backdropOpacity.value = withTiming(1, { duration: 210 });
        translateY.value = withTiming(0, {
          duration: 460,
          easing: Easing.bezier(0.2, 0.85, 0.23, 1),
        });
        scale.value = withTiming(1, {
          duration: 460,
          easing: Easing.bezier(0.2, 0.85, 0.23, 1),
        });
      }
    }
  }, [visible, reduceMotion, translateY, scale, backdropOpacity]);

  const animateClose = () => {
    if (!dismissible) return;
    if (reduceMotion) {
      onClose();
      return;
    }
    backdropOpacity.value = withTiming(0, { duration: motionMs.sheetDismiss });
    translateY.value = withTiming(
      340,
      { duration: motionMs.sheetDismiss, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(onClose)();
      }
    );
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => dismissible,
      onMoveShouldSetPanResponder: (_, g) =>
        dismissible && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.value = g.dy;
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) {
          animateClose();
        } else {
          translateY.value = withSpring(0, { damping: 20, stiffness: 260 });
        }
      },
    })
  ).current;

  const backdropAnim = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={animateClose}
    >
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View
          style={[styles.backdrop, { backgroundColor: colors.scrim }, backdropAnim]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={animateClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.paper,
              maxHeight: height * 0.9,
              paddingHorizontal: Math.max(16, edge - 2),
              paddingBottom: Math.max(22, insets.bottom + 14),
            },
            sheetAnim,
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.dragArea}>
            <View style={[styles.grabber, { backgroundColor: colors.shade }]} />
            {medallionIcon ? (
              <View style={styles.medallionRow}>
                <Medallion icon={medallionIcon} />
                {dismissible ? (
                  <CircleButton
                    icon="x"
                    size={36}
                    iconSize={18}
                    accessibilityLabel="Close"
                    onPress={animateClose}
                    style={styles.medallionClose}
                  />
                ) : null}
              </View>
            ) : null}
            <View style={styles.headRow}>
              <Text style={[styles.sheetTitle, { color: colors.ink }]}>{title}</Text>
              {dismissible && !medallionIcon ? (
                <CircleButton
                  icon="x"
                  size={36}
                  iconSize={18}
                  accessibilityLabel="Close"
                  onPress={animateClose}
                />
              ) : null}
            </View>
          </View>

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 8,
    paddingBottom: 9,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    borderRadius: components.sheet.presentRadius,
    paddingTop: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 36,
    shadowOffset: { width: 0, height: 14 },
    elevation: 18,
  },
  dragArea: {
    paddingBottom: 10,
  },
  grabber: {
    width: components.sheet.handleWidth,
    height: components.sheet.handleHeight,
    borderRadius: 4,
    alignSelf: 'center',
    marginBottom: 9,
  },
  medallionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  medallionClose: {
    marginTop: 4,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: -0.95,
    lineHeight: 29,
  },
});
