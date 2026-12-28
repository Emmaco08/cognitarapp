import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';

const HTML_ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&times;': '×',
  '&divide;': '÷',
  '&plusmn;': '±',
  '&pm;': '±',
  '&minus;': '-',
  '&ndash;': '-',
  '&mdash;': '-',
  '&middot;': '·',
  '&bull;': '•',
  '&deg;': '°',
  '&le;': '≤',
  '&leq;': '≤',
  '&ge;': '≥',
  '&geq;': '≥',
  '&ne;': '≠',
  '&neq;': '≠',
  '&approx;': '≈',
  '&equiv;': '≡',
  '&infin;': '∞',
  '&radic;': '√',
  '&sum;': '∑',
  '&prod;': '∏',
  '&int;': '∫',
  '&part;': '∂',
  '&nabla;': '∇',
  '&perp;': '⊥',
  '&ang;': '∠',
  '&there4;': '∴',
  '&isin;': '∈',
  '&notin;': '∉',
  '&cup;': '∪',
  '&cap;': '∩',
  '&sub;': '⊂',
  '&sube;': '⊆',
  '&sup;': '⊃',
  '&supe;': '⊇',
  '&empty;': '∅',
  '&rarr;': '→',
  '&larr;': '←',
  '&harr;': '↔',
  '&rArr;': '⇒',
  '&hArr;': '⇔',
  '&alpha;': 'α',
  '&beta;': 'β',
  '&gamma;': 'γ',
  '&delta;': 'δ',
  '&epsilon;': 'ε',
  '&theta;': 'θ',
  '&lambda;': 'λ',
  '&mu;': 'μ',
  '&micro;': 'μ',
  '&pi;': 'π',
  '&rho;': 'ρ',
  '&sigma;': 'σ',
  '&tau;': 'τ',
  '&phi;': 'φ',
  '&omega;': 'ω',
  '&Gamma;': 'Γ',
  '&Delta;': 'Δ',
  '&Theta;': 'Θ',
  '&Lambda;': 'Λ',
  '&Pi;': 'Π',
  '&Sigma;': 'Σ',
  '&Phi;': 'Φ',
  '&Omega;': 'Ω',
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
};

const LATEX_SYMBOLS: Record<string, string> = {
  // Lowercase Greek
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ϵ',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  varpi: 'ϖ',
  rho: 'ρ',
  varrho: 'ϱ',
  sigma: 'σ',
  varsigma: 'ς',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'ϕ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  // Uppercase Greek
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  // Arithmetic & binary operators
  pm: '±',
  mp: '∓',
  times: '×',
  div: '÷',
  cdot: '·',
  ast: '∗',
  star: '⋆',
  circ: '∘',
  bullet: '•',
  oplus: '⊕',
  ominus: '⊖',
  otimes: '⊗',
  // Relations
  neq: '≠',
  ne: '≠',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  ll: '≪',
  gg: '≫',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  simeq: '≃',
  cong: '≅',
  propto: '∝',
  mid: '|',
  // Geometry, calculus, logic & sets
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  angle: '∠',
  measuredangle: '∡',
  triangle: '△',
  perp: '⊥',
  parallel: '∥',
  therefore: '∴',
  because: '∵',
  forall: '∀',
  exists: '∃',
  nexists: '∄',
  neg: '¬',
  lnot: '¬',
  land: '∧',
  lor: '∨',
  in: '∈',
  notin: '∉',
  ni: '∋',
  subset: '⊂',
  subseteq: '⊆',
  supset: '⊃',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  setminus: '∖',
  emptyset: '∅',
  varnothing: '∅',
  aleph: 'ℵ',
  hbar: 'ℏ',
  ell: 'ℓ',
  // Arrows & degrees
  rightarrow: '→',
  to: '→',
  longrightarrow: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  implies: '⇒',
  Leftarrow: '⇐',
  Leftrightarrow: '⇔',
  iff: '⇔',
  mapsto: '↦',
  uparrow: '↑',
  downarrow: '↓',
  rightleftharpoons: '⇌',
  degree: '°',
  prime: '′',
  dots: '…',
  ldots: '…',
  cdots: '⋯',
  vdots: '⋮',
  ddots: '⋱',
  quad: '  ',
  qquad: '    ',
  space: ' ',
};

const NAMED_MATH_OPERATORS = new Set([
  'sin',
  'cos',
  'tan',
  'csc',
  'sec',
  'cot',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'lg',
  'det',
  'dim',
  'ker',
  'gcd',
  'lcm',
  'max',
  'min',
  'sup',
  'inf',
  'exp',
  'arg',
  'deg',
  'mod',
  'bmod',
]);

const BIG_OPERATORS: Record<string, { symbol: string; limitsBelowAbove: boolean }> = {
  sum: { symbol: '∑', limitsBelowAbove: true },
  prod: { symbol: '∏', limitsBelowAbove: true },
  lim: { symbol: 'lim', limitsBelowAbove: true },
  int: { symbol: '∫', limitsBelowAbove: false },
  oint: { symbol: '∮', limitsBelowAbove: false },
};

const BLACKBOARD_BOLD: Record<string, string> = {
  N: 'ℕ',
  Z: 'ℤ',
  Q: 'ℚ',
  R: 'ℝ',
  C: 'ℂ',
};

// Strictly BMP Unicode superscripts/subscripts with universal Android & iOS font coverage
const SUP_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  f: 'ᶠ',
  g: 'ᵍ',
  h: 'ʰ',
  i: 'ⁱ',
  j: 'ʲ',
  k: 'ᵏ',
  l: 'ˡ',
  m: 'ᵐ',
  n: 'ⁿ',
  o: 'ᵒ',
  p: 'ᵖ',
  r: 'ʳ',
  s: 'ˢ',
  t: 'ᵗ',
  u: 'ᵘ',
  v: 'ᵛ',
  w: 'ʷ',
  x: 'ˣ',
  y: 'ʸ',
  z: 'ᶻ',
  A: 'ᴬ',
  B: 'ᴮ',
  D: 'ᴰ',
  E: 'ᴱ',
  G: 'ᴳ',
  H: 'ᴴ',
  I: 'ᴵ',
  J: 'ᴶ',
  K: 'ᴷ',
  L: 'ᴸ',
  M: 'ᴹ',
  N: 'ᴺ',
  O: 'ᴼ',
  P: 'ᴾ',
  R: 'ᴿ',
  T: 'ᵀ',
  U: 'ᵁ',
  V: 'ⱽ',
  W: 'ᵂ',
};

const SUB_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

const DOUBLE_ESCAPED_COMMANDS_RE = new RegExp(
  '(?<!\\\\)\\\\\\\\(' +
    [
      'begin',
      'end',
      'frac',
      'dfrac',
      'tfrac',
      'sqrt',
      'binom',
      'ce',
      'text',
      'mathrm',
      'mathbf',
      'mathit',
      'mathbb',
      'mathcal',
      'left',
      'right',
      'vec',
      'overline',
      'underline',
      'hat',
      'bar',
      'sum',
      'prod',
      'int',
      'oint',
      'lim',
      ...Array.from(NAMED_MATH_OPERATORS),
      ...Object.keys(LATEX_SYMBOLS),
    ].join('|') +
    ')\\b',
  'g'
);

type MatrixVariant = 'pmatrix' | 'bmatrix' | 'vmatrix' | 'Bmatrix' | 'matrix' | 'cases';

const MATRIX_ENV_SET = new Set<string>([
  'pmatrix',
  'bmatrix',
  'vmatrix',
  'Bmatrix',
  'matrix',
  'cases',
]);

function canEncodePureSup(s: string): boolean {
  if (!s || s.length > 4) return false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch !== ' ' && !(ch in SUP_MAP)) return false;
  }
  return true;
}

function canEncodePureSub(s: string): boolean {
  if (!s || s.length > 4) return false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch !== ' ' && !(ch in SUB_MAP)) return false;
  }
  return true;
}

function toSuperscript(s: string): string {
  if (s === '°' || s === '\\circ') return '°';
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

/**
 * Pre-normalize HTML entities/tags and double-escaped LaTeX commands without
 * corrupting `\\` matrix row breaks.
 */
export function preNormalizeMathInput(raw: string): string {
  let s = String(raw ?? '');
  if (!s) return '';

  // Fast exit if plain ASCII prose with no `\`, `<`, `&`, `$`, `^`, `_`
  if (!/[\\<&$^_]/.test(s)) return s;

  // HTML line breaks & scripts
  if (s.includes('<')) {
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, '^{$1}')
      .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, '_{$1}')
      .replace(/<\/?(?:p|span|b|strong|i|em|div)\b[^>]*>/gi, '');
  }

  // Named & numeric HTML entities
  if (s.includes('&')) {
    s = s.replace(/&[A-Za-z0-9#]+;/g, (entity) => {
      if (entity in HTML_ENTITY_MAP) return HTML_ENTITY_MAP[entity];
      if (/^&#x[0-9a-f]+;$/i.test(entity)) {
        const code = parseInt(entity.slice(3, -1), 16);
        return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity;
      }
      if (/^&#[0-9]+;$/.test(entity)) {
        const code = parseInt(entity.slice(2, -1), 10);
        return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity;
      }
      return entity;
    });
  }

  // Double-escaped LaTeX normalization (`\\begin` -> `\begin`, `\\\\` row sep -> `\\ `)
  if (s.includes('\\\\')) {
    if (/\\\\begin\{/.test(s)) {
      s = s.replace(/\\\\\\\\/g, '\\\\ ');
    }
    s = s.replace(DOUBLE_ESCAPED_COMMANDS_RE, '\\$1');
    // Double-escaped display/inline math delimiters `\\(` `\\)`
    s = s.replace(/\\\\(\(|\))/g, '\\$1');
    if (!/\\begin\{/.test(s)) {
      s = s.replace(/\\\\(\[|\])/g, '\\$1');
    }
  }

  return s;
}

/**
 * Fast predicate checking whether a string contains LaTeX, KaTeX, mhchem,
 * matrix environments, HTML sup/sub/entities, or braced super/subscripts.
 */
const QUICK_MATH_DETECTOR_RE =
  /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\$)(?!\d+\s+[A-Za-z]{2,}[\s\S]*?\$\d)(?:\\\$|[^$])+?\$|\\begin\{(?:pmatrix|bmatrix|vmatrix|Bmatrix|matrix|cases|aligned|array)\}|\\(?:ce|frac|dfrac|tfrac|sqrt|binom|vec|overline|underline|hat|bar|sum|prod|int|oint|lim|alpha|beta|gamma|delta|Delta|epsilon|varepsilon|theta|lambda|mu|pi|rho|sigma|Sigma|tau|phi|Phi|omega|Omega|infty|pm|mp|times|div|cdot|neq|ne|leq|le|geq|ge|approx|equiv|perp|parallel|angle|triangle|therefore|because|subset|subseteq|cup|cap|in|notin|partial|nabla|rightarrow|to|Rightarrow|Leftrightarrow|rightleftharpoons|degree|mathbb)\b|<(?:sup|sub)\b|&(?:times|divide|plusmn|le|leq|ge|geq|ne|neq|deg|alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|omega|Delta|Omega|infin|radic|rarr|harr);|[A-Za-z0-9)\]}](?:\^\{[^}]+\}|_\{[^}]+\})/;

export function containsMathMarkup(text?: string | null): boolean {
  if (!text) return false;
  return QUICK_MATH_DETECTOR_RE.test(text) || /[a-zA-Z0-9)]\^-?\d/.test(text);
}

function readBalancedBraces(
  s: string,
  openIndex: number,
  openCh = '{',
  closeCh = '}'
): { content: string; endIndex: number } | null {
  if (openIndex >= s.length || s[openIndex] !== openCh) return null;
  let depth = 1;
  let i = openIndex + 1;
  while (i < s.length && depth > 0) {
    if (s[i] === '\\' && i + 1 < s.length) {
      i += 2;
      continue;
    }
    if (s[i] === openCh) depth++;
    else if (s[i] === closeCh) depth--;
    i++;
  }
  const endContent = depth === 0 ? i - 1 : s.length;
  return {
    content: s.slice(openIndex + 1, endContent),
    endIndex: i,
  };
}

function skipSpaces(s: string, pos: number): number {
  let i = pos;
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  return i;
}

function readLatexArg(s: string, pos: number): { content: string; nextPos: number } {
  const i = skipSpaces(s, pos);
  if (i >= s.length) return { content: '', nextPos: i };
  if (s[i] === '{') {
    const grp = readBalancedBraces(s, i, '{', '}');
    if (grp) return { content: grp.content, nextPos: grp.endIndex };
  }
  if (s[i] === '\\') {
    let j = i + 1;
    if (j < s.length && /[A-Za-z]/.test(s[j])) {
      while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      return { content: s.slice(i, j), nextPos: j };
    }
    return { content: s.slice(i, Math.min(s.length, i + 2)), nextPos: Math.min(s.length, i + 2) };
  }
  return { content: s[i], nextPos: i + 1 };
}

function findMatchingEndEnv(
  s: string,
  bodyStart: number,
  envName: string
): { body: string; nextPos: number } {
  const beginTag = `\\begin{${envName}}`;
  const endTag = `\\end{${envName}}`;
  let depth = 1;
  let i = bodyStart;
  while (i < s.length) {
    if (s.startsWith(beginTag, i)) {
      depth++;
      i += beginTag.length;
      continue;
    }
    if (s.startsWith(endTag, i)) {
      depth--;
      if (depth === 0) {
        return {
          body: s.slice(bodyStart, i),
          nextPos: i + endTag.length,
        };
      }
      i += endTag.length;
      continue;
    }
    i++;
  }
  return { body: s.slice(bodyStart), nextPos: s.length };
}

function splitMatrixBody(body: string): string[][] {
  const rawRows: string[] = [];
  let rowStart = 0;
  let braceDepth = 0;
  let envDepth = 0;
  let i = 0;

  while (i < body.length) {
    if (body.startsWith('\\begin{', i)) {
      envDepth++;
      i += 7;
      continue;
    }
    if (body.startsWith('\\end{', i)) {
      envDepth = Math.max(0, envDepth - 1);
      i += 5;
      continue;
    }
    if (body[i] === '{') {
      braceDepth++;
      i++;
      continue;
    }
    if (body[i] === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      i++;
      continue;
    }
    if (
      braceDepth === 0 &&
      envDepth === 0 &&
      body[i] === '\\' &&
      i + 1 < body.length &&
      body[i + 1] === '\\'
    ) {
      rawRows.push(body.slice(rowStart, i));
      i += 2;
      // Optional row spacing argument like \\[4pt]
      const sp = skipSpaces(body, i);
      if (sp < body.length && body[sp] === '[') {
        const opt = readBalancedBraces(body, sp, '[', ']');
        if (opt) i = opt.endIndex;
      }
      rowStart = i;
      continue;
    }
    i++;
  }
  rawRows.push(body.slice(rowStart));

  // Remove trailing empty row if matrix ended with `\\`
  while (rawRows.length > 1 && rawRows[rawRows.length - 1].trim() === '') {
    rawRows.pop();
  }

  return rawRows.map((rowStr) => {
    const cells: string[] = [];
    let cellStart = 0;
    let bDepth = 0;
    let eDepth = 0;
    let k = 0;
    while (k < rowStr.length) {
      if (rowStr.startsWith('\\begin{', k)) {
        eDepth++;
        k += 7;
        continue;
      }
      if (rowStr.startsWith('\\end{', k)) {
        eDepth = Math.max(0, eDepth - 1);
        k += 5;
        continue;
      }
      if (rowStr[k] === '\\' && k + 1 < rowStr.length) {
        k += 2;
        continue;
      }
      if (rowStr[k] === '{') bDepth++;
      else if (rowStr[k] === '}') bDepth = Math.max(0, bDepth - 1);
      else if (bDepth === 0 && eDepth === 0 && rowStr[k] === '&') {
        cells.push(rowStr.slice(cellStart, k).trim());
        cellStart = k + 1;
      }
      k++;
    }
    cells.push(rowStr.slice(cellStart).trim());
    return cells;
  });
}

function formatChemistryInline(chemRaw: string): string {
  let c = chemRaw.trim();
  c = c
    .replace(/<-->|<=>/g, '⇌')
    .replace(/<->/g, '↔')
    .replace(/-->|->/g, '→')
    .replace(/<-/g, '←')
    .replace(/([A-Za-z0-9)\]}])[.*](\d+H2O\b|\d+[A-Z])/g, '$1·$2');

  // Explicit braced superscripts/subscripts inside \ce{...}, e.g. SO4^{2-}, Fe^{3+}
  c = c.replace(/\^\{([^}]*)\}/g, (_, sup: string) => toSuperscript(sup));
  c = c.replace(/_\{([^}]*)\}/g, (_, sub: string) => toSubscript(sub));

  // mhchem unbraced charges: Fe^3+, SO4^2-, H^+, OH^-
  c = c.replace(/\^(\d+[+-]|[+-])/g, (_, charge: string) => toSuperscript(charge));

  // Element/group subscripts: H2, O2, SO4, (OH)2 (preserving leading stoichiometric coefficients!)
  c = c.replace(/([A-Za-z)\]}])(\d+)/g, (_, el: string, num: string) => el + toSubscript(num));

  // Trailing standalone ion charges like H+ or OH- or e- before space/arrow/end
  c = c.replace(/(\b(?:e|[A-Z][a-z₀-₉0-9]*))([+-])(?=\s|$|[→⇌↔+,)])/g, (_, sp: string, chg: string) => {
    return sp + toSuperscript(chg);
  });

  return c;
}

function formatMatrixCompact(env: string, body: string): string {
  const rows = splitMatrixBody(body);
  const formattedRows = rows.map((cells) =>
    cells.map((cell) => formatFormulaInline(cell)).join(', ')
  );
  const joined = formattedRows.join('; ');
  if (env === 'vmatrix') return `|${joined}|`;
  if (env === 'Bmatrix' || env === 'cases') return `{${joined}}`;
  return `[${joined}]`;
}

/**
 * Formats a LaTeX / KaTeX / mhchem expression into a clean inline Unicode string.
 * Used for single-line previews (`numberOfLines`) and backward-compatible unit tests.
 */
export function formatFormulaInline(expr: string): string {
  let s = preNormalizeMathInput(expr).trim();
  if (!s) return '';

  // Walk expression with balanced-brace recursion for matrices, \ce, \frac, \sqrt, \binom, etc.
  let out = '';
  let i = 0;

  while (i < s.length) {
    if (s[i] === '\\') {
      // Escaped literal characters
      if (i + 1 < s.length && '{}%$&#_ '.includes(s[i + 1])) {
        out += s[i + 1];
        i += 2;
        continue;
      }
      if (i + 1 < s.length && ',;:'.includes(s[i + 1])) {
        out += ' ';
        i += 2;
        continue;
      }
      if (i + 1 < s.length && s[i + 1] === '!') {
        i += 2;
        continue;
      }

      let j = i + 1;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      const cmd = s.slice(i + 1, j);

      if (!cmd) {
        i++;
        continue;
      }

      if (cmd === 'begin') {
        const envArg = readLatexArg(s, j);
        const env = envArg.content;
        const matched = findMatchingEndEnv(s, envArg.nextPos, env);
        out += formatMatrixCompact(env, matched.body);
        i = matched.nextPos;
        continue;
      }

      if (cmd === 'ce') {
        const arg = readLatexArg(s, j);
        out += formatChemistryInline(arg.content);
        i = arg.nextPos;
        continue;
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = readLatexArg(s, j);
        const den = readLatexArg(s, num.nextPos);
        out += `(${formatFormulaInline(num.content)})/(${formatFormulaInline(den.content)})`;
        i = den.nextPos;
        continue;
      }

      if (cmd === 'binom') {
        const top = readLatexArg(s, j);
        const bot = readLatexArg(s, top.nextPos);
        out += `C(${formatFormulaInline(top.content)}, ${formatFormulaInline(bot.content)})`;
        i = bot.nextPos;
        continue;
      }

      if (cmd === 'sqrt') {
        const sp = skipSpaces(s, j);
        if (sp < s.length && s[sp] === '[') {
          const idxGrp = readBalancedBraces(s, sp, '[', ']');
          if (idxGrp) {
            const rad = readLatexArg(s, idxGrp.endIndex);
            out += `${toSuperscript(formatFormulaInline(idxGrp.content))}√(${formatFormulaInline(rad.content)})`;
            i = rad.nextPos;
            continue;
          }
        }
        const rad = readLatexArg(s, j);
        out += `√(${formatFormulaInline(rad.content)})`;
        i = rad.nextPos;
        continue;
      }

      if (
        cmd === 'text' ||
        cmd === 'mathrm' ||
        cmd === 'mathbf' ||
        cmd === 'mathit' ||
        cmd === 'mathcal'
      ) {
        const arg = readLatexArg(s, j);
        out += arg.content;
        i = arg.nextPos;
        continue;
      }

      if (cmd === 'mathbb') {
        const arg = readLatexArg(s, j);
        const trimmed = arg.content.trim();
        out += BLACKBOARD_BOLD[trimmed] ?? trimmed;
        i = arg.nextPos;
        continue;
      }

      if (cmd === 'vec' || cmd === 'overline' || cmd === 'underline' || cmd === 'hat' || cmd === 'bar') {
        const arg = readLatexArg(s, j);
        const inner = formatFormulaInline(arg.content);
        if (cmd === 'vec') out += `${inner}\u20D7`;
        else if (cmd === 'hat') out += `${inner}\u0302`;
        else if (cmd === 'bar' || cmd === 'overline') out += `${inner}\u0304`;
        else out += inner;
        i = arg.nextPos;
        continue;
      }

      if (cmd === 'left' || cmd === 'right') {
        const sp = skipSpaces(s, j);
        if (sp < s.length && s[sp] === '.') {
          i = sp + 1;
        } else if (sp < s.length && s.startsWith('\\{', sp)) {
          out += '{';
          i = sp + 2;
        } else if (sp < s.length && s.startsWith('\\}', sp)) {
          out += '}';
          i = sp + 2;
        } else {
          i = j;
        }
        continue;
      }

      if (cmd in BIG_OPERATORS) {
        out += BIG_OPERATORS[cmd].symbol;
        i = j;
        continue;
      }

      if (NAMED_MATH_OPERATORS.has(cmd)) {
        out += cmd;
        i = j;
        continue;
      }

      if (cmd in LATEX_SYMBOLS) {
        out += LATEX_SYMBOLS[cmd];
        i = j;
        continue;
      }

      out += cmd;
      i = j;
      continue;
    }

    if (s[i] === '^') {
      const arg = readLatexArg(s, i + 1);
      const formatted = formatFormulaInline(arg.content);
      if (formatted === '°' || formatted === '∘' || arg.content.trim() === '\\circ') {
        out += '°';
      } else {
        out += toSuperscript(formatted);
      }
      i = arg.nextPos;
      continue;
    }

    if (s[i] === '_') {
      const arg = readLatexArg(s, i + 1);
      const formatted = formatFormulaInline(arg.content);
      out += toSubscript(formatted);
      i = arg.nextPos;
      continue;
    }

    if (s[i] === '{' || s[i] === '}') {
      i++;
      continue;
    }

    out += s[i];
    i++;
  }

  return out.replace(/[ \t]+\n/g, '\n').trim();
}

export interface MathSegment {
  type: 'text' | 'math' | 'displayMath';
  content: string;
}

interface RawMathToken {
  type: 'text' | 'math' | 'displayMath';
  rawLatex: string;
}

function tokenizeMathInput(raw: string): RawMathToken[] {
  const input = preNormalizeMathInput(raw).replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|([a-zA-Z0-9)])\^(-?\d+)/g,
    (match,base,power) => base ? base + toSuperscript(power) : match);
  if (!input) return [];

  const tokens: RawMathToken[] = [];
  let lastIndex = 0;
  let i = 0;

  const pushTextUpTo = (end: number) => {
    if (end > lastIndex) {
      tokens.push({ type: 'text', rawLatex: input.slice(lastIndex, end) });
    }
  };

  while (i < input.length) {
    // 1. Display math $$ ... $$
    if (input.startsWith('$$', i)) {
      const close = input.indexOf('$$', i + 2);
      if (close !== -1) {
        pushTextUpTo(i);
        tokens.push({ type: 'displayMath', rawLatex: input.slice(i + 2, close) });
        i = close + 2;
        lastIndex = i;
        continue;
      }
    }

    // 2. Display math \[ ... \]
    if (input.startsWith('\\[', i)) {
      const close = input.indexOf('\\]', i + 2);
      if (close !== -1) {
        pushTextUpTo(i);
        tokens.push({ type: 'displayMath', rawLatex: input.slice(i + 2, close) });
        i = close + 2;
        lastIndex = i;
        continue;
      }
    }

    // 3. Inline math \( ... \)
    if (input.startsWith('\\(', i)) {
      const close = input.indexOf('\\)', i + 2);
      if (close !== -1) {
        pushTextUpTo(i);
        tokens.push({ type: 'math', rawLatex: input.slice(i + 2, close) });
        i = close + 2;
        lastIndex = i;
        continue;
      }
    }

    // 4. Multiline or single-line $ ... $ (protecting currency pairs like "$15 and $20")
    if (input[i] === '$' && input[i + 1] !== '$') {
      let close = i + 1;
      let found = -1;
      while (close < input.length) {
        if (input[close] === '\\' && close + 1 < input.length) {
          close += 2;
          continue;
        }
        if (input[close] === '$') {
          found = close;
          break;
        }
        close++;
      }
      if (found > i + 1) {
        const inner = input.slice(i + 1, found);
        const afterChar = input[found + 1] ?? '';
        const looksLikeCurrencySpan =
          /^\d+(?:[.,]\d+)?\s+[A-Za-z]{2,}/.test(inner) &&
          /\d/.test(afterChar) &&
          !/[\\^_=<>+\-*/]/.test(inner);

        if (!looksLikeCurrencySpan) {
          pushTextUpTo(i);
          const isStandaloneMatrix =
            /^\s*\\begin\{(?:pmatrix|bmatrix|vmatrix|Bmatrix|matrix|cases)\}[\s\S]*\\end\{(?:pmatrix|bmatrix|vmatrix|Bmatrix|matrix|cases)\}\s*$/.test(
              inner
            ) && inner.includes('\n');
          tokens.push({
            type: isStandaloneMatrix ? 'displayMath' : 'math',
            rawLatex: inner,
          });
          i = found + 1;
          lastIndex = i;
          continue;
        }
      }
    }

    // 5. Bare \ce{...} with balanced nested braces (e.g. \ce{SO4^{2-}})
    if (input.startsWith('\\ce', i) && !/[A-Za-z]/.test(input[i + 3] ?? '')) {
      const sp = skipSpaces(input, i + 3);
      if (input[sp] === '{') {
        const grp = readBalancedBraces(input, sp, '{', '}');
        if (grp) {
          pushTextUpTo(i);
          tokens.push({ type: 'math', rawLatex: input.slice(i, grp.endIndex) });
          i = grp.endIndex;
          lastIndex = i;
          continue;
        }
      }
    }

    // 6. Bare \begin{pmatrix|bmatrix|vmatrix|Bmatrix|matrix|cases}...\end{...}
    if (input.startsWith('\\begin{', i)) {
      const envGrp = readBalancedBraces(input, i + 6, '{', '}');
      if (envGrp && MATRIX_ENV_SET.has(envGrp.content)) {
        const matched = findMatchingEndEnv(input, envGrp.endIndex, envGrp.content);
        pushTextUpTo(i);
        tokens.push({
          type: 'displayMath',
          rawLatex: input.slice(i, matched.nextPos),
        });
        i = matched.nextPos;
        lastIndex = i;
        continue;
      }
    }

    // 7. Bare top-level \frac, \dfrac, \tfrac, \sqrt, \binom outside $...$
    if (input[i] === '\\') {
      let j = i + 1;
      while (j < input.length && /[A-Za-z]/.test(input[j])) j++;
      const cmd = input.slice(i + 1, j);
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'binom') {
        const a1 = readLatexArg(input, j);
        const a2 = readLatexArg(input, a1.nextPos);
        if (a2.nextPos > j) {
          pushTextUpTo(i);
          tokens.push({ type: 'math', rawLatex: input.slice(i, a2.nextPos) });
          i = a2.nextPos;
          lastIndex = i;
          continue;
        }
      } else if (cmd === 'sqrt') {
        let nextIdx = j;
        const sp = skipSpaces(input, j);
        if (input[sp] === '[') {
          const opt = readBalancedBraces(input, sp, '[', ']');
          if (opt) nextIdx = opt.endIndex;
        }
        const rad = readLatexArg(input, nextIdx);
        if (rad.nextPos > j) {
          pushTextUpTo(i);
          tokens.push({ type: 'math', rawLatex: input.slice(i, rad.nextPos) });
          i = rad.nextPos;
          lastIndex = i;
          continue;
        }
      }
    }

    i++;
  }

  pushTextUpTo(input.length);
  return tokens;
}

export function parseMathSegments(raw: string): MathSegment[] {
  return tokenizeMathInput(raw).map((tok) => ({
    type: tok.type,
    content: tok.type === 'text' ? tok.rawLatex : formatFormulaInline(tok.rawLatex),
  }));
}

// ============================================================================
// Recursive Balanced-Brace 2D Math & Chemistry AST
// ============================================================================

export type MathAstNode =
  | { kind: 'row'; children: MathAstNode[] }
  | { kind: 'text'; value: string; upright?: boolean; mono?: boolean }
  | { kind: 'frac'; num: MathAstNode; den: MathAstNode }
  | { kind: 'sqrt'; radicand: MathAstNode; index?: MathAstNode }
  | { kind: 'scripts'; base: MathAstNode | null; sup?: MathAstNode; sub?: MathAstNode }
  | {
      kind: 'bigop';
      symbol: string;
      limitsBelowAbove: boolean;
      sub?: MathAstNode;
      sup?: MathAstNode;
    }
  | {
      kind: 'accent';
      accent: 'vec' | 'overline' | 'underline' | 'hat' | 'bar';
      inner: MathAstNode;
    }
  | { kind: 'binom'; top: MathAstNode; bottom: MathAstNode }
  | { kind: 'matrix'; variant: MatrixVariant; rows: MathAstNode[][] };

function mergeAdjacentTextNodes(nodes: MathAstNode[]): MathAstNode[] {
  const out: MathAstNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'text' && !node.value) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.kind === 'text' &&
      node.kind === 'text' &&
      Boolean(prev.upright) === Boolean(node.upright) &&
      Boolean(prev.mono) === Boolean(node.mono)
    ) {
      prev.value += node.value;
    } else {
      out.push(node);
    }
  }
  return out;
}

function parseChemToAst(chemRaw: string): MathAstNode {
  let c = chemRaw.trim();
  c = c
    .replace(/<-->|<=>/g, ' ⇌ ')
    .replace(/<->/g, ' ↔ ')
    .replace(/-->|->/g, ' → ')
    .replace(/<-/g, ' ← ')
    .replace(/([A-Za-z0-9)\]}])[.*](\d+H2O\b|\d+[A-Z])/g, '$1·$2')
    .replace(/\s+/g, ' ');

  const children: MathAstNode[] = [];
  let i = 0;

  while (i < c.length) {
    // State annotations (aq), (s), (l), (g)
    const stateMatch = /^\((?:aq|s|l|g)\)/.exec(c.slice(i));
    if (stateMatch) {
      children.push({ kind: 'text', value: stateMatch[0], upright: true });
      i += stateMatch[0].length;
      continue;
    }

    // Explicit ^ or _ scripts
    if (c[i] === '^' || c[i] === '_') {
      let supNode: MathAstNode | undefined;
      let subNode: MathAstNode | undefined;
      while (i < c.length && (c[i] === '^' || c[i] === '_')) {
        const isSup = c[i] === '^';
        if (c[i + 1] === '{') {
          const grp = readBalancedBraces(c, i + 1, '{', '}');
          if (grp) {
            const parsed = { kind: 'text' as const, value: grp.content, upright: true };
            if (isSup) supNode = parsed;
            else subNode = parsed;
            i = grp.endIndex;
            continue;
          }
        }
        const chargeMatch = isSup ? /^(\d+[+-]|[+-])/.exec(c.slice(i + 1)) : /^(\d+)/.exec(c.slice(i + 1));
        if (chargeMatch) {
          const parsed = { kind: 'text' as const, value: chargeMatch[1], upright: true };
          if (isSup) supNode = parsed;
          else subNode = parsed;
          i += 1 + chargeMatch[1].length;
        } else {
          const arg = readLatexArg(c, i + 1);
          const parsed = { kind: 'text' as const, value: arg.content, upright: true };
          if (isSup) supNode = parsed;
          else subNode = parsed;
          i = arg.nextPos;
        }
      }
      const prev = children.pop() ?? null;
      children.push({ kind: 'scripts', base: prev, sup: supNode, sub: subNode });
      continue;
    }

    // Element symbol or closing bracket followed by stoichiometric subscript and/or charge
    const elMatch = /^([A-Z][a-z]?|[)\]}])/.exec(c.slice(i));
    if (elMatch) {
      const baseSym = elMatch[1];
      i += baseSym.length;
      let subStr = '';
      let supStr = '';

      const numMatch = /^\d+/.exec(c.slice(i));
      if (numMatch) {
        subStr = numMatch[0];
        i += subStr.length;
      }

      if (c[i] === '^') {
        if (c[i + 1] === '{') {
          const grp = readBalancedBraces(c, i + 1, '{', '}');
          if (grp) {
            supStr = grp.content;
            i = grp.endIndex;
          }
        } else {
          const chg = /^(\d+[+-]|[+-])/.exec(c.slice(i + 1));
          if (chg) {
            supStr = chg[1];
            i += 1 + chg[1].length;
          }
        }
      } else if (
        (c[i] === '+' || c[i] === '-') &&
        (i + 1 >= c.length || /[\s→⇌↔,)]/.test(c[i + 1]))
      ) {
        supStr = c[i];
        i++;
      }

      if (subStr && supStr) {
        children.push({
          kind: 'scripts',
          base: { kind: 'text', value: baseSym, upright: true },
          sub: { kind: 'text', value: subStr, upright: true },
          sup: { kind: 'text', value: supStr, upright: true },
        });
      } else if (subStr && canEncodePureSub(subStr)) {
        children.push({
          kind: 'text',
          value: baseSym + toSubscript(subStr),
          upright: true,
        });
      } else if (supStr && canEncodePureSup(supStr)) {
        children.push({
          kind: 'text',
          value: baseSym + toSuperscript(supStr),
          upright: true,
        });
      } else if (subStr || supStr) {
        children.push({
          kind: 'scripts',
          base: { kind: 'text', value: baseSym, upright: true },
          sub: subStr ? { kind: 'text', value: subStr, upright: true } : undefined,
          sup: supStr ? { kind: 'text', value: supStr, upright: true } : undefined,
        });
      } else {
        children.push({ kind: 'text', value: baseSym, upright: true });
      }
      continue;
    }

    // Electron shorthand e-
    if (c.startsWith('e-', i) && (i + 2 >= c.length || /[\s→⇌↔+]/.test(c[i + 2]))) {
      children.push({ kind: 'text', value: 'e⁻', upright: true });
      i += 2;
      continue;
    }

    children.push({ kind: 'text', value: c[i], upright: true });
    i++;
  }

  const merged = mergeAdjacentTextNodes(children);
  return merged.length === 1 ? merged[0] : { kind: 'row', children: merged };
}

export function parseLatexToAst(latexRaw: string): MathAstNode {
  const s = latexRaw.trim();
  if (!s) return { kind: 'text', value: '' };

  const nodes: MathAstNode[] = [];
  let i = 0;

  const attachTrailingScripts = (baseNode: MathAstNode): MathAstNode => {
    let subNode: MathAstNode | undefined;
    let supNode: MathAstNode | undefined;
    let cursor = skipSpaces(s, i);

    while (cursor < s.length && (s[cursor] === '^' || s[cursor] === '_')) {
      const isSup = s[cursor] === '^';
      const arg = readLatexArg(s, cursor + 1);
      const parsedArg = parseLatexToAst(arg.content);
      if (isSup) supNode = parsedArg;
      else subNode = parsedArg;
      i = arg.nextPos;
      cursor = skipSpaces(s, i);
    }

    if (!subNode && !supNode) return baseNode;

    if (baseNode.kind === 'bigop') {
      return {
        ...baseNode,
        sub: subNode ?? baseNode.sub,
        sup: supNode ?? baseNode.sup,
      };
    }

    // Fast inline Unicode path when ONLY simple single-token sup OR sub is present on plain text
    if (
      !subNode &&
      supNode &&
      supNode.kind === 'text' &&
      (supNode.value === '°' || supNode.value === '∘')
    ) {
      if (baseNode.kind === 'text') {
        return { ...baseNode, value: baseNode.value + '°' };
      }
    }

    if (
      !subNode &&
      supNode &&
      supNode.kind === 'text' &&
      supNode.value.length <= 2 &&
      canEncodePureSup(supNode.value) &&
      baseNode.kind === 'text'
    ) {
      return { ...baseNode, value: baseNode.value + toSuperscript(supNode.value) };
    }

    if (
      !supNode &&
      subNode &&
      subNode.kind === 'text' &&
      subNode.value.length <= 2 &&
      canEncodePureSub(subNode.value) &&
      baseNode.kind === 'text'
    ) {
      return { ...baseNode, value: baseNode.value + toSubscript(subNode.value) };
    }

    return {
      kind: 'scripts',
      base: baseNode,
      sup: supNode,
      sub: subNode,
    };
  };

  while (i < s.length) {
    // Skip redundant newlines inside inline math (preserve as space)
    if (s[i] === '\n' || s[i] === '\r') {
      nodes.push({ kind: 'text', value: ' ' });
      i++;
      continue;
    }

    // Grouped sub-expression { ... }
    if (s[i] === '{') {
      const grp = readBalancedBraces(s, i, '{', '}');
      if (grp) {
        i = grp.endIndex;
        const innerNode = parseLatexToAst(grp.content);
        nodes.push(attachTrailingScripts(innerNode));
        continue;
      }
    }

    if (s[i] === '}') {
      i++;
      continue;
    }

    // Orphan ^ or _
    if (s[i] === '^' || s[i] === '_') {
      const prev = nodes.pop() ?? null;
      nodes.push(attachTrailingScripts(prev ?? { kind: 'text', value: '' }));
      continue;
    }

    // LaTeX commands
    if (s[i] === '\\') {
      if (i + 1 < s.length && '{}%$&#_ '.includes(s[i + 1])) {
        const ch = s[i + 1];
        i += 2;
        nodes.push(attachTrailingScripts({ kind: 'text', value: ch }));
        continue;
      }
      if (i + 1 < s.length && ',;:'.includes(s[i + 1])) {
        i += 2;
        nodes.push({ kind: 'text', value: ' ' });
        continue;
      }
      if (i + 1 < s.length && s[i + 1] === '!') {
        i += 2;
        continue;
      }

      let j = i + 1;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      const cmd = s.slice(i + 1, j);

      if (!cmd) {
        i++;
        continue;
      }

      if (cmd === 'begin') {
        const envArg = readLatexArg(s, j);
        const rawEnv = envArg.content.trim();
        const matched = findMatchingEndEnv(s, envArg.nextPos, rawEnv);
        i = matched.nextPos;
        const variant: MatrixVariant = MATRIX_ENV_SET.has(rawEnv)
          ? (rawEnv as MatrixVariant)
          : 'matrix';
        const strRows = splitMatrixBody(matched.body);
        const astRows = strRows.map((row) => row.map((cell) => parseLatexToAst(cell)));
        nodes.push(
          attachTrailingScripts({
            kind: 'matrix',
            variant,
            rows: astRows,
          })
        );
        continue;
      }

      if (cmd === 'ce') {
        const arg = readLatexArg(s, j);
        i = arg.nextPos;
        nodes.push(attachTrailingScripts(parseChemToAst(arg.content)));
        continue;
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = readLatexArg(s, j);
        const den = readLatexArg(s, num.nextPos);
        i = den.nextPos;
        nodes.push(
          attachTrailingScripts({
            kind: 'frac',
            num: parseLatexToAst(num.content),
            den: parseLatexToAst(den.content),
          })
        );
        continue;
      }

      if (cmd === 'binom') {
        const top = readLatexArg(s, j);
        const bot = readLatexArg(s, top.nextPos);
        i = bot.nextPos;
        nodes.push(
          attachTrailingScripts({
            kind: 'binom',
            top: parseLatexToAst(top.content),
            bottom: parseLatexToAst(bot.content),
          })
        );
        continue;
      }

      if (cmd === 'sqrt') {
        const sp = skipSpaces(s, j);
        if (sp < s.length && s[sp] === '[') {
          const idxGrp = readBalancedBraces(s, sp, '[', ']');
          if (idxGrp) {
            const rad = readLatexArg(s, idxGrp.endIndex);
            i = rad.nextPos;
            nodes.push(
              attachTrailingScripts({
                kind: 'sqrt',
                index: parseLatexToAst(idxGrp.content),
                radicand: parseLatexToAst(rad.content),
              })
            );
            continue;
          }
        }
        const rad = readLatexArg(s, j);
        i = rad.nextPos;
        nodes.push(
          attachTrailingScripts({
            kind: 'sqrt',
            radicand: parseLatexToAst(rad.content),
          })
        );
        continue;
      }

      if (
        cmd === 'vec' ||
        cmd === 'overline' ||
        cmd === 'underline' ||
        cmd === 'hat' ||
        cmd === 'bar'
      ) {
        const arg = readLatexArg(s, j);
        i = arg.nextPos;
        nodes.push(
          attachTrailingScripts({
            kind: 'accent',
            accent: cmd,
            inner: parseLatexToAst(arg.content),
          })
        );
        continue;
      }

      if (
        cmd === 'text' ||
        cmd === 'mathrm' ||
        cmd === 'mathbf' ||
        cmd === 'mathit' ||
        cmd === 'mathcal'
      ) {
        const arg = readLatexArg(s, j);
        i = arg.nextPos;
        nodes.push(
          attachTrailingScripts({
            kind: 'text',
            value: arg.content,
            upright: cmd !== 'mathit',
          })
        );
        continue;
      }

      if (cmd === 'mathbb') {
        const arg = readLatexArg(s, j);
        i = arg.nextPos;
        const trimmed = arg.content.trim();
        nodes.push(
          attachTrailingScripts({
            kind: 'text',
            value: BLACKBOARD_BOLD[trimmed] ?? trimmed,
            upright: true,
          })
        );
        continue;
      }

      if (cmd === 'left' || cmd === 'right') {
        const sp = skipSpaces(s, j);
        if (sp < s.length && s[sp] === '.') {
          i = sp + 1;
          continue;
        }
        if (sp < s.length && (s.startsWith('\\{', sp) || s.startsWith('\\}', sp))) {
          const brace = s[sp + 1];
          i = sp + 2;
          nodes.push(attachTrailingScripts({ kind: 'text', value: brace, upright: true }));
          continue;
        }
        if (sp < s.length && '()[]|'.includes(s[sp])) {
          const delim = s[sp];
          i = sp + 1;
          nodes.push(attachTrailingScripts({ kind: 'text', value: delim, upright: true }));
          continue;
        }
        i = j;
        continue;
      }

      if (cmd in BIG_OPERATORS) {
        i = j;
        const opInfo = BIG_OPERATORS[cmd];
        nodes.push(
          attachTrailingScripts({
            kind: 'bigop',
            symbol: opInfo.symbol,
            limitsBelowAbove: opInfo.limitsBelowAbove,
          })
        );
        continue;
      }

      if (NAMED_MATH_OPERATORS.has(cmd)) {
        i = j;
        nodes.push(
          attachTrailingScripts({
            kind: 'text',
            value: cmd,
            upright: true,
          })
        );
        continue;
      }

      if (cmd in LATEX_SYMBOLS) {
        i = j;
        nodes.push(
          attachTrailingScripts({
            kind: 'text',
            value: LATEX_SYMBOLS[cmd],
          })
        );
        continue;
      }

      i = j;
      nodes.push(attachTrailingScripts({ kind: 'text', value: cmd }));
      continue;
    }

    // Single character atom (attach scripts ONLY to that atom, e.g. 3x^2 attaches ^2 to x, not 3x!)
    const ch = s[i];
    i++;
    const nextNonSpace = skipSpaces(s, i);
    if (nextNonSpace < s.length && (s[nextNonSpace] === '^' || s[nextNonSpace] === '_')) {
      nodes.push(attachTrailingScripts({ kind: 'text', value: ch }));
    } else {
      nodes.push({ kind: 'text', value: ch });
    }
  }

  const merged = mergeAdjacentTextNodes(nodes);
  if (merged.length === 0) return { kind: 'text', value: '' };
  if (merged.length === 1) return merged[0];
  return { kind: 'row', children: merged };
}

function astHas2DConstructs(node: MathAstNode): boolean {
  switch (node.kind) {
    case 'text':
      return false;
    case 'row':
      return node.children.some(astHas2DConstructs);
    case 'frac':
    case 'sqrt':
    case 'scripts':
    case 'bigop':
    case 'accent':
    case 'binom':
    case 'matrix':
      return true;
  }
}

function estimateAstHeightMultiplier(node: MathAstNode): number {
  switch (node.kind) {
    case 'text':
      return 1;
    case 'row':
      return node.children.reduce((m, c) => Math.max(m, estimateAstHeightMultiplier(c)), 1);
    case 'frac':
    case 'binom':
      return (
        0.85 *
          (estimateAstHeightMultiplier(node.kind === 'frac' ? node.num : node.top) +
            estimateAstHeightMultiplier(node.kind === 'frac' ? node.den : node.bottom)) +
        0.35
      );
    case 'sqrt':
      return estimateAstHeightMultiplier(node.radicand) + 0.25;
    case 'scripts':
      return node.sub && node.sup ? 1.45 : 1.25;
    case 'bigop':
      return node.sub || node.sup ? 2.1 : 1.35;
    case 'accent':
      return estimateAstHeightMultiplier(node.inner) + 0.22;
    case 'matrix':
      return Math.max(1.8, node.rows.length * 1.45);
  }
}

function isPureNumericNode(node: MathAstNode): boolean {
  return node.kind === 'text' && /^[-+0-9.,]+$/.test(node.value.trim());
}

// ============================================================================
// 2D Native SVG Bracket & Radical Primitives
// ============================================================================

const MatrixDelimiter: React.FC<{
  kind: 'paren-left' | 'paren-right' | 'bracket-left' | 'bracket-right' | 'bar' | 'brace-left' | 'brace-right';
  color: string;
}> = ({ kind, color }) => {
  if (kind === 'bar') {
    return (
      <View
        style={{
          width: 1.5,
          backgroundColor: color,
          alignSelf: 'stretch',
          marginVertical: 2,
          marginHorizontal: 3,
        }}
      />
    );
  }

  let d = '';
  let w = 8;
  if (kind === 'paren-left') {
    w = 8;
    d = 'M 8 2 C 2.2 18, 2.2 82, 8 98';
  } else if (kind === 'paren-right') {
    w = 8;
    d = 'M 2 2 C 7.8 18, 7.8 82, 2 98';
  } else if (kind === 'bracket-left') {
    w = 7;
    d = 'M 7.5 2 H 2 V 98 H 7.5';
  } else if (kind === 'bracket-right') {
    w = 7;
    d = 'M 1.5 2 H 7 V 98 H 1.5';
  } else if (kind === 'brace-left') {
    w = 10;
    d =
      'M 9.5 2 C 5.5 2, 5.5 8, 5.5 22 L 5.5 43 C 5.5 47.5, 3.4 50, 1.4 50 C 3.4 50, 5.5 52.5, 5.5 57 L 5.5 78 C 5.5 92, 5.5 98, 9.5 98';
  } else {
    w = 10;
    d =
      'M 2.5 2 C 6.5 2, 6.5 8, 6.5 22 L 6.5 43 C 6.5 47.5, 8.6 50, 10.6 50 C 8.6 50, 6.5 52.5, 6.5 57 L 6.5 78 C 6.5 92, 6.5 98, 2.5 98';
  }

  return (
    <View style={{ width: w, alignSelf: 'stretch', marginVertical: 1 }}>
      <Svg width="100%" height="100%" viewBox="0 0 12 100" preserveAspectRatio="none">
        <Path
          d={d}
          stroke={color}
          strokeWidth={1.65}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
};

interface MathRenderCtx {
  fontSize: number;
  color: string;
  baseTextStyle?: TextStyle;
  displayMode?: boolean;
}

const MathAstView: React.FC<{
  node: MathAstNode;
  ctx: MathRenderCtx;
}> = ({ node, ctx }) => {
  const { fontSize, color, baseTextStyle, displayMode } = ctx;
  const lineHeight = Math.round(fontSize * 1.32);

  switch (node.kind) {
    case 'text': {
      const fontFamily = node.mono
        ? fonts.monoMedium
        : node.upright
        ? baseTextStyle?.fontFamily ?? fonts.medium
        : fonts.serif;
      return (
        <Text
          style={[
            baseTextStyle,
            {
              color,
              fontSize,
              lineHeight,
              fontFamily,
            },
          ]}
        >
          {node.value}
        </Text>
      );
    }

    case 'row': {
      return (
        <View style={styles.mathRow}>
          {node.children.map((child, idx) => (
            <MathAstView key={idx} node={child} ctx={ctx} />
          ))}
        </View>
      );
    }

    case 'frac': {
      const childSize = Math.max(10.5, Math.round(fontSize * (displayMode ? 0.9 : 0.84) * 10) / 10);
      const childCtx: MathRenderCtx = { ...ctx, fontSize: childSize, displayMode: false };
      return (
        <View style={styles.fracWrap}>
          <View style={styles.fracCell}>
            <MathAstView node={node.num} ctx={childCtx} />
          </View>
          <View style={[styles.fracBar, { backgroundColor: color }]} />
          <View style={styles.fracCell}>
            <MathAstView node={node.den} ctx={childCtx} />
          </View>
        </View>
      );
    }

    case 'binom': {
      const childSize = Math.max(10.5, Math.round(fontSize * 0.84 * 10) / 10);
      const childCtx: MathRenderCtx = { ...ctx, fontSize: childSize, displayMode: false };
      return (
        <View style={styles.binomWrap}>
          <MatrixDelimiter kind="paren-left" color={color} />
          <View style={styles.binomInner}>
            <MathAstView node={node.top} ctx={childCtx} />
            <MathAstView node={node.bottom} ctx={childCtx} />
          </View>
          <MatrixDelimiter kind="paren-right" color={color} />
        </View>
      );
    }

    case 'sqrt': {
      const indexSize = Math.max(9, Math.round(fontSize * 0.62));
      const radW = Math.max(9, Math.round(fontSize * 0.68));
      return (
        <View style={styles.sqrtWrap}>
          {node.index ? (
            <View style={{ marginRight: -2, alignSelf: 'flex-start', marginTop: 0 }}>
              <MathAstView
                node={node.index}
                ctx={{ ...ctx, fontSize: indexSize, displayMode: false }}
              />
            </View>
          ) : null}
          <View style={{ width: radW, alignSelf: 'stretch' }}>
            <Svg width="100%" height="100%" viewBox="0 0 12 24" preserveAspectRatio="none">
              <Path
                d="M 0.8 14.5 L 3.2 12.8 L 6.3 22.2 L 11.3 0.7 L 12 0.7"
                stroke={color}
                strokeWidth={1.45}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          <View
            style={[
              styles.sqrtRadicand,
              {
                borderTopColor: color,
              },
            ]}
          >
            <MathAstView node={node.radicand} ctx={ctx} />
          </View>
        </View>
      );
    }

    case 'scripts': {
      const scriptSize = Math.max(9.5, Math.round(fontSize * 0.73 * 10) / 10);
      const scriptCtx: MathRenderCtx = { ...ctx, fontSize: scriptSize, displayMode: false };
      return (
        <View style={styles.scriptsWrap}>
          {node.base ? <MathAstView node={node.base} ctx={ctx} /> : null}
          {node.sup && node.sub ? (
            <View style={styles.dualScriptsCol}>
              <View style={{ marginBottom: -1 }}>
                <MathAstView node={node.sup} ctx={scriptCtx} />
              </View>
              <View style={{ marginTop: -1 }}>
                <MathAstView node={node.sub} ctx={scriptCtx} />
              </View>
            </View>
          ) : node.sup ? (
            <View style={{ marginTop: -Math.round(fontSize * 0.38), marginLeft: 0.5 }}>
              <MathAstView node={node.sup} ctx={scriptCtx} />
            </View>
          ) : node.sub ? (
            <View style={{ marginBottom: -Math.round(fontSize * 0.3), marginLeft: 0.5 }}>
              <MathAstView node={node.sub} ctx={scriptCtx} />
            </View>
          ) : null}
        </View>
      );
    }

    case 'bigop': {
      const limitSize = Math.max(9.5, Math.round(fontSize * 0.7 * 10) / 10);
      const limitCtx: MathRenderCtx = { ...ctx, fontSize: limitSize, displayMode: false };
      const isWordOp = node.symbol === 'lim';
      const opSize = isWordOp ? fontSize : Math.round(fontSize * 1.28);

      if (node.limitsBelowAbove && (displayMode || isWordOp)) {
        return (
          <View style={styles.bigOpStack}>
            {node.sup ? <MathAstView node={node.sup} ctx={limitCtx} /> : null}
            <Text
              style={{
                color,
                fontSize: opSize,
                lineHeight: Math.round(opSize * 1.15),
                fontFamily: isWordOp ? fonts.medium : fonts.serif,
              }}
            >
              {node.symbol}
            </Text>
            {node.sub ? <MathAstView node={node.sub} ctx={limitCtx} /> : null}
          </View>
        );
      }

      return (
        <View style={styles.scriptsWrap}>
          <Text
            style={{
              color,
              fontSize: opSize,
              lineHeight: Math.round(opSize * 1.2),
              fontFamily: isWordOp ? fonts.medium : fonts.serif,
            }}
          >
            {node.symbol}
          </Text>
          {node.sup || node.sub ? (
            <View style={styles.dualScriptsCol}>
              {node.sup ? <MathAstView node={node.sup} ctx={limitCtx} /> : <View style={{ height: limitSize * 0.6 }} />}
              {node.sub ? <MathAstView node={node.sub} ctx={limitCtx} /> : null}
            </View>
          ) : null}
        </View>
      );
    }

    case 'accent': {
      if (node.accent === 'overline' || node.accent === 'bar') {
        return (
          <View
            style={{
              borderTopWidth: 1.15,
              borderTopColor: color,
              paddingTop: 1,
              marginHorizontal: 1,
              alignItems: 'center',
            }}
          >
            <MathAstView node={node.inner} ctx={ctx} />
          </View>
        );
      }
      if (node.accent === 'underline') {
        return (
          <View
            style={{
              borderBottomWidth: 1.15,
              borderBottomColor: color,
              paddingBottom: 1,
              marginHorizontal: 1,
              alignItems: 'center',
            }}
          >
            <MathAstView node={node.inner} ctx={ctx} />
          </View>
        );
      }
      if (node.accent === 'hat') {
        return (
          <View style={{ alignItems: 'center', marginHorizontal: 1 }}>
            <Svg width={Math.max(10, fontSize * 0.72)} height={5} viewBox="0 0 14 6">
              <Path
                d="M 1.5 5 L 7 1 L 12.5 5"
                stroke={color}
                strokeWidth={1.3}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            <View style={{ marginTop: -2 }}>
              <MathAstView node={node.inner} ctx={ctx} />
            </View>
          </View>
        );
      }
      // vec
      return (
        <View style={{ alignItems: 'center', marginHorizontal: 1 }}>
          <View style={{ alignSelf: 'stretch', minWidth: Math.max(10, fontSize * 0.7), height: 6 }}>
            <Svg width="100%" height={6} viewBox="0 0 20 6" preserveAspectRatio="none">
              <Path
                d="M 1 3.5 H 18.5 M 14.2 1 L 19 3.5 L 14.2 5.8"
                stroke={color}
                strokeWidth={1.25}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          <View style={{ marginTop: -2 }}>
            <MathAstView node={node.inner} ctx={ctx} />
          </View>
        </View>
      );
    }

    case 'matrix': {
      const numRows = node.rows.length;
      const numCols = node.rows.reduce((maxC, r) => Math.max(maxC, r.length), 1);
      const cellFontSize = Math.max(12, Math.round(fontSize * 0.94 * 10) / 10);

      // Compute unified row heights so column-major flex columns stay horizontally aligned across every row
      const rowHeights = node.rows.map((row) => {
        const mult = row.reduce((m, cell) => Math.max(m, estimateAstHeightMultiplier(cell)), 1);
        return Math.ceil(cellFontSize * Math.max(1.48, mult * 1.32));
      });

      const leftDelim =
        node.variant === 'pmatrix'
          ? 'paren-left'
          : node.variant === 'bmatrix'
          ? 'bracket-left'
          : node.variant === 'vmatrix'
          ? 'bar'
          : node.variant === 'Bmatrix' || node.variant === 'cases'
          ? 'brace-left'
          : null;

      const rightDelim =
        node.variant === 'pmatrix'
          ? 'paren-right'
          : node.variant === 'bmatrix'
          ? 'bracket-right'
          : node.variant === 'vmatrix'
          ? 'bar'
          : node.variant === 'Bmatrix'
          ? 'brace-right'
          : null;

      const isCases = node.variant === 'cases';

      return (
        <View style={styles.matrixOuter}>
          {leftDelim ? <MatrixDelimiter kind={leftDelim} color={color} /> : null}
          <View style={[styles.matrixColsWrap, { gap: isCases ? 14 : 12 }]}>
            {Array.from({ length: numCols }, (_, colIdx) => (
              <View
                key={colIdx}
                style={{
                  alignItems: isCases ? 'flex-start' : 'center',
                  justifyContent: 'center',
                }}
              >
                {Array.from({ length: numRows }, (__, rowIdx) => {
                  const cellNode = node.rows[rowIdx]?.[colIdx] ?? {
                    kind: 'text' as const,
                    value: '',
                  };
                  const normalizedCell: MathAstNode = isPureNumericNode(cellNode)
                    ? { ...(cellNode as { kind: 'text'; value: string }), mono: true }
                    : cellNode;
                  return (
                    <View
                      key={rowIdx}
                      style={{
                        minHeight: rowHeights[rowIdx],
                        justifyContent: 'center',
                        alignItems: isCases ? 'flex-start' : 'center',
                        paddingVertical: 1,
                      }}
                    >
                      <MathAstView
                        node={normalizedCell}
                        ctx={{ ...ctx, fontSize: cellFontSize, displayMode: false }}
                      />
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
          {rightDelim ? <MatrixDelimiter kind={rightDelim} color={color} /> : null}
        </View>
      );
    }
  }
};

export interface InlineMathTextProps {
  text: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  numberOfLines?: number;
}

export const InlineMathText: React.FC<InlineMathTextProps> = ({
  text,
  style,
  containerStyle,
  numberOfLines,
}) => {
  const { colors } = useTheme();

  const parsed = useMemo(() => {
    // Keep complex/malformed generated formulas readable without unbounded recursion or native layout.
    let depth = 0;
    if (text.length > 8192 || Array.from(text).some(c => {
      if (c === '{') return ++depth > 24;
      if (c === '}') depth = Math.max(0, depth - 1);
      return false;
    })) return { mode:'singleLine' as const, segments:[{type:'text' as const, content:text}] };
    const rawTokens = tokenizeMathInput(text);
    if (numberOfLines !== undefined) {
      return {
        mode: 'singleLine' as const,
        segments: rawTokens.map((t) => ({
          type: t.type,
          content: t.type === 'text' ? t.rawLatex : formatFormulaInline(t.rawLatex),
        })),
      };
    }

    const richItems = rawTokens.map((tok) => {
      if (tok.type === 'text') {
        return {
          type: 'text' as const,
          raw: tok.rawLatex,
          ast: null,
          has2D: false,
        };
      }
      const ast = parseLatexToAst(tok.rawLatex);
      return {
        type: tok.type,
        raw: tok.rawLatex,
        ast,
        has2D: astHas2DConstructs(ast),
      };
    });

    const anyDisplayOr2D = richItems.some(
      (item) => item.type === 'displayMath' || item.has2D
    );

    if (!anyDisplayOr2D) {
      return {
        mode: 'inlineText' as const,
        segments: rawTokens.map((t) => ({
          type: t.type,
          content: t.type === 'text' ? t.rawLatex : formatFormulaInline(t.rawLatex),
        })),
      };
    }

    return {
      mode: 'rich2D' as const,
      items: richItems,
    };
  }, [text, numberOfLines]);

  if (parsed.mode === 'singleLine' || parsed.mode === 'inlineText') {
    return (
      <Text style={style} numberOfLines={numberOfLines}>
        {parsed.segments.map((seg, idx) =>
          seg.type !== 'text' ? (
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

  const flatStyle = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const resolvedFontSize =
    typeof flatStyle.fontSize === 'number' && flatStyle.fontSize > 0
      ? flatStyle.fontSize
      : 15;
  const resolvedColor =
    typeof flatStyle.color === 'string' && flatStyle.color
      ? flatStyle.color
      : colors.ink;

  const baseCtx: MathRenderCtx = {
    fontSize: resolvedFontSize,
    color: resolvedColor,
    baseTextStyle: flatStyle,
    displayMode: false,
  };

  // Group rich items into paragraph/inline lines separated by `\n` or standalone `displayMath` blocks
  type FlowLine =
    | { kind: 'display'; ast: MathAstNode }
    | {
        kind: 'inlineFlow';
        pieces: Array<
          | { pieceKind: 'word'; text: string }
          | { pieceKind: 'mathText'; text: string }
          | { pieceKind: 'ast'; ast: MathAstNode }
        >;
      };

  const flowLines: FlowLine[] = [];
  let currentPieces: Array<
    | { pieceKind: 'word'; text: string }
    | { pieceKind: 'mathText'; text: string }
    | { pieceKind: 'ast'; ast: MathAstNode }
  > = [];

  const flushInlineLine = () => {
    if (currentPieces.length > 0) {
      flowLines.push({ kind: 'inlineFlow', pieces: currentPieces });
      currentPieces = [];
    }
  };

  for (const item of parsed.items) {
    if (item.type === 'displayMath' && item.ast) {
      flushInlineLine();
      flowLines.push({ kind: 'display', ast: item.ast });
      continue;
    }

    if (item.type === 'text') {
      const lines = item.raw.split('\n');
      lines.forEach((ln, lineIdx) => {
        if (lineIdx > 0) flushInlineLine();
        if (!ln) return;
        // Split into words keeping trailing space attached so flexWrap wraps cleanly at word boundaries
        const wordMatches = ln.match(/\S+\s*|\s+/g) ?? [];
        for (const w of wordMatches) {
          currentPieces.push({ pieceKind: 'word', text: w });
        }
      });
      continue;
    }

    if (item.ast) {
      if (item.has2D) {
        currentPieces.push({ pieceKind: 'ast', ast: item.ast });
      } else {
        currentPieces.push({
          pieceKind: 'mathText',
          text: formatFormulaInline(item.raw),
        });
      }
    }
  }
  flushInlineLine();

  const centered = flatStyle.textAlign === 'center';

  return (
    <View style={[styles.blockWrap, containerStyle]}>
      {flowLines.map((line, lIdx) => {
        if (line.kind === 'display') {
          return (
            <View key={lIdx} style={styles.displayBlock}>
              <MathAstView
                node={line.ast}
                ctx={{ ...baseCtx, displayMode: true }}
              />
            </View>
          );
        }
        return (
          <View
            key={lIdx}
            style={[
              styles.inlineFlowRow,
              centered ? { justifyContent: 'center' } : null,
            ]}
          >
            {line.pieces.map((piece, pIdx) => {
              if (piece.pieceKind === 'word') {
                return (
                  <Text key={pIdx} style={style}>
                    {piece.text}
                  </Text>
                );
              }
              if (piece.pieceKind === 'mathText') {
                return (
                  <Text key={pIdx} style={[style, styles.inlineMath]}>
                    {piece.text}
                  </Text>
                );
              }
              return <MathAstView key={pIdx} node={piece.ast} ctx={baseCtx} />;
            })}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  blockWrap: {
    gap: 6,
  },
  inlineFlowRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 4,
  },
  displayBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    alignSelf: 'stretch',
  },
  inlineMath: {
    fontFamily: fonts.serif,
    letterSpacing: 0.1,
  },
  mathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
  },
  fracWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
    paddingVertical: 1,
  },
  fracCell: {
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fracBar: {
    height: 1.15,
    alignSelf: 'stretch',
    minWidth: 10,
    marginVertical: 1.5,
    borderRadius: 1,
  },
  binomWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 2,
  },
  binomInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    gap: 2,
  },
  sqrtWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginHorizontal: 2,
    paddingVertical: 1,
  },
  sqrtRadicand: {
    borderTopWidth: 1.2,
    paddingTop: 1.5,
    paddingHorizontal: 2.5,
    justifyContent: 'center',
  },
  scriptsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dualScriptsCol: {
    justifyContent: 'center',
    alignItems: 'flex-start',
    marginLeft: 1,
  },
  bigOpStack: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
  },
  matrixOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 4,
    marginVertical: 3,
  },
  matrixColsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
});
