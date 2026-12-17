import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchUsageInsights } from '../../src/api';
import {
  Cell,
  Deck,
  Gap,
  GlassAnalyticsSkeleton,
  Note,
  ProgressBar,
  ScreenFrame,
  SegmentedTabs,
  StatRow,
  Subtitle,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

const RANGE_OPTIONS = ['7 days', '30 days', '90 days'];
const RANGE_DAYS = [7, 30, 90] as const;

export default function AdminUsageInsightsScreen() {
  const [rangeIdx, setRangeIdx] = useState(1);
  const days = RANGE_DAYS[rangeIdx];

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-usage', days],
    queryFn: () => fetchUsageInsights(days),
  });

  const score = data?.adoption_score ?? 0;
  const mostUsed = data?.most_used ?? [];
  const unused = data?.unused_features ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Usage insights" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title="Feature adoption"
          subtitle="Automatic report on portal usage across teachers, students, and admins."
        />
      </RiseView>

      <SegmentedTabs
        options={RANGE_OPTIONS}
        selectedIndex={rangeIdx}
        onChange={setRangeIdx}
      />
      <Gap size={12} />

      {isLoading && !data ? (
        <GlassAnalyticsSkeleton chart={false} label="Loading school usage" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Usage report unavailable" retry={refetch} busy={isFetching} />
      ) : (
        <>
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

          {data?.summary ? (
            <>
              <Gap size={12} />
              <Note text={data.summary} />
            </>
          ) : null}

          <Subtitle title={`Most used (${days}d)`} />
          {mostUsed.length === 0 ? (
            <Note text="Usage insights populate as your school runs exams and Copilot workflows." />
          ) : (
            <Deck>
              {mostUsed.map((f, idx) => (
                <StaggerItem key={f.feature} family="admin" index={idx + 1}>
                  <Cell
                    icon="trend"
                    title={f.feature}
                    right={<Tag label={`${f.count} uses`} />}
                    borderTop={idx > 0}
                  />
                </StaggerItem>
              ))}
            </Deck>
          )}

          {unused.length > 0 ? (
            <>
              <Subtitle title="Available to explore" />
              <Deck>
                {unused.map((feat, idx) => (
                  <StaggerItem key={feat} family="scroll" index={idx}>
                    <Cell icon="layers" title={feat} borderTop={idx > 0} />
                  </StaggerItem>
                ))}
              </Deck>
            </>
          ) : null}
        </>
      )}
    </ScreenFrame>
  );
}
