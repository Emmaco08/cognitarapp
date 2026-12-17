import React, { createContext, useContext, useEffect } from 'react';
import { DimensionValue, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming,
} from 'react-native-reanimated';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';

type Base = { style?: StyleProp<ViewStyle>; label?: string };
type ScopeProps = Base & { children: React.ReactNode };

const Nested = createContext(false);
const OnInk = createContext(false);

/**
 * One composited opacity animation per independent region. A list of dozens
 * of shapes still costs one animation, no measurements or per-frame JS.
 * Reserve the layout immediately. Fast responses finish before motion starts.
 */
function Pulse({ children, style, label = 'Loading content' }: ScopeProps) {
  const { reduceMotion, isAppActive } = useTheme();
  const focused = useSafeIsFocused();
  const opacity = useSharedValue(1);
  const animate = !reduceMotion && isAppActive && focused;
  useEffect(() => {
    opacity.value = 1;
    if (animate) {
      opacity.value = withDelay(320, withRepeat(
        withTiming(0.81, { duration: 940, easing: Easing.inOut(Easing.quad) }), -1, true,
      ));
    }
    return () => cancelAnimation(opacity);
  }, [animate, opacity]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      aria-busy={true}
      pointerEvents="none"
      style={[style, pulseStyle]}
    >
      <Nested.Provider value>{children}</Nested.Provider>
    </Animated.View>
  );
}

export function GlassSkeletonScope(props: ScopeProps) {
  // Nested groups preserve their layout but do not speak or animate twice.
  return useContext(Nested)
    ? <View style={props.style}>{props.children}</View>
    : <Pulse {...props} />;
}

export interface GlassBoxProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  circle?: boolean;
  tone?: 'default' | 'elevated' | 'darkHero';
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Small isolated counts and badges are deliberately still. */
export function GlassBox({ width, height, radius = 7, circle, tone, style, children }: GlassBoxProps) {
  const { isDark } = useTheme();
  const onInk = useContext(OnInk);
  const strong = tone === 'elevated';
  const color = onInk || tone === 'darkHero' || isDark
    ? strong ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.105)'
    : strong ? 'rgba(18,18,18,0.145)' : 'rgba(18,18,18,0.075)';
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[{
        width: width ?? (circle ? height : undefined),
        height: height ?? (circle ? width : undefined),
        borderRadius: circle ? 999 : radius,
        backgroundColor: color,
      }, style]}
    >
      {children}
    </View>
  );
}

function SectionTitle() {
  return <GlassBox width="36%" height={15} tone="elevated" style={s.section} />;
}

function InkPanel({ children, style }: ScopeProps) {
  const { colors, isDark } = useTheme();
  return (
    <View style={[s.panel, { backgroundColor: colors.heroBg, borderColor: colors.heroBorder, borderWidth: isDark ? 1 : 0 }, style]}>
      <OnInk.Provider value>{children}</OnInk.Provider>
    </View>
  );
}

/** A quiet contour of the app's wireframe art; no canvas during a fetch. */
function Orbit({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      {[-30, 0, 30].map((angle) => (
        <View key={angle} style={[s.orbit, { transform: [{ rotate: angle + 'deg' }] }]} />
      ))}
    </View>
  );
}

export function GlassHeroCardSkeleton({
  dark = true, height = 196, style, label = 'Loading overview', action = true,
}: Base & { dark?: boolean; height?: number; action?: boolean }) {
  const { colors, isCompactWidth } = useTheme();
  const body = (
    <GlassSkeletonScope label={label} style={[s.row, { minHeight: height, paddingHorizontal: 20 }]}>
      <View style={s.copy}>
        <GlassBox width="63%" height={15} />
        <GlassBox width="94%" height={24} tone="elevated" style={{ marginTop: 9 }} />
        <GlassBox width="74%" height={11} />
        {action ? <GlassBox width="82%" height={42} radius={18} tone="elevated" style={{ marginTop: 12 }} /> : null}
      </View>
      <Orbit size={isCompactWidth ? 82 : 106} />
    </GlassSkeletonScope>
  );
  return dark
    ? <InkPanel style={style}>{body}</InkPanel>
    : <View style={[s.panel, { backgroundColor: colors.wash }, style]}>{body}</View>;
}

type Leading = 'avatar' | 'paper' | 'icon' | 'none';
type ListProps = Base & {
  rows?: number;
  showAvatar?: boolean;
  leading?: Leading;
  showTag?: boolean;
  framed?: boolean;
  threeLines?: boolean;
};

export function GlassListSkeleton({
  rows = 5, showAvatar = true, leading = showAvatar ? 'avatar' : 'none',
  showTag = true, framed = true, threeLines = false, style, label = 'Loading list',
}: ListProps) {
  const { colors } = useTheme();
  return (
    <GlassSkeletonScope label={label} style={[framed && [s.deck, { backgroundColor: colors.wash }], style]}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[
          s.row, s.listRow, threeLines && { minHeight: 88 },
          index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
        ]}>
          {leading === 'none' ? null : (
            <GlassBox width={leading === 'paper' ? 43 : 42} height={leading === 'paper' ? 49 : 42}
              radius={14} circle={leading === 'avatar'} />
          )}
          <View style={s.copy}>
            <GlassBox width={index % 3 === 0 ? '68%' : index % 3 === 1 ? '54%' : '79%'} height={13} tone="elevated" />
            <GlassBox width={index % 2 ? '80%' : '91%'} height={9} />
            {threeLines && <GlassBox width="58%" height={8} />}
          </View>
          {showTag && <GlassBox width={52} height={23} radius={14} />}
        </View>
      ))}
    </GlassSkeletonScope>
  );
}

export type GlassPeopleSkeletonProps = Base & { rowCount?: number };
export function GlassPeopleSkeleton({ rowCount = 5, label = 'Loading people', ...rest }: GlassPeopleSkeletonProps) {
  return <GlassListSkeleton rows={rowCount} label={label} {...rest} />;
}

export type GlassPapersSkeletonProps = Base & {
  rowCount?: number;
  layout?: 'list' | 'grid' | 'exam' | 'admin';
};

export function GlassPapersSkeleton({
  rowCount = 4, layout = 'list', style, label = 'Loading papers',
}: GlassPapersSkeletonProps) {
  const { colors, isCompactWidth } = useTheme();
  if (layout === 'list' || layout === 'admin') {
    return <GlassListSkeleton rows={rowCount} leading="paper" threeLines={layout === 'admin'} framed={false} style={style} label={label} />;
  }
  if (layout === 'grid') {
    return (
      <GlassSkeletonScope label={label} style={[s.grid, style]}>
        {Array.from({ length: rowCount }, (_, index) => (
          <View key={index} style={[s.gridCell, { borderColor: colors.rule }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <GlassBox width={34} height={36} radius={12} />
              <GlassBox width="36%" height={19} radius={12} />
            </View>
            <GlassBox width={index % 2 ? '81%' : '67%'} height={14} tone="elevated" />
            <GlassBox width="94%" height={9} />
            <GlassBox width="50%" height={9} />
          </View>
        ))}
      </GlassSkeletonScope>
    );
  }
  return (
    <GlassSkeletonScope label={label} style={style}>
      <SectionTitle />
      {Array.from({ length: rowCount }, (_, index) => (
        <View key={index} style={[s.row, s.exam, { backgroundColor: colors.wash }]}>
          <GlassBox width={isCompactWidth ? 57 : 68} height={isCompactWidth ? 70 : 78} radius={15} tone="elevated" />
          <View style={s.copy}>
            <GlassBox width="43%" height={9} />
            <GlassBox width={index % 2 ? '92%' : '72%'} height={16} tone="elevated" />
            <GlassBox width="81%" height={10} />
          </View>
          <GlassBox width={17} height={17} circle />
        </View>
      ))}
    </GlassSkeletonScope>
  );
}

export function GlassFormSkeleton({ sections = 4, style, label = 'Loading form' }: Base & { sections?: number }) {
  const { colors } = useTheme();
  return (
    <GlassSkeletonScope label={label} style={style}>
      {Array.from({ length: sections }, (_, index) => (
        <View key={index} style={s.field}>
          <GlassBox width={index % 2 ? '30%' : '21%'} height={12} tone="elevated" />
          <View style={[s.input, { borderColor: colors.rule, backgroundColor: colors.wash }]}>
            <GlassBox width={index % 2 ? '41%' : '56%'} height={12} />
          </View>
        </View>
      ))}
    </GlassSkeletonScope>
  );
}

export function GlassStatsSkeleton({
  count = 3, labels, style, label = 'Loading totals',
}: Base & { count?: number; labels?: string[] }) {
  const { colors, isCompactWidth } = useTheme();
  return (
    <GlassSkeletonScope label={label} style={[s.statRow, style]}>
      {Array.from({ length: labels?.length ?? count }, (_, i) => (
        <View key={i} style={[s.stat, { backgroundColor: colors.wash, paddingHorizontal: isCompactWidth ? 10 : 14 }]}>
          <GlassBox width="53%" height={21} tone="elevated" />
          {labels?.[i]
            ? <Text numberOfLines={1} style={[s.statLabel, { color: colors.muted }]}>{labels[i]}</Text>
            : <GlassBox width="76%" height={11} />}
        </View>
      ))}
    </GlassSkeletonScope>
  );
}

export function GlassAnalyticsSkeleton({ style, label = 'Loading analytics', chart = true }: Base & { chart?: boolean }) {
  const { colors } = useTheme();
  return (
    <GlassSkeletonScope label={label} style={style}>
      <GlassStatsSkeleton />
      {chart && (
        <View style={[s.deck, s.chart, { borderColor: colors.rule }]}>
          <GlassBox width="52%" height={14} tone="elevated" />
          <View style={s.bars}>
            {[56, 71, 59, 95, 67, 82].map((height, i) => (
              <View key={i} style={s.barSlot}>
                <GlassBox height={height} width="56%" style={{ maxWidth: 26 }} />
                <GlassBox height={7} width="73%" />
              </View>
            ))}
          </View>
        </View>
      )}
      <SectionTitle />
      <GlassListSkeleton rows={4} leading="icon" />
    </GlassSkeletonScope>
  );
}

export function GlassClassesSkeleton() {
  return (
    <GlassSkeletonScope label="Loading classes and students">
      <View style={s.pills}>
        {[0, 1, 2].map((i) => <GlassBox key={i} width="26%" height={40} radius={25} />)}
      </View>
      <GlassHeroCardSkeleton height={130} action={false} />
      <View style={[s.row, { marginTop: 13 }]}>
        {[0, 1].map((i) => <GlassBox key={i} height={50} radius={17} style={s.column} />)}
      </View>
      <SectionTitle />
      <GlassBox height={54} radius={15} style={{ marginBottom: 10 }} />
      <GlassListSkeleton rows={3} framed={false} showTag={false} />
    </GlassSkeletonScope>
  );
}

export type GlassResultsSkeletonProps = Base & { rowCount?: number };
export function GlassResultsSkeleton({ rowCount = 4, style }: GlassResultsSkeletonProps) {
  return (
    <View style={style}>
      <InkPanel>
        <GlassSkeletonScope style={[s.row, s.dialRow]} label="Loading term scores">
          <View style={s.dialBox}>
            <View style={s.dial}>
              <GlassBox width="49%" height={29} tone="elevated" />
              <GlassBox width="55%" height={10} />
            </View>
          </View>
          <View style={[s.copy, { gap: 10 }]}>
            {[0, 1].map((i) => (
              <View key={i} style={s.fact}>
                <GlassBox width="79%" height={10} />
                <GlassBox width="55%" height={16} tone="elevated" />
              </View>
            ))}
          </View>
        </GlassSkeletonScope>
      </InkPanel>
      <GlassSkeletonScope label="Loading transcript">
        <SectionTitle />
        <GlassBox height={44} radius={15} style={{ marginBottom: 10 }} />
        <GlassListSkeleton rows={rowCount} leading="icon" framed={false} />
      </GlassSkeletonScope>
    </View>
  );
}

export function GlassAccessSkeleton() {
  const { colors } = useTheme();
  return (
    <GlassSkeletonScope label="Checking school access">
      <View style={s.power}>
        <View style={[s.powerRing, { borderColor: colors.shade }]}>
          <GlassBox width={107} circle />
        </View>
        <GlassBox width="48%" height={24} tone="elevated" />
        <GlassBox width="71%" height={12} />
      </View>
      <GlassListSkeleton rows={2} showAvatar={false} style={{ marginBottom: 14 }} />
      <GlassListSkeleton rows={3} leading="icon" />
    </GlassSkeletonScope>
  );
}

export type GlassDetailSkeletonProps = Base & {
  cardCount?: number;
  showStats?: boolean;
  variant?: 'paper' | 'slip' | 'profile' | 'questions' | 'entrance';
};
export function GlassDetailSkeleton({
  cardCount = 3, showStats = true, variant = 'paper', label = 'Loading paper', style,
}: GlassDetailSkeletonProps) {
  const { colors } = useTheme();
  return (
    <GlassSkeletonScope label={label} style={style}>
      {variant === 'profile' ? (
        <View style={s.profile}>
          <GlassBox width={78} circle />
          <GlassBox width="47%" height={19} tone="elevated" />
          <GlassBox width="34%" height={11} />
        </View>
      ) : variant === 'slip' ? (
        <View style={[s.slip, { backgroundColor: colors.wash }]}>
          <GlassBox width="31%" height={12} />
          <GlassBox width="49%" height={39} tone="elevated" />
          <GlassBox width="83%" height={12} />
        </View>
      ) : variant !== 'questions' ? (
        <GlassHeroCardSkeleton height={variant === 'entrance' ? 138 : 162} action={false} />
      ) : null}
      {variant === 'entrance' ? (
        <View style={[s.row, { justifyContent: 'space-around', marginTop: 17 }]}>
          {[0, 1, 2, 3].map((i) => <GlassBox key={i} width={44} height={44} radius={14} />)}
        </View>
      ) : showStats && variant !== 'questions' && variant !== 'slip' ? <GlassStatsSkeleton /> : null}
      {variant === 'paper' || variant === 'questions' ? (
        Array.from({ length: cardCount }, (_, i) => (
          <View key={i} style={[s.question, { borderColor: colors.rule }]}>
            <GlassBox width="32%" height={11} />
            <GlassBox width={i % 2 ? '81%' : '96%'} height={14} tone="elevated" />
            <GlassBox width="67%" height={13} tone="elevated" />
          </View>
        ))
      ) : (
        <>
          <SectionTitle />
          <GlassListSkeleton rows={cardCount} leading="icon" />
        </>
      )}
    </GlassSkeletonScope>
  );
}

const s = StyleSheet.create({
  panel: { borderRadius: 26, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 8 },
  column: { flex: 1 },
  orbit: {
    position: 'absolute', top: '4%', bottom: '4%', left: '19%', right: '19%',
    borderWidth: 1.5, borderRadius: 999, borderColor: 'rgba(255,255,255,0.17)',
  },
  deck: { borderRadius: 22, paddingHorizontal: 15, paddingVertical: 3 },
  listRow: { minHeight: 74, paddingVertical: 10 },
  section: { marginTop: 25, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  gridCell: { width: '48%', flexGrow: 1, padding: 12, borderWidth: 1, borderRadius: 19, gap: 10 },
  exam: { borderRadius: 23, padding: 13, marginBottom: 12 },
  field: { marginTop: 18, gap: 10 },
  input: { borderRadius: 15, borderWidth: 1, minHeight: 54, paddingHorizontal: 14, justifyContent: 'center' },
  statRow: { flexDirection: 'row', gap: 10, marginVertical: 11 },
  stat: { flex: 1, minHeight: 70, borderRadius: 17, justifyContent: 'center', gap: 7, paddingVertical: 12 },
  statLabel: { fontFamily: fonts.semibold, fontSize: 11 },
  // Match the dashboard's heading, chart (129 + 16) and label line.
  chart: { paddingTop: 26, paddingBottom: 18, marginTop: 14, borderWidth: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 174 },
  barSlot: { flex: 1, alignItems: 'center', gap: 10 },
  pills: { flexDirection: 'row', gap: 8, paddingTop: 2, paddingBottom: 17 },
  dialRow: { minHeight: 193, paddingLeft: 6, paddingRight: 16 },
  dialBox: { width: '59%', alignItems: 'center' },
  dial: {
    width: '88%', aspectRatio: 1, maxWidth: 153, maxHeight: 153, borderRadius: 999,
    borderWidth: 9, borderColor: 'rgba(255,255,255,0.15)', borderBottomColor: 'transparent',
    alignItems: 'center', justifyContent: 'center', gap: 7,
  },
  fact: { gap: 7, paddingVertical: 7 },
  power: { alignItems: 'center', paddingVertical: 20, gap: 12 },
  powerRing: {
    width: 196, height: 196, borderWidth: 11, borderRadius: 100,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  profile: { alignItems: 'center', gap: 10, paddingVertical: 15 },
  slip: { borderRadius: 22, gap: 16, padding: 20, minHeight: 152 },
  question: { borderRadius: 20, gap: 11, padding: 16, marginVertical: 6, borderWidth: 1 },
});
