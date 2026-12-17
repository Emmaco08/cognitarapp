import React from 'react';
import { View } from 'react-native';
import { Gap, Note, SecondaryButton } from '../ui';

/** Keep a failed query distinct from a confirmed empty list. */
export function StaffLoadIssue({ title, retry, busy, detail = 'Check your connection and try again.' }: {
  title: string;
  retry: () => unknown;
  busy: boolean;
  detail?: string;
}) {
  return (
    <View accessibilityLiveRegion="polite" style={{ marginVertical: 8 }}>
      <Note title={title} text={detail} />
      <Gap size={10} />
      <SecondaryButton title="Try again" icon="refresh" onPress={() => retry()} loading={busy} />
    </View>
  );
}
