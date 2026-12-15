import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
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
import { useTourStore } from '../../stores/tourStore';
import { Icon } from './Icon';
import { LinkButton, TileIcon } from './Button';

export const TourTarget: React.FC<{
  id: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ id, children, style }) => {
  const ref = useRef<View>(null);
  const registerTarget = useTourStore((s) => s.registerTarget);
  const unregisterTarget = useTourStore((s) => s.unregisterTarget);
  const tourActive = useTourStore((s) => s.active);

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        registerTarget(id, { x, y, width, height });
      }
    });
  }, [id, registerTarget]);

  useEffect(() => {
    if (tourActive) {
      const timer = setTimeout(measure, 120);
      return () => clearTimeout(timer);
    }
  }, [tourActive, measure]);

  useEffect(() => {
    return () => unregisterTarget(id);
  }, [id, unregisterTarget]);

  const onLayout = (_e: LayoutChangeEvent) => {
    measure();
  };

  return (
    <View ref={ref} onLayout={onLayout} collapsable={false} style={style}>
      {children}
    </View>
  );
};

export const TitleBlock: React.FC<{
  title: string;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ title, subtitle, style }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.titleBlock, style]}>
      <Text style={[styles.h1, { color: colors.ink }]}>{title}</Text>
      {subtitle ? <Text style={[styles.sub, { color: colors.muted }]}>{subtitle}</Text> : null}
    </View>
  );
};

export const Subtitle: React.FC<{
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}> = ({ title, actionLabel = 'See all', onAction, style }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.subtitleRow, style]}>
      <Text style={[styles.h3, { color: colors.ink }]}>{title}</Text>
      {onAction ? <LinkButton title={actionLabel} onPress={onAction} muted size={12} /> : null}
    </View>
  );
};

export const Note: React.FC<{
  title?: string;
  text: string;
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ title, text, plain = false, style }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.note,
        plain ? styles.notePlain : { backgroundColor: colors.wash },
        style,
      ]}
    >
      {title ? <Text style={[styles.noteTitle, { color: colors.ink }]}>{title}</Text> : null}
      <Text style={[styles.noteBody, { color: colors.muted }]}>{text}</Text>
    </View>
  );
};

export const Tag: React.FC<{
  label: string;
  inverted?: boolean;
  paperBg?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ label, inverted = false, paperBg = false, style }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.tag,
        {
          backgroundColor: inverted
            ? colors.ink
            : paperBg
            ? colors.paper
            : colors.wash,
        },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.tagText,
          { color: inverted ? colors.paper : colors.muted },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

export const StatusBadge: React.FC<{
  label: string;
  onDark?: boolean;
  pulse?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ label, onDark = false, pulse = false, style }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const fg = onDark ? '#ffffff' : colors.ink;
  const ring = onDark ? 'rgba(255,255,255,0.16)' : colors.shade;
  const dotOp = useSharedValue(1);

  useEffect(() => {
    if (!pulse || reduceMotion || !isAppActive) {
      dotOp.value = 1;
      return;
    }
    dotOp.value = withRepeat(
      withSequence(
        withTiming(0.32, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [pulse, reduceMotion, isAppActive, dotOp]);

  const dotAnim = useAnimatedStyle(() => ({ opacity: dotOp.value }));

  return (
    <View style={[styles.statusRow, style]}>
      <View style={[styles.statusHalo, { backgroundColor: ring }]}>
        <Animated.View style={[styles.statusDot, { backgroundColor: fg }, dotAnim]} />
      </View>
      <Text style={[styles.statusText, { color: fg }]}>{label}</Text>
    </View>
  );
};

/**
 * Exact Teacher `.paperState` / `.onlineState` pill (faculty.css lines 34-40):
 * Live -> transparent bg, 1px `rule` border, pulsing 6px dot + "Live".
 * Draft / Stopped -> soft `wash` bg pill, muted/ink text.
 */
export const PaperStatePill: React.FC<{
  live?: boolean;
  ended?: boolean;
  label?: string;
}> = ({ live = false, ended = false, label }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const dotOp = useSharedValue(1);

  useEffect(() => {
    if (!live || reduceMotion || !isAppActive) {
      dotOp.value = 1;
      return;
    }
    dotOp.value = withRepeat(
      withSequence(
        withTiming(0.24, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [live, reduceMotion, isAppActive, dotOp]);

  const dotAnim = useAnimatedStyle(() => ({ opacity: dotOp.value }));
  const text = label ?? (live ? 'Live' : ended ? 'Stopped' : 'Draft');

  return (
    <View
      style={[
        styles.paperStatePill,
        live
          ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.rule }
          : { backgroundColor: colors.wash },
      ]}
    >
      {live ? (
        <Animated.View
          style={[styles.paperStateDot, { backgroundColor: colors.ink }, dotAnim]}
        />
      ) : null}
      <Text style={[styles.paperStateText, { color: colors.ink }]}>{text}</Text>
    </View>
  );
};

/**
 * Exact Admin `.adState` / `.adOn` pill (admin.css lines 16-19, 35-38):
 * Active -> solid `ink` pill with pulsing white dot + "Live"/"Online".
 * Inactive -> soft `wash` pill with `muted` text.
 */
export const AdminStatePill: React.FC<{
  label: string;
  active?: boolean;
}> = ({ label, active = false }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const dotOp = useSharedValue(1);

  useEffect(() => {
    if (!active || reduceMotion || !isAppActive) {
      dotOp.value = 1;
      return;
    }
    dotOp.value = withRepeat(
      withSequence(
        withTiming(0.35, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [active, reduceMotion, isAppActive, dotOp]);

  const dotAnim = useAnimatedStyle(() => ({ opacity: dotOp.value }));

  return (
    <View
      style={[
        styles.adminStatePill,
        {
          backgroundColor: active ? colors.ink : colors.wash,
          paddingHorizontal: active ? 11 : 9,
        },
      ]}
    >
      {active ? (
        <Animated.View
          style={[styles.adminStateDot, { backgroundColor: colors.paper }, dotAnim]}
        />
      ) : null}
      <Text
        style={[
          styles.adminStateText,
          { color: active ? colors.paper : colors.muted },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

/** Student `.miniGroup` rounded wash surface (student.css lines 144-153) */
export const MiniGroup: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.miniGroup, { backgroundColor: colors.wash }, style]}>
      {children}
    </View>
  );
};

/** Teacher `.deck` / Admin `.adList` bordered card surface */
export const Deck: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.deck,
        { backgroundColor: colors.paper, borderColor: colors.rule },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const Cell: React.FC<{
  title: string;
  subtitle?: string;
  icon?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  borderTop?: boolean;
  compact?: boolean;
  paperIcon?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({
  title,
  subtitle,
  icon,
  left,
  right,
  onPress,
  borderTop = false,
  compact = false,
  paperIcon = false,
  style,
  testID,
}) => {
  const { colors } = useTheme();
  const content = (
    <>
      {left ??
        (icon ? (
          <TileIcon
            icon={icon}
            size={compact ? 36 : 44}
            paperBg={paperIcon}
          />
        ) : null)}
      <View style={styles.grow}>
        <Text style={[styles.cellTitle, { color: colors.ink }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.cellSub, { color: colors.muted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right !== undefined ? (
        right
      ) : onPress ? (
        <Icon name="chevron-right" size={16} color={colors.muted} />
      ) : null}
    </>
  );

  const containerStyle = [
    styles.cell,
    compact ? styles.cellCompact : null,
    borderTop ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
        testID={testID}
        style={({ pressed }) => [containerStyle, { opacity: pressed ? 0.65 : 1 }]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={containerStyle}>{content}</View>;
};

export const StatRow: React.FC<{
  items: Array<{ value: string | number; label: string; onPress?: () => void }>;
  style?: StyleProp<ViewStyle>;
}> = ({ items, style }) => {
  const { colors, isCompactWidth } = useTheme();
  return (
    <View style={[styles.statsRow, style]}>
      {items.map((item, idx) => {
        const inner = (
          <>
            <Text style={[styles.statVal, { color: colors.ink }]}>{item.value}</Text>
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.muted }]}>
              {item.label}
            </Text>
          </>
        );
        const boxStyle = [
          styles.statBox,
          {
            backgroundColor: colors.wash,
            paddingHorizontal: isCompactWidth ? 10 : 14,
          },
        ];
        if (item.onPress) {
          return (
            <Pressable
              key={idx}
              onPress={item.onPress}
              accessibilityRole="button"
              style={({ pressed }) => [boxStyle, { opacity: pressed ? 0.72 : 1 }]}
            >
              {inner}
            </Pressable>
          );
        }
        return (
          <View key={idx} style={boxStyle}>
            {inner}
          </View>
        );
      })}
    </View>
  );
};

export const ProgressBar: React.FC<{
  percent: number;
  onDark?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ percent, onDark = false, height = 5, style }) => {
  const { colors } = useTheme();
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <View
      style={[
        styles.progressTrack,
        {
          height,
          backgroundColor: onDark ? '#444444' : colors.shade,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.progressFill,
          {
            width: `${clamped}%`,
            backgroundColor: onDark ? '#ffffff' : colors.ink,
          },
        ]}
      />
    </View>
  );
};

export const BarChart: React.FC<{
  data: number[];
  labels: string[];
  style?: StyleProp<ViewStyle>;
}> = ({ data, labels, style }) => {
  const { colors } = useTheme();
  const maxVal = Math.max(...data, 1);
  return (
    <View style={style}>
      <View style={[styles.chartArea, { borderBottomColor: colors.rule }]}>
        {[0.25, 0.5, 0.75].map((r) => (
          <View
            key={r}
            style={[
              styles.chartGuide,
              {
                top: `${r * 100}%`,
                backgroundColor: colors.rule,
              },
            ]}
          />
        ))}
        {data.map((val, idx) => {
          const isHot = val === maxVal && val > 0;
          const pct = Math.max(6, Math.min(100, (val / Math.max(maxVal, 100)) * 100));
          return (
            <View key={idx} style={styles.barSlot}>
              <View
                style={[
                  styles.bar,
                  {
                    height: `${pct}%`,
                    backgroundColor: isHot ? colors.ink : colors.shade,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
      <View style={styles.chartLabels}>
        {labels.map((lbl, idx) => (
          <Text key={idx} numberOfLines={1} style={[styles.chartLabel, { color: colors.muted }]}>
            {lbl}
          </Text>
        ))}
      </View>
    </View>
  );
};

/**
 * Animated sliding-pill SegmentedTabs matching style.css line 61
 * (`transition: .34s cubic-bezier(.2,.85,.23,1)`).
 */
export const SegmentedTabs: React.FC<{
  options: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ options, selectedIndex, onChange, style, testID }) => {
  const { colors, reduceMotion } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const count = Math.max(1, options.length);
  const gap = 3;
  const pad = 4;
  const pillW =
    containerWidth > 0 ? (containerWidth - pad * 2 - gap * (count - 1)) / count : 0;
  const targetX = selectedIndex * (pillW + gap);
  const slideX = useSharedValue(0);

  useEffect(() => {
    if (pillW <= 0) return;
    if (reduceMotion) {
      slideX.value = targetX;
    } else {
      slideX.value = withTiming(targetX, {
        duration: 340,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
    }
  }, [targetX, pillW, reduceMotion, slideX]);

  const pillAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }],
  }));

  return (
    <View
      testID={testID}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      style={[styles.tabsWrap, { backgroundColor: colors.wash }, style]}
    >
      {pillW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tabSlider,
            {
              width: pillW,
              backgroundColor: colors.paper,
            },
            pillAnim,
          ]}
        />
      ) : null}
      {options.map((opt, idx) => {
        const active = idx === selectedIndex;
        return (
          <Pressable
            key={opt}
            onPress={() => onChange(idx)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={styles.tabBtn}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.tabText,
                { color: active ? colors.ink : colors.muted },
              ]}
            >
              {opt}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export const Panel: React.FC<{
  children: React.ReactNode;
  bordered?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ children, bordered = false, style }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.panel,
        bordered
          ? { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.rule }
          : { backgroundColor: colors.wash },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const Gap: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <View style={{ height: size }} />
);

export const Sep: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  const { colors } = useTheme();
  return <View style={[styles.sep, { backgroundColor: colors.rule }, style]} />;
};

const styles = StyleSheet.create({
  titleBlock: {
    marginTop: 15,
    marginBottom: 20,
  },
  h1: {
    fontFamily: fonts.bold,
    fontSize: 31,
    lineHeight: 38,
    letterSpacing: -1.4,
  },
  h3: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.6,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 8,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 38,
    marginTop: 15,
    marginBottom: 3,
  },
  note: {
    padding: 14,
    borderRadius: 16,
    marginVertical: 14,
  },
  notePlain: {
    padding: 0,
    marginTop: 0,
    marginBottom: 18,
  },
  noteTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    marginBottom: 4,
  },
  noteBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 21,
  },
  tag: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  tagText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusHalo: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: -0.1,
  },
  paperStatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 30,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  paperStateDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  paperStateText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  adminStatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 30,
    paddingVertical: 5,
    minWidth: 27,
  },
  adminStateDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  adminStateText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: -0.12,
  },
  miniGroup: {
    paddingHorizontal: 15,
    borderRadius: 23,
    marginVertical: 11,
  },
  deck: {
    paddingHorizontal: 15,
    borderRadius: 22,
    borderWidth: 1,
    marginVertical: 10,
  },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingVertical: 10,
  },
  cellCompact: {
    minHeight: 59,
    gap: 10,
    paddingVertical: 10,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  cellTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: -0.3,
  },
  cellSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 11,
  },
  statBox: {
    flex: 1,
    borderRadius: 17,
    paddingVertical: 12,
    gap: 3,
  },
  statVal: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  progressTrack: {
    width: '100%',
    borderRadius: 9,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 9,
  },
  chartArea: {
    height: 129,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    gap: 10,
    marginTop: 16,
    borderBottomWidth: 1,
    position: 'relative',
  },
  chartGuide: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  barSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '56%',
    maxWidth: 26,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  chartLabels: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 6,
    gap: 6,
  },
  chartLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 10,
  },
  tabsWrap: {
    flexDirection: 'row',
    gap: 3,
    borderRadius: 15,
    padding: 4,
    position: 'relative',
  },
  tabSlider: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  tabBtn: {
    flex: 1,
    minHeight: 37,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    zIndex: 1,
  },
  tabText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: -0.2,
  },
  panel: {
    padding: 16,
    borderRadius: 20,
  },
  sep: {
    height: 1,
    marginVertical: 18,
  },
});
