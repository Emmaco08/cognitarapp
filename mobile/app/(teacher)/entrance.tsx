import React from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { hasTeacherCommonEntranceAccess } from '../../src/utils/rbac';
import {
  Cell,
  Deck,
  GlassPapersSkeleton,
  Note,
  ScreenFrame,
  Subtitle,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function TeacherCommonEntranceScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const hasGrant = hasTeacherCommonEntranceAccess(user);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['teacher-ce'],
    queryFn: () => fetchCommonEntrance(),
    enabled: hasGrant,
  });

  const exams = data?.exams ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Delegated admissions"
        subtitle="Common Entrance access is granted per exam by your school administrator."
      />
      {!hasGrant ? (
        <Note text="You do not currently have a Common Entrance delegation grant. Contact your school administrator for access." />
      ) : isLoading && !data ? (
        <GlassPapersSkeleton />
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
                  onPress={() => {
                    setNextNavIntent('push');
                    router.push({ pathname: '/(admin)/entry-desk', params: { examId: String(ce.id) } } as any);
                  }}
                />
              ))}
            </Deck>
          )}
        </>
      )}
    </ScreenFrame>
  );
}
