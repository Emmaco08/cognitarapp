import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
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
    } else if (c.val.includes('e') || c.val.length === 1 || (c.val.length === 2 && c.val[0] === '-')) {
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

const STANDARD_KEYS = ['C', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '='];
const SCI_KEYS = ['√', 'x²', 'sin', 'cos', 'tan', 'log', 'π'];

export const CalculatorSheet: React.FC<{
  visible: boolean;
  scientific?: boolean;
  onClose: () => void;
}> = ({ visible, scientific = false, onClose }) => {
  const { colors } = useTheme();
  const [state, setState] = useState<CalcState>(() => createInitialCalcState());

  const press = (k: string) => {
    setState((prev) => applyCalcKey(prev, k));
  };

  return (
    <BottomSheet
      visible={visible}
      title={scientific ? 'Calculator · DEG' : 'Calculator'}
      onClose={onClose}
    >
      <View style={[styles.displayBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Text numberOfLines={1} style={[styles.expression, { color: colors.muted }]}>
          {state.error ? 'Cannot divide by zero' : state.eq || state.terms.join(' ') || ' '}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.value, { color: colors.ink }]}
          testID="calc-display"
        >
          {state.error ? 'Error' : state.val}
        </Text>
      </View>

      {scientific ? (
        <View style={styles.sciRow}>
          {SCI_KEYS.map((k) => (
            <Pressable
              key={k}
              onPress={() => press(k)}
              style={({ pressed }) => [
                styles.sciKey,
                { backgroundColor: colors.wash, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={[styles.sciText, { color: colors.ink }]}>{k}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.keypad}>
        {STANDARD_KEYS.map((k, idx) => {
          const isEquals = k === '=';
          const isOp = idx % 4 === 3 && !isEquals;
          const isFn = idx < 4 && !isOp;
          const engaged = isOp && state.fresh && state.terms[state.terms.length - 1] === k;

          const bg = isEquals || engaged ? colors.ink : isFn || isOp ? colors.shade : colors.wash;
          const fg = isEquals || engaged ? colors.paper : colors.ink;

          return (
            <Pressable
              key={k}
              onPress={() => press(k)}
              accessibilityRole="button"
              accessibilityLabel={k}
              style={({ pressed }) => [
                styles.keyBtn,
                {
                  backgroundColor: bg,
                  transform: [{ scale: pressed ? 0.93 : 1 }],
                },
              ]}
            >
              <Text style={[styles.keyText, { color: fg }]}>{k}</Text>
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  displayBox: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 12,
    alignItems: 'flex-end',
  },
  expression: {
    fontFamily: fonts.monoRegular,
    fontSize: 13,
    minHeight: 19,
  },
  value: {
    fontFamily: fonts.monoBold,
    fontSize: 38,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  sciRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  sciKey: {
    flex: 1,
    minHeight: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sciText: {
    fontFamily: fonts.monoMedium,
    fontSize: 12.5,
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  keyBtn: {
    width: '23%',
    flexGrow: 1,
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontFamily: fonts.bold,
    fontSize: 20,
  },
});
