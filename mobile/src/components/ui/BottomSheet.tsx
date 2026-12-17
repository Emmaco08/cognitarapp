import React, { useLayoutEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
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
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import {
  EASE_BROWSER,
  EASE_CSS,
  EASE_IN,
  EASE_JS,
  EASE_SHEET_EXIT,
  SealView,
  StaggerItem,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { CircleButton, Medallion } from './Button';

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  medallionIcon?: string;
  /** Admin confirmation sheets use `.adSeal` (`adPop` 560ms CSS) instead of generic medallion */
  adminSeal?: boolean;
  dismissible?: boolean;
  /** Optional custom dimmer fade duration (210ms for Formula layer, 200ms default) */
  dimmerInMs?: number;
  children: React.ReactNode;
}

/**
 * Exact V11 Bottom Sheet (appmotion.md lines 78-84, v5.css @keyframes present):
 * - Dimmer: 200ms ease fade to rgba(0,0,0,0.40) (+ 7px blur on web); 215ms ease-in on close.
 * - Panel: 550ms CSS `present`: 0% y=75% of panelHeight, scale=.84, op=.4 -> 70% y=-5, scale=1.003, op=1 -> 100% identity.
 * - Direct sheet children (up to 12, incl. medallion/header): y 18 -> 0, op 0 -> 1 over 450ms JS, delay 75 + 36i.
 * - Non-button header drag only: downward only, dismiss past 75px in 210ms Sheet exit to y 105%; else snap back in 220ms JS.
 */
export const BottomSheet: React.FC<BottomSheetProps> = (props) =>
  props.visible ? <PresentedSheet {...props} /> : null;

// A fresh presentation gets fresh values. A queued close from a previous
// presentation must never dismiss this one.
const PresentedSheet: React.FC<BottomSheetProps> = ({
  visible,
  title,
  onClose,
  medallionIcon,
  adminSeal = false,
  dismissible = true,
  dimmerInMs = V11_DURATIONS.sheetDimmerIn,
  children,
}) => {
  const { colors, edge, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const panelHeightRef = useRef(420);
  const closingRef = useRef(false);
  const opened = useRef(false);
  const generation = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const translateY = useSharedValue(reduceMotion ? 0 : 315);
  const scale = useSharedValue(reduceMotion ? 1 : 0.84);
  const panelOpacity = useSharedValue(reduceMotion ? 1 : 0.4);
  const backdropOpacity = useSharedValue(reduceMotion ? 1 : 0);

  const finishClose = (request: number) => {
    if (request !== generation.current || !closingRef.current) return;
    closingRef.current = false;
    generation.current++;
    closeRef.current();
  };

  useLayoutEffect(() => () => {
    generation.current++;
    closingRef.current = false;
    opened.current = false;
    cancelAnimation(translateY);
    cancelAnimation(scale);
    cancelAnimation(panelOpacity);
    cancelAnimation(backdropOpacity);
  }, [translateY, scale, panelOpacity, backdropOpacity]);

  useLayoutEffect(() => {
    const opening = !opened.current;
    opened.current = true;
    if (closingRef.current && dismissible) {
      if (reduceMotion) finishClose(generation.current);
      return;
    }
    if (closingRef.current) {
      // Becoming non-dismissible (e.g. a request is pending) cancels an exit.
      closingRef.current = false;
      generation.current++;
    } else if (!opening && !reduceMotion) {
      return;
    }
    if (reduceMotion || !opening) {
      translateY.value = 0;
      scale.value = 1;
      panelOpacity.value = 1;
      backdropOpacity.value = 1;
      return;
    }
    const startY = Math.round(panelHeightRef.current * 0.75);
    // 550ms CSS `present`: 0% -> 70% (385ms) -> 100% (165ms), CSS eases each segment with EASE_CSS
    const d1 = Math.round(V11_DURATIONS.sheetPresent * 0.7);
    const d2 = V11_DURATIONS.sheetPresent - d1;

    translateY.value = startY;
    scale.value = 0.84;
    panelOpacity.value = 0.4;
    backdropOpacity.value = 0;

    backdropOpacity.value = withTiming(1, {
      duration: dimmerInMs,
      easing: EASE_BROWSER,
    });
    translateY.value = withSequence(
      withTiming(-5, { duration: d1, easing: EASE_CSS }),
      withTiming(0, { duration: d2, easing: EASE_CSS })
    );
    scale.value = withSequence(
      withTiming(1.003, { duration: d1, easing: EASE_CSS }),
      withTiming(1, { duration: d2, easing: EASE_CSS })
    );
    panelOpacity.value = withTiming(1, { duration: d1, easing: EASE_CSS });
  }, [
    dismissible,
    reduceMotion,
    dimmerInMs,
    translateY,
    scale,
    panelOpacity,
    backdropOpacity,
  ]);

  const animateClose = () => {
    if (!dismissible || closingRef.current) return;
    closingRef.current = true;
    const request = generation.current;
    if (reduceMotion) {
      finishClose(request);
      return;
    }
    const targetY = Math.round(Math.max(panelHeightRef.current, 260) * 1.05);
    backdropOpacity.value = withTiming(0, {
      duration: V11_DURATIONS.sheetDimmerOut,
      easing: EASE_IN,
    });
    translateY.value = withTiming(
      targetY,
      { duration: V11_DURATIONS.sheetDismiss, easing: EASE_SHEET_EXIT },
      (finished) => {
        if (finished) runOnJS(finishClose)(request);
      }
    );
  };

  const dragOrigin = useRef(0);
  const canDrag = useRef(dismissible);
  canDrag.current = dismissible;
  const snapBack = useRef(() => {});
  snapBack.current = () => {
    if (closingRef.current) return;
    translateY.value = reduceMotion ? 0 : withTiming(0, {
      duration: V11_DURATIONS.sheetSnapBack,
      easing: EASE_JS,
    });
  };
  const animateCloseRef = useRef(animateClose);
  animateCloseRef.current = animateClose;

  // Non-button header drag only: no negative motion, release > 75px dismisses, else 220ms JS snap back
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        canDrag.current && !closingRef.current && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        cancelAnimation(translateY);
        dragOrigin.current = Math.max(0, translateY.value);
      },
      onPanResponderMove: (_, g) => {
        if (canDrag.current && !closingRef.current) translateY.value = Math.max(0, dragOrigin.current + g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (canDrag.current && g.dy > V11_DURATIONS.sheetDragThreshold) {
          animateCloseRef.current();
        } else {
          snapBack.current();
        }
      },
      onPanResponderTerminate: () => snapBack.current(),
    })
  ).current;

  const handlePanelLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 40) {
      panelHeightRef.current = h;
    }
  };

  const backdropAnim = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetAnim = useAnimatedStyle(() => ({
    opacity: panelOpacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const childArray = React.Children.toArray(children);
  const headOffset = medallionIcon ? 2 : 1;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={animateClose}
    >
      <KeyboardAvoidingView
        style={[styles.modalRoot, { paddingLeft: 8 + insets.left, paddingRight: 8 + insets.right }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View
          style={[
            styles.backdrop,
            {
              backgroundColor: 'rgba(0, 0, 0, 0.40)',
              ...(Platform.OS === 'web'
                ? ({ backdropFilter: 'blur(7px)', WebkitBackdropFilter: 'blur(7px)' } as any)
                : {}),
            },
            backdropAnim,
          ]}
        >
          <Pressable
            accessible={false}
            focusable={false}
            importantForAccessibility="no"
            disabled={!dismissible}
            style={StyleSheet.absoluteFill}
            onPress={animateClose}
          />
        </Animated.View>

        <Animated.View
          onLayout={handlePanelLayout}
          accessibilityViewIsModal
          onAccessibilityEscape={dismissible ? animateClose : undefined}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.paper,
              maxHeight: '90%',
              paddingHorizontal: Math.max(16, edge - 2),
              paddingBottom: Math.max(22, insets.bottom + 14),
            },
            sheetAnim,
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.dragArea}>
            <View style={[styles.grabber, { backgroundColor: colors.shade }]} />
            {medallionIcon ? (
              <StaggerItem family="sheet" index={0}>
                <View style={styles.medallionRow}>
                  {adminSeal ? (
                    <SealView variant="adPop" duration={560}>
                      <Medallion icon={medallionIcon} />
                    </SealView>
                  ) : (
                    <Medallion icon={medallionIcon} />
                  )}
                  {dismissible ? (
                    <CircleButton
                      icon="x"
                      size={44}
                      iconSize={18}
                      accessibilityLabel={`Close ${title}`}
                      onPress={animateClose}
                      style={styles.medallionClose}
                    />
                  ) : null}
                </View>
              </StaggerItem>
            ) : null}
            <StaggerItem
              family="sheet"
              index={medallionIcon ? 1 : 0}
            >
              <View style={styles.headRow}>
                <Text accessibilityRole="header" style={[styles.sheetTitle, { color: colors.ink }]}>{title}</Text>
                {dismissible && !medallionIcon ? (
                  <CircleButton
                    icon="x"
                    size={44}
                    iconSize={18}
                    accessibilityLabel={`Close ${title}`}
                    onPress={animateClose}
                  />
                ) : null}
              </View>
            </StaggerItem>
          </View>

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {childArray.map((child, idx) => (
              <StaggerItem
                key={idx}
                family="sheet"
                index={headOffset + idx}
              >
                {child}
              </StaggerItem>
            ))}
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
    paddingBottom: 9,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    flexShrink: 1,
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
