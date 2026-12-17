import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { EASE_JS, RiseView, sampleOffsets } from '../../motion/v11Motion';
import { BottomSheet } from '../ui/BottomSheet';

export interface CalcState {
  terms: string[];
  val: string;
  fresh: boolean;
  eq: string;
  error: boolean;
}

export function createInitialCalcState(): CalcState {
  return { terms: [], val: '0', fresh: false, eq: '', error: false };
}

function normalise(n: number): string {
  return String(+n.toPrecision(12));
}

export function computeCalcTerms(terms: string[]): number {
  let total = 0;
  let value = Number(terms[0] ?? 0);
  for (let j = 1; j < terms.length; j += 2) {
    const b = Number(terms[j + 1] ?? 0);
    switch (terms[j]) {
      case '×':
        value *= b;
        break;
      case '÷':
        value /= b;
        break;
      case '+':
        total += value;
        value = b;
        break;
      case '−':
        total += value;
        value = -b;
        break;
    }
  }
  return total + value;
}

export function applyCalcKey(prev: CalcState, key: string): CalcState {
  const c: CalcState = {
    terms: [...prev.terms],
    val: prev.val,
    fresh: prev.fresh,
    eq: prev.eq,
    error: prev.error,
  };

  if (key === 'C' || c.error) {
    const reset = createInitialCalcState();
    if (key === 'C') return reset;
    Object.assign(c, reset);
  }

  const num = Number(c.val);
  const angle = (num * Math.PI) / 180;
  const sci: Record<string, number> = {
    '√': Math.sqrt(num),
    'x²': num * num,
    sin: Math.sin(angle),
    cos: Math.cos(angle),
    tan: Math.abs(Math.cos(angle)) < 1e-13 ? NaN : Math.tan(angle),
    log: Math.log10(num),
    'π': Math.PI,
  };

  if (Object.prototype.hasOwnProperty.call(sci, key)) {
    const y = sci[key];
    if (!Number.isFinite(y)) {
      return { ...c, error: true };
    }
    return {
      ...c,
      val: normalise(Math.abs(y) < 1e-14 ? 0 : y),
      fresh: false,
      eq: '',
    };
  }

  if (key === '=') {
    if (!c.terms.length || c.fresh) return c;
    const expr = [...c.terms, c.val];
    const n = computeCalcTerms(expr);
    if (!Number.isFinite(n)) {
      return { ...c, error: true };
    }
    return {
      terms: [],
      val: normalise(n),
      fresh: true,
      eq: `${expr.join(' ')} =`,
      error: false,
    };
  }

  if (['+', '−', '×', '÷'].includes(key)) {
    if (c.fresh && c.terms.length) {
      c.terms[c.terms.length - 1] = key;
    } else if (c.terms.length < 80) {
      c.terms.push(c.val, key);
    }
    c.eq = '';
    c.fresh = true;
    return c;
  }

  if (key === '±') {
    c.val = c.val.startsWith('-') ? c.val.slice(1) : `-${c.val}`;
    c.eq = '';
    c.fresh = false;
    return c;
  }

  if (key === '%') {
    const last = c.terms[c.terms.length - 1];
    const base = ['+', '−'].includes(last) ? computeCalcTerms(c.terms.slice(0, -1)) : 1;
    c.val = normalise((Number(c.val) / 100) * base);
    c.eq = '';
    c.fresh = false;
    return c;
  }

  if (key === '⌫') {
    if (c.fresh && c.terms.length) {
      c.terms.pop();
      c.val = c.terms.pop() ?? '0';
    } else if (
      c.val.includes('e') ||
      c.val.length === 1 ||
      (c.val.length === 2 && c.val[0] === '-')
    ) {
      c.val = '0';
    } else {
      c.val = c.val.slice(0, -1);
    }
    c.eq = '';
    c.fresh = false;
    return c;
  }

  if (/^[0-9.]$/.test(key)) {
    if (c.fresh || c.val.includes('e')) c.val = '0';
    c.eq = '';
    c.fresh = false;
    if (c.val.length < 13 && !(key === '.' && c.val.includes('.'))) {
      c.val = (key !== '.' ? c.val.replace(/^(-?)0$/, '$1') : c.val) + key;
    }
    return c;
  }

  return c;
}

// Explicit rows keep the operator column aligned even on 320dp screens.
// Percentage widths plus a fixed gap can otherwise wrap the fourth key.
const STANDARD_ROWS = [
  ['C', '±', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['0', '.', '⌫', '='],
];
const SCI_KEYS = ['√', 'x²', 'sin', 'cos', 'tan', 'log', 'π'];
const SCI_ROWS = [SCI_KEYS.slice(0, 4), SCI_KEYS.slice(4)];

// Exact SVG paths from pocket.js lines 81-91
const KEY_SVG_PATHS: Record<string, { d: string; strokeWidth: number; size: number }> = {
  '⌫': { d: 'M8.5 5H21.5V19H8.5L2 12Z M11 9L17 15M17 9L11 15', strokeWidth: 1.6, size: 24 },
  '÷': { d: 'M4 12H20M12 5.5h.01M12 18.5h.01', strokeWidth: 2.1, size: 25 },
  '×': { d: 'M6 6L18 18M18 6L6 18', strokeWidth: 2.1, size: 25 },
  '−': { d: 'M4.5 12H19.5', strokeWidth: 2.1, size: 25 },
  '+': { d: 'M4.5 12H19.5M12 4.5V19.5', strokeWidth: 2.1, size: 25 },
  '=': { d: 'M4 8.5H20M4 15.5H20', strokeWidth: 2.2, size: 29 },
  '±': { d: 'M6 9H18M12 3V15M6 20H18', strokeWidth: 2.0, size: 23 },
};

const CalcKeyButton: React.FC<{
  k: string;
  rowDelay: number;
  visible: boolean;
  keyHeight: number;
  bg: string;
  fg: string;
  isOp: boolean;
  isFn: boolean;
  engaged: boolean;
  ink: string;
  paper: string;
  rule: string;
  reduceMotion: boolean;
  onPress: (key: string) => void;
}> = ({
  k,
  rowDelay,
  visible,
  keyHeight,
  bg,
  fg,
  isOp,
  isFn,
  engaged,
  ink,
  paper,
  rule,
  reduceMotion,
  onPress,
}) => {
  const pulse = useSharedValue(1);
  const glyph = KEY_SVG_PATHS[k];

  const keyAnim = useAnimatedStyle(() => {
    const p = pulse.value;
    const sc = p >= 1 ? 1 : sampleOffsets(p, [0, 0.55, 1], [0.89, 1.025, 1]);
    return { transform: [{ scale: sc }] };
  });

  const handlePress = () => {
    if (!reduceMotion) {
      pulse.value = 0;
      pulse.value = withTiming(1, { duration: 220, easing: EASE_JS });
    }
    onPress(k);
  };

  return (
    <RiseView
      y={15}
      duration={480}
      delay={rowDelay}
      curve="css"
      triggerKey={visible ? 'open' : 'closed'}
      style={styles.keyCell}
    >
      <Animated.View style={keyAnim}>
        <Pressable
          onPress={handlePress}
          accessibilityRole="button"
          accessibilityLabel={k}
          style={({ pressed }) => [
            styles.keyBtn,
            {
              height: keyHeight,
              backgroundColor: pressed ? ink : bg,
              borderWidth: isOp && !engaged ? 1 : 0,
              borderColor: rule,
            },
          ]}
        >
          {({ pressed }) => {
            const activeFg = pressed ? paper : fg;
            if (glyph) {
              return (
                <Svg
                  width={glyph.size}
                  height={glyph.size}
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <Path
                    d={glyph.d}
                    stroke={activeFg}
                    strokeWidth={glyph.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              );
            }
            return (
              <Text
                style={[
                  styles.keyText,
                  {
                    color: activeFg,
                    fontSize: isFn ? 20 : 25,
                  },
                ]}
              >
                {k}
              </Text>
            );
          }}
        </Pressable>
      </Animated.View>
    </RiseView>
  );
};

export const CalculatorSheet: React.FC<{
  visible: boolean;
  scientific?: boolean;
  onClose: () => void;
}> = ({ visible, scientific = false, onClose }) => {
  const { colors, reduceMotion, isShortHeight, width, edge } = useTheme();
  const [state, setState] = useState<CalcState>(() => createInitialCalcState());
  const valY = useSharedValue(0);
  const valOp = useSharedValue(1);

  const press = (k: string) => {
    setState((prev) => applyCalcKey(prev, k));
    if (k === '=' && !reduceMotion) {
      valY.value = 12;
      valOp.value = 0.15;
      valY.value = withTiming(0, { duration: 340, easing: EASE_JS });
      valOp.value = withTiming(1, { duration: 340, easing: EASE_JS });
    }
  };

  const displayAnim = useAnimatedStyle(() => ({
    opacity: valOp.value,
    transform: [{ translateY: valY.value }],
  }));

  const compact = scientific && isShortHeight;
  const keyHeight = compact ? 44 : isShortHeight ? 48 : 60;
  const sheetWidth = width - 16 - 2 * Math.max(16, edge - 2);
  const scienceRows = sheetWidth < 7 * 44 + 6 * 4 ? SCI_ROWS : [SCI_KEYS];

  return (
    <BottomSheet
      visible={visible}
      title={scientific ? 'Calculator · DEG' : 'Calculator'}
      onClose={onClose}
    >
      {/* Clean borderless screenNum display matching student.css lines 234-237 */}
      <View style={[styles.screenNum, compact && styles.compactScreen]}>
        <Text numberOfLines={1} style={[styles.expression, { color: colors.muted }]}>
          {state.error ? 'Invalid calculation' : state.eq || state.terms.join(' ') || ' '}
        </Text>
        <Animated.Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.value,
            {
              color: colors.ink,
              fontSize: isShortHeight ? 46 : 54,
              lineHeight: isShortHeight ? 54 : 64,
            },
            displayAnim,
          ]}
          testID="calc-display"
        >
          {state.error ? 'Error' : state.val}
        </Animated.Text>
      </View>

      {scientific ? (
        <View style={styles.science}>
          {scienceRows.map((row) => (
            <View key={row[0]} style={styles.sciRow}>
              {row.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={k}
                  onPress={() => press(k)}
                  style={({ pressed }) => [
                    styles.sciKey,
                    {
                      backgroundColor: colors.wash,
                      transform: [{ scale: pressed && !reduceMotion ? 0.92 : 1 }],
                    },
                  ]}
                >
                  <Text style={[styles.sciText, { color: colors.ink }]}>{k}</Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : null}

      {/* Exact 4-column pill keypad matching student.css lines 238-249 & M039 row stagger */}
      <View style={[styles.keypad, compact && styles.compactPad]}>
        {STANDARD_ROWS.map((row, rowIdx) => (
          <View key={row[0]} style={styles.keyRow}>
            {row.map((k, column) => {
              const isEquals = k === '=';
              const isOp = column === 3 && !isEquals;
              const isFn = rowIdx === 0 && !isOp;
              const engaged = isOp && state.fresh && state.terms[state.terms.length - 1] === k;

              const bg =
                isEquals || engaged
                  ? colors.ink
                  : isOp
                  ? 'transparent'
                  : isFn
                  ? colors.shade
                  : colors.wash;
              const fg = isEquals || engaged ? colors.paper : colors.ink;

              return (
                <CalcKeyButton
                  key={k}
                  k={k}
                  rowDelay={rowIdx * 40}
                  visible={visible}
                  keyHeight={keyHeight}
                  bg={bg}
                  fg={fg}
                  isOp={isOp}
                  isFn={isFn}
                  engaged={engaged}
                  ink={colors.ink}
                  paper={colors.paper}
                  rule={colors.rule}
                  reduceMotion={reduceMotion}
                  onPress={press}
                />
              );
            })}
          </View>
        ))}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  screenNum: {
    paddingTop: 12,
    paddingBottom: 16,
    paddingHorizontal: 7,
    alignItems: 'flex-end',
  },
  expression: {
    fontFamily: fonts.monoMedium,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: -0.6,
    minHeight: 24,
  },
  value: {
    fontFamily: fonts.semibold,
    letterSpacing: -3.0,
    fontVariant: ['tabular-nums'],
    paddingRight: 2,
  },
  compactScreen: {
    paddingTop: 0,
    paddingBottom: 8,
  },
  science: {
    gap: 5,
    marginBottom: 7,
  },
  sciRow: {
    flexDirection: 'row',
    gap: 4,
  },
  sciKey: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sciText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  keypad: {
    gap: 9,
  },
  compactPad: {
    gap: 6,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 9,
  },
  keyCell: {
    flex: 1,
    minWidth: 0,
  },
  keyBtn: {
    width: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontFamily: fonts.semibold,
    letterSpacing: -0.8,
  },
});
