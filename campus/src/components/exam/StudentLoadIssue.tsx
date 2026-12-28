import React from 'react';
import { EntryFeedback } from '../entry/EntryFeedback';
import { portalIssue } from '../../utils/entry';

interface Props {
  error: unknown;
  retry: () => void;
  busy: boolean;
  testID: string;
  stale?: boolean;
}

// A failed school request is not evidence that there are no papers or marks.
export function StudentLoadIssue({ error, retry, busy, testID, stale }: Props) {
  return (
    <EntryFeedback
      {...(stale
        ? { title: 'Showing the last update', detail: 'Refresh to check for changes.', icon: 'refresh' }
        : portalIssue(error))}
      testID={testID}
      busy={busy}
      onRetry={() => retry()}
    />
  );
}
