import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  AdminRippleOverlay,
  AdminStatePill,
  BottomSheet,
  Cell,
  Deck,
  Gap,
  Icon,
  PrimaryButton,
  ScreenFrame,
  Subtitle,
  TextField,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function AdminCommonEntranceScreen() {
  const router = useRouter();
  const { colors, isDark, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('45');
  const [cutoff, setCutoff] = useState('50');
  const [saving, setSaving] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce'],
    queryFn: () => fetchCommonEntrance(),
  });

  const exams = data?.exams ?? [];
  const delegates = data?.delegates ?? [];
  const session = school?.academic_session || '2026/27';

  const pushRoute = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      showToast('Enter an exam title.');
      return;
    }
    setSaving(true);
    try {
      await mutateCommonEntrance({
        action: 'create_exam',
        title: title.trim(),
        duration_minutes: Math.max(10, Number(duration) || 45),
        cutoff_score: Math.max(0, Math.min(100, Number(cutoff) || 50)),
      });
      setTitle('');
      setCreateOpen(false);
      showToast('Common Entrance exam created');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to create Common Entrance exam.');
    } finally {
      setSaving(false);
    }
  };

  const adIcon = (name: string) => (
    <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
      <Icon name={name} size={17} color={colors.ink} />
    </View>
  );

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <TourTarget id="admin.entrance.new" style={{ flex: 1 }}>
          <PrimaryButton
            title="New entrance exam"
            icon="plus"
            onPress={() => setCreateOpen(true)}
          />
        </TourTarget>
      }
    >
      {/* Dark .adBanner matching V11 admin-entrance (M061 adRipple + M063 index 0) */}
      <StaggerItem family="admin" index={0}>
        <View
          style={[
            styles.adBanner,
            {
              backgroundColor: isDark ? '#232323' : '#141414',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <AdminRippleOverlay />
          <View style={styles.regPill}>
            <View style={styles.regDot} />
            <Text style={styles.regText}>Registration open</Text>
          </View>
          <Text style={styles.bannerTitle}>Common Entrance</Text>
          <Text style={styles.bannerSub}>{`${session} · First batch`}</Text>
        </View>
      </StaggerItem>

      {/* 4-col .adActions shortcut row (M063 indices 1..4) */}
      <View style={styles.actionGrid}>
        {[
          { path: '/(admin)/decisions', icon: 'users', label: 'Applicants' },
          { path: '/(admin)/decisions', icon: 'target', label: 'Cutoff' },
          { path: '/(admin)/decisions', icon: 'trophy', label: 'Merit list' },
          { path: '/(admin)/live', icon: 'activity', label: 'Live' },
        ].map((item, idx) => (
          <StaggerItem key={item.label} family="admin" index={idx + 1} style={{ flex: 1 }}>
            <Pressable
              onPress={() => pushRoute(item.path)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.shortcutWrap,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View
                style={[
                  styles.shortcutTile,
                  isCompactWidth ? { width: 43, height: 43 } : null,
                  { backgroundColor: colors.wash },
                ]}
              >
                <Icon name={item.icon} size={21} color={colors.ink} />
              </View>
              <Text style={[styles.shortcutLabel, { color: colors.ink }]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          </StaggerItem>
        ))}
      </View>

      <Subtitle title="Entrance papers" style={styles.sectionHead} />
      {exams.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="grad" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No entrance papers</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Create your first Common Entrance exam below.
          </Text>
        </View>
      ) : (
        exams.map((ce, idx) => (
          <StaggerItem key={ce.id} family="scroll" index={idx}>
            <Pressable
              onPress={() =>
                pushRoute({
                  pathname: '/(admin)/entry-desk',
                  params: { examId: String(ce.id), title: ce.title },
                })
              }
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.paperRow,
                idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View style={[styles.paperTileIcon, { backgroundColor: colors.wash }]}>
                <Icon name="grad" size={20} color={colors.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.paperTitle, { color: colors.ink }]} numberOfLines={1}>
                  {ce.title}
                </Text>
                <Text style={[styles.paperSub, { color: colors.muted }]} numberOfLines={1}>
                  {`JSS 1 · ${ce.question_count} question${ce.question_count === 1 ? '' : 's'} · ${ce.duration_minutes} min`}
                </Text>
              </View>
              <AdminStatePill active={Boolean(ce.is_active)} label={ce.is_active ? 'Live' : 'Draft'} />
            </Pressable>
          </StaggerItem>
        ))
      )}

      <Subtitle title="Reports" style={styles.sectionHead} />
      <StaggerItem family="admin" index={5}>
        <Deck style={styles.adList}>
          <Cell
            left={adIcon('chart')}
            title="Entrance analytics"
            subtitle="Scores, warnings & decisions"
            compact
            onPress={() => pushRoute('/(admin)/analytics')}
          />
        </Deck>
      </StaggerItem>

      <Subtitle title="Administration" style={styles.sectionHead} />
      <StaggerItem family="admin" index={6}>
        <Deck style={styles.adList}>
          <Cell
            left={adIcon('shield')}
            title="Teacher access"
            subtitle={`${delegates.length} permission${delegates.length === 1 ? '' : 's'}`}
            compact
            onPress={() => pushRoute('/(admin)/decisions')}
          />
          <Cell
            left={adIcon('sliders')}
            title="Entrance settings"
            subtitle="Registration, batch & score visibility"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/settings')}
          />
        </Deck>
      </StaggerItem>

      <BottomSheet
        visible={createOpen}
        title="New Common Entrance"
        medallionIcon="grad"
        adminSeal
        onClose={() => setCreateOpen(false)}
      >
        <TextField
          label="Exam title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Junior entrance"
        />
        <TextField
          label="Duration (minutes)"
          keyboardType="numeric"
          value={duration}
          onChangeText={setDuration}
        />
        <TextField
          label="Pass cutoff (%)"
          keyboardType="numeric"
          value={cutoff}
          onChangeText={setCutoff}
        />
        <Gap size={16} />
        <PrimaryButton
          title={saving ? 'Creating...' : 'Create entrance exam'}
          icon="plus"
          loading={saving}
          onPress={handleCreate}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  adBanner: {
    borderRadius: 25,
    padding: 21,
    marginTop: 8,
    marginBottom: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  bannerRipple: {
    position: 'absolute',
    right: -32,
    top: -20,
  },
  regPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 30,
  },
  regDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#ffffff',
  },
  regText: {
    color: '#ffffff',
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  bannerTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 27,
    letterSpacing: -1.4,
    marginTop: 13,
    marginBottom: 3,
  },
  bannerSub: {
    color: '#cfcfcf',
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 19,
    marginBottom: 14,
    marginHorizontal: -4,
  },
  shortcutWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  shortcutTile: {
    width: 47,
    height: 47,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 4,
  },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  paperTileIcon: {
    width: 43,
    height: 43,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  paperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.35,
  },
  paperSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  adList: {
    borderRadius: 21,
    paddingVertical: 1,
  },
  adTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 28,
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
