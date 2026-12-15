import { applyCalcKey, createInitialCalcState } from '../src/components/exam/CalculatorSheet';
import { formatFormulaInline, parseMathSegments } from '../src/components/exam/InlineMathText';
import { formatExamClock } from '../app/(student)/sit';

describe('Exam Calculator, Inline Math/Chemistry, and Clock Formatting', () => {
  test('No-history calculator obeys operator precedence and handles divide-by-zero cleanly', () => {
    let st = createInitialCalcState();
    for (const k of ['2', '+', '3', '×', '4', '=']) {
      st = applyCalcKey(st, k);
    }
    expect(st.val).toBe('14');
    expect(st.error).toBe(false);

    // Divide by zero -> Error state -> next digit recovers cleanly
    st = createInitialCalcState();
    for (const k of ['9', '÷', '0', '=']) {
      st = applyCalcKey(st, k);
    }
    expect(st.error).toBe(true);
    st = applyCalcKey(st, '5');
    expect(st.error).toBe(false);
    expect(st.val).toBe('5');
  });

  test('Scientific DEG mode computes trig, roots, and powers accurately', () => {
    let st = createInitialCalcState();
    st = applyCalcKey(st, '3');
    st = applyCalcKey(st, '0');
    st = applyCalcKey(st, 'sin');
    expect(Number(st.val)).toBeCloseTo(0.5, 6);

    st = createInitialCalcState();
    st = applyCalcKey(st, '1');
    st = applyCalcKey(st, '6');
    st = applyCalcKey(st, '√');
    expect(st.val).toBe('4');
  });

  test('InlineMathText converts KaTeX and mhchem expressions into crisp native symbols', () => {
    expect(formatFormulaInline('\\frac{x^2 + 1}{2}')).toBe('(x² + 1)/(2)');
    expect(formatFormulaInline('\\sqrt{16} \\pm 2')).toBe('√(16) ± 2');
    expect(formatFormulaInline('\\ce{2H2 + O2 -> 2H2O}')).toBe('2H₂ + O₂ → 2H₂O');

    const segs = parseMathSegments('Solve $3x^2 - 12 = 0$ for $\\pi$.');
    expect(segs).toEqual([
      { type: 'text', content: 'Solve ' },
      { type: 'math', content: '3x² - 12 = 0' },
      { type: 'text', content: ' for ' },
      { type: 'math', content: 'π' },
      { type: 'text', content: '.' },
    ]);
  });

  test('Exam timer formats mm:ss and hh:mm:ss cleanly', () => {
    expect(formatExamClock(0)).toBe('00:00');
    expect(formatExamClock(59)).toBe('00:59');
    expect(formatExamClock(905)).toBe('15:05');
    expect(formatExamClock(7200)).toBe('02:00:00');
  });
});
