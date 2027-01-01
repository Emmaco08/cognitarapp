import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  addCopilotMemory,
  CopilotPlaybookRule,
  CopilotThread,
  deleteCopilotMemory,
  deleteCopilotPlaybook,
  deleteCopilotPrompt,
  deleteCopilotThread,
  fetchCopilotMemories,
  fetchCopilotPlaybooks,
  fetchCopilotSavedPrompts,
  fetchCopilotThreadDetail,
  fetchCopilotThreads,
  saveCopilotPlaybook,
  updateCopilotThread,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
import { toolDraft } from './copilotWorkflows';
import { COPILOT_TOPICS, COPILOT_TOOLS, useCopilotStore } from '../../stores/copilotStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassListSkeleton,
  Icon,
  Note,
  PaginationBar,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
  usePagination,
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
    if (!useCopilotStore.getState().draftText.trim()) setDraftText(toolDraft(toolId) || COPILOT_TOPICS[toolId]?.prompt || label);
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

export const CopilotPlaybookSheet: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
}> = ({ visible, roleScope, onClose }) => {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const accountKey = `${user?.school_code || ''}|${user?.role || ''}|${user?.username || ''}`;
  const [category, setCategory] = useState('Questions');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['copilot-playbooks', roleScope, accountKey],
    queryFn: () => fetchCopilotPlaybooks(roleScope),
    enabled: visible,
  });

  const canEdit = roleScope === 'admin' && data?.can_edit === true;
  const playbooks = data?.playbooks ?? [];

  const handleAdd = async () => {
    if (!content.trim()) return;
    setSaving(true);
    try {
      await saveCopilotPlaybook(
        { category: category.toLowerCase(), body: content.trim() },
        roleScope
      );
      setContent('');
      await refetch();
      showToast('Playbook rule saved');
    } catch (err: any) {
      showToast(err?.message || 'Could not save playbook rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: CopilotPlaybookRule) => {
    try {
      await saveCopilotPlaybook({ id: rule.id, active: !rule.active }, roleScope);
      await refetch();
    } catch (err: any) {
      showToast(err?.message || 'Could not update rule.');
    }
  };

  const handleDelete = async (rule: CopilotPlaybookRule) => {
    try {
      await deleteCopilotPlaybook(rule.id, roleScope);
      await refetch();
      showToast('Playbook rule removed');
    } catch (err: any) {
      showToast(err?.message || 'Could not remove rule.');
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="School style playbook"
      medallionIcon="book"
      adminSeal={roleScope === 'admin'}
      onClose={onClose}
    >
      <Note
        plain
        text={
          canEdit
            ? 'Set school-wide exam tone, curriculum standards, and formatting guidelines that Copilot follows automatically for every teacher.'
            : 'School-wide standards configured by your school administrator. Copilot follows these automatically.'
        }
      />

      {canEdit ? (
        <Panel style={{ marginTop: 10, marginBottom: 14 }}>
          <SelectField
            label="Category"
            value={category}
            options={['Questions', 'Curriculum', 'Formatting', 'Grading', 'General']}
            onChange={setCategory}
          />
          <TextField
            label="Guideline"
            value={content}
            onChangeText={setContent}
            placeholder="e.g. Use Nigerian WAEC/NECO phrasing and SI units for SS 3 science."
          />
          <Gap size={10} />
          <PrimaryButton
            title={saving ? 'Saving...' : 'Add playbook rule'}
            icon="plus"
            loading={saving}
            onPress={handleAdd}
          />
        </Panel>
      ) : null}

      {isError && !data ? (
        <SecondaryButton title="Could not load. Try again" icon="refresh" onPress={() => void refetch()} />
      ) : isLoading && !data ? (
        <GlassListSkeleton rows={3} showAvatar={false} />
      ) : playbooks.length === 0 ? (
        <Note
          text={
            canEdit
              ? 'No school playbook rules yet. Add one above to guide Copilot across your school.'
              : 'Your school administrator has not added playbook guidelines yet.'
          }
        />
      ) : (
        <Deck>
          {playbooks.map((rule, idx) => (
            <View
              key={String(rule.id)}
              style={[
                styles.playbookRow,
                idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
              ]}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.playbookTop}>
                  <Tag label={(rule.category || 'general').toUpperCase()} />
                  {!rule.active ? <Tag label="Paused" /> : null}
                </View>
                <Text
                  style={[
                    styles.playbookText,
                    { color: colors.ink, opacity: rule.active ? 1 : 0.55 },
                  ]}
                >
                  {rule.body}
                </Text>
              </View>
              {canEdit ? (
                <View style={styles.playbookActions}>
                  <CircleButton
                    icon={rule.active ? 'pause' : 'play'}
                    size={32}
                    iconSize={14}
                    transparent
                    accessibilityLabel={rule.active ? 'Pause rule' : 'Resume rule'}
                    onPress={() => handleToggle(rule)}
                  />
                  <CircleButton
                    icon="trash"
                    size={32}
                    iconSize={15}
                    transparent
                    accessibilityLabel="Delete rule"
                    onPress={() => handleDelete(rule)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </Deck>
      )}
    </BottomSheet>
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
  const accountKey = `${user?.school_code || ''}|${user?.role || ''}|${user?.username || ''}`;
  const [search, setSearch] = useState('');
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [manageThread, setManageThread] = useState<CopilotThread | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [updatingThread, setUpdatingThread] = useState(false);

  const basePath = roleScope === 'teacher' ? '/(teacher)' : '/(admin)';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['copilot-threads', roleScope, accountKey],
    queryFn: () => fetchCopilotThreads(roleScope),
  });
  const savedQ = useQuery({
    queryKey: ['copilot-saved-prompts', roleScope, accountKey],
    queryFn: () => fetchCopilotSavedPrompts(roleScope),
  });

  const threads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.threads ?? []).filter((t) =>
      q ? t.title.toLowerCase().includes(q) : true
    );
    return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [data?.threads, search]);
  const pagedThreads = usePagination(threads, 12, search);
  const savedCount = savedQ.data?.prompts?.length ?? 0;

  const opening = React.useRef(0);
  const openThread = async (threadId: string) => {
    const ticket = ++opening.current;
    const epoch = useCopilotStore.getState().chatEpoch;
    try {
      const detail = await fetchCopilotThreadDetail(threadId, roleScope);
      if (ticket !== opening.current || epoch !== useCopilotStore.getState().chatEpoch) return;
      setActiveThread(detail.thread.id, detail.messages);
      setNextNavIntent('back');
      router.back();
    } catch {
      showToast('Could not load conversation.');
    }
  };

  const handleTogglePin = async (thread: CopilotThread) => {
    setUpdatingThread(true);
    try {
      await updateCopilotThread(thread.id, { pinned: !thread.pinned }, roleScope);
      await refetch();
      setManageThread(null);
      showToast(thread.pinned ? 'Conversation unpinned' : 'Conversation pinned');
    } catch {
      showToast('Unable to update conversation.');
    } finally {
      setUpdatingThread(false);
    }
  };

  const handleRename = async () => {
    if (!manageThread || !renameDraft.trim()) return;
    setUpdatingThread(true);
    try {
      await updateCopilotThread(manageThread.id, { title: renameDraft.trim() }, roleScope);
      await refetch();
      setManageThread(null);
      showToast('Conversation renamed');
    } catch {
      showToast('Unable to rename conversation.');
    } finally {
      setUpdatingThread(false);
    }
  };

  const handleDelete = async (threadId: string) => {
    try {
      await deleteCopilotThread(threadId, roleScope);
      await forgetThreadTopics(threadId);
      if (threadId === activeThreadId) {
        startNewChat();
      }
      setManageThread(null);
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
      <StaggerItem family="scroll" index={3}>
        <Cell
          icon="book"
          title="School style playbook"
          subtitle={roleScope === 'admin' ? 'School-wide AI rules' : 'View school AI guidelines'}
          borderTop
          onPress={() => setPlaybookOpen(true)}
        />
      </StaggerItem>

      <Subtitle title="Recent" />
      {isError && !data ? (
        <SecondaryButton title="Could not load. Try again" icon="refresh" onPress={() => void refetch()} />
      ) : isLoading && !data ? (
        <GlassListSkeleton rows={4} showAvatar={false} />
      ) : threads.length === 0 ? (
        <Note text={search ? 'No chats found.' : 'Your conversations will appear here.'} />
      ) : (
        <>
          {pagedThreads.items.map((t, idx) => {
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
                    onLongPress={() => {
                      setManageThread(t);
                      setRenameDraft(t.title);
                    }}
                    style={styles.chatRowGrow}
                    accessibilityRole="button"
                  >
                    <View style={styles.chatTitleLine}>
                      {t.pinned ? <Icon name="star" size={13} color={colors.ink} /> : null}
                      <Text numberOfLines={1} style={[styles.chatRowTitle, { color: colors.ink, flex: 1 }]}>
                        {t.title}
                      </Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.chatRowSub, { color: colors.muted }]}>
                      {t.pinned ? 'Pinned · ' : ''}
                      {isCurrent ? 'Current · ' : ''}
                      {t.updated_at ? new Date(t.updated_at).toLocaleDateString() : 'Conversation'}
                    </Text>
                  </Pressable>
                  <CircleButton
                    icon="more"
                    size={34}
                    iconSize={16}
                    transparent
                    accessibilityLabel="Manage conversation"
                    onPress={() => {
                      setManageThread(t);
                      setRenameDraft(t.title);
                    }}
                  />
                </View>
              </StaggerItem>
            );
          })}
          <PaginationBar
            page={pagedThreads.page}
            totalPages={pagedThreads.totalPages}
            totalItems={pagedThreads.totalItems}
            startIndex={pagedThreads.startIndex}
            endIndex={pagedThreads.endIndex}
            itemLabel="chats"
            onPageChange={pagedThreads.setPage}
          />
        </>
      )}

      <BottomSheet
        visible={Boolean(manageThread)}
        title="Manage chat"
        onClose={() => setManageThread(null)}
      >
        {manageThread ? (
          <>
            <TextField
              label="Rename conversation"
              value={renameDraft}
              onChangeText={setRenameDraft}
              placeholder="Conversation title"
            />
            <Gap size={10} />
            <PrimaryButton
              title={updatingThread ? 'Saving...' : 'Save title'}
              icon="check"
              loading={updatingThread}
              onPress={handleRename}
            />
            <Gap size={10} />
            <Deck>
              <Cell
                icon="star"
                title={manageThread.pinned ? 'Unpin conversation' : 'Pin to top'}
                onPress={() => handleTogglePin(manageThread)}
              />
              <Cell
                icon="trash"
                title="Delete conversation"
                borderTop
                onPress={() => handleDelete(manageThread.id)}
              />
            </Deck>
          </>
        ) : null}
      </BottomSheet>

      <CopilotPlaybookSheet
        visible={playbookOpen}
        roleScope={roleScope}
        onClose={() => setPlaybookOpen(false)}
      />
    </ScreenFrame>
  );
};

export const CopilotMemoryView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const rememberTopics = useCopilotStore((s) => s.rememberTopics);
  const setRememberTopics = useCopilotStore((s) => s.setRememberTopics);
  const clearRecentTopics = useCopilotStore((s) => s.clearRecentTopics);
  const accountKey = `${user?.school_code || ''}|${user?.role || ''}|${user?.username || ''}`;
  const [newMemory, setNewMemory] = useState('');
  const [saving, setSaving] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['copilot-memories', roleScope, accountKey],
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
      {isError && !data ? (
        <SecondaryButton title="Could not load. Try again" icon="refresh" onPress={() => void refetch()} />
      ) : isLoading && !data ? (
        <GlassListSkeleton rows={3} showAvatar={false} />
      ) : (data?.memories ?? []).length === 0 ? (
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
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const setDraftText = useCopilotStore((s) => s.setDraftText);
  const accountKey = `${user?.school_code || ''}|${user?.role || ''}|${user?.username || ''}`;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['copilot-saved-prompts', roleScope, accountKey],
    queryFn: () => fetchCopilotSavedPrompts(roleScope),
  });

  const prompts = data?.prompts ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Saved prompts" />}
      onRefresh={() => refetch()}
    >
      {isError && !data ? (
        <SecondaryButton title="Could not load. Try again" icon="refresh" onPress={() => void refetch()} />
      ) : isLoading && !data ? (
        <GlassListSkeleton rows={4} showAvatar={false} />
      ) : prompts.length === 0 ? (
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
  chatTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playbookRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  playbookTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  playbookText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  playbookActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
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
