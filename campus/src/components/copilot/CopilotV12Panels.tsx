import { uploadStatus } from '../../api/copilotAttachments';
import { openSafeExternalUrl } from '../../utils/webPrint';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addCopilotMemory,
  clearCopilotRecentContext,
  CopilotMemoryItem,
  CopilotMessage,
  CopilotSavedPrompt,
  CopilotSourceItem,
  CopilotThread,
  CopilotUploadAttachment,
  CopilotV12LearningSuggestion,
  CopilotV12MemorySettings,
  CopilotV12Receipt,
  deleteCopilotMemory,
  detectAccidentalCredentialClient,
  deleteCopilotPrompt,
  deleteCopilotThread,
  editCopilotMemory,
  fetchCopilotMemoriesV12,
  fetchCopilotSavedPrompts,
  fetchCopilotThreadsPage,
  revealHandoverSecret,
  revokeHandover,
  saveCopilotPrompt,
  setHandoverPassword,
  updateCopilotMemorySettings,
  updateCopilotThread,
} from '../../api';
import {
  COPILOT_TOOLS,
  type CopilotToolCategory,
  type CopilotToolItem,
  useCopilotStore,
} from '../../stores/copilotStore';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Avatar, BottomSheet, Icon, PrimaryButton, SecondaryButton, Tag } from '../ui';

const EASE_V12 = Easing.bezier(0.18, 0.84, 0.22, 1);

const V12Switch: React.FC<{
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}> = ({ value, onValueChange, accessibilityLabel, disabled }) => {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      disabled={disabled}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      accessibilityLabel={accessibilityLabel}
      style={{
        width: 48,
        height: 28,
        borderRadius: 14,
        backgroundColor: value ? colors.ink : colors.shade,
        padding: 3,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: colors.paper,
        }}
      />
    </Pressable>
  );
};

/* ============================================================================
 * 1. CopilotSettingsSheet (Header center "Copilot v" bottom sheet)
 * ==========================================================================*/
export const CopilotSettingsSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  privateMode: boolean;
  onTogglePrivate: (next: boolean) => void;
  onOpenMemory: () => void;
  onOpenSaved: () => void;
  onOpenPlaybook: () => void;
}> = ({
  visible,
  onClose,
  privateMode,
  onTogglePrivate,
  onOpenMemory,
  onOpenSaved,
  onOpenPlaybook,
}) => {
  const { colors, isDark, setMode } = useTheme();

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Copilot">
      <View style={styles.sheetList}>
        <View style={[styles.settingRow, { borderBottomColor: colors.rule }]}>
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="lock" size={19} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Private chat</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>
              Start without saved history or memory
            </Text>
          </View>
          <V12Switch
            value={privateMode}
            onValueChange={(v) => {
              onTogglePrivate(v);
              onClose();
            }}
            accessibilityLabel="Private chat"
          />
        </View>

        <View style={[styles.settingRow, { borderBottomColor: colors.rule }]}>
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="moon" size={19} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Dark appearance</Text>
          </View>
          <V12Switch
            value={isDark}
            onValueChange={(v) => setMode(v ? 'dark' : 'light')}
            accessibilityLabel="Dark appearance"
          />
        </View>

        <Pressable
          onPress={() => {
            onClose();
            onOpenMemory();
          }}
          accessibilityRole="button"
          style={[styles.settingRow, { borderBottomColor: colors.rule }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="brain" size={19} color={colors.ink} />
          </View>
          <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>
            Memory & preferences
          </Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onOpenSaved();
          }}
          accessibilityRole="button"
          style={[styles.settingRow, { borderBottomColor: colors.rule }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="star" size={19} color={colors.ink} />
          </View>
          <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>Saved prompts</Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onOpenPlaybook();
          }}
          accessibilityRole="button"
          style={[styles.settingRow, { borderBottomWidth: 0 }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="book" size={19} color={colors.ink} />
          </View>
          <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>School playbook</Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>
      </View>
    </BottomSheet>
  );
};

/* ============================================================================
 * 2. CopilotAddContextSheet ("+" Add context sheet with 3-tile grid)
 * ==========================================================================*/
const StaggerTile: React.FC<{
  index: number;
  icon: string;
  label: string;
  onPress: () => void;
}> = ({ index, icon, label, onPress }) => {
  const { colors, reduceMotion } = useTheme();
  const prog = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withDelay(index * 55, withTiming(1, { duration: 420, easing: EASE_V12 }));
  }, [index, reduceMotion, prog]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.15 + 0.85 * prog.value,
    transform: [{ scale: 0.82 + 0.18 * prog.value }],
  }));

  return (
    <Animated.View style={[{ flex: 1 }, animStyle]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.contextTile,
          {
            backgroundColor: pressed ? colors.shade : colors.wash,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          },
        ]}
      >
        <Icon name={icon} size={22} color={colors.ink} />
        <Text style={[styles.contextTileText, { color: colors.ink }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
};

export const CopilotAddContextSheet: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
  onPickCamera: (detailed: boolean) => void;
  onPickPhotos: (detailed: boolean) => void;
  onPickFiles: () => void;
  onQuickPrompt: (prompt: string, toolId?: string) => void;
  onOpenSaved: () => void;
  onOpenPlaybook: () => void;
}> = ({
  visible,
  roleScope,
  onClose,
  onPickCamera,
  onPickPhotos,
  onPickFiles,
  onQuickPrompt,
  onOpenSaved,
  onOpenPlaybook,
}) => {
  const { colors } = useTheme();
  const [detailed, setDetailed] = useState(false);

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Add context">
      <View style={styles.tripleGrid}>
        <StaggerTile
          index={0}
          icon="camera"
          label="Camera"
          onPress={() => {
            onClose();
            onPickCamera(detailed);
          }}
        />
        <StaggerTile
          index={1}
          icon="image"
          label="Photos"
          onPress={() => {
            onClose();
            onPickPhotos(detailed);
          }}
        />
        <StaggerTile
          index={2}
          icon="doc"
          label="Files"
          onPress={() => {
            onClose();
            onPickFiles();
          }}
        />
      </View>

      {Platform.OS !== 'web' && <View style={{marginVertical:8,gap:4}}>
        <View style={{flexDirection:'row',gap:5,backgroundColor:colors.wash,padding:3,borderRadius:18}}>
          {['Compact','Fine detail'].map((option,i)=>
            <Pressable key={option} accessibilityRole="button" accessibilityLabel={option}
              accessibilityState={{selected:detailed === !!i}} onPress={() => setDetailed(!!i)}
              style={{flex:1,backgroundColor:detailed === !!i ? colors.paper : 'transparent',borderRadius:16,minHeight:44,alignItems:'center',justifyContent:'center'}}>
              <Text style={[styles.rowSub,{color:colors.ink}]}>{option}</Text>
            </Pressable>)}
        </View>
        <Text style={[styles.rowSub,{color:colors.muted}]}>
          {detailed ? 'For small print and diagrams. Limit: 2.4 MB.' : 'Smaller photo uploads. Limit: 2.4 MB.'}
        </Text>
      </View>}
      <Text style={[styles.sectionKicker, { color: colors.muted }]}>From school</Text>
      <View style={styles.sheetList}>
        <Pressable
          onPress={() => {
            onClose();
            onQuickPrompt(
              roleScope === 'admin'
                ? 'Review our Common Entrance exam papers and readiness status.'
                : 'Check my latest exam paper for unclear options and missing answer keys.',
              roleScope === 'admin' ? 'ce' : 'readiness'
            );
          }}
          style={[styles.settingRow, { borderBottomColor: colors.rule }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="doc" size={18} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>
              {roleScope === 'admin' ? 'Review Common Entrance paper' : 'Review an exam paper'}
            </Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>
              Inspect questions, keys, and pacing
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onQuickPrompt('Compare recent class scores and highlight key gaps.', 'compare');
          }}
          style={[styles.settingRow, { borderBottomColor: colors.rule }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="chart" size={18} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Compare class results</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>
              Pull live averages and pass rates
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onOpenSaved();
          }}
          style={[styles.settingRow, { borderBottomColor: colors.rule }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="star" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>Saved prompts</Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onOpenPlaybook();
          }}
          style={[styles.settingRow, { borderBottomWidth: 0 }]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
            <Icon name="book" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>School playbook</Text>
          <Icon name="chevron-right" size={16} color={colors.muted} />
        </Pressable>
      </View>
    </BottomSheet>
  );
};

/* ============================================================================
 * 3. CopilotChatsDrawer (Slide-over drawer with infinite keyset cursor paging)
 * ==========================================================================*/
type DrawerRowItem =
  | { kind: 'header'; id: string; title: string }
  | { kind: 'thread'; id: string; thread: CopilotThread };

function groupThreadsForDrawer(threads: CopilotThread[]): DrawerRowItem[] {
  const pinned: CopilotThread[] = [];
  const today: CopilotThread[] = [];
  const week: CopilotThread[] = [];
  const earlier: CopilotThread[] = [];
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  for (const t of threads) {
    if (t.pinned) {
      pinned.push(t);
      continue;
    }
    const ts = t.updated_at ? Date.parse(t.updated_at) : 0;
    const diff = Number.isFinite(ts) && ts > 0 ? now - ts : dayMs * 30;
    if (diff < dayMs) today.push(t);
    else if (diff < dayMs * 7) week.push(t);
    else earlier.push(t);
  }

  const rows: DrawerRowItem[] = [];
  const pushGroup = (label: string, items: CopilotThread[]) => {
    if (!items.length) return;
    rows.push({ kind: 'header', id: `h-${label}`, title: label });
    for (const t of items) rows.push({ kind: 'thread', id: t.id, thread: t });
  };
  pushGroup('Pinned', pinned);
  pushGroup('Today', today);
  pushGroup('This week', week);
  pushGroup('Earlier', earlier);
  return rows;
}

export const CopilotChatsDrawer: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  activeThreadId: string | null;
  onClose: () => void;
  onSelectThread: (threadId: string) => void;
  onOpenSaved: () => void;
  onOpenMemory: () => void;
  onOpenPlaybook: () => void;
}> = ({
  visible,
  roleScope,
  activeThreadId,
  onClose,
  onSelectThread,
  onOpenSaved,
  onOpenMemory,
  onOpenPlaybook,
}) => {
  const { colors, width, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const forgetThreadTopics = useCopilotStore((s) => s.forgetThreadTopics);
  const startNewChat = useCopilotStore((s) => s.startNewChat);

  const drawerWidth = Math.min(Math.round(width * 0.89), 365);
  const translateX = useSharedValue(-drawerWidth - 20);
  const backdropOp = useSharedValue(0);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [threads, setThreads] = useState<CopilotThread[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [menuThread, setMenuThread] = useState<CopilotThread | null>(null);
  const [renameTarget, setRenameTarget] = useState<CopilotThread | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CopilotThread | null>(null);

  const fetchSeqRef = useRef(0);
  const inFlightCursorRef = useRef<string | null>(null);

  // Slide drawer in/out (450ms E)
  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        translateX.value = 0;
        backdropOp.value = 1;
      } else {
        translateX.value = -drawerWidth - 20;
        backdropOp.value = 0;
        translateX.value = withTiming(0, { duration: 450, easing: EASE_V12 });
        backdropOp.value = withTiming(1, { duration: 220 });
      }
    }
  }, [visible, drawerWidth, reduceMotion, translateX, backdropOp]);

  // 180ms debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const loadFirstPage = useCallback(
    async (q: string) => {
      const seq = ++fetchSeqRef.current;
      inFlightCursorRef.current = null;
      setLoading(true);
      setLoadError('');
      try {
        const res = await fetchCopilotThreadsPage({ query: q || undefined, limit: 24 }, roleScope);
        if (seq !== fetchSeqRef.current) return; // Drop stale search
        setThreads(res.items);
        setNextCursor(res.next_cursor);
        setHasMore(res.has_more);
      } catch (err: any) {
        if (seq !== fetchSeqRef.current) return;
        setLoadError(err?.message || 'Could not load chats.');
      } finally {
        if (seq === fetchSeqRef.current) setLoading(false);
      }
    },
    [roleScope]
  );

  useEffect(() => {
    if (visible) {
      void loadFirstPage(debouncedQuery);
    }
  }, [visible, debouncedQuery, loadFirstPage]);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || loading || loadingMore) return;
    if (inFlightCursorRef.current === nextCursor) return;
    const cursorToFetch = nextCursor;
    const seq = fetchSeqRef.current;
    inFlightCursorRef.current = cursorToFetch;
    setLoadingMore(true);
    try {
      const res = await fetchCopilotThreadsPage(
        { query: debouncedQuery || undefined, cursor: cursorToFetch, limit: 24 },
        roleScope
      );
      if (seq !== fetchSeqRef.current) return;
      setThreads((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        for (const item of res.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setNextCursor(res.next_cursor);
      setHasMore(res.has_more);
    } catch {
      // Inline retry remains available
    } finally {
      if (seq === fetchSeqRef.current) {
        inFlightCursorRef.current = null;
        setLoadingMore(false);
      }
    }
  };

  const rows = useMemo(() => groupThreadsForDrawer(threads), [threads]);

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOp.value,
  }));

  const handlePin = async (t: CopilotThread) => {
    setMenuThread(null);
    const nextPin = !t.pinned;
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, pinned: nextPin } : x)));
    try {
      await updateCopilotThread(t.id, { pinned: nextPin }, roleScope);
      showToast(nextPin ? 'Chat pinned' : 'Chat unpinned');
    } catch {
      void loadFirstPage(debouncedQuery);
    }
  };

  const handleRenameSubmit = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    const title = renameValue.trim();
    const targetId = renameTarget.id;
    setRenameTarget(null);
    setThreads((prev) => prev.map((x) => (x.id === targetId ? { ...x, title } : x)));
    try {
      await updateCopilotThread(targetId, { title }, roleScope);
      showToast('Chat renamed');
    } catch {
      void loadFirstPage(debouncedQuery);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    setThreads((prev) => prev.filter((x) => x.id !== targetId));
    try {
      await deleteCopilotThread(targetId, roleScope);
      await forgetThreadTopics(targetId);
      if (activeThreadId === targetId) startNewChat();
      showToast('Chat deleted');
    } catch {
      void loadFirstPage(debouncedQuery);
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.drawerOverlay}>
        <Animated.View style={[styles.drawerBackdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close chat menu" />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawerPanel,
            {
              width: drawerWidth,
              backgroundColor: colors.paper,
              paddingTop: Math.max(20, insets.top + 14),
              paddingBottom: Math.max(15, insets.bottom + 10),
            },
            drawerStyle,
          ]}
        >
          <View style={styles.drawerHeader}>
            <Text style={[styles.drawerTitle, { color: colors.ink }]}>Chats</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
            >
              <Icon name="x" size={17} color={colors.ink} />
            </Pressable>
          </View>

          {/* Search bar lifts 2dp + ink border on focus */}
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.wash,
                borderColor: searchFocused ? colors.ink : 'transparent',
                transform: [{ translateY: searchFocused ? -2 : 0 }],
              },
            ]}
          >
            <Icon name="search" size={17} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder="Search chats"
              placeholderTextColor={colors.placeholder}
              style={[styles.searchInput, { color: colors.ink }]}
              accessibilityLabel="Search chats"
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                <Icon name="x" size={15} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          {/* Shortcut chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shortcutRow}
            style={{ flexGrow: 0, marginBottom: 8 }}
          >
            <Pressable
              onPress={() => {
                onClose();
                onOpenSaved();
              }}
              style={[styles.shortcutPill, { backgroundColor: colors.wash }]}
            >
              <Icon name="star" size={14} color={colors.ink} />
              <Text style={[styles.shortcutPillText, { color: colors.ink }]}>Saved</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onClose();
                onOpenMemory();
              }}
              style={[styles.shortcutPill, { backgroundColor: colors.wash }]}
            >
              <Icon name="brain" size={14} color={colors.ink} />
              <Text style={[styles.shortcutPillText, { color: colors.ink }]}>Memory</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onClose();
                onOpenPlaybook();
              }}
              style={[styles.shortcutPill, { backgroundColor: colors.wash }]}
            >
              <Icon name="book" size={14} color={colors.ink} />
              <Text style={[styles.shortcutPillText, { color: colors.ink }]}>Playbook</Text>
            </Pressable>
          </ScrollView>

          {/* Virtualized cursor-paged thread list (NO numbered pager) */}
          <FlatList
            data={rows}
            keyExtractor={(item) => item.id}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.6}
            ListEmptyComponent={
              loading ? (
                <View style={styles.drawerCenterState}>
                  <ActivityIndicator size="small" color={colors.ink} />
                </View>
              ) : loadError ? (
                <View style={styles.drawerCenterState}>
                  <Text style={[styles.emptyText, { color: colors.muted }]}>{loadError}</Text>
                  <SecondaryButton
                    title="Try again"
                    compact
                    onPress={() => void loadFirstPage(debouncedQuery)}
                    style={{ marginTop: 10 }}
                  />
                </View>
              ) : (
                <View style={styles.drawerCenterState}>
                  <Text style={[styles.emptyText, { color: colors.muted }]}>
                    {debouncedQuery ? `No chats matching "${debouncedQuery}".` : 'No previous chats yet.'}
                  </Text>
                </View>
              )
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={colors.muted} />
                </View>
              ) : !hasMore && threads.length > 0 ? (
                <Text style={[styles.endNote, { color: colors.muted }]}>End of chat history</Text>
              ) : null
            }
            renderItem={({ item }) => {
              if (item.kind === 'header') {
                return (
                  <Text style={[styles.drawerGroupLabel, { color: colors.muted }]}>
                    {item.title}
                  </Text>
                );
              }
              const t = item.thread;
              const isCurrent = t.id === activeThreadId;
              return (
                <View
                  style={[
                    styles.drawerThreadRow,
                    isCurrent ? { backgroundColor: colors.wash, borderRadius: 12 } : null,
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      onSelectThread(t.id);
                      onClose();
                    }}
                    style={styles.drawerThreadPress}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.drawerThreadTitle,
                        {
                          color: colors.ink,
                          fontFamily: isCurrent ? fonts.bold : fonts.medium,
                        },
                      ]}
                    >
                      {t.title}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setMenuThread(t)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Options for ${t.title}`}
                    style={styles.drawerMoreBtn}
                  >
                    <Icon name="more" size={16} color={colors.muted} />
                  </Pressable>
                </View>
              );
            }}
          />

          {/* Anchored Account Footer */}
          <View style={[styles.drawerFooter, { borderTopColor: colors.rule }]}>
            <Avatar name={user?.full_name || user?.username || 'Staff'} size={36} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.ink }]}>
                {user?.full_name || user?.username || 'Staff account'}
              </Text>
              <Text numberOfLines={1} style={[styles.rowSub, { color: colors.muted }]}>
                {roleScope === 'admin' ? 'School Admin' : 'Teacher'}
                {user?.school_name ? ` · ${user.school_name}` : ''}
              </Text>
            </View>
          </View>
        </Animated.View>

        {/* Thread actions sheet */}
        <BottomSheet
          visible={Boolean(menuThread)}
          onClose={() => setMenuThread(null)}
          title={menuThread?.title || 'Chat options'}
        >
          <View style={styles.sheetList}>
            <Pressable
              onPress={() => menuThread && void handlePin(menuThread)}
              style={[styles.settingRow, { borderBottomColor: colors.rule }]}
            >
              <Icon name="pin" size={18} color={colors.ink} />
              <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>
                {menuThread?.pinned ? 'Unpin chat' : 'Pin chat'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!menuThread) return;
                setRenameTarget(menuThread);
                setRenameValue(menuThread.title);
                setMenuThread(null);
              }}
              style={[styles.settingRow, { borderBottomColor: colors.rule }]}
            >
              <Icon name="edit" size={18} color={colors.ink} />
              <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>Rename chat</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!menuThread) return;
                setDeleteTarget(menuThread);
                setMenuThread(null);
              }}
              style={[styles.settingRow, { borderBottomWidth: 0 }]}
            >
              <Icon name="trash" size={18} color={colors.ink} />
              <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>Delete chat</Text>
            </Pressable>
          </View>
        </BottomSheet>

        {/* Rename chat sheet */}
        <BottomSheet
          visible={Boolean(renameTarget)}
          onClose={() => setRenameTarget(null)}
          title="Rename chat"
        >
          <TextInput
            value={renameValue}
            onChangeText={setRenameValue}
            placeholder="Chat title"
            placeholderTextColor={colors.placeholder}
            style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
            autoFocus
          />
          <View style={styles.modalBtnPair}>
            <SecondaryButton title="Cancel" compact onPress={() => setRenameTarget(null)} style={{ flex: 1 }} />
            <PrimaryButton title="Save" variant="compact" onPress={() => void handleRenameSubmit()} style={{ flex: 1 }} />
          </View>
        </BottomSheet>

        {/* Delete confirmation sheet */}
        <BottomSheet
          visible={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Delete this chat?"
        >
          <Text style={[styles.bodyCopy, { color: colors.muted }]}>
            This removes the conversation transcript and its derived chat context. Saved preferences remain in Memory.
          </Text>
          <View style={styles.modalBtnPair}>
            <SecondaryButton title="Keep chat" compact onPress={() => setDeleteTarget(null)} style={{ flex: 1 }} />
            <PrimaryButton title="Delete" variant="compact" onPress={() => void handleConfirmDelete()} style={{ flex: 1 }} />
          </View>
        </BottomSheet>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 4. CopilotProtectedHandoverModal (Receipt -> Handover -> Reveal -> Expired)
 * ==========================================================================*/
export const CopilotProtectedHandoverModal: React.FC<{
  visible: boolean;
  receipt: CopilotV12Receipt | null;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
}> = ({ visible, receipt, roleScope, onClose }) => {
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [step, setStep] = useState<'ready' | 'revealed' | 'expired' | 'set_done'>('ready');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [revealedUser, setRevealedUser] = useState<string>('');
  const [customPassword, setCustomPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Reset state when opening a new handover receipt
  useEffect(() => {
    if (visible && receipt?.handover_id) {
      setStep('ready');
      setErrorMsg('');
      setRevealedSecret(null);
      setRevealedUser(receipt.handover_subject?.username || '');
      setCustomPassword('');
      setConfirmPassword('');
    }
  }, [visible, receipt?.handover_id, receipt?.handover_subject?.username]);

  // Security invariant: immediately wipe plaintext secret on app switch / background!
  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && revealedSecret) {
        setRevealedSecret(null);
        setStep('expired');
      }
    });
    return () => {
      sub.remove();
    };
  }, [visible, revealedSecret]);

  const handleClose = () => {
    if (revealedSecret) {
      setRevealedSecret(null);
      setStep('expired');
    }
    setCustomPassword('');
    setConfirmPassword('');
    onClose();
  };

  if (!visible || !receipt) return null;
  const subject = receipt.handover_subject;
  const isCustomPolicy = receipt.handover_policy === 'custom';

  const handleRevealOnce = async () => {
    if (!receipt.handover_id || busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await revealHandoverSecret(receipt.handover_id, roleScope);
      if (res.ok && res.temporary_password) {
        setRevealedSecret(res.temporary_password);
        setRevealedUser(res.username || subject?.username || '');
        setStep('revealed');
      } else {
        setStep('expired');
        setErrorMsg(res.message || 'This one-time sign-in handover has already been viewed or expired.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not reveal sign-in details.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetPassword = async () => {
    if (!receipt.handover_id || busy) return;
    if (customPassword.length < 8) {
      setErrorMsg('Use at least 8 characters for the initial password.');
      return;
    }
    if (customPassword !== confirmPassword) {
      setErrorMsg('Both password fields must match.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await setHandoverPassword(receipt.handover_id, customPassword, roleScope);
      if (res.ok) {
        setCustomPassword('');
        setConfirmPassword('');
        setStep('set_done');
        showToast('Initial password saved');
      } else {
        setErrorMsg(res.message || 'Could not save the initial password.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save the initial password.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!receipt.handover_id || busy) return;
    setBusy(true);
    try {
      await revokeHandover(receipt.handover_id, roleScope);
      setRevealedSecret(null);
      setStep('expired');
      showToast('Sign-in handover revoked');
    } catch {
      // Ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={handleClose} title="Sign-in details">
      <View style={styles.handoverBody}>
        <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
          <Text style={[styles.rowTitle, { color: colors.ink }]}>
            {subject?.full_name || 'New account'}
          </Text>
          <Text style={[styles.rowSub, { color: colors.muted, marginTop: 3 }]}>
            Username: <Text style={{ fontFamily: fonts.monoMedium, color: colors.ink }}>{revealedUser || subject?.username || 'Unavailable'}</Text>
            {subject?.class_name ? ` · ${subject.class_name}` : ''}
          </Text>
        </View>

        {step === 'ready' && !isCustomPolicy ? (
          <>
            <Text style={[styles.bodyCopy, { color: colors.muted }]}>
              This temporary password is encrypted and shown only once in this private sheet. It is never stored in chat history or logs.
            </Text>
            {errorMsg ? <Text style={[styles.errorLine, { color: colors.ink }]}>{errorMsg}</Text> : null}
            <PrimaryButton
              title={busy ? 'Opening...' : 'Reveal once in private'}
              icon="eye"
              loading={busy}
              onPress={() => void handleRevealOnce()}
            />
            <SecondaryButton title="Revoke handover" compact onPress={() => void handleRevoke()} />
          </>
        ) : null}

        {step === 'ready' && isCustomPolicy ? (
          <>
            <Text style={[styles.bodyCopy, { color: colors.muted }]}>
              Set the initial password directly in this private form. The account activates once saved and is never written to chat history.
            </Text>
            <TextInput
              value={customPassword}
              onChangeText={setCustomPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Initial password (min 8 characters)"
              placeholderTextColor={colors.placeholder}
              style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
            />
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Confirm initial password"
              placeholderTextColor={colors.placeholder}
              style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
            />
            {errorMsg ? <Text style={[styles.errorLine, { color: colors.ink }]}>{errorMsg}</Text> : null}
            <PrimaryButton
              title={busy ? 'Saving...' : 'Save initial password'}
              icon="lock"
              loading={busy}
              onPress={() => void handleSetPassword()}
            />
          </>
        ) : null}

        {step === 'revealed' && revealedSecret ? (
          <>
            <View style={[styles.positiveBlock, { backgroundColor: colors.ink }]}>
              <Text style={[styles.positiveCaption, { color: colors.paper }]}>
                ONE-TIME TEMPORARY PASSWORD
              </Text>
              <Text
                selectable={false}
                style={[styles.positiveSecret, { color: colors.paper }]}
              >
                {revealedSecret}
              </Text>
              <Text style={[styles.positiveFoot, { color: colors.paper }]}>
                Hand this over in private. Closing or switching apps permanently erases this view.
              </Text>
            </View>
            <PrimaryButton title="Done and clear" onPress={handleClose} />
          </>
        ) : null}

        {step === 'set_done' ? (
          <>
            <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Initial password activated</Text>
              <Text style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>
                The account can now sign in with the password you set. This handover link has been permanently retired.
              </Text>
            </View>
            <PrimaryButton title="Done" onPress={handleClose} />
          </>
        ) : null}

        {step === 'expired' ? (
          <>
            <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Sign-in details no longer available</Text>
              <Text style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>
                {errorMsg || 'This one-time handover was already viewed, revoked, or expired. Ask Copilot to reset the password if you need a fresh handover.'}
              </Text>
            </View>
            <SecondaryButton title="Close" onPress={handleClose} />
          </>
        ) : null}
      </View>
    </BottomSheet>
  );
};

/* ============================================================================
 * 5. CopilotSourcesModal (Sources list + Source detail sheet)
 * ==========================================================================*/
export const CopilotSourcesModal: React.FC<{
  visible: boolean;
  sources: CopilotSourceItem[];
  initialIndex?: number | null;
  onClose: () => void;
}> = ({ visible, sources, initialIndex = null, onClose }) => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(initialIndex);

  useEffect(() => {
    if (visible) {
      setSelectedIdx(initialIndex != null && initialIndex >= 0 ? initialIndex : null);
    }
  }, [visible, initialIndex]);

  if (!visible) return null;
  const activeSource = selectedIdx != null ? sources[selectedIdx] ?? null : null;

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View
        style={[
          styles.fullPage,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(18, insets.top + 10),
            paddingBottom: Math.max(18, insets.bottom + 12),
          },
        ]}
      >
        <View style={styles.fullPageHeader}>
          {activeSource ? (
            <Pressable
              onPress={() => setSelectedIdx(null)}
              accessibilityRole="button"
              accessibilityLabel="Back to sources"
              style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
            >
              <Icon name="chevron-left" size={18} color={colors.ink} />
            </Pressable>
          ) : null}
          <Text style={[styles.fullPageTitle, { color: colors.ink, flex: 1 }]}>
            {activeSource ? `Source ${(selectedIdx ?? 0) + 1}` : `Sources (${sources.length})`}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="x" size={18} color={colors.ink} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.fullPageBody} showsVerticalScrollIndicator={false}>
          {activeSource ? (
            <View style={{ gap: 14 }}>
              <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
                <Text style={[styles.sectionKicker, { color: colors.muted, marginTop: 0 }]}>
                  {activeSource.domain || activeSource.url.replace(/^https?:\/\//, '').split('/')[0]}
                  {activeSource.published_at ? ` · ${activeSource.published_at}` : ''}
                </Text>
                <Text style={[styles.sourceDetailTitle, { color: colors.ink }]}>
                  {activeSource.title}
                </Text>
                {activeSource.excerpt ? (
                  <Text style={[styles.bodyCopy, { color: colors.ink, marginTop: 8 }]}>
                    {activeSource.excerpt}
                  </Text>
                ) : (
                  <Text style={[styles.bodyCopy, { color: colors.muted, marginTop: 8 }]}>
                    Open the source page directly to read the full passage.
                  </Text>
                )}
              </View>
              <PrimaryButton
                title="Open source"
                icon="external"
                onPress={() => {
                  if (activeSource.url) void openSafeExternalUrl(activeSource.url);
                }}
              />
            </View>
          ) : sources.length === 0 ? (
            <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Source unavailable</Text>
              <Text style={[styles.bodyCopy, { color: colors.muted, marginTop: 4 }]}>
                No verified source record was attached to that citation.
              </Text>
            </View>
          ) : (
            sources.map((src, idx) => (
              <Pressable
                key={`${src.url}-${idx}`}
                onPress={() => setSelectedIdx(idx)}
                style={[styles.sourceRow, { borderBottomColor: colors.rule }]}
              >
                <View style={[styles.sourceNumDot, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
                  <Text style={[styles.sourceNumText, { color: colors.ink }]}>{idx + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>{src.title}</Text>
                  <Text numberOfLines={1} style={[styles.rowSub, { color: colors.muted }]}>
                    {src.domain || src.url.replace(/^https?:\/\//, '').split('/')[0]}
                  </Text>
                  {src.excerpt ? (
                    <Text numberOfLines={2} style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>
                      {src.excerpt}
                    </Text>
                  ) : null}
                </View>
                <Icon name="chevron-right" size={16} color={colors.muted} />
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 6. CopilotToolsModal (Full-height sticky V12 Tools Palette)
 * ==========================================================================*/
const TOOL_CATEGORIES: Array<'All' | CopilotToolCategory> = [
  'All',
  'Exams',
  'Insights',
  'People',
  'Research',
];

export const CopilotToolsModal: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
  onSelectTool: (tool: CopilotToolItem) => void;
}> = ({ visible, roleScope, onClose, onSelectTool }) => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | CopilotToolCategory>('All');
  const [activeTool, setActiveTool] = useState<CopilotToolItem | null>(null);

  const roleTools = useMemo(
    () => COPILOT_TOOLS.filter((t) => t.roles.includes(roleScope)),
    [roleScope]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roleTools.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!q) return true;
      return `${t.label} ${t.description} ${t.id} ${t.category}`.toLowerCase().includes(q);
    });
  }, [roleTools, category, query]);

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View
        style={[
          styles.fullPage,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(18, insets.top + 10),
            paddingBottom: Math.max(18, insets.bottom + 12),
          },
        ]}
      >
        <View style={styles.fullPageHeader}>
          {activeTool ? (
            <Pressable
              onPress={() => setActiveTool(null)}
              accessibilityRole="button"
              accessibilityLabel="Back to tools"
              style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
            >
              <Icon name="chevron-left" size={18} color={colors.ink} />
            </Pressable>
          ) : null}
          <Text style={[styles.fullPageTitle, { color: colors.ink, flex: 1 }]}>
            {activeTool ? activeTool.label : 'Tools'}
          </Text>
          <Pressable
            onPress={() => {
              setActiveTool(null);
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Close tools"
            style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="x" size={18} color={colors.ink} />
          </Pressable>
        </View>

        {activeTool ? (
          <View style={styles.fullPageBody}>
            <View style={[styles.noteCard, { backgroundColor: colors.wash }]}>
              <Tag label={activeTool.category} />
              <Text style={[styles.sourceDetailTitle, { color: colors.ink, marginTop: 10 }]}>
                {activeTool.label}
              </Text>
              <Text style={[styles.bodyCopy, { color: colors.muted, marginTop: 6 }]}>
                {activeTool.description}
              </Text>
            </View>
            <PrimaryButton
              title={`Use ${activeTool.label}`}
              icon="arrow-right"
              onPress={() => {
                const picked = activeTool;
                setActiveTool(null);
                onClose();
                onSelectTool(picked);
              }}
              style={{ marginTop: 16 }}
            />
          </View>
        ) : (
          <>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.wash, borderColor: 'transparent', marginHorizontal: 22 },
              ]}
            >
              <Icon name="search" size={17} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Find a tool"
                placeholderTextColor={colors.placeholder}
                style={[styles.searchInput, { color: colors.ink }]}
              />
              {query.length > 0 ? (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <Icon name="x" size={15} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                paddingHorizontal: 22,
                gap: 7,
                paddingVertical: 6,
                alignItems: 'center',
              }}
              style={{ flexGrow: 0, flexShrink: 0, minHeight: 50 }}
            >
              {TOOL_CATEGORIES.map((cat) => {
                const active = cat === category;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setCategory(cat)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.catPill,
                      { backgroundColor: active ? colors.ink : colors.wash },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catPillText,
                        { color: active ? colors.paper : colors.ink },
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 24 }}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.muted, marginTop: 28 }]}>
                  No tools match that search.
                </Text>
              }
              renderItem={({ item, index }) => (
                <Pressable
                  onPress={() => setActiveTool(item)}
                  style={[
                    styles.settingRow,
                    {
                      borderBottomColor: colors.rule,
                      borderBottomWidth: index === filtered.length - 1 ? 0 : 1,
                    },
                  ]}
                >
                  <View style={[styles.iconWell, { backgroundColor: colors.wash }]}>
                    <Icon name={item.icon} size={19} color={colors.ink} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>{item.label}</Text>
                    <Text style={[styles.rowSub, { color: colors.muted }]}>{item.description}</Text>
                  </View>
                  <Icon name="chevron-right" size={16} color={colors.muted} />
                </Pressable>
              )}
            />
          </>
        )}
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 7. CopilotMemoryModal (3 separate toggles + Why this preference + Clear recent)
 * ==========================================================================*/
export const CopilotMemoryModal: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
}> = ({ visible, roleScope, onClose }) => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const showToast = useUiStore((s) => s.showToast);
  const setStoreMemorySettings = useCopilotStore((s) => s.setMemorySettings);
  const clearRecentTopics = useCopilotStore((s) => s.clearRecentTopics);

  const [loading, setLoading] = useState(false);
  const [memories, setMemories] = useState<CopilotMemoryItem[]>([]);
  const settings = useCopilotStore(s => s.memorySettings);
  const scope = useCopilotStore(s => s.accountScopeKey);
  const belongs = useCallback(() => !!scope && useCopilotStore.getState().accountScopeKey === scope,[scope]);
  const revision = useRef(0);
  const toggleLock = useRef(false);
  const [writingSetting, setWritingSetting] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [expandedWhyId, setExpandedWhyId] = useState<string | number | null>(null);
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editingText, setEditingText] = useState('');

  const loadData = useCallback(async () => {
    if (!belongs() || toggleLock.current) return;
    const request = ++revision.current;
    setLoading(true);
    try {
      const res = await fetchCopilotMemoriesV12(roleScope);
      if (!belongs() || request !== revision.current) return;
      setMemories(res.memories);
      setStoreMemorySettings(res.settings);
    } catch {
      if (belongs() && request === revision.current) showToast('Could not refresh saved preferences.');
    } finally {
      if (request === revision.current) setLoading(false);
    }
  }, [belongs, roleScope, setStoreMemorySettings, showToast]);

  useEffect(() => {
    if (visible) void loadData();
  }, [visible, loadData]);

  const handleToggle = async (patch: Partial<CopilotV12MemorySettings>) => {
    if (!belongs() || toggleLock.current || loading) return;
    toggleLock.current = true;
    setWritingSetting(true);
    revision.current++;
    try {
      const saved = await updateCopilotMemorySettings(patch, roleScope);
      if (belongs()) setStoreMemorySettings(saved);
    } catch {
      if (belongs()) showToast('That setting was not confirmed. Try again.');
    } finally {
      toggleLock.current = false;
      setWritingSetting(false);
    }
  };

  const handleAdd = async () => {
    if (!draftNote.trim() || saving || !belongs()) return;
    if (detectAccidentalCredentialClient(draftNote)) return showToast('Remove the password or key first.');
    setSaving(true);
    try {
      const result = await addCopilotMemory(draftNote.trim(), roleScope);
      if (!belongs()) return;
      if (result?.ok !== true) throw Error('This change was not confirmed.');
      setDraftNote('');
      showToast('Preference saved');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Could not save preference');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id: string | number) => {
    if (!editingText.trim() || !belongs()) return;
    if (detectAccidentalCredentialClient(editingText)) return showToast('Remove the password or key first.');
    try {
      const result = await editCopilotMemory(id, editingText.trim(), undefined, roleScope);
      if (!belongs()) return;
      if (result?.ok !== true) throw Error('This change was not confirmed.');
      setEditingId(null);
      showToast('Preference updated');
      await loadData();
    } catch {
      showToast('Could not update preference');
    }
  };

  const handleForget = async (id: string | number) => {
    if (!belongs()) return;
    try {
      const result = await deleteCopilotMemory(id, roleScope);
      if (!belongs()) return;
      if (result?.ok !== true) throw Error('This change was not confirmed.');
      setMemories((prev) => prev.filter((m) => m.id !== id));
      showToast('Preference forgotten');
    } catch {
      showToast('Could not forget this preference.');
    }
  };

  const handleClearRecent = async () => {
    try {
      const result = await clearCopilotRecentContext(roleScope);
      if (!belongs()) return;
      if (result?.ok !== true) throw Error('This change was not confirmed.');
      await clearRecentTopics();
      if (!belongs()) return;
      useCopilotStore.getState().dismissResumePrompt();
      showToast('Recent chat context cleared');
    } catch {
      showToast('Could not clear recent context');
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View
        style={[
          styles.fullPage,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(18, insets.top + 10),
            paddingBottom: Math.max(18, insets.bottom + 12),
          },
        ]}
      >
        <View style={styles.fullPageHeader}>
          <Text style={[styles.fullPageTitle, { color: colors.ink, flex: 1 }]}>
            Memory & preferences
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close memory"
            style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="x" size={18} color={colors.ink} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.fullPageBody} showsVerticalScrollIndicator={false}>
          <View style={[styles.settingRow, { borderBottomColor: colors.rule }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Use saved preferences</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                Apply your formatting and workflow defaults across chats
              </Text>
            </View>
            <V12Switch
              disabled={loading || writingSetting}
              value={settings.allow_recall}
              onValueChange={(v) => void handleToggle({ allow_recall: v, memory_enabled: v })}
              accessibilityLabel="Use saved preferences"
            />
          </View>

          <View style={[styles.settingRow, { borderBottomColor: colors.rule }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Suggest patterns to remember</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                Ask before saving low-risk output habits noticed across chats
              </Text>
            </View>
            <V12Switch
              disabled={loading || writingSetting}
              value={settings.allow_learning}
              onValueChange={(v) => void handleToggle({ allow_learning: v })}
              accessibilityLabel="Suggest patterns to remember"
            />
          </View>

          <View style={[styles.settingRow, { borderBottomColor: colors.rule }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Use recent chat context</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                Offer to continue unfinished work from your previous chat
              </Text>
            </View>
            <V12Switch
              disabled={loading || writingSetting}
              value={settings.allow_recent_context}
              onValueChange={(v) => void handleToggle({ allow_recent_context: v })}
              accessibilityLabel="Use recent chat context"
            />
          </View>

          <SecondaryButton
            title="Clear recent context"
            compact
            onPress={() => void handleClearRecent()}
            style={{ marginTop: 12 }}
          />

          <Text style={[styles.sectionKicker, { color: colors.muted }]}>Add a preference</Text>
          <TextInput
            value={draftNote}
            onChangeText={setDraftNote}
            placeholder="Example: Use a short table for score comparisons"
            placeholderTextColor={colors.placeholder}
            style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
          />
          <PrimaryButton
            title={saving ? 'Saving...' : 'Save preference'}
            variant="compact"
            loading={saving}
            onPress={() => void handleAdd()}
            style={{ marginTop: 8 }}
          />

          <Text style={[styles.sectionKicker, { color: colors.muted }]}>
            Saved preferences ({memories.length})
          </Text>

          {loading ? (
            <ActivityIndicator size="small" color={colors.ink} style={{ marginTop: 16 }} />
          ) : memories.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.muted }]}>
              No saved preferences yet.
            </Text>
          ) : (
            memories.map((m) => {
              const isEditing = editingId === m.id;
              const whyOpen = expandedWhyId === m.id;
              return (
                <View
                  key={String(m.id)}
                  style={[styles.memoryCard, { borderColor: colors.rule, backgroundColor: colors.paper }]}
                >
                  {isEditing ? (
                    <>
                      <TextInput
                        value={editingText}
                        onChangeText={setEditingText}
                        style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
                      />
                      <View style={styles.modalBtnPair}>
                        <SecondaryButton
                          title="Cancel"
                          compact
                          onPress={() => setEditingId(null)}
                          style={{ flex: 1 }}
                        />
                        <PrimaryButton
                          title="Save"
                          variant="compact"
                          onPress={() => void handleSaveEdit(m.id)}
                          style={{ flex: 1 }}
                        />
                      </View>
                    </>
                  ) : (
                    <>
                      <Text style={[styles.rowTitle, { color: colors.ink }]}>{m.content}</Text>
                      <View style={styles.memoryMetaRow}>
                        <Tag label={m.source === 'auto' ? 'Suggested' : 'Saved by you'} />
                        <Pressable
                          onPress={() => setExpandedWhyId(whyOpen ? null : m.id)}
                          hitSlop={6}
                        >
                          <Text style={[styles.inlineLink, { color: colors.muted }]}>
                            {whyOpen ? 'Hide details' : 'Why this preference?'}
                          </Text>
                        </Pressable>
                      </View>
                      {whyOpen ? (
                        <Text style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>
                          {m.reason ||
                            (m.source === 'auto'
                              ? 'Suggested after consistent requests across your recent chats and confirmed by you.'
                              : 'Added directly by you in Memory & preferences.')}
                        </Text>
                      ) : null}
                      <View style={styles.memoryActionsRow}>
                        <Pressable
                          onPress={() => {
                            setEditingId(m.id);
                            setEditingText(m.content);
                          }}
                          style={[styles.tinyActionBtn, { backgroundColor: colors.wash }]}
                        >
                          <Text style={[styles.tinyActionText, { color: colors.ink }]}>Edit</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void handleForget(m.id)}
                          style={[styles.tinyActionBtn, { backgroundColor: colors.wash }]}
                        >
                          <Text style={[styles.tinyActionText, { color: colors.ink }]}>Forget</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 8. CopilotSavedPromptsModal
 * ==========================================================================*/
export const CopilotSavedPromptsModal: React.FC<{
  visible: boolean;
  roleScope: 'teacher' | 'admin';
  onClose: () => void;
  onUsePrompt: (prompt: string) => void;
}> = ({ visible, roleScope, onClose, onUsePrompt }) => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const showToast = useUiStore((s) => s.showToast);

  const [loading, setLoading] = useState(false);
  const [prompts, setPrompts] = useState<CopilotSavedPrompt[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCopilotSavedPrompts(roleScope);
      setPrompts(res.prompts);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [roleScope]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  const handleSave = async () => {
    if (!title.trim() || !body.trim() || saving) return;
    if (detectAccidentalCredentialClient(title) || detectAccidentalCredentialClient(body)) {
      showToast('Remove the password or key before saving.');
      return;
    }
    setSaving(true);
    try {
      await saveCopilotPrompt({ title: title.trim(), prompt: body.trim() }, roleScope);
      setTitle('');
      setBody('');
      showToast('Prompt saved');
      await load();
    } catch (err: any) {
      showToast(err?.message || 'Could not save prompt');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string | number) => {
    setPrompts((prev) => prev.filter((p) => p.id !== id));
    try {
      await deleteCopilotPrompt(id, roleScope);
      showToast('Prompt removed');
    } catch {
      void load();
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View
        style={[
          styles.fullPage,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(18, insets.top + 10),
            paddingBottom: Math.max(18, insets.bottom + 12),
          },
        ]}
      >
        <View style={styles.fullPageHeader}>
          <Text style={[styles.fullPageTitle, { color: colors.ink, flex: 1 }]}>Saved prompts</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close saved prompts"
            style={[styles.roundSmBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="x" size={18} color={colors.ink} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.fullPageBody} showsVerticalScrollIndicator={false}>
          <Text style={[styles.sectionKicker, { color: colors.muted, marginTop: 0 }]}>
            Create reusable prompt
          </Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title (e.g. Weekly revision guide)"
            placeholderTextColor={colors.placeholder}
            style={[styles.fieldInput, { color: colors.ink, borderColor: colors.rule }]}
          />
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Prompt instructions..."
            placeholderTextColor={colors.placeholder}
            multiline
            style={[
              styles.fieldInput,
              { color: colors.ink, borderColor: colors.rule, minHeight: 74, marginTop: 8, textAlignVertical: 'top' },
            ]}
          />
          <PrimaryButton
            title={saving ? 'Saving...' : 'Save prompt'}
            variant="compact"
            loading={saving}
            onPress={() => void handleSave()}
            style={{ marginTop: 10 }}
          />

          <Text style={[styles.sectionKicker, { color: colors.muted }]}>
            Your saved prompts ({prompts.length})
          </Text>

          {loading ? (
            <ActivityIndicator size="small" color={colors.ink} style={{ marginTop: 14 }} />
          ) : prompts.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.muted }]}>
              No saved prompts yet. Long-press any sent message to save it here.
            </Text>
          ) : (
            prompts.map((p) => (
              <View
                key={String(p.id)}
                style={[styles.memoryCard, { borderColor: colors.rule, backgroundColor: colors.paper }]}
              >
                <Pressable
                  onPress={() => {
                    onUsePrompt(p.prompt);
                    onClose();
                  }}
                >
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>{p.title}</Text>
                  <Text numberOfLines={2} style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>
                    {p.prompt}
                  </Text>
                </Pressable>
                <View style={styles.memoryActionsRow}>
                  <Pressable
                    onPress={() => {
                      onUsePrompt(p.prompt);
                      onClose();
                    }}
                    style={[styles.tinyActionBtn, { backgroundColor: colors.ink }]}
                  >
                    <Text style={[styles.tinyActionText, { color: colors.paper }]}>Use</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleDelete(p.id)}
                    style={[styles.tinyActionBtn, { backgroundColor: colors.wash }]}
                  >
                    <Text style={[styles.tinyActionText, { color: colors.ink }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 9. CopilotAttachmentPreviewModal (Photo/PDF preview + V12 2200ms scanning beam)
 * ==========================================================================*/
export const CopilotAttachmentPreviewModal: React.FC<{
  visible: boolean;
  attachment: CopilotUploadAttachment | null;
  scanning?: boolean;
  onClose: () => void;
  onRetry?: (att: CopilotUploadAttachment) => void;
  onRemove?: (localId: string) => void;
}> = ({ visible, attachment, scanning = false, onClose, onRetry, onRemove }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const beamY = useSharedValue(-60);

  const isScanning =
    scanning || attachment?.state === 'uploading' || attachment?.state === 'checking';

  useEffect(() => {
    if (!visible || !isAppActive || !isScanning || reduceMotion) {
      beamY.value = -60;
      return;
    }
    beamY.value = -60;
    beamY.value = withRepeat(
      withTiming(260, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
      -1,
      false
    );
  }, [visible, isAppActive, isScanning, reduceMotion, beamY]);

  const beamStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: beamY.value }],
  }));

  if (!visible || !attachment) return null;
  const imgSrc = attachment.preview_uri || attachment.data_url;

  return (
    <BottomSheet visible={visible} onClose={onClose} title={attachment.name}>
      <View style={{ gap: 12 }}>
        <View style={[styles.previewFrame, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
          {attachment.kind === 'image' && imgSrc ? (
            <Image resizeMethod="resize" source={{ uri: imgSrc }} style={styles.previewImg} resizeMode="contain" />
          ) : (
            <View style={styles.previewDocSummary}>
              <Icon name="doc" size={30} color={colors.ink} />
              <Text style={[styles.rowTitle, { color: colors.ink, textAlign: 'center' }]}>
                {attachment.name}
              </Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                {attachment.size_bytes
                  ? `${Math.max(1, Math.round(attachment.size_bytes / 1024))} KB`
                  : 'Document'}{' '}
                · {attachment.state}
              </Text>
              {attachment.text ? (
                <Text numberOfLines={6} style={[styles.previewExcerpt, { color: colors.ink }]}>
                  {attachment.text}
                </Text>
              ) : null}
            </View>
          )}
          {isScanning && !reduceMotion ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.scanBeam, { borderBottomColor: colors.ink }, beamStyle]}
            />
          ) : null}
        </View>

        <Text accessibilityLiveRegion="polite" style={[styles.rowSub,{color:colors.ink}]}>
          {uploadStatus(attachment)}
        </Text>

        <View style={styles.modalBtnPair}>
          {attachment.state === 'failed' && onRetry ? (
            <PrimaryButton
              title="Retry upload"
              variant="compact"
              onPress={() => {
                onRetry(attachment);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          {onRemove ? (
            <SecondaryButton
              title="Remove"
              compact
              onPress={() => {
                onRemove(attachment.local_id);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
};

/* ============================================================================
 * 10. CopilotBubbleMenuModal (236dp long-press menu + Select text viewer)
 * ==========================================================================*/
export const CopilotBubbleMenuModal: React.FC<{
  visible: boolean;
  msg: CopilotMessage | null;
  anchorTop: number;
  onClose: () => void;
  onCopy: (text: string) => void;
  onReply: (msg: CopilotMessage) => void;
  onEditAsNew: (msg: CopilotMessage) => void;
  onSavePrompt: (msg: CopilotMessage) => void;
}> = ({ visible, msg, anchorTop, onClose, onCopy, onReply, onEditAsNew, onSavePrompt }) => {
  const { colors, height, reduceMotion } = useTheme();
  const [selectTextOpen, setSelectTextOpen] = useState(false);
  const scale = useSharedValue(reduceMotion ? 1 : 0.75);
  const opacity = useSharedValue(reduceMotion ? 1 : 0.15);

  useEffect(() => {
    if (visible && !selectTextOpen) {
      if (reduceMotion) {
        scale.value = 1;
        opacity.value = 1;
      } else {
        scale.value = 0.75;
        opacity.value = 0.15;
        scale.value = withSequence(
          withTiming(1.055, { duration: 224, easing: EASE_V12 }),
          withTiming(1, { duration: 96, easing: EASE_V12 })
        );
        opacity.value = withTiming(1, { duration: 220 });
      }
    }
  }, [visible, selectTextOpen, reduceMotion, scale, opacity]);

  const menuStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!visible || !msg) return null;
  const topPos = Math.max(84, Math.min(height - 320, anchorTop));

  return (
    <>
      <Modal visible={visible && !selectTextOpen} transparent animationType="none" onRequestClose={onClose}>
        <Pressable style={styles.menuBackdrop} onPress={onClose}>
          <Animated.View
            style={[
              styles.bubbleMenuCard,
              {
                top: topPos,
                backgroundColor: colors.paper,
                borderColor: colors.rule,
              },
              menuStyle,
            ]}
          >
            <Pressable
              onPress={() => {
                onCopy(msg.content);
                onClose();
              }}
              accessibilityRole="button" style={styles.bubbleMenuItem}
            >
              <Icon name="copy" size={17} color={colors.ink} />
              <Text style={[styles.bubbleMenuText, { color: colors.ink }]}>Copy text</Text>
            </Pressable>
            <Pressable
              onPress={() => setSelectTextOpen(true)}
              accessibilityRole="button" style={styles.bubbleMenuItem}
            >
              <Icon name="doc" size={17} color={colors.ink} />
              <Text style={[styles.bubbleMenuText, { color: colors.ink }]}>Select text</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onReply(msg);
                onClose();
              }}
              accessibilityRole="button" style={styles.bubbleMenuItem}
            >
              <Icon name="undo" size={17} color={colors.ink} />
              <Text style={[styles.bubbleMenuText, { color: colors.ink }]}>Reply</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onEditAsNew(msg);
                onClose();
              }}
              accessibilityRole="button" style={styles.bubbleMenuItem}
            >
              <Icon name="edit" size={17} color={colors.ink} />
              <Text style={[styles.bubbleMenuText, { color: colors.ink }]}>Edit as new</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onSavePrompt(msg);
                onClose();
              }}
              accessibilityRole="button" style={styles.bubbleMenuItem}
            >
              <Icon name="star" size={17} color={colors.ink} />
              <Text style={[styles.bubbleMenuText, { color: colors.ink }]}>Save prompt</Text>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>

      <BottomSheet
        visible={selectTextOpen}
        onClose={() => {
          setSelectTextOpen(false);
          onClose();
        }}
        title="Select text"
      >
        <Text selectable style={[styles.selectTextContent, { color: colors.ink }]}>
          {msg.content}
        </Text>
      </BottomSheet>
    </>
  );
};

/* ============================================================================
 * 11. Learning Suggestion Card & Resume Last Chat Card
 * ==========================================================================*/
export const CopilotLearningSuggestionCard: React.FC<{
  suggestion: CopilotV12LearningSuggestion;
  decision?: 'accepted' | 'declined' | null;
  onAccept: () => void;
  onDecline: () => void;
}> = ({ suggestion, decision, onAccept, onDecline }) => {
  const { colors } = useTheme();
  const [whyOpen, setWhyOpen] = useState(false);

  if (decision === 'declined') return null;
  if (decision === 'accepted') {
    return (
      <View style={[styles.noteCard, { backgroundColor: colors.wash, marginTop: 8 }]}>
        <Text style={[styles.rowSub, { color: colors.ink }]}>
          Saved to Memory: {suggestion.content}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.v12Card, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <Tag label="Suggested preference" />
      <Text style={[styles.rowTitle, { color: colors.ink, marginTop: 8 }]}>{suggestion.content}</Text>
      <Pressable onPress={() => setWhyOpen((v) => !v)} style={{ marginTop: 4 }}>
        <Text style={[styles.inlineLink, { color: colors.muted }]}>
          {whyOpen ? 'Hide reason' : 'Why this suggestion?'}
        </Text>
      </Pressable>
      {whyOpen ? (
        <Text style={[styles.rowSub, { color: colors.muted, marginTop: 4 }]}>{suggestion.reason}</Text>
      ) : null}
      <View style={styles.modalBtnPair}>
        <SecondaryButton title="No thanks" compact onPress={onDecline} style={{ flex: 1 }} />
        <PrimaryButton title="Remember" variant="compact" onPress={onAccept} style={{ flex: 1 }} />
      </View>
    </View>
  );
};

export const CopilotResumeLastChatCard: React.FC<{
  thread: CopilotThread;
  onContinue: () => void;
  onStartFresh: () => void;
}> = ({ thread, onContinue, onStartFresh }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.v12Card, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <Text style={[styles.sectionKicker, { color: colors.muted, marginTop: 0 }]}>
        From your last chat
      </Text>
      <Text numberOfLines={2} style={[styles.rowTitle, { color: colors.ink, marginTop: 4 }]}>
        {thread.title}
      </Text>
      <View style={styles.modalBtnPair}>
        <SecondaryButton title="Start fresh" compact onPress={onStartFresh} style={{ flex: 1 }} />
        <PrimaryButton title="Continue" variant="compact" onPress={onContinue} style={{ flex: 1 }} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  sheetList: {
    gap: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 53,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconWell: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  rowSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
  },
  sectionKicker: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  tripleGrid: {
    flexDirection: 'row',
    gap: 9,
  },
  contextTile: {
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  contextTileText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.34)',
  },
  drawerPanel: {
    height: '100%',
    borderTopRightRadius: 25,
    borderBottomRightRadius: 25,
    paddingHorizontal: 19,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 34,
    shadowOffset: { width: 8, height: 0 },
    elevation: 16,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  drawerTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    letterSpacing: -0.9,
  },
  roundSmBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 15,
    borderWidth: 1.5,
    paddingHorizontal: 13,
    minHeight: 45,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    paddingVertical: 8,
  },
  shortcutRow: {
    gap: 7,
    paddingVertical: 2,
  },
  shortcutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 35,
    borderRadius: 24,
    paddingHorizontal: 13,
  },
  shortcutPillText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  drawerGroupLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginTop: 14,
    marginBottom: 5,
    paddingHorizontal: 4,
  },
  drawerThreadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: 8,
    paddingRight: 2,
  },
  drawerThreadPress: {
    flex: 1,
    paddingVertical: 10,
  },
  drawerThreadTitle: {
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  drawerMoreBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerCenterState: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    textAlign: 'center',
  },
  endNote: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    textAlign: 'center',
    paddingVertical: 12,
  },
  drawerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 6,
  },
  fieldInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 46,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  modalBtnPair: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 12,
  },
  bodyCopy: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
  handoverBody: {
    gap: 12,
  },
  noteCard: {
    borderRadius: 16,
    padding: 14,
  },
  positiveBlock: {
    borderRadius: 22,
    padding: 18,
    gap: 8,
  },
  positiveCaption: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1.1,
    opacity: 0.72,
  },
  positiveSecret: {
    fontFamily: fonts.monoMedium,
    fontSize: 23,
    letterSpacing: 0.6,
  },
  positiveFoot: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    opacity: 0.8,
  },
  errorLine: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  fullPage: {
    flex: 1,
  },
  fullPageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  fullPageTitle: {
    fontFamily: fonts.bold,
    fontSize: 23,
    letterSpacing: -0.7,
  },
  fullPageBody: {
    paddingHorizontal: 22,
    paddingBottom: 32,
  },
  sourceDetailTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.4,
    marginTop: 6,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  sourceNumDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  sourceNumText: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  catPill: {
    minHeight: 35,
    borderRadius: 24,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catPillText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  memoryCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    gap: 6,
  },
  memoryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineLink: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  memoryActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  tinyActionBtn: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tinyActionText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  previewFrame: {
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 220,
    maxHeight: 340,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  previewImg: {
    width: '100%',
    height: 260,
  },
  previewDocSummary: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  previewExcerpt: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'left',
    width: '100%',
  },
  scanBeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 64,
    borderBottomWidth: 2,
    backgroundColor: 'rgba(17,17,17,0.08)',
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  bubbleMenuCard: {
    position: 'absolute',
    right: 22,
    width: 236,
    borderRadius: 23,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  bubbleMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    paddingHorizontal: 2,
  },
  bubbleMenuText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  selectTextContent: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 23,
  },
  v12Card: {
    borderRadius: 23,
    borderWidth: 1,
    padding: 16,
    marginVertical: 8,
  },
});
