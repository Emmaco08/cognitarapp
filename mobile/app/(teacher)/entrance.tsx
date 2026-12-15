import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { hasTeacherCommonEntranceAccess } from '../../src/utils/rbac';
import { Cell, Note, ScreenFrame, Subtitle, Tag, TitleBlock, TopBar } from '../../src/components/ui';

export default function TeacherCommonEntranceScreen() {
  const user = useAuthStore((s) => s.user);
  const hasGrant = hasTeacherCommonEntranceAccess(user);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['teacher-ce'],
    queryFn: () => fetchCommonEntrance(),
    enabled: hasGrant,
  });

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Delegated admissions"
        subtitle="Common Entrance access is granted per exam by your school administrator."
      />
      {!hasGrant ? (
        <Note text="You do not currently have a Common Entrance delegation grant. Contact your school administrator for access." />
      ) : (
        <>
          <Subtitle title="Assigned papers" />
          {(data?.exams ?? []).length === 0 ? (
            <Note text="No Common Entrance papers assigned yet." />
          ) : (
            (data?.exams ?? []).map((ce, idx) => (
              <Cell
                key={ce.id}
                icon="grad"
                title={ce.title}
                subtitle={`${ce.question_count} questions · ${ce.duration_minutes} min`}
                right={<Tag label={ce.is_active ? 'Live' : 'Draft'} inverted={ce.is_active} />}
                borderTop={idx > 0}
              />
            ))
          )}
        </>
      )}
    </ScreenFrame>
  );
}
