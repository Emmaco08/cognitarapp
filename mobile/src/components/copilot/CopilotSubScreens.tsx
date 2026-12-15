import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
  Deck,
  Gap,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
} from '../ui';
import { setNextNavIntent } from '../../motion/navigationIntent';
import { RiseView, StaggerItem } from '../../motion/v11Motion';

/** Borderless pill search bar (.libraryFind from v9.css lines 81-82) */
function LibrarySearchBar({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.libraryFind, { backgroundColor: colors.wash }]}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        style={[styles.libraryFindInput, { color: colors.ink }]}
      />
      {value.length > 0 ? (
        <Pressable onPress={() => onChangeText('')} accessibilityLabel="Clear search">
          <Icon name="x" size={16} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export const CopilotToolboxView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const { colors } = useTheme();
  const setSelectedToolId = useCopilotStore((s) => s.setSelectedToolId);
  const setDraftText = useCopilotStore((s) => s.setDraftText);
  const [search, setSearch] = useState('');
  const [catIdx, setCatIdx] = useState(0);

  const categories =
    roleScope === 'teacher'
      ? ['All', 'Exams', 'Students', 'Insights']
      : ['All', 'School', 'People', 'Insights'];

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

  const featured = useMemo(() => {
    const ids =
      roleScope === 'teacher'
        ? ['blueprint', 'readiness', 'generate', 'forms']
        : ['brief', 'audit-school', 'approvals', 'principal'];
    return ids
      .map((id) => roleTools.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .slice(0, 4);
  }, [roleScope, roleTools]);

  const featuredIds = useMemo(() => new Set(featured.map((t) => t.id)), [featured]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roleTools.filter((t) => {
      if (catIdx > 0 && categoryOf(t.id) !== catIdx) return false;
      if (!q) return true;
      return `/${t.id} ${t.label} ${t.description}`.toLowerCase().includes(q);
    });
  }, [roleTools, catIdx, search]);

  const showFeaturedGrid = !search.trim() && catIdx === 0;
  const listTools = showFeaturedGrid
    ? filtered.filter((t) => !featuredIds.has(t.id))
    : filtered;

  const chooseTool = (toolId: string, label: string) => {
    setSelectedToolId(toolId);
    setDraftText(label);
    setNextNavIntent('back');
    router.back();
  };

  return (
    <ScreenFrame transitionKind="copilot-toolbox" header={<TopBar title="Copilot tools" />}>
      <LibrarySearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Find a tool or command"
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
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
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

      {/* Category switch rises #toolResults from y:12, op:0.1 over 400ms JS (conversation.js line 290) */}
      <RiseView y={12} duration={400} curve="js" triggerKey={catIdx}>
        {showFeaturedGrid ? (
          <>
            <View style={styles.toolTiles}>
              {featured.map((t, idx) => {
                const first = idx === 0;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => chooseTool(t.id, t.label)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.toolTile,
                      {
                        backgroundColor: first ? colors.ink : colors.wash,
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <Icon name={t.icon} size={22} color={first ? colors.paper : colors.ink} />
                    <Text
                      style={[
                        styles.toolTileTitle,
                        { color: first ? colors.paper : colors.ink },
                      ]}
                    >
                      {t.label}
                    </Text>
                    <Text
                      style={[
                        styles.toolTileCmd,
                        { color: first ? colors.paper : colors.muted, opacity: first ? 0.78 : 1 },
                      ]}
                    >
                      /{t.id}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Subtitle title="More tools" />
          </>
        ) : null}

        {listTools.length === 0 ? (
          <Note text="No matching tools." />
        ) : (
          listTools.map((tool, idx) => (
            <StaggerItem key={tool.id} family="copilotRow" index={idx} triggerKey={catIdx}>
              <Cell
                icon={tool.icon}
                title={tool.label}
                subtitle={tool.description}
                borderTop={idx > 0}
                onPress={() => chooseTool(tool.id, tool.label)}
              />
            </StaggerItem>
          ))
        )}
      </RiseView>
    </ScreenFrame>
  );
};

export const CopilotLibraryView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const activeThreadId = useCopilotStore((s) => s.activeThreadId);
  const startNewChat = useCopilotStore((s) => s.startNewChat);
  const setActiveThread = useCopilotStore((s) => s.setActiveThread);
  const forgetThreadTopics = useCopilotStore((s) => s.forgetThreadTopics);
  const [search, setSearch] = useState('');

  const basePath = roleScope === 'teacher' ? '/(teacher)' : '/(admin)';

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['copilot-threads', roleScope],
    queryFn: () => fetchCopilotThreads(roleScope),
  });
  const savedQ = useQuery({
    queryKey: ['copilot-saved-prompts', roleScope],
    queryFn: () => fetchCopilotSavedPrompts(roleScope),
  });

  const threads = (data?.threads ?? []).filter((t) =>
    t.title.toLowerCase().includes(search.trim().toLowerCase())
  );
  const savedCount = savedQ.data?.prompts?.length ?? 0;

  const openThread = async (threadId: string) => {
    try {
      const detail = await fetchCopilotThreadDetail(threadId, roleScope);
      setActiveThread(detail.thread.id, detail.messages);
      setNextNavIntent('back');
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
      transitionKind="copilot-library"
      header={<TopBar title="Chats" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <Pressable
          onPress={() => {
            setNextNavIntent('push');
            router.push(`${basePath}/copilot-memory` as any);
          }}
          style={styles.accountFoot}
        >
          <Avatar
            name={user?.full_name || 'Staff'}
            photoUrl={user?.photo_url}
            size={42}
            invertedOnDark
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.accName, { color: colors.ink }]}>{user?.full_name || 'Account'}</Text>
            <Text style={[styles.accSub, { color: colors.muted }]}>Memory & preferences</Text>
          </View>
          <Icon name="settings" size={20} color={colors.muted} />
        </Pressable>
      }
    >
      <LibrarySearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search chats and messages"
      />
      <StaggerItem family="scroll" index={0}>
        <Cell
          icon="edit"
          title="New chat"
          onPress={() => {
            startNewChat();
            setNextNavIntent('back');
            router.back();
          }}
        />
      </StaggerItem>
      <StaggerItem family="scroll" index={1}>
        <Cell
          icon="sliders"
          title="Tools"
          borderTop
          onPress={() => {
            setNextNavIntent('copilot-toolbox');
            router.push(`${basePath}/copilot-toolbox` as any);
          }}
        />
      </StaggerItem>
      <StaggerItem family="scroll" index={2}>
        <Cell
          icon="star"
          title="Saved prompts"
          right={<Tag label={String(savedCount)} />}
          borderTop
          onPress={() => {
            setNextNavIntent('push');
            router.push(`${basePath}/copilot-favorites` as any);
          }}
        />
      </StaggerItem>

      <Subtitle title="Recent" />
      {threads.length === 0 ? (
        <Note text={search ? 'No chats found.' : 'Your conversations will appear here.'} />
      ) : (
        threads.map((t, idx) => {
          const isCurrent = t.id === activeThreadId;
          return (
            <StaggerItem key={t.id} family="copilotRow" index={idx}>
              <View
                style={[
                  styles.chatRow,
                  isCurrent ? { backgroundColor: colors.wash } : null,
                ]}
              >
                <Pressable
                  onPress={() => openThread(t.id)}
                  style={styles.chatRowGrow}
                  accessibilityRole="button"
                >
                  <Text numberOfLines={1} style={[styles.chatRowTitle, { color: colors.ink }]}>
                    {t.title}
                  </Text>
                  <Text numberOfLines={1} style={[styles.chatRowSub, { color: colors.muted }]}>
                    {isCurrent ? 'Current · ' : ''}
                    {t.updated_at ? new Date(t.updated_at).toLocaleDateString() : 'Conversation'}
                  </Text>
                </Pressable>
                <CircleButton
                  icon="trash"
                  size={34}
                  iconSize={16}
                  transparent
                  accessibilityLabel="Delete conversation"
                  onPress={() => handleDelete(t.id)}
                />
              </View>
            </StaggerItem>
          );
        })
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
      <StaggerItem family="scroll" index={0}>
        <Deck>
          <ToggleRow
            title="Personalise suggestions"
            subtitle="Use recent topics on this device to rank starter prompts"
            value={rememberTopics}
            onChange={(v) => setRememberTopics(v)}
          />
        </Deck>
      </StaggerItem>
      <Gap size={6} />
      <StaggerItem family="scroll" index={1}>
        <SecondaryButton
          title="Clear recent suggestions"
          icon="refresh"
          onPress={async () => {
            await clearRecentTopics();
            showToast('Recent suggestions cleared');
          }}
        />
      </StaggerItem>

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
        <StaggerItem family="scroll" index={2}>
          <Note text="No persistent Copilot memories saved yet." />
        </StaggerItem>
      ) : (
        (data?.memories ?? []).map((m, idx) => (
          <StaggerItem key={String(m.id)} family="scroll" index={idx + 2}>
            <Cell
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
          </StaggerItem>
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
        <StaggerItem family="scroll" index={0}>
          <Note text="Press and hold a message you sent, then choose Save prompt." />
        </StaggerItem>
      ) : (
        prompts.map((p, idx) => (
          <StaggerItem key={String(p.id)} family="copilotRow" index={idx}>
            <Cell
              icon="star"
              title={p.title || p.prompt}
              subtitle={p.prompt}
              borderTop={idx > 0}
              onPress={() => {
                setDraftText(p.prompt);
                setNextNavIntent('back');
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
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
};

const styles = StyleSheet.create({
  libraryFind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 14,
    borderRadius: 30,
    minHeight: 46,
    marginTop: 8,
    marginBottom: 14,
  },
  libraryFindInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    paddingVertical: 9,
  },
  pillsRow: {
    gap: 7,
    paddingBottom: 16,
  },
  pill: {
    paddingHorizontal: 16,
    minHeight: 38,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  toolTiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  toolTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 21,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  toolTileTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 19,
    marginTop: 17,
    letterSpacing: -0.3,
  },
  toolTileCmd: {
    fontFamily: fonts.monoRegular,
    fontSize: 11,
    marginTop: 3,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 17,
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 8,
    marginVertical: 3,
  },
  chatRowGrow: {
    flex: 1,
    paddingVertical: 7,
  },
  chatRowTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    letterSpacing: -0.3,
  },
  chatRowSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  accountFoot: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  accName: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
  },
  accSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
});
