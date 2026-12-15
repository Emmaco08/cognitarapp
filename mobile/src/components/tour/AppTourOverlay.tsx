import React, { useEffect, useRef } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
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

  const steps = role ? TOUR_STEPS_BY_ROLE[role] : [];
  const step = steps[stepIndex];
  const lastRouteRef = useRef<string | null>(null);
  const prevStepRef = useRef<number>(stepIndex);

  const rect = step ? targets[step.targetId] : undefined;
  const targetSpotX = rect ? Math.max(6, rect.x - 6) : 18;
  const targetSpotY = rect ? Math.max(insets.top + 6, rect.y - 6) : insets.top + 86;
  const targetSpotW = rect ? Math.min(width - targetSpotX - 6, rect.width + 12) : width - 36;
  const targetSpotH = rect ? Math.min(height - targetSpotY - 12, rect.height + 12) : 136;

  const estimatedCardHeight = 232;
  const spaceBelow = height - (targetSpotY + targetSpotH);
  const placeBelow = spaceBelow > estimatedCardHeight + 28 || spaceBelow >= targetSpotY;
  const targetCardTop = placeBelow
    ? Math.min(height - estimatedCardHeight - Math.max(14, insets.bottom), targetSpotY + targetSpotH + 18)
    : Math.max(insets.top + 14, targetSpotY - estimatedCardHeight - 18);

  const cardLeft = width * 0.046;
  const cardWidth = width * 0.908;
  const tipLeft = Math.min(cardWidth - 36, Math.max(28, targetSpotX + targetSpotW / 2 - cardLeft));

  // Exact V11 spotlight fade (300ms ease), coach guideIn (470ms CSS), position (520ms/500ms/430ms CSS), words (370ms JS)
  const spotFade = useSharedValue(0);
  const coachEnter = useSharedValue(0);
  const animX = useSharedValue(targetSpotX);
  const animY = useSharedValue(targetSpotY);
  const animW = useSharedValue(targetSpotW);
  const animH = useSharedValue(targetSpotH);
  const animCardTop = useSharedValue(targetCardTop);
  const wordsX = useSharedValue(0);
  const wordsOp = useSharedValue(1);

  useEffect(() => {
    if (!active) return;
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
    } else {
      animX.value = withTiming(targetSpotX, { duration: 520, easing: EASE_CSS });
      animY.value = withTiming(targetSpotY, { duration: 520, easing: EASE_CSS });
      animW.value = withTiming(targetSpotW, { duration: 500, easing: EASE_CSS });
      animH.value = withTiming(targetSpotH, { duration: 500, easing: EASE_CSS });
      animCardTop.value = withTiming(targetCardTop, { duration: 430, easing: EASE_CSS });
    }
  }, [
    active,
    reduceMotion,
    targetSpotX,
    targetSpotY,
    targetSpotW,
    targetSpotH,
    targetCardTop,
    animX,
    animY,
    animW,
    animH,
    animCardTop,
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

  const handleClose = async (completed: boolean) => {
    const origin = await endTour(completed);
    if (origin) {
      setNextNavIntent('back');
      router.replace(origin as any);
    }
  };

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
  const topScrim = useAnimatedStyle(() => ({
    height: Math.max(0, animY.value),
  }));
  const leftScrim = useAnimatedStyle(() => ({
    top: animY.value,
    width: Math.max(0, animX.value),
    height: animH.value,
  }));
  const rightScrim = useAnimatedStyle(() => ({
    top: animY.value,
    left: animX.value + animW.value,
    height: animH.value,
  }));
  const bottomScrim = useAnimatedStyle(() => ({
    top: animY.value + animH.value,
  }));
  const haloStyle = useAnimatedStyle(() => ({
    left: animX.value,
    top: animY.value,
    width: animW.value,
    height: animH.value,
  }));
  const cardPosStyle = useAnimatedStyle(() => ({
    top: animCardTop.value,
    opacity: coachEnter.value,
    transform: [
      { translateY: (1 - coachEnter.value) * 11 },
      { scale: 0.966 + 0.034 * coachEnter.value },
    ],
  }));
  const wordsAnimStyle = useAnimatedStyle(() => ({
    opacity: wordsOp.value,
    transform: [{ translateX: wordsX.value }],
  }));

  if (!active || !role || !step) return null;

  const isLast = stepIndex === steps.length - 1;
  const roleLabel = role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Admin';

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => handleClose(false)}>
      <View style={styles.layer} {...panResponder.panHandlers}>
        {/* Animated 4-part Scrim cutout around spotlight (300ms ease fade) */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, spotFadeStyle]}>
          <Animated.View pointerEvents="none" style={[styles.scrimRect, { top: 0, left: 0, right: 0 }, topScrim]} />
          <Animated.View pointerEvents="none" style={[styles.scrimRect, { left: 0 }, leftScrim]} />
          <Animated.View pointerEvents="none" style={[styles.scrimRect, { right: 0 }, rightScrim]} />
          <Animated.View pointerEvents="none" style={[styles.scrimRect, { left: 0, right: 0, bottom: 0 }, bottomScrim]} />
          <Animated.View pointerEvents="none" style={[styles.spotHalo, haloStyle]} />
        </Animated.View>

        {/* Coach Card with directional pointer diamond tip (--tip) */}
        <Animated.View
          style={[
            styles.coachCard,
            {
              backgroundColor: colors.coachBg,
              borderColor: colors.coachRule,
            },
            cardPosStyle,
          ]}
        >
          {/* Pointer diamond tip pointing toward spotlight target */}
          <View
            pointerEvents="none"
            style={[
              styles.tipDiamond,
              {
                left: tipLeft - 8,
                backgroundColor: colors.coachBg,
                top: placeBelow ? -7 : undefined,
                bottom: placeBelow ? undefined : -7,
              },
            ]}
          />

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
        </Animated.View>
      </View>
    </Modal>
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
  scrimRect: {
    position: 'absolute',
    backgroundColor: 'rgba(10, 10, 10, 0.69)',
  },
  spotHalo: {
    position: 'absolute',
    borderRadius: components.coach.spotRadius,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.94)',
  },
  coachCard: {
    position: 'absolute',
    left: '4.6%',
    right: '4.6%',
    borderRadius: components.coach.radius,
    borderWidth: 1,
    paddingTop: 13,
    paddingHorizontal: 20,
    paddingBottom: 18,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 14 },
    elevation: 18,
  },
  tipDiamond: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 4,
    transform: [{ rotate: '45deg' }],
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
