import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import type { EntryIssue } from '../../utils/entry';
import { Icon, LinkButton } from '../ui';

type Props = EntryIssue & {
  testID?: string;
  onRetry?: () => void;
  busy?: boolean;
};

export function EntryFeedback({ title, detail, icon = 'alert', testID, onRetry, busy }: Props) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: colors.wash }]}>
      <View style={{backgroundColor:colors.ink,borderRadius:15,width:30,height:30,alignItems:"center",justifyContent:"center"}}><Icon name={icon} size={16} color={colors.paper} /></View>
      <View style={styles.copy}>
        <View accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          {detail ? <Text style={[styles.detail, { color: colors.muted }]}>{detail}</Text> : null}
        </View>
        {onRetry ? (
          busy ? (
            <Text style={[styles.detail, { color: colors.muted }]}>Refreshing…</Text>
          ) : (
            <LinkButton title="Try again" icon="refresh" iconPosition="left" onPress={onRetry} style={styles.retry} />
          )
        ) : null}
      </View>
    </View>
  );
}

export function GateHeading({ title, accent, detail }: { title: string; accent: string; detail: string }) {
  const { colors, isCompactWidth, isShortHeight } = useTheme();
  const size = isCompactWidth ? 33 : 41;
  return (
    <View style={{ marginTop: isShortHeight ? 0 : 3, marginBottom: isShortHeight ? 4 : 11 }}>
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: colors.ink, fontSize: size, lineHeight: size + 8, letterSpacing: -size * 0.06 }]}
      >
        {title}{' '}
        <Text style={[styles.accent, { fontSize: Math.round(size * 1.12), letterSpacing: -size * 0.055 }]}>
          {accent}
        </Text>
      </Text>
      <Text style={[styles.sub, { color: colors.muted }]}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontFamily: fonts.bold },
  accent: { fontFamily: fonts.serif, fontStyle: 'italic', fontWeight: '400' },
  sub: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 23, letterSpacing: -0.28, marginTop: 8 },
  card: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, padding: 14, borderRadius: 16,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, letterSpacing: -0.2 },
  detail: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, marginTop: 3, letterSpacing: -0.2 },
  retry: { alignSelf: 'flex-start', marginTop: 3, marginBottom: -8 },
});
