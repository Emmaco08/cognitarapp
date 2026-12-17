import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchLogs } from '../../src/api';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Cell,
  Deck,
  Gap,
  GlassListSkeleton,
  Note,
  PaginationBar,
  ScreenFrame,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

const ROLE_FILTERS = ['All', 'Admin', 'Teacher', 'System'];

export default function AdminAuditLogsScreen() {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => fetchLogs('audit'),
  });

  const logs = data?.audit_logs ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (roleFilter !== 'All') {
        const actorRole = (entry.actor_role || entry.actor_name || 'system').toLowerCase();
        if (roleFilter === 'Admin' && !actorRole.includes('admin')) return false;
        if (roleFilter === 'Teacher' && !actorRole.includes('teacher')) return false;
        if (roleFilter === 'System' && (actorRole.includes('admin') || actorRole.includes('teacher'))) return false;
      }
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.actor_name.toLowerCase().includes(q) ||
        (entry.details || '').toLowerCase().includes(q)
      );
    });
  }, [logs, roleFilter, search]);

  const pagedLogs = usePagination(filtered, 15, `${roleFilter}:${search}`);

  return (
    <ScreenFrame
      header={<TopBar title="Audit log" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView>
        <TitleBlock
          title="School activity"
          subtitle="Administrative actions, publishing events, and sync history."
        />
      </RiseView>

      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Search activity"
        containerStyle={{ marginTop: 4 }}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {ROLE_FILTERS.map((lbl) => {
          const active = lbl === roleFilter;
          return (
            <Pressable
              key={lbl}
              onPress={() => setRoleFilter(lbl)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.pill, { backgroundColor: active ? colors.ink : colors.wash }]}
            >
              <Text style={[styles.pillText, { color: active ? colors.paper : colors.ink }]}>{lbl}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Gap size={4} />

      {isLoading && !data ? (
        <GlassListSkeleton leading="icon" label="Loading audit log" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Audit log unavailable" retry={refetch} busy={isFetching} />
      ) : filtered.length === 0 ? (
        <Note text={logs.length === 0 ? 'No audit events recorded yet.' : 'No audit events match your filter.'} />
      ) : (
        <>
          <Deck>
            {pagedLogs.items.map((entry, idx) => {
              const stamp = entry.created_at ? entry.created_at.slice(0, 16).replace('T', ' ') : '';
              const subtitle = [entry.actor_name, entry.details, stamp].filter(Boolean).join(' · ');
              return (
                <StaggerItem key={String(entry.id)} family="admin" index={Math.min(idx, 10)} triggerKey={pagedLogs.page}>
                  <Cell
                    icon="clock"
                    title={entry.action}
                    subtitle={subtitle}
                    right={entry.actor_role ? <Tag label={entry.actor_role} /> : undefined}
                    borderTop={idx > 0}
                  />
                </StaggerItem>
              );
            })}
          </Deck>
          <PaginationBar
            page={pagedLogs.page}
            totalPages={pagedLogs.totalPages}
            totalItems={pagedLogs.totalItems}
            startIndex={pagedLogs.startIndex}
            endIndex={pagedLogs.endIndex}
            itemLabel="events"
            onPrev={pagedLogs.prevPage}
            onNext={pagedLogs.nextPage}
            onGoToPage={pagedLogs.setPage}
          />
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  pills: {
    gap: 8,
    paddingTop: 10,
    paddingBottom: 10,
  },
  pill: {
    paddingHorizontal: 15,
    minHeight: 38,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
});
