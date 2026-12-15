import React, { useCallback, useEffect, useRef } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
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

export const Tag: React.FC<{ label: string; inverted?: boolean; style?: StyleProp<ViewStyle> }> = ({
  label,
  inverted = false,
  style,
}) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.tag,
        { backgroundColor: inverted ? colors.ink : colors.wash },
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

export const StatusBadge: React.FC<{ label: string; onDark?: boolean; style?: StyleProp<ViewStyle> }> = ({
  label,
  onDark = false,
  style,
}) => {
  const { colors } = useTheme();
  const fg = onDark ? '#ffffff' : colors.ink;
  const ring = onDark ? 'rgba(255,255,255,0.18)' : colors.shade;
  return (
    <View style={[styles.statusRow, style]}>
      <View style={[styles.statusHalo, { backgroundColor: ring }]}>
        <View style={[styles.statusDot, { backgroundColor: fg }]} />
      </View>
      <Text style={[styles.statusText, { color: fg }]}>{label}</Text>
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
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ title, subtitle, icon, left, right, onPress, borderTop = false, style, testID }) => {
  const { colors } = useTheme();
  const content = (
    <>
      {left ?? (icon ? <TileIcon icon={icon} /> : null)}
      <View style={styles.grow}>
        <Text style={[styles.cellTitle, { color: colors.ink }]}>{title}</Text>
        {subtitle ? <Text style={[styles.cellSub, { color: colors.muted }]}>{subtitle}</Text> : null}
      </View>
      {right !== undefined ? right : onPress ? <Icon name="chevron-right" size={17} color={colors.muted} /> : null}
    </>
  );

  const containerStyle = [
    styles.cell,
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
            paddingHorizontal: isCompactWidth ? 10 : 15,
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

export const SegmentedTabs: React.FC<{
  options: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ options, selectedIndex, onChange, style, testID }) => {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[styles.tabsWrap, { backgroundColor: colors.wash }, style]}>
      {options.map((opt, idx) => {
        const active = idx === selectedIndex;
        return (
          <Pressable
            key={opt}
            onPress={() => onChange(idx)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.tabBtn,
              active
                ? {
                    backgroundColor: colors.paper,
                    shadowColor: '#000',
                    shadowOpacity: 0.06,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 2 },
                    elevation: 1,
                  }
                : null,
            ]}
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

export const Gap: React.FC<{ size?: number }> = ({ size = 20 }) => <View style={{ height: size }} />;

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
    minHeight: 41,
    marginTop: 18,
    marginBottom: 4,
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
    gap: 8,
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
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 65,
    paddingVertical: 12,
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
    marginVertical: 13,
  },
  statBox: {
    flex: 1,
    borderRadius: 17,
    paddingVertical: 13,
    gap: 4,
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
  },
  tabBtn: {
    flex: 1,
    minHeight: 37,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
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
