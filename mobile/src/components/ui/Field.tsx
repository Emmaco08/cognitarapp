import {useGuideSection} from '../tour/GuideTargets';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import {
  EASE_CSS,
  EASE_JS,
  sampleOffsets,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { Icon } from './Icon';

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  labelRight?: React.ReactNode;
  icon?: string;
  isPassword?: boolean;
  invalid?: boolean;
  shakeNonce?: number;
  gateStyle?: boolean;
  mono?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputRef?: React.RefObject<TextInput>;
}

const SHAKE_OFFSETS = [0, 0.2, 0.4, 0.6, 0.8, 1] as const;
const SHAKE_VALUES = [0, -4, 4, -2, 2, 0] as const;

export const TextField: React.FC<FieldProps> = ({
  label,
  labelRight,
  icon,
  isPassword = false,
  invalid = false,
  shakeNonce = 0,
  gateStyle = false,
  mono = false,
  containerStyle,
  inputRef,
  multiline,
  value,
  ...rest
}) => {
  const { colors, reduceMotion } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const shakeProgress = useSharedValue(1);

  // Failed sign-ins clear the field. Never reveal the next password by accident.
  useEffect(() => {
    if (!isPassword || invalid || value === '') setRevealed(false);
  }, [isPassword, invalid, value]);

  useEffect(() => {
    if (!shakeNonce || reduceMotion) return;
    shakeProgress.value = 0;
    shakeProgress.value = withTiming(1, {
      duration: V11_DURATIONS.fieldShake,
      easing: EASE_JS,
    });
  }, [shakeNonce, reduceMotion, shakeProgress]);

  const shakeAnimStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: sampleOffsets(shakeProgress.value, SHAKE_OFFSETS, SHAKE_VALUES),
      },
    ],
  }));

  const radius = gateStyle ? components.field.loginRadius : components.field.radius;
  const borderWidth = invalid ? components.field.invalidBorder : components.field.border;
  const borderColor = invalid || focused ? colors.ink : colors.rule;
  const bg = invalid ? colors.paper : colors.wash;
  const iconColor = focused || invalid ? colors.ink : colors.muted;
  const hasValue = Boolean(value && String(value).length > 0);

  const region=useGuideSection();
  return (
    <View ref={region} collapsable={false} style={[styles.wrap, containerStyle]}>
      {label || labelRight ? (
        <View style={styles.labelRow}>
          {label ? <Text style={[styles.label, { color: colors.ink }]}>{label}</Text> : <View />}
          {labelRight}
        </View>
      ) : null}
      <Animated.View
        style={[
          styles.fieldBox,
          {
            backgroundColor: bg,
            borderColor,
            borderWidth,
            borderRadius: radius,
            minHeight: multiline ? 104 : components.field.minHeight,
            alignItems: multiline ? 'flex-start' : 'center',
            paddingVertical: multiline ? 12 : 0,
          },
          shakeAnimStyle,
        ]}
      >
        {icon ? (
          <View style={styles.leadingIcon}>
            <Icon name={icon} size={19} color={iconColor} />
          </View>
        ) : null}
        <TextInput
          {...rest}
          ref={inputRef}
          accessibilityLabel={rest.accessibilityLabel ?? label ?? rest.placeholder}
          accessibilityHint={rest.accessibilityHint ?? (invalid ? 'Invalid entry' : undefined)}
          value={value}
          multiline={multiline}
          secureTextEntry={isPassword ? !revealed : rest.secureTextEntry}
          placeholderTextColor={rest.placeholderTextColor ?? colors.placeholder}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: colors.ink,
              fontFamily: mono && hasValue ? fonts.monoMedium : fonts.medium,
              letterSpacing: mono && hasValue ? 0.9 : -0.2,
              textAlignVertical: multiline ? 'top' : 'center',
            },
          ]}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={styles.eyeBtn}
          >
            <Icon name={revealed ? 'eye-off' : 'eye'} size={20} color={colors.ink} />
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
};

export interface SelectFieldProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  containerStyle?: StyleProp<ViewStyle>;
}

export const SelectField: React.FC<SelectFieldProps> = ({
  label,
  value,
  options,
  onChange,
  containerStyle,
}) => {
  const { colors } = useTheme();
  const region=useGuideSection();
  return (
    <View ref={region} collapsable={false} style={[styles.wrap, containerStyle]}>
      <Text style={[styles.label, { color: colors.ink, marginBottom: 7 }]}>{label}</Text>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.selectChips}
      >
        {options.map((opt) => {
          const active = opt === value;
          return (
            <Pressable
              key={opt}
              onPress={() => onChange(opt)}
              accessibilityRole="radio"
              accessibilityLabel={`${label}, ${opt}`}
              accessibilityState={{ checked: active }}
              style={[
                styles.selectChip,
                {
                  backgroundColor: active ? colors.ink : colors.wash,
                  borderColor: active ? colors.ink : colors.rule,
                },
              ]}
            >
              <Text
                style={[
                  styles.selectChipText,
                  { color: active ? colors.paper : colors.ink },
                ]}
              >
                {opt}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

export const ToggleRow: React.FC<{
  title: string;
  subtitle?: string;
  value: boolean;
  onChange?: (next: boolean) => void;
  onValueChange?: (next: boolean) => void;
  disabled?: boolean;
  borderTop?: boolean;
  testID?: string;
}> = ({ title, subtitle, value, onChange, onValueChange, disabled = false, borderTop = false, testID }) => {
  const { colors, reduceMotion } = useTheme();
  const thumbX = useSharedValue(value ? 20 : 0);

  useEffect(() => {
    if (reduceMotion) {
      thumbX.value = value ? 20 : 0;
    } else {
      thumbX.value = withTiming(value ? 20 : 0, {
        duration: 300,
        easing: EASE_CSS,
      });
    }
  }, [value, reduceMotion, thumbX]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        const next = !value;
        onChange?.(next);
        onValueChange?.(next);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      testID={testID}
      style={[
        styles.toggleRow,
        borderTop ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
        { opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <View style={styles.toggleText}>
        <Text style={[styles.toggleTitle, { color: colors.ink }]}>{title}</Text>
        {subtitle ? <Text style={[styles.toggleSub, { color: colors.muted }]}>{subtitle}</Text> : null}
      </View>
      <View
        style={[
          styles.switchTrack,
          { backgroundColor: value ? colors.ink : colors.shade },
        ]}
      >
        <Animated.View
          style={[
            styles.switchThumb,
            { backgroundColor: colors.paper },
            thumbStyle,
          ]}
        />
      </View>
    </Pressable>
  );
};

export const SwitchRow = ToggleRow;

export const CheckboxRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
}> = ({ label, checked, onChange, testID }) => {
  const { colors, reduceMotion } = useTheme();
  const popVal = useSharedValue(1);

  useEffect(() => {
    if (checked && !reduceMotion) {
      // Exact V11 `.briefFoot input:checked { animation: pop .32s var(--ease) }`
      popVal.value = 0;
      popVal.value = withTiming(1, { duration: 320, easing: EASE_CSS });
    } else {
      popVal.value = 1;
    }
  }, [checked, reduceMotion, popVal]);

  const boxAnim = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.8 * popVal.value,
    transform: [{ scale: 0.84 + 0.16 * popVal.value }],
  }));

  return (
    <Pressable
      onPress={() => onChange(!checked)}
      hitSlop={{ top: 11, bottom: 11, left: 0, right: 0 }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      testID={testID}
      style={styles.checkRow}
    >
      <Animated.View
        style={[
          styles.checkBox,
          {
            backgroundColor: checked ? colors.ink : 'transparent',
            borderColor: checked ? colors.ink : colors.muted,
          },
          boxAnim,
        ]}
      >
        {checked ? <Icon name="check" size={14} color={colors.paper} strokeWidth={2.5} /> : null}
      </Animated.View>
      <Text style={[styles.checkLabel, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 14,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    letterSpacing: -0.15,
  },
  fieldBox: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 10,
  },
  leadingIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 16,
    minHeight: 48,
    paddingVertical: 8,
    ...(typeof window !== 'undefined' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  eyeBtn: {
    width: 44,
    minHeight: 44,
    marginRight: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectChips: {
    gap: 8,
    paddingVertical: 2,
  },
  selectChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectChipText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    letterSpacing: -0.15,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 65,
    paddingVertical: 12,
    gap: 12,
  },
  toggleText: {
    flex: 1,
    minWidth: 0,
  },
  toggleTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    letterSpacing: -0.25,
    lineHeight: 20,
  },
  toggleSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    marginVertical: 12,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkLabel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
  },
});
