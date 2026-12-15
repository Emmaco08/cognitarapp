import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchUsageInsights } from '../../src/api';
import { Cell, Note, ProgressBar, ScreenFrame, StatRow, Subtitle, Tag, TitleBlock, TopBar } from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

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
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title="Feature adoption"
          subtitle="Automatic report on portal usage across teachers, students, and admins."
        />
      </RiseView>
      <StaggerItem family="admin" index={0}>
        <StatRow
          items={[
            { value: `${score}%`, label: 'Adoption score' },
            { value: mostUsed.length, label: 'Active features' },
            { value: unused.length, label: 'Unexplored' },
          ]}
        />
      </StaggerItem>
      <ProgressBar percent={score} height={6} adminIndex={0} />

      <Subtitle title="Most used" />
      {mostUsed.length === 0 ? (
        <Note text="Usage insights populate as your school runs exams and Copilot workflows." />
      ) : (
        mostUsed.map((f, idx) => (
          <StaggerItem key={f.feature} family="admin" index={idx + 1}>
            <Cell
              icon="trend"
              title={f.feature}
              right={<Tag label={`${f.count} uses`} />}
              borderTop={idx > 0}
            />
          </StaggerItem>
        ))
      )}

      {unused.length > 0 ? (
        <>
          <Subtitle title="Available to explore" />
          {unused.map((feat, idx) => (
            <StaggerItem key={feat} family="scroll" index={idx}>
              <Cell icon="layers" title={feat} borderTop={idx > 0} />
            </StaggerItem>
          ))}
        </>
      ) : null}
    </ScreenFrame>
  );
}
