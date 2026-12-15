import React, { useEffect, useRef } from 'react';
import {
  Animated,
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
  const translateY = useRef(new Animated.Value(300)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        translateY.setValue(0);
        backdropOpacity.setValue(1);
      } else {
        translateY.setValue(240);
        backdropOpacity.setValue(0);
        Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: 210,
            useNativeDriver: true,
          }),
          Animated.spring(translateY, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            mass: 0.9,
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
  }, [visible, reduceMotion, translateY, backdropOpacity]);

  const animateClose = () => {
    if (!dismissible) return;
    if (reduceMotion) {
      onClose();
      return;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 360,
        duration: motionMs.sheetDismiss,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: motionMs.sheetDismiss,
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => dismissible,
      onMoveShouldSetPanResponder: (_, g) => dismissible && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) {
          animateClose();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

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
        <Animated.View style={[styles.backdrop, { backgroundColor: colors.scrim, opacity: backdropOpacity }]}>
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
              transform: [{ translateY }],
            },
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.dragArea}>
            <View style={[styles.grabber, { backgroundColor: colors.shade }]} />
            {medallionIcon ? <Medallion icon={medallionIcon} /> : null}
            <View style={styles.headRow}>
              <Text style={[styles.sheetTitle, { color: colors.ink }]}>{title}</Text>
              {dismissible ? (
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
    paddingBottom: 8,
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
    marginBottom: 10,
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
    fontSize: 23,
    letterSpacing: -0.9,
    lineHeight: 28,
  },
});
