import React, { createContext, useContext } from 'react';
import {
  DimensionValue,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';

const SHEEN_PERIOD_MS = 1400;
const SHEEN_RIBBON_WIDTH = 132;

const GlassClockContext = createContext<SharedValue<number> | null>(null);

/**
 * Shared UI-thread Reanimated clock (0 -> 1 over 1400ms linear repeat),
 * automatically paused when unfocused, backgrounded, or when reduceMotion is active.
 */
export const GlassSkeletonScope: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const { isAppActive, reduceMotion } = useTheme();
  const isFocused = useSafeIsFocused();
  const clock = useSharedValue(0);
  const shouldAnimate = isFocused && isAppActive && !reduceMotion;

  useFrameCallback((frameInfo) => {
    'worklet';
    const dt = frameInfo.timeSincePreviousFrame ?? 16.67;
    const clampedDt = dt > 64 ? 16.67 : dt;
    clock.value = (clock.value + clampedDt / SHEEN_PERIOD_MS) % 1;
  }, shouldAnimate);

  return (
    <GlassClockContext.Provider value={clock}>
      {style ? <View style={style}>{children}</View> : children}
    </GlassClockContext.Provider>
  );
};

export interface GlassBoxProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  circle?: boolean;
  shimmer?: boolean;
  tone?: 'default' | 'elevated' | 'darkHero';
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Zero-SVG frosted monochrome glass skeleton block with GPU-composited specular sheen.
 * Inflates ~10x faster on Android than SVG-gradient skeletons so tab transitions stay <16ms.
 */
export const GlassBox: React.FC<GlassBoxProps> = ({
  width,
  height,
  radius = 12,
  circle = false,
  shimmer = true,
  tone = 'default',
  children,
  style,
}) => {
  const { isDark, isAppActive, reduceMotion, width: screenWidth } = useTheme();
  const isFocused = useSafeIsFocused();
  const sharedClock = useContext(GlassClockContext);
  const localClock = useSharedValue(0);

  const useLocalClock = !sharedClock && shimmer && isFocused && isAppActive && !reduceMotion;
  useFrameCallback((frameInfo) => {
    'worklet';
    const dt = frameInfo.timeSincePreviousFrame ?? 16.67;
    const clampedDt = dt > 64 ? 16.67 : dt;
    localClock.value = (localClock.value + clampedDt / SHEEN_PERIOD_MS) % 1;
  }, useLocalClock);

  const activeClock = sharedClock ?? localClock;
  const numericWidth = typeof width === 'number' ? width : Math.min(340, screenWidth - 44);
  const boxWidthSV = useSharedValue(Math.max(40, numericWidth));

  const resolvedWidth: DimensionValue | undefined =
    circle && width === undefined && typeof height === 'number' ? height : width;
  const resolvedHeight: DimensionValue | undefined =
    circle && height === undefined && typeof width === 'number' ? width : height;
  const resolvedRadius = circle
    ? typeof resolvedWidth === 'number'
      ? resolvedWidth / 2
      : 999
    : radius;

  const isDarkSurface = isDark || tone === 'darkHero';

  const surfaceBg =
    tone === 'darkHero'
      ? 'rgba(255, 255, 255, 0.085)'
      : isDark
      ? tone === 'elevated'
        ? 'rgba(255, 255, 255, 0.082)'
        : 'rgba(255, 255, 255, 0.052)'
      : tone === 'elevated'
      ? 'rgba(18, 18, 18, 0.068)'
      : 'rgba(18, 18, 18, 0.044)';

  const borderColor =
    tone === 'darkHero'
      ? 'rgba(255, 255, 255, 0.12)'
      : isDark
      ? 'rgba(255, 255, 255, 0.09)'
      : 'rgba(18, 18, 18, 0.072)';

  const topRimColor =
    tone === 'darkHero'
      ? 'rgba(255, 255, 255, 0.18)'
      : isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(255, 255, 255, 0.85)';

  const edgeSheen = isDarkSurface ? 'rgba(255, 255, 255, 0.045)' : 'rgba(255, 255, 255, 0.28)';
  const coreSheen = isDarkSurface ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.66)';

  const onLayout = (e: LayoutChangeEvent) => {
    const lw = e.nativeEvent.layout.width;
    if (lw > 0) {
      boxWidthSV.value = lw;
    }
  };

  const sheenStyle = useAnimatedStyle(() => {
    const bw = boxWidthSV.value;
    const ribbonW = Math.min(SHEEN_RIBBON_WIDTH, Math.max(54, bw * 0.68));
    const tx = -ribbonW + activeClock.value * (bw + ribbonW * 1.45);
    return {
      width: ribbonW,
      transform: [{ translateX: tx }],
    };
  });

  return (
    <View
      onLayout={onLayout}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.box,
        {
          width: resolvedWidth,
          height: resolvedHeight,
          borderRadius: resolvedRadius,
          backgroundColor: surfaceBg,
          borderColor,
          borderTopColor: topRimColor,
        },
        style,
      ]}
    >
      {children}
      {shimmer && !reduceMotion ? (
        <Animated.View pointerEvents="none" style={[styles.sheenRibbon, sheenStyle]}>
          <View style={[styles.sheenEdge, { backgroundColor: edgeSheen }]} />
          <View style={[styles.sheenCore, { backgroundColor: coreSheen }]} />
          <View style={[styles.sheenEdge, { backgroundColor: edgeSheen }]} />
        </Animated.View>
      ) : null}
    </View>
  );
};

/**
 * Content-only Hero Glass Card skeleton (keeps greeting, quick-action tiles, and section titles real).
 */
export const GlassHeroCardSkeleton: React.FC<{
  dark?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ dark = false, height = 196, style }) => {
  const { isDark } = useTheme();
  const useDark = dark || isDark;
  const innerTone = useDark ? 'darkHero' : 'elevated';
  return (
    <GlassSkeletonScope style={style}>
      <GlassBox
        radius={25}
        shimmer={!useDark}
        style={[
          styles.heroCard,
          {
            minHeight: height,
            backgroundColor: useDark ? (isDark ? '#232323' : '#141414') : undefined,
            borderColor: useDark ? 'rgba(255,255,255,0.09)' : undefined,
          },
        ]}
      >
        <GlassBox width={104} height={24} radius={999} tone={innerTone} />
        <View style={{ gap: 10, marginTop: 18 }}>
          <GlassBox width="66%" height={28} radius={9} tone={innerTone} />
          <GlassBox width="44%" height={16} radius={6} tone={innerTone} />
        </View>
        <View style={[styles.rowBetween, { marginTop: 22 }]}>
          <GlassBox width={132} height={40} radius={999} tone={innerTone} />
        </View>
      </GlassBox>
    </GlassSkeletonScope>
  );
};

/**
 * Content-only dynamic list skeleton (renders ONLY the loading rows beneath real headers, tabs & search).
 */
export const GlassListSkeleton: React.FC<{
  rows?: number;
  showAvatar?: boolean;
  showTag?: boolean;
  framed?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ rows = 5, showAvatar = true, showTag = true, framed = true, style }) => {
  const list = Array.from({ length: rows });
  const content = list.map((_, idx) => (
    <View
      key={idx}
      style={[
        styles.listRow,
        !framed ? { paddingHorizontal: 2 } : null,
        idx > 0 ? styles.rowDivider : null,
      ]}
    >
      {showAvatar ? <GlassBox width={40} height={40} circle tone="elevated" /> : null}
      <View style={styles.rowBody}>
        <GlassBox
          width={idx % 3 === 0 ? '62%' : idx % 3 === 1 ? '50%' : '70%'}
          height={15}
          radius={6}
          tone="elevated"
        />
        <GlassBox width={idx % 2 === 0 ? '42%' : '54%'} height={12} radius={5} />
      </View>
      {showTag ? <GlassBox width={56} height={24} radius={999} /> : null}
    </View>
  ));

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      {framed ? (
        <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
          {content}
        </GlassBox>
      ) : (
        <View>{content}</View>
      )}
    </GlassSkeletonScope>
  );
};

/**
 * Content-only Paper Cards skeleton (for Admin/Teacher Papers & Student Exams below real search & pills).
 */
export const GlassPaperCardsSkeleton: React.FC<{
  count?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ count = 4, style }) => {
  const cards = Array.from({ length: count });
  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      {cards.map((_, idx) => (
        <GlassBox key={idx} radius={22} shimmer={false} style={styles.paperCard}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 8 }}>
              <GlassBox width={idx % 2 === 0 ? '70%' : '58%'} height={17} radius={7} tone="elevated" />
              <GlassBox width="46%" height={12} radius={5} />
            </View>
            <GlassBox width={64} height={24} radius={999} tone="elevated" />
          </View>
          <View style={[styles.pillRow, { marginTop: 12 }]}>
            <GlassBox width={74} height={22} radius={999} />
            <GlassBox width={68} height={22} radius={999} />
            <GlassBox width={54} height={22} radius={999} />
          </View>
        </GlassBox>
      ))}
    </GlassSkeletonScope>
  );
};

/**
 * Content-only Form / Settings skeleton (keeps real TopBar and save footer visible).
 */
export const GlassFormSkeleton: React.FC<{
  sections?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ sections = 2, style }) => (
  <GlassSkeletonScope style={[styles.sectionStack, style]}>
    {Array.from({ length: sections }).map((_, si) => (
      <View key={si} style={{ gap: 10 }}>
        <GlassBox width={118} height={15} radius={6} />
        <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
          {[0, 1, 2].map((ri) => (
            <View key={ri} style={[styles.listRow, ri > 0 ? styles.rowDivider : null]}>
              <View style={styles.rowBody}>
                <GlassBox width={ri === 0 ? '54%' : ri === 1 ? '66%' : '48%'} height={14} radius={6} tone="elevated" />
                <GlassBox width="38%" height={11} radius={5} />
              </View>
              <GlassBox width={46} height={26} radius={999} tone="elevated" />
            </View>
          ))}
        </GlassBox>
      </View>
    ))}
  </GlassSkeletonScope>
);

/**
 * Content-only Analytics skeleton (KPI strip + bar chart + list beneath real TopBar & tabs).
 */
export const GlassAnalyticsSkeleton: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => (
  <GlassSkeletonScope style={[styles.sectionStack, style]}>
    <View style={styles.statRow}>
      {[0, 1, 2].map((idx) => (
        <GlassBox key={idx} radius={18} style={styles.statTile}>
          <GlassBox width="52%" height={24} radius={7} tone="elevated" />
          <GlassBox width="74%" height={11} radius={5} />
        </GlassBox>
      ))}
    </View>
    <GlassBox radius={22} shimmer={false} style={styles.detailHeaderCard}>
      <GlassBox width={140} height={16} radius={6} tone="elevated" />
      <View style={{ gap: 11, marginTop: 14 }}>
        {[82, 68, 54, 76].map((pct, idx) => (
          <View key={idx} style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <GlassBox width={110} height={12} radius={5} />
              <GlassBox width={34} height={12} radius={5} />
            </View>
            <GlassBox width={`${pct}%`} height={10} radius={999} tone="elevated" />
          </View>
        ))}
      </View>
    </GlassBox>
    <GlassListSkeleton rows={3} showAvatar={false} />
  </GlassSkeletonScope>
);

export interface GlassDashboardSkeletonProps {
  statCount?: 3 | 4;
  rowCount?: number;
  heroHeight?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Backwards-compatible Dashboard content skeleton (no longer replaces greeting or header).
 */
export const GlassDashboardSkeleton: React.FC<GlassDashboardSkeletonProps> = ({
  statCount = 3,
  rowCount = 3,
  heroHeight = 196,
  style,
}) => (
  <GlassSkeletonScope style={[styles.sectionStack, style]}>
    <GlassHeroCardSkeleton height={heroHeight} />
    <View style={styles.statRow}>
      {Array.from({ length: statCount }).map((_, idx) => (
        <GlassBox key={idx} radius={17} style={styles.statTile}>
          <GlassBox width="48%" height={22} radius={7} tone="elevated" />
          <GlassBox width="72%" height={11} radius={5} />
        </GlassBox>
      ))}
    </View>
    <GlassListSkeleton rows={rowCount} showAvatar={false} />
  </GlassSkeletonScope>
);

export interface GlassPapersSkeletonProps {
  pillCount?: number;
  rowCount?: number;
  showSearch?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Papers list skeleton (defaults to content-only cards without duplicating constant search/pills).
 */
export const GlassPapersSkeleton: React.FC<GlassPapersSkeletonProps> = ({
  rowCount = 4,
  style,
}) => <GlassPaperCardsSkeleton count={rowCount} style={style} />;

export interface GlassPeopleSkeletonProps {
  rowCount?: number;
  showSegments?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * People/directory list skeleton (content-only rows without hiding constant segments/search).
 */
export const GlassPeopleSkeleton: React.FC<GlassPeopleSkeletonProps> = ({
  rowCount = 6,
  style,
}) => <GlassListSkeleton rows={rowCount} showAvatar showTag style={style} />;

export interface GlassResultsSkeletonProps {
  rowCount?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Student Results content skeleton (dial + summary rows beneath real PageHead).
 */
export const GlassResultsSkeleton: React.FC<GlassResultsSkeletonProps> = ({
  rowCount = 4,
  style,
}) => (
  <GlassSkeletonScope style={[styles.sectionStack, style]}>
    <GlassBox radius={25} shimmer={false} style={styles.dialHeroCard}>
      <View style={styles.dialShell}>
        <GlassBox width={156} height={156} circle tone="elevated" style={styles.dialOuter} />
      </View>
      <View style={{ alignItems: 'center', gap: 8, marginTop: 12 }}>
        <GlassBox width={120} height={16} radius={6} tone="elevated" />
        <GlassBox width={180} height={12} radius={5} />
      </View>
    </GlassBox>
    <GlassListSkeleton rows={rowCount} showAvatar={false} />
  </GlassSkeletonScope>
);

export interface GlassDetailSkeletonProps {
  cardCount?: number;
  showStats?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Detail screen content skeleton (summary card + stats + question/item cards beneath real TopBar).
 */
export const GlassDetailSkeleton: React.FC<GlassDetailSkeletonProps> = ({
  cardCount = 3,
  showStats = true,
  style,
}) => (
  <GlassSkeletonScope style={[styles.sectionStack, style]}>
    <GlassBox radius={24} shimmer={false} style={styles.detailHeaderCard}>
      <View style={styles.rowBetween}>
        <GlassBox width={84} height={24} radius={999} tone="elevated" />
        <GlassBox width={68} height={22} radius={999} />
      </View>
      <View style={{ gap: 9, marginTop: 14 }}>
        <GlassBox width="80%" height={22} radius={8} tone="elevated" />
        <GlassBox width="56%" height={14} radius={6} />
      </View>
    </GlassBox>

    {showStats ? (
      <View style={styles.statRow}>
        {[0, 1, 2].map((idx) => (
          <GlassBox key={idx} radius={17} style={styles.statTile}>
            <GlassBox width="50%" height={20} radius={6} tone="elevated" />
            <GlassBox width="68%" height={11} radius={5} />
          </GlassBox>
        ))}
      </View>
    ) : null}

    {Array.from({ length: cardCount }).map((_, idx) => (
      <GlassBox key={idx} radius={20} shimmer={false} style={styles.questionCard}>
        <View style={styles.rowBetween}>
          <GlassBox width={54} height={20} radius={999} tone="elevated" />
          <GlassBox width={40} height={14} radius={5} />
        </View>
        <View style={{ gap: 7, marginTop: 12 }}>
          <GlassBox width="92%" height={14} radius={6} tone="elevated" />
          <GlassBox width="72%" height={14} radius={6} />
        </View>
      </GlassBox>
    ))}
  </GlassSkeletonScope>
);

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  sheenRibbon: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  sheenEdge: {
    flex: 1,
  },
  sheenCore: {
    flex: 1.4,
  },
  sectionStack: {
    gap: 14,
    paddingTop: 4,
    paddingBottom: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroCard: {
    padding: 20,
    justifyContent: 'space-between',
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statTile: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 8,
  },
  deckShell: {
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128, 128, 128, 0.16)',
  },
  rowBody: {
    flex: 1,
    gap: 7,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paperCard: {
    padding: 16,
  },
  dialHeroCard: {
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  dialShell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialOuter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeaderCard: {
    padding: 18,
  },
  questionCard: {
    padding: 16,
  },
});
