import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchLogs } from '../../src/api';
import { Cell, Note, ScreenFrame, Tag, TitleBlock, TopBar } from '../../src/components/ui';

export default function AdminWarningsScreen() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-warnings'],
    queryFn: () => fetchLogs('warnings'),
  });

  const warnings = data?.warning_logs ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Exam warnings" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Proctoring events"
        subtitle="Focus switches and anti-cheating events recorded during live exams."
      />
      {warnings.length === 0 ? (
        <Note title="Clean record" text="No proctoring warnings recorded." />
      ) : (
        warnings.map((w, idx) => (
          <Cell
            key={w.id}
            icon="shield"
            title={w.student_name}
            subtitle={`${w.exam_title} · ${w.event_type}`}
            right={<Tag label="Alert" />}
            borderTop={idx > 0}
          />
        ))
      )}
    </ScreenFrame>
  );
}
