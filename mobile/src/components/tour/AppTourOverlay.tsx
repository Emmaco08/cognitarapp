import React, { useEffect, useRef } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { TOUR_STEPS_BY_ROLE, useTourStore } from '../../stores/tourStore';
import { UserRole } from '../../api/types';
import { CircleButton, Icon, LinkButton, PrimaryButton } from '../ui';
import { CompassIcon } from '../art/SignatureMotif';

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
  );
};

export const AppTourOverlay: React.FC = () => {
  const router = useRouter();
  const { colors, width, height } = useTheme();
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

  useEffect(() => {
    if (!active || !step) {
      lastRouteRef.current = null;
      return;
    }
    if (lastRouteRef.current !== step.route) {
      lastRouteRef.current = step.route;
      router.replace(step.route as any);
    }
  }, [active, step, router]);

  const handleClose = async (completed: boolean) => {
    const origin = await endTour(completed);
    if (origin) {
      router.replace(origin as any);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dy) < 36,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -55) nextStep();
        else if (g.dx > 55) prevStep();
      },
    })
  ).current;

  if (!active || !role || !step) return null;

  const isLast = stepIndex === steps.length - 1;
  const roleLabel = role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Admin';
  const rect = targets[step.targetId];

  const spotX = rect ? Math.max(8, rect.x - 6) : 18;
  const spotY = rect ? Math.max(insets.top + 8, rect.y - 6) : insets.top + 86;
  const spotW = rect ? Math.min(width - spotX - 8, rect.width + 12) : width - 36;
  const spotH = rect ? Math.min(height - spotY - 12, rect.height + 12) : 136;

  const estimatedCardHeight = 228;
  const spaceBelow = height - (spotY + spotH);
  const placeBelow = spaceBelow > estimatedCardHeight + 24 || spaceBelow >= spotY;
  const cardTop = placeBelow
    ? Math.min(height - estimatedCardHeight - Math.max(16, insets.bottom), spotY + spotH + 16)
    : Math.max(insets.top + 14, spotY - estimatedCardHeight - 16);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => handleClose(false)}>
      <View style={styles.layer} {...panResponder.panHandlers}>
        {/* Scrim cutout around spotlight */}
        <View pointerEvents="none" style={[styles.scrimRect, { top: 0, left: 0, right: 0, height: Math.max(0, spotY) }]} />
        <View pointerEvents="none" style={[styles.scrimRect, { top: spotY, left: 0, width: Math.max(0, spotX), height: spotH }]} />
        <View pointerEvents="none" style={[styles.scrimRect, { top: spotY, left: spotX + spotW, right: 0, height: spotH }]} />
        <View pointerEvents="none" style={[styles.scrimRect, { top: spotY + spotH, left: 0, right: 0, bottom: 0 }]} />

        {/* Spotlight crisp monochrome halo */}
        <View
          pointerEvents="none"
          style={[
            styles.spotHalo,
            {
              left: spotX,
              top: spotY,
              width: spotW,
              height: spotH,
            },
          ]}
        />

        {/* Coach Card */}
        <View
          style={[
            styles.coachCard,
            {
              top: cardTop,
              backgroundColor: colors.coachBg,
              borderColor: colors.coachRule,
            },
          ]}
        >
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

          <Text style={[styles.coachTitle, { color: colors.ink }]}>{step.title}</Text>
          <Text style={[styles.coachBody, { color: colors.muted }]}>{step.body}</Text>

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
              onPress={() => (isLast ? handleClose(true) : nextStep())}
              style={{ borderRadius: 40 }}
            />
          </View>
        </View>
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
