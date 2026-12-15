import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchUsageInsights } from '../../src/api';
import { Cell, Note, ProgressBar, ScreenFrame, StatRow, Subtitle, Tag, TitleBlock, TopBar } from '../../src/components/ui';

export default function AdminUsageInsightsScreen() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-usage'],
    queryFn: fetchUsageInsights,
  });

  const score = data?.adoption_score ?? 0;
  const mostUsed = data?.most_used ?? [];
  const unused = data?.unused_features ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Usage insights" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Feature adoption"
        subtitle="Automatic report on portal usage across teachers, students, and admins."
      />
      <StatRow
        items={[
          { value: `${score}%`, label: 'Adoption score' },
          { value: mostUsed.length, label: 'Active features' },
          { value: unused.length, label: 'Unexplored' },
        ]}
      />
      <ProgressBar percent={score} height={6} />

      <Subtitle title="Most used" />
      {mostUsed.length === 0 ? (
        <Note text="Usage insights populate as your school runs exams and Copilot workflows." />
      ) : (
        mostUsed.map((f, idx) => (
          <Cell
            key={f.feature}
            icon="trend"
            title={f.feature}
            right={<Tag label={`${f.count} uses`} />}
            borderTop={idx > 0}
          />
        ))
      )}

      {unused.length > 0 ? (
        <>
          <Subtitle title="Available to explore" />
          {unused.map((feat, idx) => (
            <Cell key={feat} icon="layers" title={feat} borderTop={idx > 0} />
          ))}
        </>
      ) : null}
    </ScreenFrame>
  );
}
