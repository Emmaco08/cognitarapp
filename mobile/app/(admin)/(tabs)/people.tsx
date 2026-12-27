import { AdminRetry } from '../../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchRoster, RosterMember } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  GlassBox,
  GlassListSkeleton,
  Icon,
  PageHead,
  PaginationBar,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  SelectField,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

export default function AdminPeopleScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);

  const [tab, setTab] = useState(0);
  const [tabEntryNonce, setTabEntryNonce] = useState(0);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All classes');
  const [trackFilter, setTrackFilter] = useState('All tracks');
  const [roleFilter, setRoleFilter] = useState('All roles');
  const [filterOpen, setFilterOpen] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const ready = Boolean(data) && !isError && !isPaused;
  const activeRole: 'student' | 'teacher' | 'admin' =
    tab === 0 ? 'student' : tab === 1 ? 'teacher' : 'admin';

  const classes = useMemo(() => {
    const list = data?.classes?.length ? data.classes : [];
    return ['All classes', ...list];
  }, [data?.classes]);

  const tracks = useMemo(() => {
    const set = new Set<string>();
    const map = data?.specialisations_by_class ?? {};
    Object.values(map).forEach((arr) => {
      if (Array.isArray(arr)) arr.forEach((t) => t && set.add(t));
    });
    (data?.students ?? []).forEach((s) => {
      if (s.specialisation) set.add(s.specialisation);
    });
    return ['All tracks', ...Array.from(set)];
  }, [data]);

  const list = useMemo<RosterMember[]>(() => {
    const source =
      tab === 0
        ? data?.students ?? []
        : tab === 1
        ? data?.teachers ?? []
        : data?.admins ?? [];
    const q = search.trim().toLowerCase();
    return source.filter((m) => {
      if (tab === 0) {
        if (classFilter !== 'All classes' && m.class_name !== classFilter) return false;
        if (trackFilter !== 'All tracks' && (m.specialisation || 'General') !== trackFilter) return false;
      } else if (tab === 1) {
        if (classFilter !== 'All classes') {
          const tClasses = m.assigned_classes ?? (m.primary_class ? [m.primary_class] : []);
          if (!tClasses.includes(classFilter) && m.form_class !== classFilter) return false;
        }
        if (roleFilter === 'Form teachers' && !m.form_class) return false;
        if (roleFilter === 'Subject teachers' && Boolean(m.form_class)) return false;
      }
      if (!q) return true;
      return `${m.full_name} ${m.username} ${m.class_name || ''} ${m.form_class || ''} ${(m.assigned_classes ?? []).join(' ')} ${m.specialisation || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, tab, classFilter, trackFilter, roleFilter, search]);

  const pushRoute = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const hasActiveFilter =
    classFilter !== 'All classes' ||
    (tab === 0 && trackFilter !== 'All tracks') ||
    (tab === 1 && roleFilter !== 'All roles');

  const clearFilters = () => {
    setClassFilter('All classes');
    setTrackFilter('All tracks');
    setRoleFilter('All roles');
  };

  const formatSubtitle = (m: RosterMember): string => {
    if (m.role === 'student') {
      const parts = [m.class_name, m.specialisation && m.specialisation !== 'General' ? m.specialisation : null].filter(Boolean);
      return parts.length ? parts.join(' · ') : `@${m.username}`;
    }
    if (m.role === 'teacher') {
      const classesStr = (m.assigned_classes ?? []).slice(0, 3).join(', ');
      if (m.form_class) return `Form teacher · ${m.form_class}${classesStr ? ` · ${classesStr}` : ''}`;
      if (classesStr) return classesStr;
      return `@${m.username}`;
    }
    return m.is_super_admin ? `@${m.username} · Primary superadmin` : `@${m.username} · Administrator`;
  };

  const listTrigger = `${tab}:${classFilter}:${trackFilter}:${roleFilter}:${search}`;
  const pagedList = usePagination(list, 12, listTrigger);

  return (
    <ScreenFrame
      hasBottomNav
      tabEntryNonce={tabEntryNonce}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="People"
          description={school?.school_name || 'School directory'}
          right={
            <TourTarget id="admin.people.add"><CircleButton
              icon="plus"
              accessibilityLabel={`Add ${activeRole}`}
              onPress={() =>
                pushRoute({
                  pathname: '/(admin)/member-form',
                  params: { role: activeRole, mode: 'add' },
                })
              }
            /></TourTarget>
          }
        />
      }
    >
      <TourTarget id="admin.people.tabs">
        <SegmentedTabs
          options={['Students', 'Teachers', 'Admins']}
          selectedIndex={tab}
          onChange={(idx) => {
            if (idx !== tab) {
              setTab(idx);
              setSearch('');
              clearFilters();
              setTabEntryNonce((n) => n + 1);
            }
          }}
        />
      </TourTarget>

      {tab === 0 ? (
        <StaggerItem family="admin" index={0} triggerKey={listTrigger}>
          <Pressable
            onPress={() => pushRoute('/(admin)/pending-list')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.adStrip,
              { backgroundColor: colors.wash, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Icon name="users" size={20} color={colors.ink} />
            <Text style={[styles.stripLabel, { color: colors.ink }]}>Pending approvals</Text>
            {isLoading && !data ? (
              <GlassBox width={24} height={14} />
            ) : ready ? (
              <Text style={[styles.stripCount, { color: colors.ink }]}>{data?.pending.length}</Text>
            ) : null}
            <Icon name="chevron-right" size={16} color={colors.muted} />
          </Pressable>
        </StaggerItem>
      ) : null}

      <View style={[styles.adSearch, { backgroundColor: colors.wash }]}>
        <Icon name="search" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          accessibilityLabel={`Search ${activeRole}s`}
          placeholder={`Search ${activeRole}s`}
          placeholderTextColor={colors.placeholder}
          style={[styles.adSearchInput, { color: colors.ink }]}
        />
        {search.length > 0 ? (
          <Pressable hitSlop={12} accessibilityRole="button" onPress={() => setSearch('')} accessibilityLabel="Clear search">
            <Icon name="x" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.metaBar}>
        {isLoading && !data ? (
          <GlassBox width="32%" height={14} tone="elevated" />
        ) : (
          <Text style={[styles.countText, { color: colors.ink }]}>
            {ready ? `${list.length} ${activeRole}${list.length === 1 ? '' : 's'}` : 'Count unavailable'}
          </Text>
        )}
        {tab === 0 || tab === 1 ? (
          <Pressable
            hitSlop={8}
            disabled={!ready}
            accessibilityState={{ disabled: !ready }}
            onPress={() => setFilterOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.filterBtn, { opacity: !ready ? 0.45 : pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.filterText, { color: colors.ink }]}>
              {hasActiveFilter ? 'Filtered' : 'Filter'}
            </Text>
            <Icon name="filter" size={16} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>

      {hasActiveFilter ? (
        <View style={styles.chipsRow}>
          {classFilter !== 'All classes' ? (
            <Pressable
              onPress={() => setClassFilter('All classes')}
              style={[styles.activeChip, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.activeChipText, { color: colors.paper }]}>{`${classFilter} ×`}</Text>
            </Pressable>
          ) : null}
          {tab === 0 && trackFilter !== 'All tracks' ? (
            <Pressable
              onPress={() => setTrackFilter('All tracks')}
              style={[styles.activeChip, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.activeChipText, { color: colors.paper }]}>{`${trackFilter} ×`}</Text>
            </Pressable>
          ) : null}
          {tab === 1 && roleFilter !== 'All roles' ? (
            <Pressable
              onPress={() => setRoleFilter('All roles')}
              style={[styles.activeChip, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.activeChipText, { color: colors.paper }]}>{`${roleFilter} ×`}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isLoading && !data ? (
        <GlassListSkeleton framed={false} label="Loading school directory" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="School directory unavailable" retry={refetch} busy={isFetching} />
      ) : list.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="users" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No {activeRole}s found</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Try another search or filter, or tap + to add one.
          </Text>
        </View>
      ) : (
        <>
          {pagedList.items.map((m, idx) => (
            <StaggerItem
              key={`${m.role}-${m.id}`}
              family="admin"
              index={idx + (tab === 0 ? 1 : 0)}
              triggerKey={`${listTrigger}:${pagedList.page}`}
            >
              <Pressable
                onPress={() =>
                  pushRoute({
                    pathname: '/(admin)/member',
                    params: { id: String(m.id), role: m.role },
                  })
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.adPerson,
                  idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <Avatar name={m.full_name} photoUrl={m.photo_url} size={39} invertedOnDark />
                <View style={styles.grow}>
                  <Text style={[styles.personName, { color: colors.ink }]} numberOfLines={1}>
                    {m.role === 'admin' && m.is_super_admin
                      ? school?.school_name || m.full_name
                      : m.full_name}
                  </Text>
                  <Text style={[styles.personSub, { color: colors.muted }]} numberOfLines={1}>
                    {formatSubtitle(m)}
                  </Text>
                </View>
                <Icon name="chevron-right" size={15} color={colors.muted} />
              </Pressable>
            </StaggerItem>
          ))}
          <PaginationBar
            page={pagedList.page}
            totalPages={pagedList.totalPages}
            totalItems={pagedList.totalItems}
            startIndex={pagedList.startIndex}
            endIndex={pagedList.endIndex}
            itemLabel={`${activeRole}s`}
            onPrev={pagedList.prevPage}
            onNext={pagedList.nextPage}
            onGoToPage={pagedList.setPage}
          />
        </>
      )}

      {tab === 0 ? (
        <>
          <Gap size={18} />
          <SecondaryButton
            title="Student progression"
            icon="trend"
            onPress={() => pushRoute('/(admin)/progression')}
          />
        </>
      ) : null}

      <BottomSheet
        visible={filterOpen}
        title={tab === 0 ? 'Filter students' : 'Filter teachers'}
        onClose={() => setFilterOpen(false)}
      >
        <SelectField
          label="Class"
          value={classFilter}
          options={classes}
          onChange={setClassFilter}
        />
        {tab === 0 && tracks.length > 1 ? (
          <SelectField
            label="Track / specialisation"
            value={trackFilter}
            options={tracks}
            onChange={setTrackFilter}
          />
        ) : null}
        {tab === 1 ? (
          <SelectField
            label="Role"
            value={roleFilter}
            options={['All roles', 'Form teachers', 'Subject teachers']}
            onChange={setRoleFilter}
          />
        ) : null}
        <Gap size={12} />
        <SecondaryButton
          title="Reset filters"
          onPress={() => {
            clearFilters();
            setFilterOpen(false);
          }}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  adStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 16,
    marginTop: 14,
    marginBottom: 4,
  },
  stripLabel: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.35,
  },
  stripCount: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
    marginRight: 2,
  },
  adSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 46,
    marginTop: 10,
    marginBottom: 10,
  },
  adSearchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    paddingVertical: 9,
  },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 6,
  },
  countText: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.35,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  filterText: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  activeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  activeChipText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  adPerson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 16,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  personName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.35,
  },
  personSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 15,
    borderRadius: 21,
    marginVertical: 8,
  },
  zeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 10,
  },
  zeroSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
});
