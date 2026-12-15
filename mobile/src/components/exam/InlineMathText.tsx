import React from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View } from 'react-native';
import { fonts } from '../../theme/tokens';

const GREEK_AND_SYMBOLS: Array<[RegExp, string]> = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\theta\b/g, 'θ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\pi\b/g, 'π'],
  [/\\sigma\b/g, 'σ'],
  [/\\omega\b/g, 'ω'],
  [/\\Omega\b/g, 'Ω'],
  [/\\infty\b/g, '∞'],
  [/\\pm\b/g, '±'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, '÷'],
  [/\\neq\b|\\ne\b/g, '≠'],
  [/\\leq\b|\\le\b/g, '≤'],
  [/\\geq\b|\\ge\b/g, '≥'],
  [/\\approx\b/g, '≈'],
  [/\\rightarrow\b|\\to\b/g, '→'],
  [/\\rightleftharpoons\b/g, '⇌'],
  [/\\degree\b|\^\{\\circ\}|\^\\circ/g, '°'],
  [/\\text\{([^}]*)\}/g, '$1'],
  [/\\mathrm\{([^}]*)\}/g, '$1'],
];

const SUP_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  n: 'ⁿ', i: 'ⁱ', x: 'ˣ',
};

const SUB_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
};

function toSuperscript(s: string): string {
  return s
    .split('')
    .map((ch) => SUP_MAP[ch] ?? ch)
    .join('');
}

function toSubscript(s: string): string {
  return s
    .split('')
    .map((ch) => SUB_MAP[ch] ?? ch)
    .join('');
}

export function formatFormulaInline(expr: string): string {
  let out = expr.trim();

  // Chemistry \ce{...}
  out = out.replace(/\\ce\{([^}]+)\}/g, (_, chem: string) => {
    let c = chem
      .replace(/->/g, '→')
      .replace(/<=>/g, '⇌')
      .replace(/([A-Za-z\)])(\d+)/g, (_m, el, num) => el + toSubscript(num))
      .replace(/\^(\d*[+-])/g, (_m, charge) => toSuperscript(charge));
    return c;
  });

  // Fractions \frac{a}{b}
  out = out.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)');
  // Square roots \sqrt{a}
  out = out.replace(/\\sqrt\{([^}]+)\}/g, '√($1)');
  out = out.replace(/\\sqrt\[([^\]]+)\]\{([^}]+)\}/g, (_m, n, v) => `${toSuperscript(n)}√(${v})`);

  for (const [pattern, sym] of GREEK_AND_SYMBOLS) {
    out = out.replace(pattern, sym);
  }

  // Superscripts & subscripts
  out = out.replace(/\^\{([^}]+)\}/g, (_, inner) => toSuperscript(inner));
  out = out.replace(/\^([0-9+\-n])/g, (_, inner) => toSuperscript(inner));
  out = out.replace(/_\{([^}]+)\}/g, (_, inner) => toSubscript(inner));
  out = out.replace(/_([0-9+\-])/g, (_, inner) => toSubscript(inner));

  // Strip leftover braces or stray backslashes for clean reading
  out = out.replace(/\\left|\\right/g, '').replace(/[{}]/g, '');
  return out;
}

export interface MathSegment {
  type: 'text' | 'math' | 'displayMath';
  content: string;
}

export function parseMathSegments(raw: string): MathSegment[] {
  const input = String(raw ?? '');
  if (!input) return [];

  const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\ce\{[^}]+\})/g;
  const segments: MathSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'displayMath', content: formatFormulaInline(token.slice(2, -2)) });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ type: 'displayMath', content: formatFormulaInline(token.slice(2, -2)) });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'math', content: formatFormulaInline(token.slice(1, -1)) });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ type: 'math', content: formatFormulaInline(token.slice(2, -2)) });
    } else {
      segments.push({ type: 'math', content: formatFormulaInline(token) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIndex) });
  }

  return segments;
}

export const InlineMathText: React.FC<{
  text: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}> = ({ text, style, numberOfLines }) => {
  const segments = parseMathSegments(text);
  const hasDisplay = segments.some((s) => s.type === 'displayMath');

  if (!hasDisplay) {
    return (
      <Text style={style} numberOfLines={numberOfLines}>
        {segments.map((seg, idx) =>
          seg.type === 'math' ? (
            <Text key={idx} style={styles.inlineMath}>
              {seg.content}
            </Text>
          ) : (
            <React.Fragment key={idx}>{seg.content}</React.Fragment>
          )
        )}
      </Text>
    );
  }

  return (
    <View style={styles.blockWrap}>
      {segments.map((seg, idx) => {
        if (seg.type === 'displayMath') {
          return (
            <Text key={idx} style={[style, styles.displayMath]}>
              {seg.content}
            </Text>
          );
        }
        return (
          <Text key={idx} style={[style, seg.type === 'math' ? styles.inlineMath : null]}>
            {seg.content}
          </Text>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  blockWrap: {
    gap: 6,
  },
  inlineMath: {
    fontFamily: fonts.serif,
    letterSpacing: 0.1,
  },
  displayMath: {
    fontFamily: fonts.serif,
    textAlign: 'center',
    paddingVertical: 6,
  },
});
