import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  addCopilotMemory,
  deleteCopilotMemory,
  deleteCopilotPrompt,
  deleteCopilotThread,
  fetchCopilotMemories,
  fetchCopilotSavedPrompts,
  fetchCopilotThreadDetail,
  fetchCopilotThreads,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
import { COPILOT_TOOLS, useCopilotStore } from '../../stores/copilotStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import {
  Avatar,
  Cell,
  CircleButton,
  Gap,
  Icon,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
} from '../ui';

export const CopilotToolboxView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const { colors } = useTheme();
  const setSelectedToolId = useCopilotStore((s) => s.setSelectedToolId);
  const setDraftText = useCopilotStore((s) => s.setDraftText);
  const [search, setSearch] = useState('');
  const [catIdx, setCatIdx] = useState(0);

  const categories = roleScope === 'teacher' ? ['All', 'Exams', 'Students', 'Insights'] : ['All', 'School', 'People', 'Insights'];

  const categoryOf = (id: string): number => {
    if (roleScope === 'teacher') {
      if (['generate', 'blueprint', 'forms', 'doctor', 'readiness', 'invigilate', 'forensics'].includes(id)) return 1;
      if (['remediate', 'brief-parent', 'remarks', 'at-risk', 'promote'].includes(id)) return 2;
      return 3;
    }
    if (['approvals', 'promote', 'teachers', 'classes', 'admins', 'students', 'handover'].includes(id)) return 2;
    if (['principal', 'compare', 'usage-insights', 'brief', 'logs', 'web'].includes(id)) return 3;
    return 1;
  };

  const roleTools = useMemo(
    () => COPILOT_TOOLS.filter((t) => t.roles.includes(roleScope)),
    [roleScope]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roleTools.filter((t) => {
      if (catIdx > 0 && categoryOf(t.id) !== catIdx) return false;
      if (!q) return true;
      return `${t.id} ${t.label} ${t.description}`.toLowerCase().includes(q);
    });
  }, [roleTools, catIdx, search]);

  const featured = useMemo(() => {
    const ids = roleScope === 'teacher' ? ['blueprint', 'generate', 'forms', 'readiness'] : ['audit-school', 'approvals', 'principal', 'ce'];
    return ids.map((id) => roleTools.find((t) => t.id === id)).filter(Boolean);
  }, [roleScope, roleTools]);

  const chooseTool = (toolId: string, label: string) => {
    setSelectedToolId(toolId);
    setDraftText(label);
    router.back();
  };

  return (
    <ScreenFrame header={<TopBar title="Copilot tools" />}>
      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Find a tool or command"
        containerStyle={{ marginTop: 4 }}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillsRow}
      >
        {categories.map((cat, idx) => {
          const active = idx === catIdx;
          return (
            <Pressable
              key={cat}
              onPress={() => setCatIdx(idx)}
              style={[
                styles.pill,
                { backgroundColor: active ? colors.ink : colors.wash },
              ]}
            >
              <Text style={[styles.pillText, { color: active ? colors.paper : colors.ink }]}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!search && catIdx === 0 ? (
        <>
          <View style={styles.featuredGrid}>
            {featured.map((t) =>
              t ? (
                <Pressable
                  key={t.id}
                  onPress={() => chooseTool(t.id, t.label)}
                  style={[styles.featuredTile, { backgroundColor: colors.wash }]}
                >
                  <Icon name={t.icon} size={22} color={colors.ink} />
                  <Text style={[styles.featuredTitle, { color: colors.ink }]}>{t.label}</Text>
                  <Text style={[styles.featuredCmd, { color: colors.muted }]}>/{t.id}</Text>
                </Pressable>
              ) : null
            )}
          </View>
          <Subtitle title="More tools" />
        </>
      ) : null}

      {filtered.length === 0 ? (
        <Note text="No matching tools." />
      ) : (
        filtered.map((tool, idx) => (
          <Cell
            key={tool.id}
            icon={tool.icon}
            title={tool.label}
            subtitle={tool.description}
            borderTop={idx > 0}
            onPress={() => chooseTool(tool.id, tool.label)}
          />
        ))
      )}
    </ScreenFrame>
  );
};

export const CopilotLibraryView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const startNewChat = useCopilotStore((s) => s.startNewChat);
  const setActiveThread = useCopilotStore((s) => s.setActiveThread);
  const forgetThreadTopics = useCopilotStore((s) => s.forgetThreadTopics);
  const [search, setSearch] = useState('');

  const basePath = roleScope === 'teacher' ? '/(teacher)' : '/(admin)';

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['copilot-threads', roleScope],
    queryFn: () => fetchCopilotThreads(roleScope),
  });

  const threads = (data?.threads ?? []).filter((t) =>
    t.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  const openThread = async (threadId: string) => {
    try {
      const detail = await fetchCopilotThreadDetail(threadId, roleScope);
      setActiveThread(detail.thread.id, detail.messages);
      router.back();
    } catch {
      showToast('Could not load conversation.');
    }
  };

  const handleDelete = async (threadId: string) => {
    try {
      await deleteCopilotThread(threadId, roleScope);
      await forgetThreadTopics(threadId);
      refetch();
      showToast('Conversation removed');
    } catch {
      showToast('Unable to remove conversation.');
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Chats" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <Pressable
          onPress={() => router.push(`${basePath}/copilot-memory` as any)}
          style={styles.accountFoot}
        >
          <Avatar name={user?.full_name || 'Staff'} photoUrl={user?.photo_url} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.accName, { color: colors.ink }]}>{user?.full_name || 'Account'}</Text>
            <Text style={[styles.accSub, { color: colors.muted }]}>Memory & preferences</Text>
          </View>
          <Icon name="settings" size={20} color={colors.muted} />
        </Pressable>
      }
    >
      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Search chats and messages"
        containerStyle={{ marginTop: 4 }}
      />
      <Gap size={8} />
      <Cell
        icon="edit"
        title="New chat"
        onPress={() => {
          startNewChat();
          router.back();
        }}
      />
      <Cell
        icon="sliders"
        title="Tools"
        borderTop
        onPress={() => router.push(`${basePath}/copilot-toolbox` as any)}
      />
      <Cell
        icon="star"
        title="Saved prompts"
        borderTop
        onPress={() => router.push(`${basePath}/copilot-favorites` as any)}
      />

      <Subtitle title="Recent" />
      {threads.length === 0 ? (
        <Note text="Your conversations will appear here." />
      ) : (
        threads.map((t, idx) => (
          <Cell
            key={t.id}
            icon="doc"
            title={t.title}
            subtitle={t.updated_at ? new Date(t.updated_at).toLocaleDateString() : 'Conversation'}
            borderTop={idx > 0}
            onPress={() => openThread(t.id)}
            right={
              <CircleButton
                icon="trash"
                size={34}
                iconSize={16}
                transparent
                accessibilityLabel="Delete conversation"
                onPress={() => handleDelete(t.id)}
              />
            }
          />
        ))
      )}
    </ScreenFrame>
  );
};

export const CopilotMemoryView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const showToast = useUiStore((s) => s.showToast);
  const rememberTopics = useCopilotStore((s) => s.rememberTopics);
  const setRememberTopics = useCopilotStore((s) => s.setRememberTopics);
  const clearRecentTopics = useCopilotStore((s) => s.clearRecentTopics);
  const [newMemory, setNewMemory] = useState('');
  const [saving, setSaving] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['copilot-memories', roleScope],
    queryFn: () => fetchCopilotMemories(roleScope),
  });

  const handleAdd = async () => {
    if (!newMemory.trim()) return;
    setSaving(true);
    try {
      await addCopilotMemory(newMemory.trim(), roleScope);
      setNewMemory('');
      refetch();
      showToast('Memory saved');
    } catch {
      showToast('Could not save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string | number) => {
    try {
      await deleteCopilotMemory(id, roleScope);
      refetch();
      showToast('Memory removed');
    } catch {
      showToast('Could not remove memory.');
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Memory & preferences" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <ToggleRow
          title="Personalise suggestions"
          subtitle="Use recent topics on this device to rank starter prompts"
          value={rememberTopics}
          onChange={(v) => setRememberTopics(v)}
        />
      </Panel>
      <Gap size={10} />
      <SecondaryButton
        title="Clear recent suggestions"
        icon="refresh"
        onPress={async () => {
          await clearRecentTopics();
          showToast('Recent suggestions cleared');
        }}
      />

      <Subtitle title="Saved school memory" />
      <TextField
        label="Add note for Copilot"
        value={newMemory}
        onChangeText={setNewMemory}
        placeholder="e.g. Prefer WAEC-style 4-option stems for SS 3"
      />
      <Gap size={10} />
      <PrimaryButton
        title={saving ? 'Saving...' : 'Save memory'}
        icon="plus"
        loading={saving}
        onPress={handleAdd}
      />

      <Gap size={16} />
      {(data?.memories ?? []).length === 0 ? (
        <Note text="No persistent Copilot memories saved yet." />
      ) : (
        (data?.memories ?? []).map((m, idx) => (
          <Cell
            key={String(m.id)}
            icon="book"
            title={m.content}
            subtitle={m.category || 'Preference'}
            borderTop={idx > 0}
            right={
              <CircleButton
                icon="trash"
                size={34}
                iconSize={16}
                transparent
                accessibilityLabel="Delete memory"
                onPress={() => handleDelete(m.id)}
              />
            }
          />
        ))
      )}
    </ScreenFrame>
  );
};

export const CopilotFavoritesView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const showToast = useUiStore((s) => s.showToast);
  const setDraftText = useCopilotStore((s) => s.setDraftText);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['copilot-saved-prompts', roleScope],
    queryFn: () => fetchCopilotSavedPrompts(roleScope),
  });

  const prompts = data?.prompts ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Saved prompts" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      {prompts.length === 0 ? (
        <Note text="Press and hold a message you sent, or tap the star on a reply, to save a prompt here." />
      ) : (
        prompts.map((p, idx) => (
          <Cell
            key={String(p.id)}
            icon="star"
            title={p.title || p.prompt}
            subtitle={p.prompt}
            borderTop={idx > 0}
            onPress={() => {
              setDraftText(p.prompt);
              router.back();
            }}
            right={
              <CircleButton
                icon="trash"
                size={34}
                iconSize={16}
                transparent
                accessibilityLabel="Remove saved prompt"
                onPress={async () => {
                  await deleteCopilotPrompt(p.id, roleScope).catch(() => {});
                  refetch();
                  showToast('Saved prompt removed');
                }}
              />
            }
          />
        ))
      )}
    </ScreenFrame>
  );
};

const styles = StyleSheet.create({
  pillsRow: {
    gap: 8,
    paddingVertical: 14,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 13,
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  featuredGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  featuredTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 18,
    padding: 15,
    gap: 6,
  },
  featuredTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    marginTop: 4,
  },
  featuredCmd: {
    fontFamily: fonts.monoRegular,
    fontSize: 11.5,
  },
  accountFoot: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  accName: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  accSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});
