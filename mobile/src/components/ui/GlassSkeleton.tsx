import React, { createContext, useContext, useRef } from 'react';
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
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';

const SHEEN_PERIOD_MS = 1350;
const SHEEN_RIBBON_WIDTH = 136;

const GlassClockContext = createContext<SharedValue<number> | null>(null);

let nextSheenGradId = 1;

/**
 * Shared UI-thread Reanimated clock (0 -> 1 over 1350ms linear repeat),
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
  tone?: 'default' | 'elevated';
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Frosted monochrome glass skeleton block with subtle UI-thread specular sheen.
 * Light mode: surface rgba(18, 18, 18, 0.042), border rgba(18, 18, 18, 0.065), sheen rgba(255, 255, 255, 0.62)
 * Dark mode:  surface rgba(255, 255, 255, 0.055), border rgba(255, 255, 255, 0.085), sheen rgba(255, 255, 255, 0.09)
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
  const gradId = useRef(`ctGlassSheen${nextSheenGradId++}`).current;

  const useLocalClock = !sharedClock && shimmer && isFocused && isAppActive && !reduceMotion;
  useFrameCallback((frameInfo) => {
    'worklet';
    const dt = frameInfo.timeSincePreviousFrame ?? 16.67;
    const clampedDt = dt > 64 ? 16.67 : dt;
    localClock.value = (localClock.value + clampedDt / SHEEN_PERIOD_MS) % 1;
  }, useLocalClock);

  const activeClock = sharedClock ?? localClock;
  const numericWidth = typeof width === 'number' ? width : Math.min(340, screenWidth - 44);
  const boxWidthSV = useSharedValue(Math.max(36, numericWidth));

  const resolvedWidth: DimensionValue | undefined =
    circle && width === undefined && typeof height === 'number' ? height : width;
  const resolvedHeight: DimensionValue | undefined =
    circle && height === undefined && typeof width === 'number' ? width : height;
  const resolvedRadius = circle
    ? typeof resolvedWidth === 'number'
      ? resolvedWidth / 2
      : 999
    : radius;

  const surfaceBg = isDark
    ? tone === 'elevated'
      ? 'rgba(255, 255, 255, 0.078)'
      : 'rgba(255, 255, 255, 0.055)'
    : tone === 'elevated'
    ? 'rgba(18, 18, 18, 0.064)'
    : 'rgba(18, 18, 18, 0.042)';

  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.085)'
    : 'rgba(18, 18, 18, 0.065)';

  const peakOpacity = isDark ? 0.09 : 0.62;
  const shoulderOpacity = isDark ? 0.032 : 0.22;

  const onLayout = (e: LayoutChangeEvent) => {
    const lw = e.nativeEvent.layout.width;
    if (lw > 0) {
      boxWidthSV.value = lw;
    }
  };

  const sheenStyle = useAnimatedStyle(() => {
    const bw = boxWidthSV.value;
    const ribbonW = Math.min(SHEEN_RIBBON_WIDTH, Math.max(56, bw * 0.72));
    const tx = -ribbonW + activeClock.value * (bw + ribbonW * 1.4);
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
        },
        style,
      ]}
    >
      {children}
      {shimmer && !reduceMotion ? (
        <Animated.View pointerEvents="none" style={[styles.sheenRibbon, sheenStyle]}>
          <Svg
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            <Defs>
              <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="0.14">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0} />
                <Stop offset="0.26" stopColor="#ffffff" stopOpacity={shoulderOpacity} />
                <Stop offset="0.5" stopColor="#ffffff" stopOpacity={peakOpacity} />
                <Stop offset="0.74" stopColor="#ffffff" stopOpacity={shoulderOpacity} />
                <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={100} height={100} fill={`url(#${gradId})`} />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
};

export interface GlassDashboardSkeletonProps {
  statCount?: 3 | 4;
  rowCount?: number;
  heroHeight?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * V11 Home Dashboard glass skeleton:
 * - 25px-radius hero glass card with internal badge, title lines, metadata, and CTA pill
 * - 3 or 4 stat/shortcut tiles
 * - Section header + 3 list rows
 */
export const GlassDashboardSkeleton: React.FC<GlassDashboardSkeletonProps> = ({
  statCount = 3,
  rowCount = 3,
  heroHeight = 204,
  style,
}) => {
  const stats = Array.from({ length: statCount });
  const rows = Array.from({ length: rowCount });

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      <GlassBox radius={25} style={[styles.heroCard, { minHeight: heroHeight }]}>
        <View style={styles.rowBetween}>
          <GlassBox width={86} height={24} radius={999} tone="elevated" />
          <GlassBox width={34} height={34} circle tone="elevated" />
        </View>
        <View style={{ gap: 9, marginTop: 18 }}>
          <GlassBox width="74%" height={24} radius={8} tone="elevated" />
          <GlassBox width="52%" height={18} radius={7} tone="elevated" />
        </View>
        <View style={[styles.rowBetween, { marginTop: 22 }]}>
          <GlassBox width={104} height={14} radius={6} tone="elevated" />
          <GlassBox width={122} height={42} radius={999} tone="elevated" />
        </View>
      </GlassBox>

      <View style={styles.statRow}>
        {stats.map((_, idx) => (
          <GlassBox key={idx} radius={17} style={styles.statTile}>
            <GlassBox width="48%" height={24} radius={7} tone="elevated" />
            <GlassBox width="72%" height={11} radius={5} tone="elevated" />
          </GlassBox>
        ))}
      </View>

      <View style={[styles.rowBetween, { marginTop: 6, marginBottom: 2 }]}>
        <GlassBox width={128} height={18} radius={7} />
        <GlassBox width={54} height={14} radius={6} />
      </View>

      <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
        {rows.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.listRow,
              idx > 0 ? styles.rowDivider : null,
            ]}
          >
            <GlassBox width={44} height={44} radius={14} tone="elevated" />
            <View style={styles.rowBody}>
              <GlassBox width={idx % 2 === 0 ? '68%' : '56%'} height={15} radius={6} tone="elevated" />
              <GlassBox width={idx % 2 === 0 ? '44%' : '50%'} height={12} radius={5} />
            </View>
            <GlassBox width={52} height={24} radius={999} />
          </View>
        ))}
      </GlassBox>
    </GlassSkeletonScope>
  );
};

export interface GlassPapersSkeletonProps {
  pillCount?: number;
  rowCount?: number;
  showSearch?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * V11 Papers / Exams directory glass skeleton:
 * - Filter pills + search bar + 5 paper rows with 43x49 icon slab and state pill
 */
export const GlassPapersSkeleton: React.FC<GlassPapersSkeletonProps> = ({
  pillCount = 4,
  rowCount = 5,
  showSearch = true,
  style,
}) => {
  const pillWidths = [64, 78, 70, 84, 68];
  const pills = Array.from({ length: pillCount });
  const rows = Array.from({ length: rowCount });

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      <View style={styles.pillRow}>
        {pills.map((_, idx) => (
          <GlassBox
            key={idx}
            width={pillWidths[idx % pillWidths.length]}
            height={34}
            radius={999}
            tone={idx === 0 ? 'elevated' : 'default'}
          />
        ))}
      </View>

      {showSearch ? <GlassBox width="100%" height={50} radius={15} /> : null}

      <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
        {rows.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.paperRow,
              idx > 0 ? styles.rowDivider : null,
            ]}
          >
            <GlassBox width={43} height={49} radius={13} tone="elevated" />
            <View style={styles.rowBody}>
              <GlassBox
                width={idx % 2 === 0 ? '72%' : '60%'}
                height={15}
                radius={6}
                tone="elevated"
              />
              <GlassBox
                width={idx % 3 === 0 ? '52%' : '44%'}
                height={12}
                radius={5}
              />
            </View>
            <GlassBox width={58} height={25} radius={30} />
          </View>
        ))}
      </GlassBox>
    </GlassSkeletonScope>
  );
};

export interface GlassPeopleSkeletonProps {
  rowCount?: number;
  showTabs?: boolean;
  showSearch?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * V11 People / Roster directory glass skeleton:
 * - Segmented bar + search field + 5 circular-avatar rows
 */
export const GlassPeopleSkeleton: React.FC<GlassPeopleSkeletonProps> = ({
  rowCount = 5,
  showTabs = true,
  showSearch = true,
  style,
}) => {
  const rows = Array.from({ length: rowCount });

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      {showTabs ? <GlassBox width="100%" height={45} radius={15} /> : null}
      {showSearch ? <GlassBox width="100%" height={50} radius={15} /> : null}

      <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
        {rows.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.listRow,
              idx > 0 ? styles.rowDivider : null,
            ]}
          >
            <GlassBox width={42} height={42} circle tone="elevated" />
            <View style={styles.rowBody}>
              <GlassBox
                width={idx % 2 === 0 ? '64%' : '54%'}
                height={15}
                radius={6}
                tone="elevated"
              />
              <GlassBox
                width={idx % 2 === 0 ? '42%' : '48%'}
                height={12}
                radius={5}
              />
            </View>
            <GlassBox width={48} height={22} radius={8} />
          </View>
        ))}
      </GlassBox>
    </GlassSkeletonScope>
  );
};

export interface GlassDetailSkeletonProps {
  statCount?: 3 | 4;
  rowCount?: number;
  bannerHeight?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * V11 Paper / Brief / Live / Report Detail glass skeleton:
 * - Glass banner + 3 stat tiles + bordered deck rows
 */
export const GlassDetailSkeleton: React.FC<GlassDetailSkeletonProps> = ({
  statCount = 3,
  rowCount = 4,
  bannerHeight = 152,
  style,
}) => {
  const stats = Array.from({ length: statCount });
  const rows = Array.from({ length: rowCount });

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      <GlassBox radius={24} style={[styles.heroCard, { minHeight: bannerHeight }]}>
        <View style={styles.rowBetween}>
          <GlassBox width={74} height={22} radius={999} tone="elevated" />
          <GlassBox width={58} height={22} radius={999} tone="elevated" />
        </View>
        <View style={{ gap: 8, marginTop: 14 }}>
          <GlassBox width="78%" height={22} radius={7} tone="elevated" />
          <GlassBox width="54%" height={14} radius={6} />
        </View>
      </GlassBox>

      <View style={styles.statRow}>
        {stats.map((_, idx) => (
          <GlassBox key={idx} radius={17} style={styles.statTile}>
            <GlassBox width="46%" height={23} radius={7} tone="elevated" />
            <GlassBox width="68%" height={11} radius={5} />
          </GlassBox>
        ))}
      </View>

      <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
        {rows.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.listRow,
              idx > 0 ? styles.rowDivider : null,
            ]}
          >
            <GlassBox width={40} height={40} radius={12} tone="elevated" />
            <View style={styles.rowBody}>
              <GlassBox
                width={idx % 2 === 0 ? '70%' : '58%'}
                height={15}
                radius={6}
                tone="elevated"
              />
              <GlassBox width="45%" height={12} radius={5} />
            </View>
            <GlassBox width={22} height={22} radius={7} />
          </View>
        ))}
      </GlassBox>
    </GlassSkeletonScope>
  );
};

export interface GlassResultsSkeletonProps {
  rowCount?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * V11 Student Results & Academic Summary glass skeleton:
 * - 28px-radius performance card with circular dial placeholder + 2 score fact blocks
 * - Segmented tabs + 4 transcript rows
 */
export const GlassResultsSkeleton: React.FC<GlassResultsSkeletonProps> = ({
  rowCount = 4,
  style,
}) => {
  const rows = Array.from({ length: rowCount });

  return (
    <GlassSkeletonScope style={[styles.sectionStack, style]}>
      <GlassBox radius={28} style={styles.resultsCard}>
        <View style={styles.dialPlaceholderWrap}>
          <GlassBox width={126} height={126} circle tone="elevated" style={styles.dialRing}>
            <GlassBox width={64} height={26} radius={8} />
            <GlassBox width={56} height={10} radius={5} />
          </GlassBox>
        </View>
        <View style={styles.factsCol}>
          <View style={{ gap: 6, paddingVertical: 8 }}>
            <GlassBox width={58} height={11} radius={5} />
            <GlassBox width={74} height={20} radius={6} tone="elevated" />
          </View>
          <View style={styles.factDivider} />
          <View style={{ gap: 6, paddingVertical: 8 }}>
            <GlassBox width={78} height={11} radius={5} />
            <GlassBox width={64} height={20} radius={6} tone="elevated" />
          </View>
        </View>
      </GlassBox>

      <View style={[styles.rowBetween, { marginTop: 4 }]}>
        <GlassBox width={104} height={18} radius={7} />
        <GlassBox width={52} height={14} radius={6} />
      </View>

      <GlassBox width="100%" height={45} radius={15} />

      <GlassBox radius={22} shimmer={false} style={styles.deckShell}>
        {rows.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.listRow,
              idx > 0 ? styles.rowDivider : null,
            ]}
          >
            <GlassBox width={42} height={42} radius={13} tone="elevated" />
            <View style={styles.rowBody}>
              <GlassBox
                width={idx % 2 === 0 ? '66%' : '56%'}
                height={15}
                radius={6}
                tone="elevated"
              />
              <GlassBox width="48%" height={11} radius={5} />
              <GlassBox width="86%" height={5} radius={4} style={{ marginTop: 3 }} />
            </View>
            <GlassBox width={40} height={18} radius={6} tone="elevated" />
          </View>
        ))}
      </GlassBox>
    </GlassSkeletonScope>
  );
};

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  sheenRibbon: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    left: 0,
  },
  sectionStack: {
    gap: 12,
    paddingVertical: 6,
  },
  heroCard: {
    padding: 18,
    justifyContent: 'space-between',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statTile: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 13,
    gap: 7,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'nowrap',
    overflow: 'hidden',
  },
  deckShell: {
    paddingHorizontal: 15,
    paddingVertical: 2,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128, 128, 128, 0.16)',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  resultsCard: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dialPlaceholderWrap: {
    width: '56%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialRing: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  factsCol: {
    flex: 1,
    justifyContent: 'center',
  },
  factDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(128, 128, 128, 0.18)',
    marginVertical: 4,
  },
});
