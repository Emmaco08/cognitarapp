import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EASE_CSS } from '../../motion/v11Motion';
import type { TourStep } from '../../stores/tourSteps';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts, motionMs, semanticColors } from '../../theme/tokens';
import { SignatureMotif } from '../art/SignatureMotif';
import { TeacherFolio } from '../art/TeacherFolio';
import { Icon } from '../ui/Icon';

interface Props {
  step: TourStep;
  choice?: number;
  onChoose: (choice: number) => void;
}

export function PracticeCard({ step, choice = -1, onChoose }: Props) {
  const { colors, isCompactWidth, isShortHeight, reduceMotion, isAppActive } = useTheme();
  const small = isCompactWidth || isShortHeight;
  const response = step.actions[choice];
  const heading = response ? response.result : step.sample;
  const note = response ? response.note : step.detail;
  const light = step.art === 'appearance' && !response;
  const ink = light ? semanticColors.light.ink : colors.heroInk;
  const surface = light ? semanticColors.light.wash : colors.heroBg;
  const muted = light ? semanticColors.light.muted : colors.heroMuted;
  const artSize = small ? 78 : 106;
  const isCover = !response && step.art && step.art !== 'appearance';
  const scale = useSharedValue(1);

  React.useLayoutEffect(() => {
    if (reduceMotion || !isAppActive) {
      scale.value = 1;
      return;
    }
    scale.value = 0.974;
    scale.value = withTiming(1, { duration: motionMs.tourSpot, easing: EASE_CSS });
  }, [scale, choice, reduceMotion, isAppActive]);
  const reveal = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View>
      <Animated.View style={[styles.card, reveal, { backgroundColor: surface, borderColor: light ? semanticColors.light.rule : colors.heroBorder,
        padding: small ? 16 : 21 }]}>
        <View style={styles.row}>
          <Icon name={response ? 'check-circle' : step.icon} size={17} color={muted} />
          <Text style={[styles.kicker, { color: muted }]}>{response ? 'EXAMPLE' : 'TRY IT HERE'}</Text>
        </View>
        <View style={[styles.main, { minHeight: small ? 98 : 125 }]}>
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel={heading + '. ' + note}
            style={styles.copy} testID="tour-example">
            <Text style={[styles.title, {
              color: ink,
              fontSize: heading.length > 30 ? (small ? 17 : 20) : (small ? 23 : 28),
              lineHeight: heading.length > 30 ? (small ? 23 : 27) : (small ? 28 : 34),
            }]}>{heading}</Text>
            <Text style={[styles.detail, { color: muted, fontSize: small ? 13 : 14, lineHeight: small ? 19 : 21 }]}>{note}</Text>
          </View>
          {isCover ? (
            <View style={[styles.art, { width: artSize, height: artSize }]} pointerEvents="none" accessibilityElementsHidden>
              {step.art === 'folio'
                ? <TeacherFolio width={Math.round(artSize * 0.63)} paused />
                : <SignatureMotif seedKey="Biology" variant={step.art === 'school' ? 'admin-orbit' : 'weave'} fixed size={artSize} />}
            </View>
          ) : null}
        </View>
        <View style={styles.controls}>
          {step.actions.map((action, i) => {
            const selected = i === choice;
            const single = step.actions.length === 1;
            const actionName = selected && single ? 'Try again' : action.label;
            const darkButton = !single && !selected;
            const color = darkButton ? ink : surface;
            return (
              <Pressable key={action.label}
                accessibilityRole="button"
                accessibilityLabel={actionName + ', practice only'}
                accessibilityState={{ selected: !single && selected }}
                testID={'tour-try-' + i}
                onPress={() => onChoose(selected ? -1 : i)}
                style={({ pressed }) => [styles.action, {
                  paddingHorizontal: single ? 16 : 13,
                  backgroundColor: darkButton ? 'transparent' : ink,
                  borderColor: darkButton ? muted : ink,
                  opacity: pressed ? 0.72 : 1,
                }]}
              >
                <Text style={[styles.actionName, { color }]}>{actionName}</Text>
                <Icon name={selected ? single ? 'undo' : 'check' : action.icon} color={color} size={16} />
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
      <View style={[styles.row, styles.disclaimer]}>
        <Icon name="shield" size={15} color={colors.muted} />
        <Text style={[styles.note, { color: colors.muted }]}>Practice only. Nothing changes at school.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: components.coach.radius, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kicker: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.1, flexShrink: 1 },
  main: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 13 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.bold, letterSpacing: -0.8 },
  detail: { fontFamily: fonts.medium, marginTop: 6, letterSpacing: -0.15 },
  art: { justifyContent: 'center', alignItems: 'center' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  action: {
    flexDirection: 'row', borderRadius: 40, borderWidth: 1, gap: 8, alignItems: 'center',
    minHeight: 46, paddingVertical: 10, justifyContent: 'center', maxWidth: '100%',
  },
  actionName: { fontFamily: fonts.bold, fontSize: 13, flexShrink: 1, letterSpacing: -0.2 },
  disclaimer: { justifyContent: 'center', marginTop: 13 },
  note: { fontFamily: fonts.medium, fontSize: 12, flexShrink: 1, letterSpacing: -0.1 },
});
