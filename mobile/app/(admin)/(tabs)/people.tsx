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
  Icon,
  PageHead,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  TourTarget,
} from '../../../src/components/ui';

export default function AdminPeopleScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);

  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [filterOpen, setFilterOpen] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const pendingCount = data?.pending?.length ?? 0;
  const activeRole: 'student' | 'teacher' | 'admin' =
    tab === 0 ? 'student' : tab === 1 ? 'teacher' : 'admin';

  const classes = useMemo(() => {
    const list = data?.classes?.length ? data.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3'];
    return ['All', ...list];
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
      if (tab === 0 && classFilter !== 'All' && m.class_name !== classFilter) return false;
      if (!q) return true;
      return `${m.full_name} ${m.username} ${m.class_name || ''} ${m.specialisation || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, tab, classFilter, search]);

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="People"
          description={school?.school_name || 'Cedar Heights College'}
          right={
            <CircleButton
              icon="plus"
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
          onChange={(idx) => {
            setTab(idx);
            setClassFilter('All');
          }}
        />
      </TourTarget>

      {/* Soft wash Pending approvals strip matching V11 admin-people */}
      {tab === 0 && pendingCount > 0 ? (
        <Pressable
          onPress={() => router.push('/(admin)/pending-list' as any)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.adStrip,
            { backgroundColor: colors.wash, opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <Icon name="users" size={20} color={colors.ink} />
          <Text style={[styles.stripLabel, { color: colors.ink }]}>Pending approvals</Text>
          <Text style={[styles.stripCount, { color: colors.ink }]}>{pendingCount}</Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>
      ) : null}

      {/* Borderless wash .adSearch */}
      <View style={[styles.adSearch, { backgroundColor: colors.wash }]}>
        <Icon name="search" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={`Search ${activeRole}s`}
          placeholderTextColor={colors.placeholder}
          style={[styles.adSearchInput, { color: colors.ink }]}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search">
            <Icon name="x" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {/* Count + Filter bar */}
      <View style={styles.metaBar}>
        <Text style={[styles.countText, { color: colors.ink }]}>
          {`${list.length} ${activeRole}${list.length === 1 ? '' : 's'}`}
        </Text>
        {tab === 0 ? (
          <Pressable
            onPress={() => setFilterOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.filterBtn, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.filterText, { color: colors.ink }]}>
              {classFilter === 'All' ? 'Filter' : classFilter}
            </Text>
            <Icon name="filter" size={16} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>

      {list.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="users" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No {activeRole}s found</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Try another search or class filter.
          </Text>
        </View>
      ) : (
        list.map((m, idx) => (
          <Pressable
            key={`${m.role}-${m.id}`}
            onPress={() =>
              router.push({
                pathname: '/(admin)/member',
                params: { id: String(m.id), role: m.role, name: m.full_name, username: m.username },
              } as any)
            }
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.adPerson,
              idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <Avatar name={m.full_name} size={39} invertedOnDark />
            <View style={styles.grow}>
              <Text style={[styles.personName, { color: colors.ink }]} numberOfLines={1}>
                {m.full_name}
              </Text>
              <Text style={[styles.personSub, { color: colors.muted }]} numberOfLines={1}>
                {m.role === 'student'
                  ? `${m.class_name || 'SS 3'} · ${m.specialisation || 'General'}`
                  : m.role === 'teacher'
                  ? `${m.form_class ? `Form ${m.form_class} · ` : ''}@${m.username}`
                  : `@${m.username} · Administrator`}
              </Text>
            </View>
            <Icon name="chevron-right" size={15} color={colors.muted} />
          </Pressable>
        ))
      )}

      {tab === 0 ? (
        <>
          <Gap size={18} />
          <SecondaryButton
            title="Student progression"
            icon="trend"
            onPress={() => router.push('/(admin)/progression' as any)}
          />
        </>
      ) : null}

      <BottomSheet
        visible={filterOpen}
        title="Filter by class"
        onClose={() => setFilterOpen(false)}
      >
        {classes.map((cls, idx) => (
          <Cell
            key={cls}
            icon="grad"
            title={cls === 'All' ? 'All classes' : cls}
            borderTop={idx > 0}
            right={
              <Icon
                name={cls === classFilter ? 'check' : 'chevron-right'}
                size={16}
                color={cls === classFilter ? colors.ink : colors.muted}
              />
            }
            onPress={() => {
              setClassFilter(cls);
              setFilterOpen(false);
            }}
          />
        ))}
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
  },
});
