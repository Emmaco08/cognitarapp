import React from 'react';
import { View } from 'react-native';
import { Gap, Note, SecondaryButton } from '../ui';
import { StaggerItem } from '../../motion/v11Motion';

interface Props {
  title: string;
  retry: () => unknown;
  busy: boolean;
  message?: string;
}

// Never present a failed request as a real zero count, clean record or empty school.
export function AdminRetry({ title, retry, busy, message }: Props) {
  return (
    <StaggerItem family="admin" index={0}>
      <View accessibilityLiveRegion="polite">
        <Note title={title} text={message || 'Check your connection and try again.'} />
        <Gap size={10} />
        <SecondaryButton title="Try again" icon="refresh" onPress={() => retry()} loading={busy} />
        <Gap size={12} />
      </View>
    </StaggerItem>
  );
}
