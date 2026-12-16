import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { TOUR_STEPS_BY_ROLE, useTourStore } from '../../stores/tourStore';
import { UserRole } from '../../api/types';
import { setNextNavIntent } from '../../motion/navigationIntent';
import { EASE_BROWSER, EASE_CSS, EASE_JS } from '../../motion/v11Motion';
import { CircleButton, Icon, LinkButton, PrimaryButton } from '../ui';
import { CompassIcon } from '../art/SignatureMotif';

const AnimatedPath: React.ComponentType<any> =
  typeof Animated.createAnimatedComponent === 'function'
    ? Animated.createAnimatedComponent(Path)
    : Path;

function buildRoundedRectSubpath(
  x: number,
  y: number,
  w: number,
  h: number,
  rRaw: number
): string {
  'worklet';
  const sw = Math.max(0, w);
  const sh = Math.max(0, h);
  if (sw <= 0.5 || sh <= 0.5) return '';
  const r = Math.min(rRaw, sw * 0.5, sh * 0.5);
  return (
    `M ${x + r} ${y} ` +
    `H ${x + sw - r} ` +
    `A ${r} ${r} 0 0 1 ${x + sw} ${y + r} ` +
    `V ${y + sh - r} ` +
    `A ${r} ${r} 0 0 1 ${x + sw - r} ${y + sh} ` +
    `H ${x + r} ` +
    `A ${r} ${r} 0 0 1 ${x} ${y + sh - r} ` +
    `V ${y + r} ` +
    `A ${r} ${r} 0 0 1 ${x + r} ${y} Z`
  );
}

/**
 * Exact V11 `@keyframes guideIn` (`0%: opacity 0, translateY(11px), scale(0.966)` -> rest)
 */
const GuideInCard: React.FC<{
  duration: number;
  delay?: number;
  children: React.ReactNode;
}> = ({ duration, delay = 0, children }) => {
  const { reduceMotion } = useTheme();
  const p = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      p.value = 1;
      return;
    }
    p.value = 0;
    const anim = withTiming(1, { duration, easing: EASE_CSS });
    p.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [reduceMotion, duration, delay, p]);

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [
      { translateY: (1 - p.value) * 11 },
      { scale: 0.966 + 0.034 * p.value },
    ],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
};

export const TourInviteCard: React.FC<{ role: UserRole; originRoute: string }> = ({
  role,
  originRoute,
}) => {
  const { colors } = useTheme();
  const tourStatus = useTourStore((s) => s.tourStatus);
  const startTour = useTourStore((s) => s.startTour);
  const dismissInvite = useTourStore((s) => s.dismissInvite);

  if (tourStatus !== 'unseen') return null;

  const roleLabel = role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Admin';
  const stepCount = TOUR_STEPS_BY_ROLE[role].length;

  return (
    <GuideInCard duration={550} delay={250}>
      <View
        style={[
          styles.inviteCard,
          {
            backgroundColor: colors.paper,
            borderColor: colors.rule,
          },
        ]}
      >
        <Pressable
          onPress={() => startTour(role, originRoute)}
          accessibilityRole="button"
          style={styles.inviteMain}
        >
          <CompassIcon />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.inviteTitle, { color: colors.ink }]}>Take a quick tour</Text>
            <Text style={[styles.inviteSub, { color: colors.muted }]}>
              {roleLabel} guide · {stepCount} steps
            </Text>
          </View>
          <Icon name="arrow" size={18} color={colors.ink} />
        </Pressable>
        <CircleButton
          icon="x"
          size={34}
          iconSize={16}
          transparent
          accessibilityLabel="Dismiss tour invitation"
          onPress={() => dismissInvite()}
        />
      </View>
    </GuideInCard>
  );
};

export const TourReplayCard: React.FC<{ role: UserRole; originRoute: string }> = ({
  role,
  originRoute,
}) => {
  const { colors } = useTheme();
  const startTour = useTourStore((s) => s.startTour);
  const roleLabel = role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Admin';
  const stepCount = TOUR_STEPS_BY_ROLE[role].length;

  return (
    <GuideInCard duration={550} delay={250}>
      <Pressable
        onPress={() => startTour(role, originRoute)}
        accessibilityRole="button"
        style={[
          styles.replayCard,
          {
            backgroundColor: colors.paper,
            borderColor: colors.rule,
          },
        ]}
      >
        <CompassIcon />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.inviteTitle, { color: colors.ink }]}>App tour</Text>
          <Text style={[styles.inviteSub, { color: colors.muted }]}>
            {roleLabel} guide · {stepCount} steps
          </Text>
        </View>
        <Icon name="chevron-right" size={17} color={colors.muted} />
      </Pressable>
    </GuideInCard>
  );
};

export const AppTourOverlay: React.FC = () => {
  const router = useRouter();
  const { colors, width, height, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const active = useTourStore((s) => s.active);
  const role = useTourStore((s) => s.role);
  const stepIndex = useTourStore((s) => s.stepIndex);
  const targets = useTourStore((s) => s.targets);
  const nextStep = useTourStore((s) => s.nextStep);
  const prevStep = useTourStore((s) => s.prevStep);
  const endTour = useTourStore((s) => s.endTour);

  const overlayRef = useRef<View>(null);
  const [overlayOrigin, setOverlayOrigin] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [overlaySize, setOverlaySize] = useState<{ w: number; h: number }>({
    w: width,
    h: height,
  });
  const [cardHeight, setCardHeight] = useState<number>(224);

  const steps = role ? TOUR_STEPS_BY_ROLE[role] : [];
  const step = steps[stepIndex];
  const lastRouteRef = useRef<string | null>(null);
  const prevStepRef = useRef<number>(stepIndex);
  const scrolledKeyRef = useRef<string>('');

  const measureOverlayOrigin = useCallback(() => {
    overlayRef.current?.measureInWindow((ox, oy, ow, oh) => {
      if (Number.isFinite(ox) && Number.isFinite(oy)) {
        setOverlayOrigin((prev) =>
          Math.abs(prev.x - ox) < 0.5 && Math.abs(prev.y - oy) < 0.5
            ? prev
            : { x: ox, y: oy }
        );
      }
      if (ow > 0 && oh > 0) {
        setOverlaySize((prev) =>
          Math.abs(prev.w - ow) < 0.5 && Math.abs(prev.h - oh) < 0.5
            ? prev
            : { w: ow, h: oh }
        );
      }
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    const raf = requestAnimationFrame(measureOverlayOrigin);
    const t = setTimeout(measureOverlayOrigin, 40);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [active, stepIndex, width, height, measureOverlayOrigin]);

  const layerW = overlaySize.w > 0 ? overlaySize.w : width;
  const layerH = overlaySize.h > 0 ? overlaySize.h : height;

  const rect = step ? targets[step.targetId] : undefined;

  // Subtract overlay window origin so Android status-bar / display-cutout offsets cancel out 100%
  const localRectX = rect ? rect.x - overlayOrigin.x : 24;
  const localRectY = rect ? rect.y - overlayOrigin.y : insets.top + 92;
  const localRectW = rect ? rect.width : layerW - 48;
  const localRectH = rect ? rect.height : 124;

  // Auto-scroll off-screen scrollable targets into view once per step (matching tour.js:137-141)
  useEffect(() => {
    if (!active || !role || !step || !rect) return;
    const stepKey = `${role}:${stepIndex}:${step.targetId}`;
    if (scrolledKeyRef.current === stepKey) return;

    const { activeScrollRef, activeScrollOffset } = useTourStore.getState();
    if (!activeScrollRef?.current) return;

    const topSafe = insets.top + 56;
    const bottomSafe = layerH - 56;
    const localTop = rect.y - overlayOrigin.y;
    const localBottom = localTop + rect.height;

    if (localTop < topSafe || localBottom > bottomSafe) {
      scrolledKeyRef.current = stepKey;
      const desiredTop = insets.top + 88;
      const nextScrollY = Math.max(0, activeScrollOffset + (localTop - desiredTop));
      activeScrollRef.current.scrollTo({ y: nextScrollY, animated: false });
      useTourStore.getState().updateScrollOffset(nextScrollY);
    }
  }, [active, role, step, stepIndex, rect, overlayOrigin.y, insets.top, layerH]);

  // Exact V11 spotlight & coach placement + clipping math (tour.js lines 142-151)
  const rawX = rect ? Math.max(6, localRectX - 6) : 18;
  const rawY = rect ? Math.max(Math.max(6, insets.top + 4), localRectY - 6) : insets.top + 86;
  const rawW = rect ? Math.min(layerW - rawX - 6, localRectW + 12) : layerW - 36;
  const rawH = rect ? Math.min(layerH - rawY - 6, localRectH + 12) : 136;

  const bottomMargin = Math.max(14, insets.bottom + 10);
  const topMargin = Math.max(14, insets.top + 10);
  const spaceBelow = layerH - (rawY + rawH);
  const placeBelow = spaceBelow > cardHeight + 30 || spaceBelow >= rawY;

  const targetCardTop = placeBelow
    ? Math.min(layerH - cardHeight - bottomMargin, rawY + rawH + 18)
    : Math.max(topMargin, rawY - cardHeight - 18);

  const clippedH = placeBelow
    ? Math.min(rawH, targetCardTop - rawY - 10)
    : Math.min(rawH, rawY + rawH - targetCardTop - cardHeight - 10);

  const targetSpotX = rawX;
  const targetSpotW = Math.max(0, rawW);
  const targetSpotH = Math.max(0, clippedH);
  const targetSpotY = placeBelow ? rawY : rawY + rawH - targetSpotH;

  const cardLeft = layerW * 0.046;
  const cardWidth = layerW * 0.908;
  const targetTipLeft = Math.min(
    cardWidth - 36,
    Math.max(28, targetSpotX + targetSpotW * 0.5 - cardLeft)
  );

  // Exact V11 spotlight fade (300ms ease), coach guideIn (470ms CSS), position (520ms/500ms/430ms CSS), words (370ms JS)
  const spotFade = useSharedValue(0);
  const coachEnter = useSharedValue(0);
  const animX = useSharedValue(targetSpotX);
  const animY = useSharedValue(targetSpotY);
  const animW = useSharedValue(targetSpotW);
  const animH = useSharedValue(targetSpotH);
  const animCardTop = useSharedValue(targetCardTop);
  const animTipLeft = useSharedValue(targetTipLeft);
  const wordsX = useSharedValue(0);
  const wordsOp = useSharedValue(1);

  const handleClose = useCallback(
    async (completed: boolean) => {
      const origin = await endTour(completed);
      if (origin) {
        setNextNavIntent('back');
        router.replace(origin as any);
      }
    },
    [endTour, router]
  );

  // Intercept Android hardware Back while tour overlay is active
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose(false);
      return true;
    });
    return () => sub.remove();
  }, [active, handleClose]);

  useEffect(() => {
    if (!active) {
      scrolledKeyRef.current = '';
      return;
    }
    if (reduceMotion) {
      spotFade.value = 1;
      coachEnter.value = 1;
    } else {
      spotFade.value = 0;
      coachEnter.value = 0;
      spotFade.value = withTiming(1, { duration: 300, easing: EASE_BROWSER });
      coachEnter.value = withTiming(1, { duration: 470, easing: EASE_CSS });
    }
  }, [active, reduceMotion, spotFade, coachEnter]);

  useEffect(() => {
    if (!active) return;
    if (reduceMotion) {
      animX.value = targetSpotX;
      animY.value = targetSpotY;
      animW.value = targetSpotW;
      animH.value = targetSpotH;
      animCardTop.value = targetCardTop;
      animTipLeft.value = targetTipLeft;
    } else {
      animX.value = withTiming(targetSpotX, { duration: 520, easing: EASE_CSS });
      animY.value = withTiming(targetSpotY, { duration: 520, easing: EASE_CSS });
      animW.value = withTiming(targetSpotW, { duration: 500, easing: EASE_CSS });
      animH.value = withTiming(targetSpotH, { duration: 500, easing: EASE_CSS });
      animCardTop.value = withTiming(targetCardTop, { duration: 430, easing: EASE_CSS });
      animTipLeft.value = withTiming(targetTipLeft, { duration: 520, easing: EASE_CSS });
    }
  }, [
    active,
    reduceMotion,
    targetSpotX,
    targetSpotY,
    targetSpotW,
    targetSpotH,
    targetCardTop,
    targetTipLeft,
    animX,
    animY,
    animW,
    animH,
    animCardTop,
    animTipLeft,
  ]);

  useEffect(() => {
    if (!active) return;
    const dir = stepIndex >= prevStepRef.current ? 1 : -1;
    prevStepRef.current = stepIndex;
    if (!reduceMotion) {
      wordsX.value = dir * 16;
      wordsOp.value = 0.1;
      wordsX.value = withTiming(0, { duration: 370, easing: EASE_JS });
      wordsOp.value = withTiming(1, { duration: 370, easing: EASE_JS });
    }
  }, [active, stepIndex, reduceMotion, wordsX, wordsOp]);

  useEffect(() => {
    if (!active || !step) {
      lastRouteRef.current = null;
      return;
    }
    if (lastRouteRef.current !== step.route) {
      lastRouteRef.current = step.route;
      setNextNavIntent('still');
      router.replace(step.route as any);
    }
  }, [active, step, router]);

  // Exact V11 swipe threshold: |dx| > 65 and |dy| < 48 (appmotion.md line 173)
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dy) < 48,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 65 && Math.abs(g.dy) < 48) {
          if (g.dx < 0) nextStep();
          else prevStep();
        }
      },
    })
  ).current;

  const spotFadeStyle = useAnimatedStyle(() => ({
    opacity: spotFade.value,
  }));

  const scrimAnimatedProps = useAnimatedProps(() => {
    const hole = buildRoundedRectSubpath(
      animX.value,
      animY.value,
      animW.value,
      animH.value,
      components.coach.spotRadius
    );
    return {
      d: `M 0 0 H ${layerW} V ${layerH} H 0 Z ${hole}`,
    };
  });

  const ringAnimatedProps = useAnimatedProps(() => ({
    d: buildRoundedRectSubpath(
      animX.value,
      animY.value,
      animW.value,
      animH.value,
      components.coach.spotRadius
    ),
  }));

  const cardPosStyle = useAnimatedStyle(() => ({
    top: animCardTop.value,
    opacity: coachEnter.value,
    transform: [
      { translateY: (1 - coachEnter.value) * 11 },
      { scale: 0.966 + 0.034 * coachEnter.value },
    ],
  }));

  const tipAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: animTipLeft.value - 8 }, { rotate: '45deg' }],
  }));

  const wordsAnimStyle = useAnimatedStyle(() => ({
    opacity: wordsOp.value,
    transform: [{ translateX: wordsX.value }],
  }));

  const handleOverlayLayout = (e: LayoutChangeEvent) => {
    const { width: lw, height: lh } = e.nativeEvent.layout;
    if (lw > 0 && lh > 0) {
      setOverlaySize((prev) =>
        Math.abs(prev.w - lw) < 0.5 && Math.abs(prev.h - lh) < 0.5
          ? prev
          : { w: lw, h: lh }
      );
    }
    measureOverlayOrigin();
  };

  const handleCardLayout = (e: LayoutChangeEvent) => {
    const ch = e.nativeEvent.layout.height;
    if (ch > 40 && Math.abs(ch - cardHeight) > 1) {
      setCardHeight(ch);
    }
  };

  if (!active || !role || !step) return null;

  const isLast = stepIndex === steps.length - 1;
  const roleLabel = role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Admin';

  return (
    <View
      ref={overlayRef}
      collapsable={false}
      onLayout={handleOverlayLayout}
      style={[StyleSheet.absoluteFill, { zIndex: 140 }]}
      pointerEvents="box-none"
    >
      <View
        style={styles.layer}
        pointerEvents="auto"
        {...panResponder.panHandlers}
      >
        {/* Single SVG even-odd 23px rounded-rect scrim cutout + 2px white spotlight ring */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, spotFadeStyle]}>
          <Svg width={layerW} height={layerH} style={StyleSheet.absoluteFill}>
            <AnimatedPath
              animatedProps={scrimAnimatedProps}
              fill="rgba(10, 10, 10, 0.72)"
              fillRule="evenodd"
              clipRule="evenodd"
            />
            <AnimatedPath
              animatedProps={ringAnimatedProps}
              fill="none"
              stroke="rgba(255, 255, 255, 0.94)"
              strokeWidth={2}
            />
          </Svg>
        </Animated.View>

        {/* Coach Card with seamless borderless-seam pointer diamond tip */}
        <Animated.View
          onLayout={handleCardLayout}
          style={[styles.coachCard, cardPosStyle]}
        >
          {/* Inner card surface (zIndex 1) so tipDiamond (zIndex 3) masks the 1px border underneath seamlessly */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.coachSurface,
              {
                backgroundColor: colors.coachBg,
                borderColor: colors.coachRule,
              },
            ]}
          />

          {/* Pointer diamond tip pointing toward spotlight target without any 1px seam line cutting across it */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.tipDiamond,
              {
                backgroundColor: colors.coachBg,
                borderColor: colors.coachRule,
                top: placeBelow ? -7 : undefined,
                bottom: placeBelow ? undefined : -7,
                borderTopWidth: placeBelow ? 1 : 0,
                borderLeftWidth: placeBelow ? 1 : 0,
                borderBottomWidth: placeBelow ? 0 : 1,
                borderRightWidth: placeBelow ? 0 : 1,
              },
              tipAnimStyle,
            ]}
          />

          <View style={styles.coachContent}>
            <View style={styles.coachBar}>
              <Text style={[styles.coachStepLabel, { color: colors.muted }]}>
                {roleLabel.toUpperCase()} TOUR   {stepIndex + 1} / {steps.length}
              </Text>
              {isLast ? (
                <CircleButton
                  icon="x"
                  size={32}
                  iconSize={16}
                  accessibilityLabel="Close tour"
                  onPress={() => handleClose(true)}
                />
              ) : (
                <LinkButton title="Skip" onPress={() => handleClose(false)} size={13} />
              )}
            </View>

            <View style={styles.coachProgress}>
              {steps.map((_, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.progressSegment,
                    {
                      backgroundColor: idx <= stepIndex ? colors.ink : colors.coachRule,
                    },
                  ]}
                />
              ))}
            </View>

            <Animated.View style={wordsAnimStyle}>
              <Text style={[styles.coachTitle, { color: colors.ink }]}>{step.title}</Text>
              <Text style={[styles.coachBody, { color: colors.muted }]}>{step.body}</Text>
            </Animated.View>

            <View style={styles.coachFoot}>
              {stepIndex > 0 ? (
                <CircleButton
                  icon="chevron-left"
                  size={45}
                  iconSize={20}
                  accessibilityLabel="Previous step"
                  onPress={prevStep}
                />
              ) : (
                <CompassIcon size={40} />
              )}
              <PrimaryButton
                title={isLast ? 'Finish tour' : 'Next'}
                icon={isLast ? 'check' : 'arrow'}
                variant="compact"
                pill
                onPress={() => (isLast ? handleClose(true) : nextStep())}
              />
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 19,
    marginVertical: 14,
    paddingHorizontal: 12,
    gap: 8,
  },
  inviteMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 67,
  },
  replayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 19,
    marginVertical: 14,
    paddingHorizontal: 14,
    minHeight: 67,
    gap: 11,
  },
  inviteTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    letterSpacing: -0.25,
  },
  inviteSub: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  layer: {
    flex: 1,
    position: 'relative',
  },
  coachCard: {
    position: 'absolute',
    left: '4.6%',
    right: '4.6%',
    borderRadius: components.coach.radius,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 14 },
    elevation: 18,
  },
  coachSurface: {
    borderRadius: components.coach.radius,
    borderWidth: 1,
    zIndex: 1,
  },
  tipDiamond: {
    position: 'absolute',
    left: 0,
    width: 16,
    height: 16,
    borderRadius: 4,
    zIndex: 3,
  },
  coachContent: {
    paddingTop: 13,
    paddingHorizontal: 20,
    paddingBottom: 18,
    zIndex: 4,
  },
  coachBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 36,
  },
  coachStepLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 0.8,
  },
  coachProgress: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 6,
    marginBottom: 16,
  },
  progressSegment: {
    flex: 1,
    height: 3.5,
    borderRadius: 10,
  },
  coachTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.95,
  },
  coachBody: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21.5,
    marginTop: 8,
    marginBottom: 18,
  },
  coachFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
