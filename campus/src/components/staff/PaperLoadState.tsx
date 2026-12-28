import React from 'react';
import { GlassDetailSkeleton, GlassFormSkeleton, Note, ScreenFrame, SecondaryButton, TopBar } from '../ui';

/** Don't offer editing, publishing or destructive actions before the paper has arrived. */
export function PaperLoadState({ title, loading, retry, form }: {
  title: string;
  loading: boolean;
  form?: boolean;
  retry?: () => void;
}) {
  return (
    <ScreenFrame header={<TopBar title={title} />}>
      {loading ? (
        form ? <GlassFormSkeleton label="Loading question" /> : <GlassDetailSkeleton />
      ) : (
        <Note title="Paper unavailable" text={retry ? "We couldn't open this paper. Check your connection and try again." : 'Go back and select a paper.'}>
          {retry ? <SecondaryButton title="Try again" onPress={retry} /> : null}
        </Note>
      )}
    </ScreenFrame>
  );
}
