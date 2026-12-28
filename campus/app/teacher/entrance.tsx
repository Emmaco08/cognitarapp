import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { hasTeacherCommonEntranceAccess } from '../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  SecondaryButton,
  Deck,
  GlassPapersSkeleton,
  Note,
  ScreenFrame,
  Subtitle,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function TeacherCommonEntranceScreen() {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const user = useAuthStore((s) => s.user);
  const hasGrant = hasTeacherCommonEntranceAccess(user);

  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['teacher-ce'],
    queryFn: () => fetchCommonEntrance(),
    enabled: hasGrant,
  });

  const exams = hasGrant ? data?.exams ?? [] : [];
  // Keep delegated teachers in their own stack. Admin screens intentionally reject this role.
  const selected = exams.find((exam) => exam.id === selectedId);

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching && !isLoading}
      onRefresh={hasGrant ? () => void refetch() : undefined}
    >
      <TitleBlock
        title="Delegated admissions"
        subtitle="Common Entrance access is granted per exam by your school administrator."
      />
      {!hasGrant ? (
        <Note text="You do not currently have a Common Entrance delegation grant. Contact your school administrator for access." />
      ) : isLoading && !data ? (
        <GlassPapersSkeleton />
      ) : (isError || isPaused) && !data ? (
        <Note text="We couldn't load the assigned papers.">
          <SecondaryButton title="Try again" onPress={() => void refetch()} />
        </Note>
      ) : (
        <>
          <Subtitle title={`Assigned papers (${exams.length})`} />
          {exams.length === 0 ? (
            <Note text="No Common Entrance papers assigned yet." />
          ) : (
            <Deck>
              {exams.map((ce, idx) => (
                <Cell
                  key={ce.id}
                  icon="grad"
                  title={ce.title}
                  subtitle={`${ce.question_count} questions · ${ce.duration_minutes} min${
                    ce.effective_permission ? ` · ${ce.effective_permission}` : ''
                  }`}
                  right={<Tag label={ce.is_active ? 'Live' : 'Draft'} inverted={ce.is_active} />}
                  borderTop={idx > 0}
                  onPress={() => setSelectedId(ce.id)}
                />
              ))}
            </Deck>
          )}
        </>
      )}
      <BottomSheet visible={Boolean(selected)} onClose={() => setSelectedId(null)} title="Assigned paper">
        {selected ? (
          <>
            <TitleBlock title={selected.title} subtitle={selected.description} />
            <Deck>
              <Cell title="Class" subtitle={selected.target_class} right={<Tag label={selected.is_active ? 'Live' : 'Draft'} inverted={selected.is_active} />} />
              <Cell title="Format" subtitle={`${selected.question_count} questions · ${selected.duration_minutes} min`} borderTop />
              <Cell title="Your access" subtitle={(selected.effective_permission || 'Delegated').replace(/_/g, ' ')} borderTop />
            </Deck>
            <Note plain text="This is a read-only overview. Open the school portal to manage this paper with your delegated permissions." />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}
