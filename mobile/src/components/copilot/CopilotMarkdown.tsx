import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { EASE_BROWSER } from '../../motion/v11Motion';
import { containsMathMarkup, InlineMathText } from '../exam/InlineMathText';
import { Icon } from '../ui';

export interface CopilotMarkdownProps {
  text: string;
  animate?: boolean;
  onInternalRoute?: (path: string) => void;
  onPressCitation?: (citationNumber: number) => void;
  onWritingProgress?: () => void;
  onWritingComplete?: () => void;
}

type MdBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullet_list'; items: string[] }
  | { type: 'ordered_list'; items: Array<{ num: string; text: string }> }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'math_block'; raw: string }
  | { type: 'hr' };

type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; label: string; url: string }
  | { kind: 'cite'; index: number }
  | { kind: 'math'; raw: string };

/**
 * Normalize common LLM formatting quirks (e.g. inline `•` bullets glued onto lines,
 * raw `\\n` escapes, or table separator rows) before block parsing.
 */
export function normalizeCopilotMarkdown(input: string): string {
  if (!input) return '';
  let s = input.replace(/\r\n/g, '\n');
  // Fix escaped literal newlines outside fenced code blocks if an LLM returned `\n` text
  if (!s.includes('\n') && s.includes('\\n')) {
    s = s.replace(/\\n/g, '\n');
  }
  s = s.replace(/\s*\(teacher_student_registration_mode:\s*[\w-]+\)/gi, '')
    .replace(/\s*\**follow[- ]?ups?\**:\**\s*none\.?\s*$/i, '')
    .replace(/(\S)[ \t]+(?=\*\*[A-Z][^*\n]{1,55}:\*\*)/g, '$1\n');
  // Ensure headings start on their own line when preceded by text
  s = s.replace(/([^\n])\s+(#{1,4}\s+[A-Z0-9])/g, '$1\n\n$2');
  // Split inline middot-style bullets like `text. • Item 1 • Item 2` onto proper bullet lines
  s = s.replace(/([^\n])\s+•\s+/g, '$1\n- ');
  s = s.replace(/^•\s+/gm, '- ');
  return s.trim();
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

export function parseMarkdownBlocks(rawText: string): MdBlock[] {
  const text = normalizeCopilotMarkdown(rawText);
  if (!text) return [];
  const lines = text.split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Display math block $$ ... $$ or \[ ... \] or \begin{...}
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const closeDelim = trimmed.startsWith('$$') ? '$$' : '\\]';
      if (trimmed.length > 2 && trimmed.endsWith(closeDelim)) {
        blocks.push({ type: 'math_block', raw: trimmed });
        i += 1;
        continue;
      }
      const mathLines = [line];
      i += 1;
      while (i < lines.length) {
        mathLines.push(lines[i]);
        if (lines[i].trim().endsWith(closeDelim)) {
          i += 1;
          break;
        }
        i += 1;
      }
      blocks.push({ type: 'math_block', raw: mathLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading
    const headMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headMatch) {
      blocks.push({
        type: 'heading',
        level: headMatch[1].length,
        text: headMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
        const row = splitTableRow(lines[i]);
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: qLines.join('\n') });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'bullet_list', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string }> = [];
      while (i < lines.length && /^\s*(\d+)[.)]\s+/.test(lines[i])) {
        const m = /^\s*(\d+)[.)]\s+(.*)$/.exec(lines[i]);
        if (m) items.push({ num: m[1], text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: 'ordered_list', items });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const ct = cur.trim();
      if (
        !ct ||
        ct.startsWith('```') ||
        ct.startsWith('$$') ||
        ct.startsWith('\\[') ||
        ct.startsWith('>') ||
        /^(#{1,4})\s+/.test(ct) ||
        /^[-*+]\s+/.test(ct) ||
        /^\d+[.)]\s+/.test(ct) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(ct) ||
        (ct.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      if (paraLines.length && /^(?:\*\*)?[\w ][^:\n]{1,55}:(?:\*\*)?\s/.test(ct)) break;
      paraLines.push(ct);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return blocks;
}

/**
 * Splits inline text into protected math tokens, markdown links, bold, italic, and inline code
 * without ever corrupting LaTeX underscores or asterisks.
 */
export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Order matters: math first, then inline code, markdown links, numbered citations [1], bold, italic
  const re =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$|\\ce\{[^}]+\}|`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\[(\d{1,2})\](?!\()|\*\*([^*\n]+)\*\*|__([^_\n]+)__|(?<!\*)\*([^*\n]+)\*(?!\*))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: 'text', text: input.slice(last, m.index) });
    }
    const full = m[0];
    if (
      full.startsWith('$') ||
      full.startsWith('\\(') ||
      full.startsWith('\\[') ||
      full.startsWith('\\ce{')
    ) {
      tokens.push({ kind: 'math', raw: full });
    } else if (m[3] !== undefined) {
      tokens.push({ kind: 'code', text: m[3] });
    } else if (m[4] !== undefined && m[5] !== undefined) {
      tokens.push({ kind: 'link', label: m[4], url: m[5] });
    } else if (m[6] !== undefined) {
      tokens.push({ kind: 'cite', index: Number(m[6]) });
    } else if (m[7] !== undefined || m[8] !== undefined) {
      tokens.push({ kind: 'bold', text: m[7] ?? m[8] });
    } else if (m[9] !== undefined) {
      tokens.push({ kind: 'italic', text: m[9] });
    } else {
      tokens.push({ kind: 'text', text: full });
    }
    last = m.index + full.length;
  }
  if (last < input.length) {
    tokens.push({ kind: 'text', text: input.slice(last) });
  }
  return tokens;
}

function InlineRichLine({
  text,
  baseStyle,
  onInternalRoute,
  onPressCitation,
}: {
  text: string;
  baseStyle: any;
  onInternalRoute?: (path: string) => void;
  onPressCitation?: (citationNumber: number) => void;
}) {
  const { colors } = useTheme();
  const tokens = useMemo(() => parseInlineTokens(text), [text]);
  const hasMath = tokens.some((t) => t.kind === 'math') || containsMathMarkup(text);
  const hasInternalLinks = tokens.some((t) => t.kind === 'link' && t.url.startsWith('/'));

  const renderInlineSpan = (tok: InlineToken, idx: number) => {
    if (tok.kind === 'bold') {
      return (
        <Text key={idx} style={{ fontFamily: fonts.bold, color: colors.ink }}>
          {tok.text}
        </Text>
      );
    }
    if (tok.kind === 'italic') {
      return (
        <Text key={idx} style={{ fontStyle: 'italic' }}>
          {tok.text}
        </Text>
      );
    }
    if (tok.kind === 'code') {
      return (
        <Text
          key={idx}
          style={{
            fontFamily: fonts.monoMedium,
            fontSize: Math.max(12, (baseStyle?.fontSize ?? 15) - 1.5),
            backgroundColor: colors.wash,
            color: colors.ink,
          }}
        >
          {` ${tok.text} `}
        </Text>
      );
    }
    if (tok.kind === 'cite') {
      return (
        <Text
          key={idx}
          onPress={() => onPressCitation?.(tok.index)}
          accessibilityRole="button"
          accessibilityLabel={`Source ${tok.index}`}
          style={{
            fontFamily: fonts.monoMedium,
            fontSize: 11,
            backgroundColor: colors.wash,
            color: colors.ink,
          }}
        >
          {` [${tok.index}] `}
        </Text>
      );
    }
    if (tok.kind === 'link') {
      return (
        <Text
          key={idx}
          onPress={() => {
            if (tok.url.startsWith('/')) onInternalRoute?.(tok.url);
            else Linking.openURL(tok.url).catch(() => {});
          }}
          style={{ textDecorationLine: 'underline', fontFamily: fonts.semibold, color: colors.ink }}
        >
          {tok.label}
        </Text>
      );
    }
    return <Text key={idx}>{tok.kind === 'math' ? tok.raw : tok.text}</Text>;
  };

  if (!hasMath && !hasInternalLinks) {
    return (
      <Text style={baseStyle}>
        {tokens.map((tok, idx) => renderInlineSpan(tok, idx))}
      </Text>
    );
  }

  const links = tokens.filter((t): t is Extract<InlineToken, { kind: 'link' }> => t.kind === 'link');
  const cleanedForMath = text
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1');

  return (
    <View style={{ gap: 6 }}>
      {hasMath ? (
        <InlineMathText text={cleanedForMath} style={baseStyle} />
      ) : (
        <Text style={baseStyle}>
          {tokens.map((tok, idx) => renderInlineSpan(tok, idx))}
        </Text>
      )}
      {links.filter((l) => l.url.startsWith('/')).length > 0 ? (
        <View style={styles.routeChipsRow}>
          {links
            .filter((l) => l.url.startsWith('/'))
            .map((l, idx) => (
              <Pressable
                key={`${l.url}-${idx}`}
                onPress={() => onInternalRoute?.(l.url)}
                style={({ pressed }) => [
                  styles.routeChip,
                  {
                    backgroundColor: pressed ? colors.shade : colors.wash,
                    borderColor: colors.rule,
                  },
                ]}
              >
                <Icon name="arrow-right" size={13} color={colors.ink} />
                <Text style={[styles.routeChipText, { color: colors.ink }]}>{l.label}</Text>
              </Pressable>
            ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Tokenizes markdown text into atomic chunks without ever splitting inside
 * KaTeX expressions, fenced code blocks, markdown links, inline code, or bold/italic spans.
 */
export function tokenizeMarkdownForReveal(input: string): string[] {
  const normalized = normalizeCopilotMarkdown(input);
  if (!normalized) return [];
  const re =
    /(```[\s\S]*?```|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$|\\ce\{[^}]+\}|\[[^\]]+\]\([^)\s]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\n+|\S+[ \t]*|[ \t]+)/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    if (m[0]) out.push(m[0]);
  }
  return out.length ? out : [normalized];
}

const WritingCursor: React.FC<{ color: string }> = ({ color }) => {
  const pulse = useSharedValue(0.95);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.22, { duration: 420, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.95, { duration: 420, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [pulse]);
  const cursorStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <View style={styles.writingEdgeRow}>
      <Animated.View style={[styles.writingCursorDot, { backgroundColor: color }, cursorStyle]} />
      <Text style={[styles.writingCursorHint, { color }]}>Writing...</Text>
    </View>
  );
};

function parseNumericCell(val: string): number | null {
  const cleaned = String(val || '')
    .replace(/,/g, '')
    .replace(/[%₦$£€]/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned || !/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

const SortableMonochromeTable: React.FC<{
  headers: string[];
  rows: string[][];
  onInternalRoute?: (path: string) => void;
  onPressCitation?: (citationNumber: number) => void;
}> = ({ headers, rows, onInternalRoute, onPressCitation }) => {
  const { colors, height } = useTheme();
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expanded, setExpanded] = useState(false);

  const numericCols = useMemo(() => {
    return headers.map((_, ci) => {
      if (ci === 0) return false;
      let numericCount = 0;
      for (const r of rows) {
        if (parseNumericCell(r[ci] ?? '') !== null) numericCount += 1;
      }
      return rows.length > 0 && numericCount >= Math.ceil(rows.length * 0.5);
    });
  }, [headers, rows]);

  const sortedRows = useMemo(() => {
    if (sortCol === null) return rows;
    const col = sortCol;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = String(a[col] ?? '').trim();
      const bv = String(b[col] ?? '').trim();
      const an = parseNumericCell(av);
      const bn = parseNumericCell(bv);
      if (an !== null && bn !== null) {
        return (an - bn) * dir;
      }
      return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [rows, sortCol, sortDir]);

  const handleSort = (ci: number) => {
    if (sortCol === ci) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(ci);
      setSortDir(numericCols[ci] ? 'desc' : 'asc');
    }
  };

  const isCompactFit = headers.length <= 4;

  const renderTableContent = () => (
    <View style={[styles.tableWrap, isCompactFit ? { width: '100%' } : null]}>
      <View
        style={[
          styles.tableHeaderRow,
          { backgroundColor: colors.wash, borderBottomColor: colors.rule },
        ]}
      >
        {headers.map((h, ci) => {
          const isSorted = sortCol === ci;
          const isRight = ci > 0;
          const arrow = isSorted ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '';
          return (
            <Pressable
              key={ci}
              onPress={() => handleSort(ci)}
              accessibilityRole="button"
              accessibilityLabel={`Sort by ${h}${
                isSorted ? (sortDir === 'desc' ? ', descending' : ', ascending') : ''
              }`}
              style={[
                isCompactFit ? styles.tableCellFit : styles.tableCell,
                ci === 0 ? (isCompactFit ? styles.tableFirstCellFit : styles.tableFirstCell) : null,
                { alignItems: isRight ? 'flex-end' : 'flex-start' },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.tableHeaderText,
                  {
                    color: isSorted ? colors.ink : colors.muted,
                    textAlign: isRight ? 'right' : 'left',
                  },
                ]}
              >
                {h}
                {arrow}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {sortedRows.map((row, ri) => (
        <View
          key={ri}
          style={[
            styles.tableRow,
            ri < sortedRows.length - 1
              ? { borderBottomWidth: 1, borderBottomColor: colors.rule }
              : null,
          ]}
        >
          {headers.map((_, ci) => {
            const isRight = ci > 0;
            const isMono = numericCols[ci];
            return (
              <View
                key={ci}
                style={[
                  isCompactFit ? styles.tableCellFit : styles.tableCell,
                  ci === 0 ? (isCompactFit ? styles.tableFirstCellFit : styles.tableFirstCell) : null,
                  { alignItems: isRight ? 'flex-end' : 'flex-start' },
                ]}
              >
                <InlineRichLine
                  text={row[ci] ?? ''}
                  baseStyle={[
                    styles.tableCellText,
                    {
                      color: colors.ink,
                      textAlign: isRight ? 'right' : 'left',
                      fontFamily: isMono ? fonts.monoMedium : ci === 0 ? fonts.semibold : fonts.medium,
                      fontVariant: isMono ? ['tabular-nums'] : undefined,
                    },
                  ]}
                  onInternalRoute={onInternalRoute}
                  onPressCitation={onPressCitation}
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );

  const renderTableGrid = (maxH: number) => (
    <ScrollView
      style={{ maxHeight: maxH }}
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
    >
      {isCompactFit ? (
        renderTableContent()
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {renderTableContent()}
        </ScrollView>
      )}
    </ScrollView>
  );

  return (
    <View style={[styles.tableScroll, { borderColor: colors.rule, backgroundColor: colors.paper }]}>
      <View style={[styles.tableTopBar, { borderBottomColor: colors.rule }]}>
        <Text style={[styles.tableMetaText, { color: colors.muted }]}>
          {rows.length} {rows.length === 1 ? 'row' : 'rows'}
          {sortCol !== null ? ` · Sorted by ${headers[sortCol]}` : ''}
        </Text>
        <Pressable
          onPress={() => setExpanded(true)}
          accessibilityRole="button"
          accessibilityLabel="Expand table"
          style={styles.tableExpandBtn}
        >
          <Text style={[styles.tableExpandText, { color: colors.ink }]}>Expand</Text>
          <Icon name="arrow-up-right" size={14} color={colors.muted} />
        </Pressable>
      </View>

      {renderTableGrid(Math.round(height * 0.44))}

      <Modal visible={expanded} transparent animationType="slide" onRequestClose={() => setExpanded(false)}>
        <View style={[styles.tableModalShell, { backgroundColor: colors.paper }]}>
          <View style={[styles.tableModalHead, { borderBottomColor: colors.rule }]}>
            <Text style={[styles.tableModalTitle, { color: colors.ink }]}>
              Table view ({rows.length})
            </Text>
            <Pressable
              onPress={() => setExpanded(false)}
              accessibilityRole="button"
              accessibilityLabel="Close table"
              style={[styles.tableModalClose, { backgroundColor: colors.wash }]}
            >
              <Icon name="x" size={18} color={colors.ink} />
            </Pressable>
          </View>
          <Text style={[styles.tableModalHint, { color: colors.muted }]}>
            Tap any column header to sort numerically or alphabetically.
          </Text>
          <View style={[styles.tableScroll, { borderColor: colors.rule, marginHorizontal: 18 }]}>
            {renderTableGrid(Math.round(height * 0.65))}
          </View>
        </View>
      </Modal>
    </View>
  );
};

export const CopilotMarkdown: React.FC<CopilotMarkdownProps> = ({
  text,
  animate = false,
  onInternalRoute,
  onPressCitation,
  onWritingProgress,
  onWritingComplete,
}) => {
  const { colors, reduceMotion } = useTheme();
  const shouldWrite = animate && !reduceMotion;
  const revealTokens = useMemo(() => tokenizeMarkdownForReveal(text), [text]);
  const [visibleCount, setVisibleCount] = useState<number>(() =>
    shouldWrite ? Math.min(2, revealTokens.length) : revealTokens.length
  );
  const completedRef = useRef<boolean>(!shouldWrite);
  const onProgressRef = useRef(onWritingProgress);
  const onCompleteRef = useRef(onWritingComplete);
  onProgressRef.current = onWritingProgress;
  onCompleteRef.current = onWritingComplete;

  const op = useSharedValue(shouldWrite ? 0 : 1);
  const ty = useSharedValue(shouldWrite ? 8 : 0);

  useEffect(() => {
    if (!shouldWrite) {
      op.value = 1;
      ty.value = 0;
      setVisibleCount(revealTokens.length);
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
      return;
    }

    completedRef.current = false;
    op.value = 0;
    ty.value = 8;
    op.value = withTiming(1, { duration: 220, easing: EASE_BROWSER });
    ty.value = withTiming(0, { duration: 260, easing: EASE_BROWSER });

    const total = revealTokens.length;
    if (total <= 1) {
      setVisibleCount(total);
      completedRef.current = true;
      onCompleteRef.current?.();
      return;
    }

    const targetTicks = Math.min(130, total);
    const stepSize = Math.max(1, Math.ceil(total / targetTicks));
    let current = Math.min(stepSize, total);
    let tickCount = 0;
    setVisibleCount(current);

    const timer = setInterval(() => {
      current = Math.min(total, current + stepSize);
      tickCount += 1;
      setVisibleCount(current);
      if (tickCount % 7 === 0) {
        onProgressRef.current?.();
      }
      if (current >= total) {
        clearInterval(timer);
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current?.();
        }
      }
    }, 43);

    return () => clearInterval(timer);
  }, [shouldWrite, text, revealTokens.length, op, ty]);

  const isWriting = shouldWrite && visibleCount < revealTokens.length;
  const visibleText = useMemo(() => {
    if (!shouldWrite || visibleCount >= revealTokens.length) return text;
    return revealTokens.slice(0, visibleCount).join('');
  }, [shouldWrite, visibleCount, revealTokens, text]);

  const blocks = useMemo(() => parseMarkdownBlocks(visibleText), [visibleText]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: ty.value }],
  }));

  const handleFinishImmediately = () => {
    if (!isWriting) return;
    setVisibleCount(revealTokens.length);
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  };

  if (!blocks.length && !isWriting) return null;

  const bodyStyle = [styles.bodyText, { color: colors.ink }];

  const contentNode = (
    <Animated.View style={[styles.container, animStyle]}>
      {blocks.map((block, idx) => {
        if (block.type === 'hr') {
          return <View key={idx} style={[styles.hr, { backgroundColor: colors.rule }]} />;
        }
        if (block.type === 'heading') {
          const size = block.level === 1 ? 19 : block.level === 2 ? 17 : 15.5;
          return (
            <View key={idx} style={idx > 0 ? { marginTop: 6 } : undefined}>
              <InlineRichLine
                text={block.text}
                baseStyle={[
                  styles.heading,
                  { fontSize: size, lineHeight: size + 7, color: colors.ink },
                ]}
                onInternalRoute={onInternalRoute}
                onPressCitation={onPressCitation}
              />
            </View>
          );
        }
        if (block.type === 'math_block') {
          return (
            <View
              key={idx}
              style={[styles.mathBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}
            >
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <InlineMathText text={block.raw} style={bodyStyle} />
              </ScrollView>
            </View>
          );
        }
        if (block.type === 'code') {
          return (
            <View
              key={idx}
              style={[styles.codeBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}
            >
              <View style={styles.codeHead}>
                <Text style={[styles.codeLang, { color: colors.muted }]}>
                  {block.lang || 'code'}
                </Text>
                <Pressable
                  onPress={() => Share.share({ message: block.code }).catch(() => {})}
                  style={styles.codeCopyBtn}
                >
                  <Icon name="copy" size={13} color={colors.muted} />
                  <Text style={[styles.codeLang, { color: colors.muted }]}>Copy</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <Text style={[styles.codeText, { color: colors.ink }]}>{block.code}</Text>
              </ScrollView>
            </View>
          );
        }
        if (block.type === 'blockquote') {
          return (
            <View
              key={idx}
              style={[
                styles.quoteBox,
                { borderLeftColor: colors.ink, backgroundColor: colors.wash },
              ]}
            >
              <InlineRichLine
                text={block.text}
                baseStyle={[styles.quoteText, { color: colors.ink }]}
                onInternalRoute={onInternalRoute}
                onPressCitation={onPressCitation}
              />
            </View>
          );
        }
        if (block.type === 'bullet_list') {
          return (
            <View key={idx} style={styles.listWrap}>
              {block.items.map((item, j) => (
                <View key={j} style={styles.listRow}>
                  <View style={[styles.bulletDot, { backgroundColor: colors.ink }]} />
                  <View style={{ flex: 1 }}>
                    <InlineRichLine
                      text={item}
                      baseStyle={bodyStyle}
                      onInternalRoute={onInternalRoute}
                      onPressCitation={onPressCitation}
                    />
                  </View>
                </View>
              ))}
            </View>
          );
        }
        if (block.type === 'ordered_list') {
          return (
            <View key={idx} style={styles.listWrap}>
              {block.items.map((item, j) => (
                <View key={j} style={styles.listRow}>
                  <Text style={[styles.listNum, { color: colors.muted }]}>{item.num}.</Text>
                  <View style={{ flex: 1 }}>
                    <InlineRichLine
                      text={item.text}
                      baseStyle={bodyStyle}
                      onInternalRoute={onInternalRoute}
                      onPressCitation={onPressCitation}
                    />
                  </View>
                </View>
              ))}
            </View>
          );
        }
        if (block.type === 'table') {
          return (
            <SortableMonochromeTable
              key={idx}
              headers={block.headers}
              rows={block.rows}
              onInternalRoute={onInternalRoute}
              onPressCitation={onPressCitation}
            />
          );
        }
        return (
          <InlineRichLine
            key={idx}
            text={block.text}
            baseStyle={bodyStyle}
            onInternalRoute={onInternalRoute}
            onPressCitation={onPressCitation}
          />
        );
      })}
      {isWriting ? <WritingCursor color={colors.muted} /> : null}
    </Animated.View>
  );

  if (isWriting) {
    return (
      <Pressable onPress={handleFinishImmediately} accessibilityRole="button" accessibilityLabel="Reveal full answer">
        {contentNode}
      </Pressable>
    );
  }
  return contentNode;
};

const styles = StyleSheet.create({
  container: {
    gap: 9,
  },
  writingEdgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  writingCursorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  writingCursorHint: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 0.2,
  },
  bodyText: {
    fontFamily: fonts.medium,
    fontSize: 15.5,
    lineHeight: 24.5,
    letterSpacing: -0.2,
  },
  heading: {
    fontFamily: fonts.bold,
    letterSpacing: -0.45,
  },
  hr: {
    height: 1,
    width: '100%',
    marginVertical: 4,
  },
  listWrap: {
    gap: 6,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingLeft: 2,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 10,
  },
  listNum: {
    fontFamily: fonts.monoMedium,
    fontSize: 13,
    lineHeight: 24,
    minWidth: 18,
  },
  quoteBox: {
    borderLeftWidth: 2.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  quoteText: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    lineHeight: 22,
  },
  mathBox: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  codeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  codeLang: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    textTransform: 'uppercase',
  },
  codeCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  codeText: {
    fontFamily: fonts.monoRegular,
    fontSize: 12.5,
    lineHeight: 19,
  },
  tableScroll: {
    borderWidth: 1,
    borderRadius: 19,
    overflow: 'hidden',
    marginVertical: 4,
  },
  tableTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  tableMetaText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  tableExpandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  tableExpandText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  tableWrap: {
    minWidth: '100%',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tableRow: {
    flexDirection: 'row',
  },
  tableCell: {
    minWidth: 86,
    maxWidth: 210,
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  tableFirstCell: {
    minWidth: 112,
  },
  tableCellFit: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  tableFirstCellFit: {
    flex: 1.35,
    paddingLeft: 13,
  },
  tableHeaderText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: -0.1,
  },
  tableCellText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  tableModalShell: {
    flex: 1,
    paddingTop: 52,
    paddingBottom: 24,
  },
  tableModalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  tableModalTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.6,
  },
  tableModalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableModalHint: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  routeChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  routeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  routeChipText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
});
