import React, { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchRoster, RosterMember } from '../../../src/api';
import {
  Avatar,
  Cell,
  CircleButton,
  Gap,
  Note,
  PageHead,
  ScreenFrame,
  SegmentedTabs,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';

export default function AdminPeopleScreen() {
  const router = useRouter();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const pendingCount = data?.pending?.length ?? 0;
  const activeRole: 'student' | 'teacher' | 'admin' =
    tab === 0 ? 'student' : tab === 1 ? 'teacher' : 'admin';

  const list = useMemo<RosterMember[]>(() => {
    const source =
      tab === 0
        ? data?.students ?? []
        : tab === 1
        ? data?.teachers ?? []
        : data?.admins ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter((m) =>
      `${m.full_name} ${m.username} ${m.class_name || ''}`.toLowerCase().includes(q)
    );
  }, [data, tab, search]);

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="People"
          description="Directory & role assignments"
          right={
            <CircleButton
              icon="plus"
              inverted
              accessibilityLabel={`Add ${activeRole}`}
              onPress={() =>
                router.push({ pathname: '/(admin)/member-form', params: { role: activeRole } } as any)
              }
            />
          }
        />
      }
    >
      <TourTarget id="admin.people.tabs">
        <SegmentedTabs
          options={['Students', 'Teachers', 'Admins']}
          selectedIndex={tab}
          onChange={setTab}
        />
      </TourTarget>

      {tab === 0 && pendingCount > 0 ? (
        <>
          <Gap size={10} />
          <Cell
            icon="clock"
            title="Pending approvals"
            subtitle={`${pendingCount} student${pendingCount === 1 ? '' : 's'} awaiting admission`}
            right={<Tag label={String(pendingCount)} inverted />}
            onPress={() => router.push('/(admin)/pending-list' as any)}
          />
        </>
      ) : null}

      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder={`Search ${activeRole}s`}
        containerStyle={{ marginTop: 12, marginBottom: 8 }}
      />

      {list.length === 0 ? (
        <Note text={`No ${activeRole}s found.`} />
      ) : (
        list.map((m, idx) => (
          <Cell
            key={`${m.role}-${m.id}`}
            left={<Avatar name={m.full_name} size={42} />}
            title={m.full_name}
            subtitle={
              m.role === 'student'
                ? `${m.class_name || 'Student'} · @${m.username}`
                : m.role === 'teacher'
                ? `${m.form_class ? `Form ${m.form_class} · ` : ''}@${m.username}`
                : `@${m.username} · Administrator`
            }
            borderTop={idx > 0}
            onPress={() =>
              router.push({
                pathname: '/(admin)/member',
                params: { id: String(m.id), role: m.role, name: m.full_name, username: m.username },
              } as any)
            }
          />
        ))
      )}
    </ScreenFrame>
  );
}
