import { studio } from '../../api/studio';
import {GlassSkeletonScope,GlassBox} from '../ui/GlassSkeleton';
import * as Speech from 'expo-speech';
import * as Clipboard from 'expo-clipboard';
import { FadeIn, FadeOut, FadeInDown } from 'react-native-reanimated';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  CopilotMessage,
  CopilotProposal,
  CopilotSourceItem,
  CopilotThread,
  CopilotUploadAttachment,
  CopilotV12Receipt,
  deleteCopilotUpload,
  detectAccidentalCredentialClient,
  dismissCopilotCard,
  executeCopilotAction,
  fetchCopilotMemoriesV12,
  buildCopilotPromptText,
  fetchCopilotThreadDetail,
  fetchCopilotThreadsPage,
  generateClientUuid,
  reconcileCopilotOperation,
  resolveCopilotLearningSuggestion,
  saveCopilotPrompt,
  sendCopilotFeedback,
  sendCopilotMessage,
  uploadCopilotFile,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
import {
  COPILOT_TOOLS,
  type CopilotToolItem,
  getCopilotGreeting,
  getV12HeadlinePair,
  isCopilotSendBlocked,
  COPILOT_TOPICS,
  useCopilotStore,
} from '../../stores/copilotStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { BottomSheet, Icon, Tag } from '../ui';
import { fetchCopilotWelcome } from '../../api/copilot';
import { completedHistory, focusChoices, focusLabel, resolveFocus, scopeFor, type CopilotFocus } from '../../api/copilotContext';
import { CopilotFocusSheet } from './CopilotFocusSheet';
import { matchingChoice, suggestedTurns, isAtLatest } from './copilotConversation';
import { uploadLimit, attachmentRequest, uploadStatus, imageMime } from '../../api/copilotAttachments';
import { cleanBase64String, isSupportedCopilotAttachment, readWebUriAsBase64 } from '../../utils/importFileUtils';
import { toolDraft, workflowIdeas } from './copilotWorkflows';
import { canRoleVisitPath } from '../../utils/rbac';
import { patchKey } from '../../api/copilotReview';
import { CopilotParticles } from '../art/CopilotParticles';
import { setNextNavIntent } from '../../motion/navigationIntent';
import { CopilotTurnBoundary } from './CopilotTurnBoundary';
import { CopilotMarkdown } from './CopilotMarkdown';
import {
  CopilotFeedbackCard, ThumbUpIcon, ThumbDownIcon,
  FollowupControls,
  MemoryEventsStrip,
  PlanCardView,
  PrintableCardView,
  ProposedActionCard,
  QuestionPatchCard,
  QuickFormCard,
  ReceiptBannerView,
  VisualBlocksView,
} from './CopilotCards';
import { CopilotPlaybookSheet } from './CopilotSubScreens';
import {
  CopilotAddContextSheet,
  CopilotAttachmentPreviewModal,
  CopilotBubbleMenuModal,
  CopilotChatsDrawer,
  CopilotLearningSuggestionCard,
  CopilotMemoryModal,
  CopilotProtectedHandoverModal,
  CopilotResumeLastChatCard,
  CopilotSavedPromptsModal,
  CopilotSettingsSheet,
  CopilotSourcesModal,
  CopilotToolsModal,
} from './CopilotV12Panels';
import { resolveWorkPlan, shapeForServerStatus } from './CopilotWorkPlanner';

const EASE_V12 = Easing.bezier(0.18, 0.84, 0.22, 1);

function mapPortalHrefToMobileRoute(href: string, roleScope: 'teacher' | 'admin'): string | null {
  const clean = (href || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/(admin)') || clean.startsWith('/(teacher)') || clean.startsWith('/(student)')) {
    const route = clean.replace(/^\/\((teacher|student|admin)\)/, '/$1');
    return canRoleVisitPath(roleScope, route) ? route : null;
  }
  const lower = clean.toLowerCase();
  if (roleScope === 'admin') {
    if (lower.includes('/teachers') || lower.includes('/students') || lower.includes('/add-teacher') || lower.includes('/add-student')) {
      return '/admin/(tabs)/people';
    }
    if (lower.includes('/pending')) return '/admin/pending-list';
    if (lower.includes('/common-entrance')) return '/admin/entrance';
    if (lower.includes('/school-settings')) return '/admin/settings';
    if (lower.includes('/support')) return '/admin/live';
    if (lower.includes('/results') || lower.includes('/exam-attempts')) return '/admin/reports';
    if (lower.includes('/analytics')) return '/admin/analytics';
    if (lower.includes('/usage')) return '/admin/usage';
    if (lower.includes('/warning')) return '/admin/warnings';
    if (lower.includes('/audit') || lower.includes('/logs')) return '/admin/logs';
    if (lower.includes('/cloud')) return '/admin/cloud';
    if (lower.includes('/exams')) return '/admin/(tabs)/papers';
    return '/admin/(tabs)/home';
  }
  if (lower.includes('/create-exam')) return '/teacher/create';
  if (lower.includes('/import-exam')) return '/teacher/import';
  if (lower.includes('/jamb')) return '/teacher/jamb';
  if (lower.includes('/support')) return '/teacher/live';
  if (lower.includes('/progression')) return '/teacher/progression';
  const exam = /^\/teacher\/exam\/(\d+)\/(questions|groups|settings)/.exec(lower);
  if (exam) {
    const page = exam[2] === 'questions' ? 'bank' : exam[2] === 'groups' ? 'organise' : 'paper';
    return '/teacher/' + page + '?examId=' + exam[1];
  }
  if (lower.includes('/analytics')) return '/teacher/analytics';
  if (lower.includes('/results')) return '/teacher/reports';
  if (lower.includes('/common-entrance')) return '/teacher/entrance';
  if (lower.includes('/student')) return '/teacher/(tabs)/classes';
  if (lower.includes('/exams')) return '/teacher/(tabs)/papers';
  return '/teacher/(tabs)/home';
}

function stripMarkdownForSpeech(md: string): string {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\d{1,2}\]/g, '')
    .replace(/[*_`#>~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function copyTextCrossPlatform(text: string, done: (success: boolean) => void) {
  void Clipboard.setStringAsync(text).then(done, () => done(false));
}

/** Outgoing messages reveal actions on demand, not as a permanent second row. */
const V12UserBubble: React.FC<{
  msg: CopilotMessage;
  animateFlight: boolean;
  onLongPressMeasure: (msg: CopilotMessage, topY: number) => void;
}> = ({ msg, animateFlight, onLongPressMeasure }) => {
  const { colors, reduceMotion } = useTheme();
  const ref = useRef<View>(null);
  const shouldFly = animateFlight && !reduceMotion;
  const prog = useSharedValue(shouldFly ? 0 : 1);

  useEffect(() => {
    if (!shouldFly) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withTiming(1, { duration: 220, easing: EASE_V12 });
  }, [shouldFly, prog]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.15 + 0.85 * prog.value,
    transform: [
      { translateY: (1 - prog.value) * 12 },
      { scale: 0.98 + 0.02 * prog.value },
    ],
  }));

  return (
    <View ref={ref} collapsable={false} style={styles.userBubbleOuter}>
      <Animated.View style={[{ maxWidth: '88%' }, animStyle]}>
        <Pressable
          accessibilityRole="button" accessibilityLabel={msg.content}
          accessibilityHint="Show options to copy, reply or edit this message"
          onPress={() => ref.current?.measureInWindow((_x,y) => onLongPressMeasure(msg,y))}
          onLongPress={() => ref.current?.measureInWindow((_x,y) => onLongPressMeasure(msg,y))}
          style={({pressed}) => [styles.userBubble, {backgroundColor:pressed ? colors.shade : colors.wash}]}
        >
          {msg.focus_label && <Text style={[styles.quotedInlineText, { color: colors.muted, marginBottom: 5 }]} numberOfLines={2}>{msg.focus_label}</Text>}
          {msg.quoted_text ? (
            <View style={[styles.quotedInline, { borderLeftColor: colors.muted }]}>
              <Text numberOfLines={2} style={[styles.quotedInlineText, { color: colors.muted }]}>
                {msg.quoted_text}
              </Text>
            </View>
          ) : null}

          {msg.attachments_meta && msg.attachments_meta.length > 0 ? (
            <View style={styles.sentAttWrap}>
              {msg.attachments_meta.map((att, idx) => (
                <View key={`${att.name}-${idx}`} style={[styles.sentAttChip, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
                  {att.kind === 'image' && att.preview_uri ? (
                    <Image resizeMethod="resize" source={{ uri: att.preview_uri }} style={styles.sentAttThumb} />
                  ) : (
                    <Icon name={att.kind === 'image' ? 'image' : 'doc'} size={14} color={colors.ink} />
                  )}
                  <Text numberOfLines={1} style={[styles.sentAttName, { color: colors.ink }]}>
                    {att.name}
                  </Text>
                </View>
              ))}
            </View>
          ) : msg.attachment_name ? (
            <Tag label={msg.attachment_name} style={{ marginBottom: 6 }} />
          ) : null}

          <Text style={[styles.userText, { color: colors.ink }]}>{msg.content}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
};

/** V12 in-place work indicator: Single morphing glyph and live status */
const V12WorkIndicator: React.FC<{
  glyph: string;
  label: string;
  waitingLong?: boolean;
  paused: boolean;
}> = ({ glyph, label, waitingLong, paused }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const shimmer = useSharedValue(1);

  useEffect(() => {
    if (paused || !isAppActive || reduceMotion) {
      shimmer.value = 1;
      return;
    }
    shimmer.value = withRepeat(
      withSequence(
        withTiming(0.45, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [paused, isAppActive, reduceMotion, shimmer]);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmer.value,
  }));

  return (
    <View style={styles.workRow} accessibilityLiveRegion="polite">
      <CopilotParticles small shape={glyph} width={44} height={44} paused={paused} />
      <Animated.Text key={label} style={[styles.workLabel, {flex:1,color:colors.ink}, shimmerStyle]}>
        {waitingLong ? "Still working…" : label.replace(/\.{3}$/, '…')}
      </Animated.Text>
    </View>
  );
};

const WelcomeIdeaRow: React.FC<{
  index: number;
  icon: string;
  label: string;
  isLast: boolean;
  onPress: () => void;
}> = ({ index, icon, label, isLast, onPress }) => {
  const { colors, reduceMotion, height } = useTheme();
  const compact = height <= 670;
  const prog = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withDelay(index * 60, withTiming(1, { duration: 540, easing: EASE_V12 }));
  }, [index, label, reduceMotion, prog]);

  const rowStyle = useAnimatedStyle(() => ({
    opacity: prog.value,
    transform: [{ translateX: (1 - prog.value) * -12 }],
  }));

  return (
    <Animated.View style={rowStyle}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.ideaRow,
          compact ? { minHeight: 42, paddingVertical: 5 } : null,
          {
            borderBottomWidth: 0,
            borderBottomColor: colors.rule,
            opacity: pressed ? 0.65 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.ideaTile,
            compact ? { width: 31, height: 31 } : null,
            { backgroundColor: 'transparent' },
          ]}
        >
          <Icon name={icon} size={compact ? 16 : 18} color={colors.ink} />
        </View>
        <Text
          numberOfLines={2}
          style={[
            styles.ideaText,
            compact ? { fontSize: 13.5 } : null,
            { color: colors.ink },
          ]}
        >
          {label}
        </Text>

      </Pressable>
    </Animated.View>
  );
};

export const CopilotWorkspace: React.FC<{
  roleScope: 'teacher' | 'admin';
  examId?: number | null;
}> = ({ roleScope, examId }) => {
  const router = useRouter();
  const isFocused = useIsFocused();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { colors, width, height, reduceMotion } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  // Store selectors
  const activeThreadId = useCopilotStore((s) => s.activeThreadId);
  const messages = useCopilotStore((s) => s.messages);
  const threads = useCopilotStore((s) => s.threads);
  const actorProfile = useCopilotStore((s) => s.actorProfile);
  const scope = useCopilotStore((s) => s.accountScopeKey);
  const epoch = useCopilotStore((s) => s.chatEpoch);
  const scopeMatches = Boolean(scope && scope === scopeFor(user, roleScope));
  const currentChat = () => {
    const state = useCopilotStore.getState();
    return !!scope && state.accountScopeKey === scope && state.chatEpoch === epoch &&
      scopeFor(useAuthStore.getState().user, roleScope) === scope;
  };
  const focus = useCopilotStore(s => s.focus);
  const setFocus = useCopilotStore(s => s.setFocus);
  const [focusOpen, setFocusOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileReload, setProfileReload] = useState(0);
  const choices = useMemo(() => focusChoices(actorProfile, roleScope), [actorProfile, roleScope]);
  const checkedFocus = useMemo(() => focus ? resolveFocus(focus, choices) : null, [choices, focus]);
  const draftText = useCopilotStore((s) => s.draftText);
  const selectedToolId = useCopilotStore((s) => s.selectedToolId);
  const legacyAttachment = useCopilotStore((s) => s.attachment);
  const attachments = useCopilotStore((s) => s.attachments);
  const quotedText = useCopilotStore((s) => s.quotedText);
  const replyToId = useCopilotStore((s) => s.replyToId);
  const privateMode = useCopilotStore((s) => s.privateMode);
  const webSearchEnabled = useCopilotStore((s) => s.webSearchEnabled);
  const memorySettings = useCopilotStore((s) => s.memorySettings);
  const resumePromptDismissed = useCopilotStore((s) => s.resumePromptDismissed);
  const isBusy = useCopilotStore((s) => s.isBusy);
  const topicLog = useCopilotStore((s) => s.topicLog);
  const suggestionOffset = useCopilotStore((s) => s.suggestionOffset);
  const welcomeGreetingIndex = useCopilotStore((s) => s.welcomeGreetingIndex);
  const centerRetapNonce = useCopilotStore((s) => s.centerRetapNonce);

  const setActiveThread = useCopilotStore((s) => s.setActiveThread);
  const setThreads = useCopilotStore((s) => s.setThreads);
  const setActorProfile = useCopilotStore((s) => s.setActorProfile);
  const appendMessage = useCopilotStore((s) => s.appendMessage);
  const updateMessage = useCopilotStore((s) => s.updateMessage);
  const setDraftText = useCopilotStore((s) => s.setDraftText);
  const setSelectedToolId = useCopilotStore((s) => s.setSelectedToolId);
  const addUploadAttachment = useCopilotStore((s) => s.addUploadAttachment);
  const updateUploadAttachment = useCopilotStore((s) => s.updateUploadAttachment);
  const removeUploadAttachment = useCopilotStore((s) => s.removeUploadAttachment);
  const clearUploadAttachments = useCopilotStore((s) => s.clearUploadAttachments);
  const setQuotedText = useCopilotStore((s) => s.setQuotedText);
  const setPrivateMode = useCopilotStore((s) => s.setPrivateMode);
  const setWebSearchEnabled = useCopilotStore((s) => s.setWebSearchEnabled);
  const setMemorySettings = useCopilotStore((s) => s.setMemorySettings);
  const dismissResumePrompt = useCopilotStore((s) => s.dismissResumePrompt);
  const setIsBusy = useCopilotStore((s) => s.setIsBusy);
  const startNewChat = useCopilotStore((s) => s.startNewChat);
  const recordTopicFromMessage = useCopilotStore((s) => s.recordTopicFromMessage);
  const rotateSuggestions = useCopilotStore((s) => s.rotateSuggestions);

  // Local UI state for drawers, sheets, menus, streaming, and reading position
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [sourcesModal, setSourcesModal] = useState<{ sources: CopilotSourceItem[]; index: number | null } | null>(null);
  const [handoverReceipt, setHandoverReceipt] = useState<CopilotV12Receipt | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewAttachment = attachments.find(a => a.local_id === previewId) ?? null;
  const uploads = useRef(new Map<string, AbortController>());
  const recovery = useRef<{id:string; files:CopilotUploadAttachment[]}|null>(null);
  const [bubbleMenu, setBubbleMenu] = useState<{ msg: CopilotMessage; top: number } | null>(null);
  const [dislikeMsgId, setDislikeMsgId] = useState<string | null>(null);
  const learningLock = useRef(false);
  const cardLock = useRef(false);
  const [cardBusyKey, setCardBusyKey] = useState<string | null>(null);
  const [flyingMsgId, setFlyingMsgId] = useState<string | null>(null);
  const [animatingReplyId, setAnimatingReplyId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [cloudMorphNonce, setCloudMorphNonce] = useState(0);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const abortRef = useRef<AbortController | null>(null);
  const waitingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nearBottomRef = useRef(true);
  const viewport = useRef(0);
  const extent = useRef(0);
  const top = useRef(0);
  const targetStart = useRef<number | null>(null);
  const layoutFrame = useRef<number | null>(null);
  const incoming = useRef(false);
  const lastRetapRef = useRef(centerRetapNonce);

  // Abort obsolete responses on logout, switching histories and private mode.
  // Epoch distinguishes even two fresh chats (both have null thread IDs).
  useEffect(() => {
    setFocusOpen(false);
    setPreviewId(null); setBubbleMenu(null); setSelection(''); setDislikeMsgId(null);
    setSavedOpen(false); setMemoryOpen(false); setSettingsOpen(false);
    setDrawerOpen(false); setToolsOpen(false); setPlusOpen(false); setPlaybookOpen(false);
    setSourcesModal(null); setHandoverReceipt(null);
    setUnread(false); setShowJumpLatest(false);
    nearBottomRef.current = true;
    top.current = 0;
    incoming.current = false;
    targetStart.current = null;
    recovery.current = null;
    return () => {
      if (layoutFrame.current != null) cancelAnimationFrame(layoutFrame.current);
      uploads.current.forEach((controller, id) => {
        controller.abort();
        const state = useCopilotStore.getState();
        if (state.chatEpoch === epoch) state.updateUploadAttachment(id, {
          state:'failed', error_message:'Upload paused. Retry to continue.',
        });
      });
      uploads.current.clear();
      abortRef.current?.abort();
      abortRef.current = null;
      if (waitingTimerRef.current) clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
      const state = useCopilotStore.getState();
      if (state.chatEpoch === epoch && state.isBusy) {
        const last = state.messages[state.messages.length - 1];
        if (last?.is_streaming) state.updateMessage(last.id, {
          is_streaming: false, stopped: true, content: 'Response stopped.',
        });
        state.setIsBusy(false);
      }
    };
  }, [epoch]);

  // Main canvas aside animation when Chats drawer opens (+25% / .94 / .58 over 450ms E)
  const asideProg = useSharedValue(0);
  useEffect(() => {
    asideProg.value = reduceMotion
      ? drawerOpen ? 1 : 0
      : withTiming(drawerOpen ? 1 : 0, { duration: 450, easing: EASE_V12 });
  }, [drawerOpen, reduceMotion, asideProg]);

  const mainAsideStyle = useAnimatedStyle(() => ({
    opacity: 1 - 0.42 * asideProg.value,
    transform: [
      { translateX: width * 0.25 * asideProg.value },
      { scale: 1 - 0.06 * asideProg.value },
    ],
  }));

  // Hydrate profile, recent threads, and V12 memory settings quietly in the background (NEVER blocks frame 1!)
  useEffect(() => {
    if (!isFocused || !user || !scopeMatches) return;
    let active = true;
    setProfileLoading(true);
    // One scoped profile + first page, rather than fetching all chats twice.
    void fetchCopilotThreadsPage({ limit: 8, includeProfile: true }, roleScope)
      .then(({items, profile}) => {
        if (!active || useCopilotStore.getState().accountScopeKey !== scope) return;
        setThreads(items);
        setActorProfile(profile?.username.toLowerCase() === user.username.toLowerCase() ? profile : null);
      })
      .catch(() => { if (active && useCopilotStore.getState().accountScopeKey === scope) setActorProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    const settingsOnOpen = useCopilotStore.getState().memorySettings;
    void fetchCopilotMemoriesV12(roleScope)
      .then((res) => {
        const state = useCopilotStore.getState();
        if (active && state.accountScopeKey === scope && settingsOnOpen === state.memorySettings) setMemorySettings(res.settings);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isFocused, user, roleScope, scopeMatches, scope, profileReload, setActorProfile, setThreads, setMemorySettings]);

  // An editor link is a hint, never evidence that this user can access a paper.
  const handledPaper = useRef<number | null>(null);
  useEffect(() => {
    if (!examId) { handledPaper.current = null; return; }
    if (!scopeMatches || !isFocused || roleScope !== 'teacher' || profileLoading ||
        handledPaper.current === examId || isBusy) return;
    handledPaper.current = examId;
    router.setParams({ examId: '' });
    const paper = choices.papers.find(p => p.examId === examId);
    if (!paper) {
      showToast('Paper unavailable. Choose a paper from Focus.');
      setFocusOpen(true);
      return;
    }
    if (messages.length || draftText.trim() || attachments.length || legacyAttachment) {
      showToast('Current chat kept. Choose Focus to change the paper.');
      return;
    }
    setFocus(paper);
  }, [examId, scopeMatches, isFocused, roleScope, profileLoading, choices, router, isBusy,
    messages.length, draftText, attachments.length, legacyAttachment, setFocus, showToast]);

  // Center tab re-tap: scroll to latest if in conversation, or morph welcome sculpture +1!
  useEffect(() => {
    if (centerRetapNonce !== lastRetapRef.current) {
      lastRetapRef.current = centerRetapNonce;
      if (messages.length > 0) {
        jumpToLatest();
      } else {
        setCloudMorphNonce((n) => n + 1);
      }
    }
  }, [centerRetapNonce, messages.length, reduceMotion]);

  const scrollToEndIfSticky = () => {
    if (nearBottomRef.current) queuePosition();
  };

  // Frame-1 local welcome data (zero network dependency, zero skeleton!)

  const greetingText = useMemo(() => {
    if (privateMode) return 'Private chat · Memory off';
    const name = [user?.full_name, actorProfile?.display_name]
      .map(n=>String(n || '').trim().replace(/^(?:mr|mrs|ms|dr|prof|teacher|admin)\.?\s+/i,''))
      .find(n=>n && !/^(?:teacher|admin|administrator|student|school|super admin|there|the|mr|mrs|ms)$/i.test(n)
        && !/\b(?:school|college|academy)\b/i.test(n));
    return name ? getCopilotGreeting(name, new Date().getHours(),roleScope,welcomeGreetingIndex) : 'Welcome back.';
  }, [privateMode, actorProfile?.display_name, user?.full_name, user?.username, roleScope, welcomeGreetingIndex]);

  const headlinePair = useMemo(
    () => getV12HeadlinePair(welcomeGreetingIndex),
    [welcomeGreetingIndex]
  );

  const [ideas, setIdeas] = useState<Array<{key:string;label:string;prompt:string;icon:string}>>([]);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const canSuggest = scopeMatches && isFocused && !focus && memorySettings.allow_recall && !privateMode && memorySettings.allow_recent_context && !messages.length;
  useEffect(() => {
    let current = true;
    setIdeas([]);
    setLoadingIdeas(Boolean(canSuggest && user));
    if (!canSuggest || !user) return;
    void fetchCopilotWelcome(roleScope, {refresh: false})
      .then(data => {
        if (current && data.ok && data.source === 'ai') {
          setIdeas(data.starters.slice(0,3).map((item,i)=>({...item,key:'ai-'+i})));
        }
      }).catch(() => {}).finally(() => { if (current) setLoadingIdeas(false); });
    return () => { current = false; };
  }, [user?.id, user?.school_code, roleScope, examId, canSuggest, suggestionOffset, welcomeGreetingIndex]);

  // A manually selected focus offers explicit tools. General suggestions are AI only.
  const visibleSuggestions = (checkedFocus
    ? workflowIdeas(roleScope, checkedFocus, privateMode ? null : actorProfile)
    : canSuggest ? ideas : []
  ).filter((item, i, list) => list.findIndex(other => other.label === item.label) === i)
    .slice(0, height <= 670 ? 2 : 3);
  const lastContinuityThread: CopilotThread | null = useMemo(() => {
    if (privateMode || !memorySettings.allow_recent_context || resumePromptDismissed) return null;
    if (messages.length > 0 || attachments.length > 0) return null;
    return threads[0] ?? null;
  }, [privateMode, memorySettings.allow_recent_context, resumePromptDismissed, messages.length, attachments.length, threads]);

  const selectedToolMeta = useMemo(
    () => COPILOT_TOOLS.find((t) => t.id === selectedToolId && t.roles.includes(roleScope)) ?? null,
    [selectedToolId, roleScope]
  );

  const sendGuard = useMemo(
    () => isCopilotSendBlocked(draftText, attachments, legacyAttachment),
    [draftText, attachments, legacyAttachment]
  );

  // Preview local media before network work. Retain only enough to retry a
  // failed transfer; a ready session only needs its ID and preview URI.
  const startDurableUpload = async (item: CopilotUploadAttachment) => {
    const id = item.local_id;
    if (!currentChat() || uploads.current.has(id)) return;
    const controller = new AbortController();
    const signal = controller.signal;
    uploads.current.set(id, controller);
    const current = () => !signal.aborted && currentChat() && uploads.current.get(id) === controller &&
      useCopilotStore.getState().attachments.some(a => a.local_id === id);
    const update = (patch: Partial<CopilotUploadAttachment>) => {
      if (current()) updateUploadAttachment(id, patch);
    };
    update({state: 'preparing', progress: 0, error_message: undefined});
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (!current()) return;
      const uri = item.local_uri || item.preview_uri || '';
      let data = cleanBase64String(item.file_base64 || item.data_url?.split(',')[1] || '');
      if (!data && uri.startsWith('data:')) data = cleanBase64String(uri);
      if (!data && uri && Platform.OS === 'web') {
        data = await readWebUriAsBase64(uri);
      }
      if (!data && uri && Platform.OS !== 'web') {
        const info = await FileSystem.getInfoAsync(uri);
        if (!current()) return;
        if (!info.exists) throw Error('File is no longer available. Choose it again.');
        if (info.size <= uploadLimit) data = cleanBase64String(await FileSystem.readAsStringAsync(uri, {encoding:'base64'}));
        else return update({state:'unsupported', error_message:'Over 3.2 MB. Choose a smaller file.'});
      }
      if (!current()) return;
      if (!data) throw Error('Could not read this file. Choose it again.');
      const bytes = Math.floor(data.length * .75) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
      if (bytes > uploadLimit) {
        return update({ state: 'unsupported', file_base64: undefined, error_message:
          item.kind === 'image' ? 'Over 3.2 MB. Crop the photo or try Compact.' : 'Choose a file under 3.2 MB.' });
      }
      const image = item.kind === 'image';
      const mime = image ? imageMime(data) : item.mime_type;
      if (image && !mime) return update({state:'unsupported', file_base64:undefined, error_message:'Use a JPG, PNG or WebP image.'});
      update({state:'uploading', size_bytes:bytes, mime_type:mime || undefined});
      const res = await uploadCopilotFile({
        filename: item.name,
        mime_type: mime || undefined,
        data_url: image ? 'data:' + mime + ';base64,' + data : undefined,
        file_base64: image ? undefined : data,
        signal,
        onProgress: pct => update({state:'uploading', progress:pct}),
        onChecking: () => update({state:'checking', progress:100}),
      }, roleScope);
      update({upload_id:res.upload_id, state:'ready', progress:100, size_bytes:res.size_bytes,
        expires_at:res.expires_at, error_message:undefined, file_base64:undefined, data_url:undefined});
    } catch (err: any) {
      update({state:'failed', progress:0, error_message:err?.message || 'Upload failed. Try again.'});
    } finally {
      if (uploads.current.get(id) === controller) uploads.current.delete(id);
    }
  };

  const attach = (item: CopilotUploadAttachment) => {
    if (!currentChat()) return;
    if (useCopilotStore.getState().attachments.length >= 5) {
      showToast('You can attach up to 5 files per message.');
      return;
    }
    addUploadAttachment(item);
    void startDurableUpload(item);
  };

  const handlePickImage = async (fromCamera: boolean, detailed: boolean) => {
    if (attachments.length >= 5) return showToast('You can attach up to 5 files per message.');
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!currentChat()) return;
        if (!perm.granted) return showToast('Camera permission is required.');
      }
      // The system photo picker grants access to the selected image only.
      // On Android its JPEG export does not carry the original file's EXIF.
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'], base64: Platform.OS !== 'web', quality: detailed ? .72 : .52,
      };
      const res = fromCamera ? await ImagePicker.launchCameraAsync(options) :
        await ImagePicker.launchImageLibraryAsync(options);
      if (res.canceled || !res.assets?.length || !currentChat()) return;
      const asset = res.assets[0];
      let b64 = asset.base64 ? cleanBase64String(asset.base64) : undefined;
      if (!b64 && Platform.OS === 'web') {
        const webFile = (asset as any).file as Blob | undefined;
        if (webFile || asset.uri) {
          b64 = await readWebUriAsBase64(asset.uri || '', webFile).catch(() => '');
        }
      }
      attach({
        local_id: generateClientUuid(), name: asset.fileName || 'Photo.jpg', kind:'image',
        mime_type:asset.mimeType || 'image/jpeg', state:'preparing', progress:0,
        local_uri:asset.uri, preview_uri:asset.uri, file_base64:b64 || undefined,
      });
    } catch {
      if (currentChat()) showToast('Could not read the image. Try a JPG or PNG.');
    }
  };

  const handlePickFile = async () => {
    if (attachments.length >= 5) return showToast('You can attach up to 5 files per message.');
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: Platform.OS === 'android'
          ? '*/*'
          : [
              'application/pdf',
              'text/plain',
              'text/csv',
              'application/json',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'image/*',
            ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length || !currentChat()) return;
      const asset = res.assets[0];
      const name = asset.name || 'Document';
      const mime = asset.mimeType || 'application/octet-stream';
      if (!isSupportedCopilotAttachment(name, mime)) {
        showToast('Choose a PDF, DOCX, XLSX, CSV, JSON, TXT, or image file.');
        return;
      }
      const isImg = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name);
      const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);
      let b64: string | undefined;
      if (Platform.OS === 'web') {
        const webFile = (asset as any).file as Blob | undefined;
        if (webFile || asset.uri) {
          b64 = await readWebUriAsBase64(asset.uri || '', webFile).catch(() => '');
        }
      }
      attach({
        local_id:generateClientUuid(), name, kind: isImg ? 'image' : isPdf ? 'pdf' : 'document',
        mime_type:mime, local_uri:asset.uri, file_base64:b64 || undefined, size_bytes:asset.size, state:'preparing', progress:0,
        preview_uri:isImg ? asset.uri : undefined,
      });
    } catch {
      if (currentChat()) showToast('Could not read selected file.');
    }
  };

  const handleRemoveAttachment = (localId: string) => {
    const found = attachments.find(a => a.local_id === localId);
    uploads.current.get(localId)?.abort();
    uploads.current.delete(localId);
    removeUploadAttachment(localId);
    if (found?.upload_id && currentChat()) {
      void deleteCopilotUpload(found.upload_id, roleScope).catch(() => {});
    }
  };

  const handleStopGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (waitingTimerRef.current) {
      clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
    }
    setIsBusy(false);
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === 'assistant' && lastMsg.is_streaming) {
      updateMessage(lastMsg.id, {
        is_streaming: false,
        stopped: true,
        content: 'Stopped before finishing.',
      });
    }
  };

  const historyRequest=useRef(0);
  const [opening,setOpening]=useState(false);
  useEffect(() => {
    if (opening || !messages.length) return;
    queuePosition();
  }, [opening, epoch, messages.length]);
  const handleNewChat = () => {
    historyRequest.current++;
    setOpening(false);
    stopAudio();
    cancelAnchor();
    nearBottomRef.current = true;
    setUnread(false);
    if (isBusy) handleStopGeneration();
    startNewChat({ keepPrivate: false });
    setDislikeMsgId(null);
    setAnimatingReplyId(null);
    setFlyingMsgId(null);
    setShowJumpLatest(false);
  };

  const handleSelectThread = async (threadId: string) => {
    const request=++historyRequest.current;
    if (!currentChat()) return;
    setDrawerOpen(false);setOpening(true);stopAudio();setShowJumpLatest(false);
    scrollRef.current?.scrollTo({y:0,animated:false});
    cancelAnchor();
    nearBottomRef.current = true;
    setUnread(false);
    if (isBusy) handleStopGeneration();
    try {
      const detail = await fetchCopilotThreadDetail(threadId, roleScope);
      if(request!==historyRequest.current || !currentChat())return;
      setActiveThread(detail.thread.id, detail.messages);
      setAnimatingReplyId(null);
      setFlyingMsgId(null);
      nearBottomRef.current = true;
    } catch {
      if(request===historyRequest.current)showToast('Could not open that chat.');
    } finally {
      if(request===historyRequest.current)setOpening(false);
    }
  };

  const handleSend = async (opts?: {
    overrideText?: string;
    overrideToolId?: string | null;
    choiceId?: string;
    sourceChoiceMsgId?: string;
  }) => {
    if (isBusy || opening || abortRef.current || useCopilotStore.getState().isBusy || !currentChat()) return;
    if (attachments !== useCopilotStore.getState().attachments) return;
    if (focus && !checkedFocus) {
      showToast('Choose or clear your paper or class before sending.');
      setFocusOpen(true);
      return;
    }
    // Quick replies must not silently send an unrelated file, quote or typed draft.
    if (opts?.overrideText && (attachments.length || legacyAttachment || quotedText || draftText.trim() || selectedToolId)) {
      showToast('Send or clear your draft before choosing another prompt.');
      return;
    }

    // Enforce strict V12 attachment ready gate on ALL send paths (touch, IME, suggestions, tools, retry)
    const hasUnready = attachments.some((a) => a.state !== 'ready');
    if (hasUnready) {
      showToast('Wait for attachments to finish checking, or remove failed files before sending.');
      return;
    }

    const rawText = (opts?.overrideText ?? draftText).trim();
    const hasPhoto = attachments.some(a => a.kind === 'image') || legacyAttachment?.kind === 'image';
    const activeTool = opts?.overrideToolId !== undefined ? opts.overrideToolId : selectedToolId;
    if (activeTool && !COPILOT_TOOLS.some(t => t.id === activeTool && t.roles.includes(roleScope))) {
      showToast('Choose a tool available for your account.');
      return;
    }
    const explicitScan = activeTool === 'scan' && (!rawText || /\b(?:scan|extract|import)\b/i.test(rawText));
    const outgoingTool = activeTool === 'scan' && !explicitScan ? null : webSearchEnabled && !activeTool ? 'web' : activeTool;
    const requested = (attachments.length || legacyAttachment) ? attachmentRequest(rawText, hasPhoto, outgoingTool) : rawText;
    if (buildCopilotPromptText(requested, outgoingTool, quotedText).length > 1500) {
      showToast('Shorten your message to fit the selected tool.');
      return;
    }
    const readyUploadIds = attachments
      .filter((a) => a.state === 'ready' && a.upload_id)
      .map((a) => a.upload_id!);

    if (readyUploadIds.length !== attachments.length || attachments.some(item =>
      item.expires_at && Date.parse(item.expires_at) <= Date.now())) {
      showToast('Remove and reattach the expired or unavailable file.');
      return;
    }
    if (!rawText && readyUploadIds.length === 0 && !legacyAttachment) {
      return;
    }

    Keyboard.dismiss();

    // V12 Client-side Accidental Credential Guard (blocks before dispatch & history!)
    if (detectAccidentalCredentialClient(rawText) || detectAccidentalCredentialClient(quotedText || '')) {
      const warnId = `acc-cred-${Date.now()}`;
      appendMessage({
        id: warnId,
        role: 'assistant',
        content:
          'I stopped before sending that message because it looks like it includes a password or passcode. Never type passwords into Copilot chat.\n\nAsk me to register or reset the account, then use the private **Sign-in details** handover sheet instead.',
        followup_mode: 'cards',
        followups: [
          {
            label: 'Register a new student safely',
            prompt: 'Register a new student and prepare sign-in details in the private handover sheet',
          },
          {
            label: 'Reset a password with private handover',
            prompt: 'Reset a user password using the private handover sheet',
          },
        ],
      });
      setDraftText('');
      setQuotedText(null);
      scrollToEndIfSticky();
      return;
    }

    if (opts?.sourceChoiceMsgId) updateMessage(opts.sourceChoiceMsgId, { choice_resolved:'yes' });
    const turnId = generateClientUuid();
    const userMsgId = 'u-' + turnId;
    const assistantMsgId = 'a-' + turnId;
    const displayContent = rawText || requested;
    recovery.current = {id:userMsgId, files:attachments};
    const sentAttachmentsMeta = attachments.map((a) => ({
      name: a.name,
      kind: a.kind,
      size_bytes: a.size_bytes,
      preview_uri: a.preview_uri,
      upload_id: a.upload_id,
    }));
    const currentQuote = quotedText;
    const currentReplyTo = replyToId;
    const useWeb = webSearchEnabled || activeTool === 'web';

    const initialPlan = resolveWorkPlan(
      rawText,
      useWeb ? 'web' : activeTool,
      readyUploadIds.length > 0 || Boolean(legacyAttachment),
      roleScope
    );
    const firstStage = initialPlan[0] || { shape: 'robot', label: 'Thinking...' };

    setFlyingMsgId(userMsgId);
    appendMessage({
      id: userMsgId,
      role: 'user',
      content: displayContent,
      tool_id: outgoingTool ?? undefined,
      focus_label: checkedFocus ? focusLabel(checkedFocus) : undefined,
      quoted_text: currentQuote ?? undefined,
      reply_to_id: currentReplyTo ?? undefined,
      privacy: privateMode ? 'private' : 'standard',
      attachments_meta: sentAttachmentsMeta.length ? sentAttachmentsMeta : undefined,
      attachment_name: legacyAttachment?.name,
    });

    appendMessage({
      id: assistantMsgId,
      role: 'assistant',
      content: hasPhoto ? 'Sending image for review…' : firstStage.label,
      is_streaming: true,
      phase: firstStage.shape,
      waiting_long: false,
      privacy: privateMode ? 'private' : 'standard',
    });

    // Clear composer state immediately after dispatch
    setDraftText('');
    setSelectedToolId(null);
    setQuotedText(null, null);
    clearUploadAttachments();
    setIsBusy(true);
    nearBottomRef.current = true;
    setUnread(false);
    scrollToEndIfSticky();

    const controller = new AbortController();
    abortRef.current = controller;
    const ownsRequest = () => abortRef.current === controller && !controller.signal.aborted && currentChat();

    // 8-second silence waiting state (MOTION.md #34)
    const armWaitingTimer = () => {
      if (waitingTimerRef.current) clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = setTimeout(() => {
        if (ownsRequest()) updateMessage(assistantMsgId, { waiting_long: true });
      }, 8000);
    };
    armWaitingTimer();


    try {
      const historyPayload = completedHistory(messages, privateMode, detectAccidentalCredentialClient);

      const res = await sendCopilotMessage(
        {
          message: requested,
          thread_id: privateMode ? null : activeThreadId,
          tool_id: outgoingTool,
          focus: checkedFocus,
          attachment_ids: readyUploadIds.length ? readyUploadIds : undefined,
          attachment_name: !readyUploadIds.length ? legacyAttachment?.name : undefined,
          attachment_kind: !readyUploadIds.length ? legacyAttachment?.kind : undefined,
          attachment_text: !readyUploadIds.length ? legacyAttachment?.text : undefined,
          attachment_base64: !readyUploadIds.length ? legacyAttachment?.file_base64 : undefined,
          attachment_images: !readyUploadIds.length ? legacyAttachment?.images : undefined,
          quoted_text: currentQuote,
          reply_to: currentReplyTo,
          choice_id: opts?.choiceId,
          client_turn_id: turnId,
          privacy: privateMode ? 'private' : 'standard',
          web_search: useWeb,
          history: historyPayload,
          signal: controller.signal,
          onStatus: (label, meta) => {
            if (!ownsRequest()) return;
            armWaitingTimer();
            const nextGlyph = shapeForServerStatus(label, meta?.glyph);
            updateMessage(assistantMsgId, {
              content: label,
              phase: nextGlyph,
              waiting_long: false,
            });
          },
        },
        roleScope
      );
      if (!ownsRequest()) return;

      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }

      if (res.ok && !res.error_code && !privateMode && useCopilotStore.getState().memorySettings.allow_recent_context) {
        void recordTopicFromMessage(displayContent, roleScope, outgoingTool, res.thread_id || activeThreadId || undefined);
      }
      if (res.ok && !privateMode && res.thread_id && res.thread_id !== activeThreadId) {
        setActiveThread(res.thread_id);
      }

      incoming.current=nearBottomRef.current;
      if(!nearBottomRef.current)setUnread(true);
      setAnimatingReplyId(res.message_id || assistantMsgId);
      updateMessage(assistantMsgId, {
        id: res.message_id || assistantMsgId,
        content: res.reply,
        is_streaming: false,
        waiting_long: false,
        proposal: res.proposal,
        proposed_actions: res.proposed_actions,
        input_card: res.input_card,
        plan_card: res.plan_card,
        plan_steps: res.plan_steps,
        question_patch: res.question_patch,
        visual_blocks: res.visual_blocks,
        printable_card: res.printable_card,
        memory_events: res.memory_events,
        followup_mode: res.followup_mode,
        closing_question: res.closing_question,
        followups: res.followups,
        post_followups: res.post_followups,
        learning_suggestion: res.learning_suggestion,
        receipt: res.receipt,
        error_code: res.error_code || (!res.ok ? 'unverified' : undefined),
        sources: res.sources,
        tool_trace: res.tool_trace,
      });

      // Update the current thread locally. Opening Chats loads the server list.
      if (!privateMode && res.ok && res.thread_id) {
        const threadsNow = useCopilotStore.getState().threads;
        const existing = threadsNow.find(t => t.id === res.thread_id);
        setThreads([{...existing, id: res.thread_id,
          title: res.thread_title || existing?.title || displayContent.slice(0, 54)},
          ...threadsNow.filter(t => t.id !== res.thread_id)].slice(0, 8));
      }
    } catch (err: any) {
      if (!ownsRequest()) return;
      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }
      if (err?.code === 'ABORTED') return;
      updateMessage(assistantMsgId, {
        is_streaming: false,
        waiting_long: false,
        content: err?.message || 'Could not reach Copilot. Check your connection and try again.',
        error_code: err?.isNetwork ? 'offline' : 'error',
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (currentChat()) setIsBusy(false);
      }
    }
  };

  // Verified execution handler for QuickFormCard, ProposedActionCard, PlanCardView, QuestionPatchCard
  const handleRunConfirmedAction = async (params: {
    msgId: string;
    cardKind: 'action' | 'patch' | 'input_card' | 'plan';
    actionType: string;
    actionPayload: Record<string, unknown>;
    actionIndex?: number;
    idempotencyKey?: string;
    undo?: boolean;
    undoPayload?: Record<string, unknown> | null;
  }) => {
    const busyKey = `${params.msgId}:${params.cardKind}:${params.actionIndex ?? 0}`;
    if (cardLock.current || cardBusyKey) return;
    const current = useCopilotStore.getState();
    if (!currentChat() || current.activeThreadId !== activeThreadId || current.privateMode !== privateMode) return;
    const before = current.messages.find(m => m.id === params.msgId);
    if (!before) return;
    if (params.cardKind !== 'patch') {
      const card = params.cardKind === 'plan' ? before.plan_card : params.cardKind === 'input_card'
        ? before.input_card : before.proposed_actions?.[params.actionIndex ?? 0] ?? before.proposal;
      if (!card || (params.undo
        ? card.state !== 'applied' || !card.undo_payload || (card.receipt && card.receipt.status !== 'succeeded')
        : card.state !== 'pending' || card.receipt)) return;
    }
    if (params.cardKind === 'patch') {
      const patch = before.question_patch;
      if (!patch || (params.undo
        ? patch.state !== 'applied' || !patch.undo_payload
        : patch.state !== 'pending' || patch.receipt)) return;
    }
    cardLock.current = true;
    setCardBusyKey(busyKey);
    // A retry after reconnect must reuse the same operation key, including
    // cards restored from history. The server scopes keys by actor and action.
    const idem = params.idempotencyKey || (params.cardKind === 'patch'
      ? patchKey(activeThreadId, params.msgId, Boolean(params.undo))
      : ['mobile', params.cardKind, params.actionIndex ?? 0, params.undo ? 'undo' : 'run',
          params.msgId.slice(-80)].join(':'));

    try {
      const res = await executeCopilotAction(
        {
          action_type: params.actionType,
          action_payload: params.actionPayload,
          thread_id: privateMode ? null : activeThreadId,
          message_id: params.msgId,
          card_kind: params.cardKind,
          action_index: params.actionIndex ?? 0,
          idempotency_key: idem,
          undo: params.undo,
          undo_payload: params.undoPayload,
          confirmed: true,
        },
        roleScope
      );

      const latest = useCopilotStore.getState();
      if (!currentChat() || current.accountScopeKey !== latest.accountScopeKey || current.activeThreadId !== latest.activeThreadId ||
        current.privateMode !== latest.privateMode) return;
      const targetMsg = latest.messages.find((m) => m.id === params.msgId);
      if (!targetMsg) return;

      if (!params.undo && res.receipt.status === 'succeeded' &&
          (params.actionType === 'create_exam' ||
            params.actionType === 'create_ce_exam' ||
            Boolean(params.actionPayload?.create_exam) ||
            Boolean(params.actionPayload?.create_ce_exam) ||
            Boolean(res.created_exam_id))) {
        setProfileReload(n => n + 1);
      }

      const nextCardState: 'applied' | 'undone' | 'pending' = params.undo
        ? res.ok
          ? 'undone'
          : 'applied'
        : res.ok
        ? 'applied'
        : 'pending';

      if (params.cardKind === 'input_card' && targetMsg.input_card) {
        updateMessage(params.msgId, {
          input_card: {
            ...targetMsg.input_card,
            state: nextCardState,
            result_message: res.summary,
            undo_payload: res.undo_payload ?? null,
            receipt: res.receipt,
            idempotency_key: idem,
          },
          post_followups: res.ok && res.post_followups?.length ? res.post_followups : targetMsg.post_followups,
        });
      } else if (params.cardKind === 'action') {
        const list = targetMsg.proposed_actions?.length
          ? targetMsg.proposed_actions
          : targetMsg.proposal
          ? [targetMsg.proposal]
          : [];
        const updatedList: CopilotProposal[] = list.map((p, idx) =>
          idx === (params.actionIndex ?? 0)
            ? {
                ...p,
                state: nextCardState,
                executed: nextCardState === 'applied',
                result_summary: res.summary,
                undo_payload: res.undo_payload ?? null,
                href: res.href ?? p.href,
                receipt: res.receipt,
                idempotency_key: idem,
              }
            : p
        );
        updateMessage(params.msgId, {
          proposed_actions: updatedList,
          proposal: updatedList[0] ?? null,
          post_followups: res.ok && res.post_followups?.length ? res.post_followups : targetMsg.post_followups,
        });
      } else if (params.cardKind === 'plan' && targetMsg.plan_card) {
        updateMessage(params.msgId, {
          post_followups: res.ok ? res.post_followups : undefined,
          plan_card: {
            ...targetMsg.plan_card,
            state: nextCardState,
            result_message: res.summary,
            undo_payload: res.undo_payload ?? null,
            receipt: res.receipt,
            idempotency_key: idem,
            steps: targetMsg.plan_card.steps.map((st) => ({
              ...st,
              status: nextCardState === 'applied' ? 'done' : st.status,
            })),
          },
        });
      } else if (params.cardKind === 'patch' && targetMsg.question_patch) {
        updateMessage(params.msgId, {
          post_followups: res.ok ? res.post_followups : undefined,
          question_patch: {
            ...targetMsg.question_patch,
            state: res.ok && res.status === 'succeeded' ? nextCardState : 'pending',
            pending_write: res.status === 'unknown' ? {
              undo: Boolean(params.undo),
              count: Array.isArray(params.actionPayload.questions) ? params.actionPayload.questions.length : 0,
            } : undefined,
            result_message: res.summary,
            undo_payload: res.undo_payload ?? null,
            receipt: res.receipt,
            idempotency_key: idem,
          },
        });
      }

      if (res.ok) {
        showToast(res.status === 'pending_approval' ? 'Submitted for approval'
          : res.status === 'partial' ? 'Partially completed. Review the receipt.' : 'Done');
        void queryClient.invalidateQueries();
      } else {
        showToast(res.summary);
      }
    } catch (err: any) {
      showToast(err?.message || 'Action could not be completed.');
    } finally {
      cardLock.current = false;
      setCardBusyKey(null);
    }
  };

  const handleReconcileOperation = async (msgId: string, operationId: string) => {
    if (cardLock.current) return;
    cardLock.current = true;
    const current = useCopilotStore.getState();
    setCardBusyKey(`reconcile:${operationId}`);
    try {
      const res = await reconcileCopilotOperation(operationId, roleScope);
      const latest = useCopilotStore.getState();
      if (!currentChat() || current.accountScopeKey !== latest.accountScopeKey || current.activeThreadId !== latest.activeThreadId ||
        current.privateMode !== latest.privateMode) return;
      if (res.found && res.receipt) {
        const target = latest.messages.find((m) => m.id === msgId);
        if (target?.question_patch?.receipt?.operation_id === operationId) {
          const patch = target.question_patch;
          const pending = patch.pending_write;
          const count = res.response_body?.inserted_count ?? res.receipt.counts?.applied;
          if (res.receipt.status === 'succeeded' && (!res.ok || !pending ||
            (!pending.undo && (count !== pending.count || res.receipt.counts?.failed)))) {
            showToast('Count not confirmed. Check the paper before trying again.');
            return;
          }
          updateMessage(msgId, {
            question_patch: {
              ...patch,
              state: res.receipt.status === 'succeeded' ? pending?.undo ? 'undone' : 'applied' : 'pending',
              pending_write: res.receipt.status === 'unknown' ? pending : undefined,
              receipt: res.receipt,
              result_message: res.receipt.public_summary,
              undo_payload: res.receipt.status === 'succeeded' && !pending?.undo
                ? res.response_body?.undo_payload ?? null : null,
            },
          });
          if (res.receipt.status === 'succeeded' || res.receipt.status === 'partial') void queryClient.invalidateQueries();
        } else if (target?.input_card?.receipt?.operation_id === operationId) {
          updateMessage(msgId, {
            input_card: {
              ...target.input_card,
              state: res.receipt.status === 'succeeded' || res.receipt.status === 'pending_approval' ? 'applied' : 'pending',
              receipt: res.receipt,
            },
          });
        } else if (target?.plan_card?.receipt?.operation_id === operationId) {
          updateMessage(msgId, {
            plan_card: { ...target.plan_card, receipt: res.receipt,
              state: res.receipt.status === 'succeeded' ? 'applied' : 'pending' },
          });
        } else if (target?.proposal?.receipt?.operation_id === operationId ||
                   target?.proposed_actions?.some(p => p.receipt?.operation_id === operationId)) {
          updateMessage(msgId, {
            proposal: target.proposal?.receipt?.operation_id === operationId
              ? { ...target.proposal, receipt: res.receipt } : target.proposal,
            proposed_actions: target.proposed_actions?.map((p) =>
              p.receipt?.operation_id === operationId ? { ...p, receipt: res.receipt } : p
            ),
          });
        } else {
          updateMessage(msgId, { receipt: res.receipt });
        }
        showToast(`Status verified: ${res.receipt.status.replace('_', ' ')}`);
      } else {
        showToast('No matching receipt yet. Check the paper before trying again.');
      }
    } catch {
      showToast('Could not verify status right now.');
    } finally {
      cardLock.current = false;
      setCardBusyKey(null);
    }
  };

  const [selection, setSelection] = useState('');
  const [unread, setUnread] = useState(false);
  const [ratingId,setRatingId] = useState<string|null>(null);
  const speechRun = useRef(0);
  const [speechPart,setSpeechPart] = useState('');
  const [progress,setProgress]=useState(0);
  const [paused,setPaused]=useState(false);
  const resumeAudio=useRef<()=>void>(()=>{});
  const stopAudio = useCallback(() => {
    speechRun.current++;
    setSpeakingMsgId(null);
    void Speech.stop().catch(()=>{});
  },[]);
  useEffect(()=>{
    stopAudio();
    return ()=>{ speechRun.current++; void Speech.stop().catch(()=>{}); };
  },[activeThreadId,isFocused,stopAudio]);

  const handleReadAloud = async (msg: CopilotMessage) => {
    const clean = stripMarkdownForSpeech(msg.content);
    let run=++speechRun.current;
    const reset=()=>{if(run===speechRun.current)setSpeakingMsgId(null);};
    const error=()=>{if(run===speechRun.current){reset();showToast('Check your device speech engine and media volume.');}};
    try {
      await Speech.stop();
      if(run!==speechRun.current)return;
      if(speakingMsgId===msg.id || !clean){reset();return;}
      const parts=clean.match(/[\s\S]{1,155}(?:\s|$)|[\s\S]{1,155}/g) || [clean];
      setPaused(false);setSpeakingMsgId(msg.id);
      const read=(i:number)=>{
        if(run!==speechRun.current)return;
        if(!parts[i]){reset();return;}
        setProgress((i+1)/parts.length);
        resumeAudio.current=()=>{run=++speechRun.current;setPaused(false);read(i);};
        setSpeechPart(parts.length>1 ? 'Reading '+(i+1)+' of '+parts.length : 'Reading aloud');
        try {
          const token=run;
          Speech.speak(parts[i],{rate:.96,onDone:()=>{if(token===speechRun.current)read(i+1);},onStopped:()=>{if(token===speechRun.current)reset();},onError:()=>{if(token===speechRun.current)error();}});
        }catch{error();}
      };
      read(0);
    }catch{error();}
  };

  const rateReply=async (msg:CopilotMessage,rating:'up'|'down'|'',reasons:string[]=[],comment='')=>{
    if(ratingId || privateMode || msg.privacy==='private')return;
    setRatingId(msg.id);
    try {
      const result=await sendCopilotFeedback({message_id:msg.id,thread_id:activeThreadId??undefined,rating,reasons,comment},roleScope);
      if(!result.ok)throw Error();
      updateMessage(msg.id,{feedback:rating||null});
      setDislikeMsgId(null);
      showToast(rating?'Thanks for your feedback':'Rating removed');
    }catch{showToast('Feedback could not be saved. Please try again.');}
    finally{setRatingId(null);}
  };

  // Follow the bottom only while pinned. Layout callbacks handle keyboard,
  // composer, text reflow and late-arriving controls even without onScroll.
  const applyPosition = (offset: number) => {
    top.current = Math.max(0, offset);
    const pinned = isAtLatest(extent.current, viewport.current, top.current, nearBottomRef.current);
    if (pinned) setUnread(false);
    nearBottomRef.current = pinned;
    setShowJumpLatest(!pinned);
  };
  const positionChat = () => {
    if (!messages.length || !viewport.current || !extent.current || opening) return;
    if (targetStart.current !== null) {
      const y = Math.min(Math.max(0, extent.current - viewport.current), targetStart.current);
      targetStart.current = null;
      scrollRef.current?.scrollTo({ y, animated:false });
      applyPosition(y);
    } else if (nearBottomRef.current && !incoming.current) {
      scrollRef.current?.scrollToEnd({animated:false});
      applyPosition(extent.current - viewport.current);
    } else if (!incoming.current) applyPosition(top.current);
  };
  const queuePosition = () => {
    if (layoutFrame.current != null) cancelAnimationFrame(layoutFrame.current);
    layoutFrame.current = requestAnimationFrame(() => {
      layoutFrame.current = null;
      if (currentChat()) positionChat();
    });
  };
  const cancelAnchor = () => {
    incoming.current = false;
    targetStart.current = null;
    if (layoutFrame.current != null) cancelAnimationFrame(layoutFrame.current);
    layoutFrame.current = null;
  };
  const jumpToLatest = () => {
    cancelAnchor();
    nearBottomRef.current = true;
    setShowJumpLatest(false);
    setUnread(false);
    scrollRef.current?.scrollToEnd({animated:false});
    top.current = Math.max(0, extent.current - viewport.current);
  };
  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (!messages.length || opening) return;
    viewport.current = layoutMeasurement.height;
    extent.current = contentSize.height;
    applyPosition(contentOffset.y);
  };

  // Recover the exact failed draft, without firing another request or mixing
  // files into a new message the person has started writing.
  const restoreDraft = (ask: CopilotMessage) => {
    if (!currentChat() || ask.role !== 'user' || isBusy) return;
    if (draftText.trim() || attachments.length || quotedText || legacyAttachment || selectedToolId) {
      showToast('Send or clear your current draft first.');
      return;
    }
    setDraftText(ask.content);
    setQuotedText(ask.quoted_text ?? null, ask.reply_to_id);
    setSelectedToolId(ask.tool_id ?? null);
    setWebSearchEnabled(ask.tool_id === 'web');
    const files = recovery.current?.id === ask.id ? recovery.current.files : [];
    const ready = files.filter(a => a.upload_id && (!a.expires_at || Date.parse(a.expires_at) > Date.now()));
    ready.forEach(addUploadAttachment);
    if (ask.attachment_name || ready.length !== (ask.attachments_meta?.length || 0)) {
      showToast('Check your files. Attach any missing items again.');
    } else if (ask.focus_label !== (checkedFocus ? focusLabel(checkedFocus) : undefined)) {
      showToast('Check the class or paper before sending.');
    }
    inputRef.current?.focus();
  };

  const choosePreference = async (msg: CopilotMessage, decision: 'accept'|'decline') => {
    if (!currentChat() || privateMode || msg.privacy === 'private' || !msg.learning_suggestion ||
        !memorySettings.allow_learning || learningLock.current || msg.learning_decision) return;
    learningLock.current = true;
    try {
      const result = await resolveCopilotLearningSuggestion(msg.learning_suggestion.pattern_key, decision, roleScope);
      if (!currentChat()) return;
      if (result?.ok !== true) throw Error('Not confirmed');
      updateMessage(msg.id, {learning_decision:decision === 'accept' ? 'accepted' : 'declined'});
      if (decision === 'accept') showToast('Preference remembered');
    } catch {
      if (currentChat()) showToast('Could not confirm your choice. Try again.');
    } finally {
      learningLock.current = false;
    }
  };

  const handleSelectToolFromPalette = (tool: CopilotToolItem) => {
    if (tool.id === 'web') {
      setWebSearchEnabled(true);
      setSelectedToolId('web');
      inputRef.current?.focus();
      return;
    }
    if (tool.id === 'scan') {
      setSelectedToolId('scan');
      setPlusOpen(true);
      return;
    }
    setSelectedToolId(tool.id);
    if (!draftText.trim()) {
      setDraftText(toolDraft(tool.id) || COPILOT_TOPICS[tool.id]?.prompt || tool.label);
    }
    inputRef.current?.focus();
  };

  const chooseFocus = (selected: CopilotFocus | null, prompt?: string) => {
    if (!currentChat()) return;
    if (prompt && (draftText.trim() || attachments.length || legacyAttachment || quotedText || selectedToolId)) {
      showToast('Clear or send your existing draft first.');
      setFocusOpen(false);
      return;
    }
    setFocus(selected);
    setFocusOpen(false);
    if (prompt) {
      setWebSearchEnabled(false);
      setDraftText(prompt);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };
  const isCompactHeight = height <= 670;
  const isCompactWidth = width <= 354;
  const padH = isCompactWidth ? 16 : 22;
  const headlineSize = isCompactHeight ? 29 : Math.min(41, Math.max(32, Math.round(width * 0.094)));

  if (!scopeMatches) return <View style={{ flex:1, backgroundColor:colors.paper }} />;

  return (
    <View style={[styles.root, { backgroundColor: colors.paper }]}>
      <Animated.View style={[styles.mainColumn, mainAsideStyle]}>
        {/* V12 Header: 61dp (48dp compact), leading drawer, centered Copilot v / Private chat, trailing New chat */}
        <View
          style={[
            styles.header,
            {
              paddingTop: Math.max(insets.top, 6),
              height: (isCompactHeight ? 48 : 61) + Math.max(insets.top, 6),
              backgroundColor: colors.paper,
            },
          ]}
        >
          <Pressable
            onPress={() => setDrawerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Chat menu"
            hitSlop={6}
            style={({ pressed }) => [
              styles.headerIconBtn,
              { backgroundColor: pressed ? colors.shade : 'transparent' },
            ]}
          >
            <Icon name="sidebar" size={20} color={colors.ink} />
          </Pressable>

          <Pressable
            onPress={() => setSettingsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Copilot settings"
            hitSlop={6}
            style={styles.headerCenterBtn}
          >
            {privateMode ? (
              <Icon name="lock" size={14} color={colors.ink} />
            ) : null}
            <Text style={[styles.headerTitle, { color: colors.ink }]}>
              {privateMode ? 'Private chat' : 'Copilot'}
            </Text>
            <Icon name="chevron-down" size={14} color={colors.ink} />
          </Pressable>

          <Pressable
            onPress={handleNewChat}
            accessibilityRole="button"
            accessibilityLabel="New chat"
            hitSlop={6}
            style={({ pressed }) => [
              styles.headerIconBtn,
              { backgroundColor: pressed ? colors.shade : 'transparent' },
            ]}
          >
            <Icon name="edit" size={20} color={colors.ink} />
          </Pressable>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
        >
          <Animated.View style={{ flex: 1 }}>
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={[
                styles.scrollContent,
                { paddingHorizontal: padH },
                messages.length === 0 ? styles.scrollContentWelcome : null,
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              onLayout={e => { viewport.current = e.nativeEvent.layout.height; queuePosition(); }}
              onContentSizeChange={(_, h) => { extent.current = h; queuePosition(); }}
              onScrollBeginDrag={cancelAnchor}
              onScroll={handleScroll}
              scrollEventThrottle={32}
            >
              {opening ? (
                <GlassSkeletonScope style={{paddingVertical:22,gap:16}}>
                  {[0,1].map(i=><View key={i} accessibilityLabel="Opening chat" style={{gap:14}}>
                    <GlassBox width={i?'52%':'68%'} height={56} radius={24} style={{alignSelf:'flex-end',marginBottom:14}}/>
                    <GlassBox width="54%" height={19}/>
                    <GlassBox width="97%" height={13}/>
                    <GlassBox width="90%" height={13}/>
                    <GlassBox width="64%" height={13} style={{marginBottom:25}}/>
                  </View>)}
                </GlassSkeletonScope>
              ) : messages.length === 0 ? (
                /* V12 Frame-1 Local Welcome (Zero skeleton, Robot-first sculpture, 3 stable suggestion rows) */
                <View style={styles.welcomeWrap}>
                  <Pressable
                    onPress={() => setCloudMorphNonce((n) => n + 1)}
                    accessibilityRole="button"
                    accessibilityLabel="Change particle shape"
                    style={[
                      styles.cloudWrap,
                      { height: isCompactHeight ? 128 : Math.min(230, Math.max(150, Math.round(height * 0.24))) },
                    ]}
                  >
                    <CopilotParticles
                      initialShape="robot"
                      morphNonce={cloudMorphNonce}
                      width={Math.min(width - padH * 2, 360)}
                      height={isCompactHeight ? 128 : Math.min(230, Math.max(150, Math.round(height * 0.24)))}
                      paused={!isFocused || drawerOpen}
                    />
                  </Pressable>

                  <Text style={[styles.welcomeHello, { color: colors.muted }]}>
                    {greetingText}
                  </Text>

                  <View style={styles.welcomeHeadlineWrap}>
                    <Text
                      style={[
                        styles.welcomeLine1,
                        { fontSize: headlineSize, lineHeight: Math.round(headlineSize * 1.08), color: colors.ink },
                      ]}
                    >
                      {headlinePair.line1}
                    </Text>
                    <Text
                      style={[
                        styles.welcomeLine2,
                        {
                          fontSize: Math.round(headlineSize * 1.06),
                          lineHeight: Math.round(headlineSize * 1.12),
                          color: colors.ink,
                        },
                      ]}
                    >
                      {headlinePair.line2}
                    </Text>
                  </View>

                  {/* Suggestions hidden cleanly whenever any attachment is docked (design.css line 156) */}
                  {attachments.length === 0 && !legacyAttachment ? (
                    <View
                      style={[
                        styles.ideasSection,
                        { marginTop: 'auto',paddingTop:22,paddingHorizontal:12 },
                      ]}
                    >
                      {canSuggest && loadingIdeas && (
                        <GlassSkeletonScope style={{gap: 26, paddingVertical: 16}}>
                          <GlassBox width="80%" height={16} radius={8}/>
                          <GlassBox width="66%" height={16} radius={8}/>
                        </GlassSkeletonScope>
                      )}
                      {visibleSuggestions.map((item, idx) => (
                        <WelcomeIdeaRow
                          key={`${item.key}-${suggestionOffset}`}
                          index={idx}
                          icon={item.icon}
                          label={item.label}
                          isLast={idx === visibleSuggestions.length - 1}
                          onPress={() => {
                            if (item.key === "scan") {
                              setSelectedToolId('scan');
                              setPlusOpen(true);
                              return;
                            }
                            void handleSend({ overrideText: item.prompt, overrideToolId: item.key.startsWith("ai-") ? null : item.key });
                          }}
                        />
                      ))}
                    </View>
                  ) : attachments.some(item => item.kind === 'image') && !draftText && !selectedToolId ? (
                    <View style={{gap:4, paddingVertical:12, marginTop:'auto'}}>
                      {['Describe what is visible in this image.', 'Explain this diagram step by step.', roleScope === 'teacher' ? 'Draft three original exam questions based on this image.' : 'Draft three Common Entrance questions based on this image.'].map(text =>
                        <Pressable key={text} onPress={() => { setDraftText(text); inputRef.current?.focus(); }}
                          accessibilityRole="button" accessibilityHint="Add this question to your draft"
                          style={({pressed})=>({minHeight:44,justifyContent:'center',paddingHorizontal:14,paddingVertical:10,
                            backgroundColor:pressed ? colors.shade : colors.wash,borderRadius:16})}>
                          <Text style={{fontFamily:fonts.medium,fontSize:14,lineHeight:20,color:colors.ink}}>{text}</Text>
                        </Pressable>)}
                    </View>
                  ) : null}
                </View>
              ) : (
                /* V12.1 Conversation Turns */
                <View style={styles.turnsWrap}>
                  {privateMode ? (
                    <View style={[styles.privateBanner, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
                      <Icon name="lock" size={14} color={colors.muted} />
                      <Text style={[styles.privateBannerText, { color: colors.muted }]}>
                        Private chat · Not saved to history or memory
                      </Text>
                    </View>
                  ) : null}

                  {messages.map((msg, msgIdx) => {
                    const isLatestAssistant =
                      msg.role === 'assistant' &&
                      msgIdx === messages.length - 1;

                    if (msg.role === 'user') {
                      return (
                        <V12UserBubble
                          key={msg.id}
                          msg={msg}
                          animateFlight={msg.id === flyingMsgId}
                          onLongPressMeasure={(m, top) => setBubbleMenu({ msg: m, top })}
                        />
                      );
                    }

                    const proposals = msg.proposed_actions?.length
                      ? msg.proposed_actions
                      : msg.proposal
                      ? [msg.proposal]
                      : [];

                    const ask = messages[msgIdx - 1];
                    const ready = isLatestAssistant && !isBusy && !opening && !msg.error_code && !msg.stopped &&
                      !msg.is_streaming && !msg.choice_resolved && !cardBusyKey && !msg.id.startsWith('acc-cred-');
                    const yesNo = ready && !msg.proposal && !msg.proposed_actions?.length && !msg.input_card &&
                      !msg.plan_card && !msg.question_patch && !msg.receipt && matchingChoice(ask, msg, roleScope);
                    const extra = ready && !yesNo ? suggestedTurns(roleScope, ask, msg, messages.slice(Math.max(0, msgIdx - 9), msgIdx - 1)) : [];
                    const actions = [...proposals,msg.input_card,msg.plan_card,msg.question_patch].filter(Boolean);
                    const resolved = actions.length>0 && actions.every(a=>a?.state==='applied'||a?.state==='cancelled'||a?.state==='undone');
                    const promptOnly = resolved && /\b(?:confirm|review below|fill in|click|approve|tap|ready to)\b/i.test(msg.content);
                    return (
                      <CopilotTurnBoundary key={msg.id} color={colors.ink}><View style={styles.assistantTurn} onLayout={e=>{
                        if(!isLatestAssistant || msg.is_streaming || !incoming.current)return;
                        incoming.current=false;
                        const {height:h,y}=e.nativeEvent.layout;
                        if (viewport.current && h > viewport.current * .85) targetStart.current = Math.max(0, y - 16);
                        queuePosition();
                      }}>
                        {msg.stopped && <Tag label="Stopped" />}
                        {msg.is_streaming ? (
                          <V12WorkIndicator
                            glyph={msg.phase || 'robot'}
                            label={msg.content || 'Thinking...'}
                            waitingLong={msg.waiting_long}
                            paused={!isFocused || drawerOpen}
                          />
                        ) : (
                          <Animated.View entering={msg.id===animatingReplyId && !reduceMotion ? FadeInDown.duration(210).easing(Easing.out(Easing.cubic)).withInitialValues({opacity:0,transform:[{translateY:9}]}) : undefined} style={styles.replyBody}>
                            {msg.content && !promptOnly ? (
                              <View>
                              <CopilotMarkdown
                                text={msg.content}
                                onInternalRoute={(p) => {
                                  if (studio) {
                                    if (!p.startsWith('/')) return;
                                    const dest = new URL(p, location.origin);
                                    if (dest.origin === location.origin && /^\/(admin|teacher|exam)(?:[\/_]|$)/.test(dest.pathname)) {
                                      window.open(dest.href, '_blank', 'noopener,noreferrer');
                                    }
                                    return;
                                  }
                                  const target = mapPortalHrefToMobileRoute(p, roleScope);
                                  if (target) {
                                    setNextNavIntent('push');
                                    router.push(target as any);
                                  }
                                }}
                                onPressCitation={(num) => {
                                  setSourcesModal({
                                    sources: msg.sources ?? [],
                                    index: num - 1,
                                  });
                                }}
                              />
                              </View>
                            ) : null}

                            {/* Compact Sources chip row */}
                            {msg.sources && msg.sources.length > 0 ? (
                              <Pressable
                                onPress={() => setSourcesModal({ sources: msg.sources!, index: null })}
                                accessibilityRole="button"
                                style={[
                                  styles.sourcesChip,
                                  { backgroundColor: colors.wash, borderColor: colors.rule },
                                ]}
                              >
                                <Icon name="globe" size={14} color={colors.ink} />
                                <Text style={[styles.sourcesChipText, { color: colors.ink }]}>
                                  {msg.sources.length} {msg.sources.length === 1 ? 'source' : 'sources'}
                                </Text>
                                <Icon name="chevron-right" size={14} color={colors.muted} />
                              </Pressable>
                            ) : null}

                            {msg.memory_events && msg.memory_events.length > 0 ? (
                              <MemoryEventsStrip events={msg.memory_events} />
                            ) : null}

                            {msg.visual_blocks && msg.visual_blocks.length > 0 ? (
                              <VisualBlocksView blocks={msg.visual_blocks.filter(b => b.type !== 'web_sources' || !msg.sources?.length)} />
                            ) : null}

                            {msg.receipt && !msg.input_card && !msg.question_patch && proposals.length === 0 ? (
                              <ReceiptBannerView
                                receipt={msg.receipt}
                                busy={cardBusyKey === `reconcile:${msg.receipt.operation_id}`}
                                onOpenHandover={(r) => setHandoverReceipt(r)}
                                onReconcile={(opId) => void handleReconcileOperation(msg.id, opId)}
                              />
                            ) : null}

                            {msg.input_card ? (
                              <QuickFormCard
                                card={msg.input_card}
                                busy={cardBusyKey === `${msg.id}:input_card:0`}
                                onSubmit={async (values) => {
                                  await handleRunConfirmedAction({
                                    msgId: msg.id,
                                    cardKind: 'input_card',
                                    actionType: msg.input_card!.action_type,
                                    actionPayload: values,
                                    idempotencyKey: msg.input_card!.idempotency_key,
                                  });
                                }}
                                onCancel={() => {
                                  updateMessage(msg.id, {
                                    input_card: { ...msg.input_card!, state: 'cancelled' },
                                  });
                                  void dismissCopilotCard(
                                    { message_id: msg.id, card_kind: 'input_card' },
                                    roleScope
                                  ).catch(() => {});
                                }}
                                onUndo={
                                  msg.input_card.undo_payload
                                    ? async () => {
                                        await handleRunConfirmedAction({
                                          msgId: msg.id,
                                          cardKind: 'input_card',
                                          actionType: msg.input_card!.action_type,
                                          actionPayload: {},
                                          undo: true,
                                          undoPayload: msg.input_card!.undo_payload,
                                        });
                                      }
                                    : undefined
                                }
                                onOpenHandover={(r) => setHandoverReceipt(r)}
                                onReconcile={(opId) => void handleReconcileOperation(msg.id, opId)}
                              />
                            ) : null}

                            {proposals.map((prop, pIdx) => (
                              <ProposedActionCard
                                key={`${msg.id}-p-${pIdx}`}
                                proposal={prop}
                                busy={cardBusyKey === `${msg.id}:action:${pIdx}`}
                                onApprove={() => {
                                  void handleRunConfirmedAction({
                                    msgId: msg.id,
                                    cardKind: 'action',
                                    actionType: prop.action_type,
                                    actionPayload: prop.payload,
                                    actionIndex: pIdx,
                                    idempotencyKey: prop.idempotency_key,
                                  });
                                }}
                                onDiscard={() => {
                                  const nextList = proposals.map((item, j) =>
                                    j === pIdx ? { ...item, state: 'cancelled' as const } : item
                                  );
                                  updateMessage(msg.id, {
                                    proposed_actions: nextList,
                                    proposal: nextList[0] ?? null,
                                  });
                                  void dismissCopilotCard(
                                    { message_id: msg.id, card_kind: 'action', action_index: pIdx },
                                    roleScope
                                  ).catch(() => {});
                                }}
                                onUndo={
                                  prop.undo_payload
                                    ? () => {
                                        void handleRunConfirmedAction({
                                          msgId: msg.id,
                                          cardKind: 'action',
                                          actionType: prop.action_type,
                                          actionPayload: {},
                                          actionIndex: pIdx,
                                          undo: true,
                                          undoPayload: prop.undo_payload,
                                        });
                                      }
                                    : undefined
                                }
                                onOpenRoute={(href) => {
                                  if (studio) {
                                    if (!href.startsWith('/')) return;
                                    const dest = new URL(href, location.origin);
                                    if (dest.origin === location.origin && /^\/(admin|teacher|exam)(?:[\/_]|$)/.test(dest.pathname)) {
                                      window.open(dest.href, '_blank', 'noopener,noreferrer');
                                    }
                                    return;
                                  }
                                  const target = mapPortalHrefToMobileRoute(href, roleScope);
                                  if (target) {
                                    setNextNavIntent('push');
                                    router.push(target as any);
                                  }
                                }}
                                onOpenHandover={(r) => setHandoverReceipt(r)}
                                onReconcile={(opId) => void handleReconcileOperation(msg.id, opId)}
                              />
                            ))}

                            {msg.plan_card ? (
                              <PlanCardView
                                plan={msg.plan_card}
                                onReconcile={(opId) => void handleReconcileOperation(msg.id, opId)}
                                isFocused={isFocused}
                                busy={cardBusyKey === `${msg.id}:plan:0`}
                                onExecute={() => {
                                  void handleRunConfirmedAction({
                                    msgId: msg.id,
                                    cardKind: 'plan',
                                    actionType: 'execute_plan',
                                    actionPayload: {
                                      steps: msg.plan_card!.steps.map((s) => ({
                                        action_type: s.action_type,
                                        params: s.params ?? {},
                                      })),
                                    },
                                    idempotencyKey: msg.plan_card!.idempotency_key,
                                  });
                                }}
                                onDiscard={() => {
                                  updateMessage(msg.id, {
                                    plan_card: { ...msg.plan_card!, state: 'cancelled' },
                                  });
                                  void dismissCopilotCard(
                                    { message_id: msg.id, card_kind: 'plan' },
                                    roleScope
                                  ).catch(() => {});
                                }}
                                onUndo={
                                  msg.plan_card.undo_payload
                                    ? () => {
                                        void handleRunConfirmedAction({
                                          msgId: msg.id,
                                          cardKind: 'plan',
                                          actionType: 'undo_plan',
                                          actionPayload: {},
                                          undo: true,
                                          undoPayload: msg.plan_card!.undo_payload,
                                        });
                                      }
                                    : undefined
                                }
                              />
                            ) : null}

                            {msg.question_patch ? (
                              <QuestionPatchCard
                                patch={msg.question_patch}
                                profile={actorProfile}
                                roleScope={roleScope}
                                busy={Boolean(cardBusyKey)}
                                onApply={async (applyArgs, actionType) => {
                                  await handleRunConfirmedAction({
                                    msgId: msg.id,
                                    cardKind: 'patch',
                                    actionType:
                                      actionType ||
                                      (msg.question_patch!.target_exam_kind === 'ce_exam'
                                        ? 'insert_ce_questions'
                                        : 'insert_questions_to_exam'),
                                    actionPayload: applyArgs,
                                    idempotencyKey: msg.question_patch!.idempotency_key,
                                  });
                                }}
                                onDiscard={() => {
                                  if (cardLock.current) return;
                                  updateMessage(msg.id, {
                                    question_patch: { ...msg.question_patch!, state: 'cancelled' },
                                  });
                                  void dismissCopilotCard(
                                    { message_id: msg.id, card_kind: 'patch' },
                                    roleScope
                                  ).catch(() => {});
                                }}
                                onUndo={
                                  msg.question_patch.undo_payload
                                    ? async () => {
                                        await handleRunConfirmedAction({
                                          msgId: msg.id,
                                          cardKind: 'patch',
                                          actionType:
                                            msg.question_patch!.target_exam_kind === 'ce_exam'
                                              ? 'insert_ce_questions'
                                              : 'insert_questions_to_exam',
                                          actionPayload: {},
                                          undo: true,
                                          undoPayload: msg.question_patch!.undo_payload,
                                        });
                                      }
                                    : undefined
                                }
                                onOpenHandover={(r) => setHandoverReceipt(r)}
                                onReconcile={(opId) => void handleReconcileOperation(msg.id, opId)}
                              />
                            ) : null}

                            {msg.printable_card ? (
                              <PrintableCardView
                                card={msg.printable_card}
                                onNotify={(m) => showToast(m)}
                              />
                            ) : null}

                            {msg.learning_suggestion && !privateMode && msg.privacy !== 'private' && memorySettings.allow_learning ? (
                              <CopilotLearningSuggestionCard
                                suggestion={msg.learning_suggestion}
                                decision={msg.learning_decision}
                                onAccept={() => void choosePreference(msg,'accept')}
                                onDecline={() => void choosePreference(msg,'decline')}
                              />
                            ) : null}

                            {(msg.error_code || msg.stopped) && isLatestAssistant && ask?.role === 'user' ? (
                              <Pressable accessibilityRole="button" accessibilityLabel="Restore draft" onPress={() => restoreDraft(ask)}
                                style={[styles.recover, {backgroundColor:colors.wash}]}>
                                <Icon name="refresh" size={16} color={colors.ink}/>
                                <Text style={{fontFamily:fonts.semibold,color:colors.ink}}>Restore draft</Text>
                              </Pressable>
                            ) : !msg.error_code && !msg.stopped && !!msg.content && !promptOnly ? (
                            <View style={styles.responseBar}>
                              {!privateMode && msg.privacy!=='private' && !msg.stopped && activeThreadId ? (['up','down'] as const).map(direction=>{
                                const Thumb=direction==='up'?ThumbUpIcon:ThumbDownIcon;
                                const chosen=msg.feedback===direction;
                                return <Pressable key={direction} accessibilityRole="button" accessibilityLabel={direction==='up'?'Helpful':'Not helpful'}
                                  accessibilityState={{selected:chosen}} disabled={!!ratingId}
                                  onPress={()=>{
                                    if(chosen)void rateReply(msg,'');
                                    else if(direction==='up')void rateReply(msg,'up');
                                    else {setDislikeMsgId(msg.id);}
                                  }}
                                  style={({pressed})=>[styles.responseIconBtn,{backgroundColor:chosen?colors.wash:'transparent',borderRadius:22,transform:[{scale:pressed ? 0.91 : 1}]}]}>
                                  <Animated.View key={String(chosen)} entering={reduceMotion?undefined:FadeIn.duration(195)}>
                                    <Thumb filled={chosen} size={18} color={chosen?colors.ink:colors.muted}/>
                                  </Animated.View>
                                </Pressable>;
                              }):null}
                              <Pressable
                                onPress={() =>
                                  copyTextCrossPlatform(msg.content, ok => showToast(ok ? 'Copied answer' : 'Could not copy answer'))
                                }
                                onLongPress={() => setSelection(msg.content)}
                                accessibilityHint="Hold to select part of the answer"
                                accessibilityRole="button"
                                accessibilityLabel="Copy answer"
                                style={styles.responseIconBtn}
                              >
                                <Icon name="copy" size={17} color={colors.muted} />
                              </Pressable>
                              <Pressable
                                onPress={() => handleReadAloud(msg)}
                                accessibilityRole="button"
                                accessibilityLabel={speakingMsgId === msg.id ? 'Stop reading aloud' : 'Read aloud'}
                                style={[
                                  styles.responseIconBtn,
                                  speakingMsgId === msg.id
                                    ? { backgroundColor: colors.ink, borderRadius: 19 }
                                    : null,
                                ]}
                              >
                                <Icon
                                  name={speakingMsgId===msg.id?'x':'volume'}
                                  size={17}
                                  color={speakingMsgId === msg.id ? colors.paper : colors.muted}
                                />
                              </Pressable>
                              <Pressable accessibilityRole="button" accessibilityLabel="Reply to this"
                                onPress={() => { setQuotedText(msg.content.slice(0, 280), msg.id); inputRef.current?.focus(); }}
                                style={styles.responseIconBtn}>
                                <Icon name="undo" size={18} color={colors.muted}/>
                              </Pressable>
                              {isLatestAssistant && ask?.role === 'user' && !actions.length && !msg.receipt && (
                                <Pressable accessibilityRole="button" accessibilityLabel="Try again"
                                  accessibilityHint="Restore this request for review before resending"
                                  onPress={() => restoreDraft(ask)} style={styles.responseIconBtn}>
                                  <Icon name="refresh" size={17} color={colors.muted}/>
                                </Pressable>
                              )}
                            </View>
                            ) : null}
                            {ready && (yesNo || extra.length > 0) ? (
                              <FollowupControls
                                mode={yesNo ? 'yes_no' : 'cards'}
                                closingQuestion={yesNo ? msg.closing_question : undefined}
                                followups={yesNo ? msg.followups : extra}
                                onPickPrompt={(prompt) => {
                                  const latest = useCopilotStore.getState().messages;
                                  if (latest[latest.length - 1]?.id !== msg.id || !currentChat()) return;
                                  void handleSend({ overrideText:prompt, sourceChoiceMsgId:yesNo ? msg.id : undefined });
                                }}
                                onDismissYesNo={() => updateMessage(msg.id, { choice_resolved:'no' })}
                              />
                            ) : null}
                          </Animated.View>
                        )}
                      </View></CopilotTurnBoundary>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            {/* Jump to latest pill when user scrolled up */}
            {showJumpLatest && !opening && messages.length>0 && (
              <Animated.View entering={reduceMotion?undefined:FadeInDown.duration(190)} exiting={reduceMotion?undefined:FadeOut.duration(120)}
                style={{position:'absolute',bottom:10,alignSelf:'center'}}>
                <Pressable onPress={jumpToLatest}
                  accessibilityRole="button" accessibilityLabel="Jump to latest"
                  style={[styles.jumpLatestBtn,{backgroundColor:unread?colors.ink:colors.paper,borderWidth:1,borderColor:colors.rule}]}>
                  <Icon name="chevron-down" size={19} color={unread?colors.paper:colors.ink}/>
                  {unread && <Text style={[styles.jumpLatestText,{color:colors.paper}]}>New reply</Text>}
                </Pressable>
              </Animated.View>
            )}
          </Animated.View>

          {speakingMsgId && <Animated.View entering={reduceMotion?undefined:FadeInDown.duration(240)} exiting={reduceMotion?undefined:FadeOut.duration(140)}
            style={{backgroundColor:colors.ink,marginHorizontal:16,borderRadius:24,padding:12,marginBottom:8,flexDirection:'row',alignItems:'center',gap:14}}>
            <Pressable accessibilityLabel={paused?'Resume reading':'Pause reading'} onPress={()=>{if(paused)resumeAudio.current();else{speechRun.current++;setPaused(true);void Speech.stop().catch(()=>{});}}}
              style={{height:40,width:40,borderRadius:20,backgroundColor:colors.paper,alignItems:'center',justifyContent:'center'}}>
              <Text style={{color:colors.ink,fontSize:16,fontWeight:'bold'}}>{paused?'▶':'Ⅱ'}</Text>
            </Pressable>
            <View style={{flex:1,gap:7}}>
              <Text style={{fontFamily:fonts.semibold,color:colors.paper}}>{paused?'Paused':speechPart}</Text>
              <View style={{height:3,backgroundColor:colors.muted,borderRadius:3}}><View style={{height:3,width:`${progress*100}%`,backgroundColor:colors.paper,borderRadius:3}}/></View>
            </View>
            <Pressable onPress={stopAudio} accessibilityLabel="Stop reading" hitSlop={10} style={{padding:7}}><Icon name="x" size={19} color={colors.paper}/></Pressable>
          </Animated.View>}
          {/* V12 Composer (15dp horizontal inset, 11dp bottom, 27dp radius) */}
          <View style={[styles.composerOuter, { paddingHorizontal: isCompactWidth ? 10 : 15 }]}>
            <View
              style={[
                styles.composerBox,
                {
                  backgroundColor: colors.paper,
                  borderColor: composerFocused ? colors.muted : colors.rule,
                },
              ]}
            >
              {/* Quote & Multi-attachment progress tray (max 23% viewport) */}
              {quotedText || attachments.length > 0 ? (
                <ScrollView
                  style={{ maxHeight: Math.round(height * 0.23) }}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                >
                  {quotedText ? (
                    <View style={[styles.quoteDock, { borderLeftColor: colors.muted }]}>
                      <Text numberOfLines={2} style={[styles.quoteDockText, { color: colors.muted }]}>
                        {quotedText}
                      </Text>
                      <Pressable
                        onPress={() => setQuotedText(null, null)}
                        hitSlop={8}
                        accessibilityRole="button" accessibilityLabel="Remove quote"
                      >
                        <Icon name="x" size={15} color={colors.muted} />
                      </Pressable>
                    </View>
                  ) : null}

                  {attachments.map((att) => (
                    <View
                      key={att.local_id}
                      style={[styles.assetRow, { backgroundColor: colors.wash }]}
                    >
                      <Pressable
                        onPress={() => setPreviewId(att.local_id)}
                        accessibilityRole="button" accessibilityLabel={'Preview ' + att.name}
                        style={styles.assetThumbPress}
                      >
                        {att.kind === 'image' && (att.preview_uri || att.data_url) ? (
                          <Image
                            resizeMethod="resize" source={{ uri: att.preview_uri || att.data_url }}
                            style={styles.assetThumb}
                          />
                        ) : (
                          <View style={[styles.assetThumb, { backgroundColor: colors.paper }]}>
                            <Icon name={att.kind === 'image' ? 'image' : 'doc'} size={18} color={colors.ink} />
                          </View>
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => setPreviewId(att.local_id)}
                        style={{ flex: 1, minWidth: 0 }}
                      >
                        <Text numberOfLines={1} style={[styles.assetName, { color: colors.ink }]}>
                          {att.name}
                        </Text>
                        <Text style={[styles.assetState, { color: colors.muted }]}>
                          {uploadStatus(att)}
                        </Text>
                        {att.state === 'uploading' && att.progress > 0 ? (
                          <View style={[styles.assetProgressTrack, { backgroundColor: colors.rule }]}>
                            <View
                              style={[
                                styles.assetProgressFill,
                                {
                                  backgroundColor: colors.ink,
                                  width: `${att.progress}%`,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </Pressable>

                      {att.state === 'failed' ? (
                        <Pressable
                          accessibilityRole="button" onPress={() => void startDurableUpload(att)}
                          hitSlop={6}
                          accessibilityLabel={`Retry ${att.name}`}
                          style={styles.assetActionBtn}
                        >
                          <Icon name="refresh" size={16} color={colors.ink} />
                        </Pressable>
                      ) : null}

                      <Pressable
                        accessibilityRole="button" onPress={() => handleRemoveAttachment(att.local_id)}
                        hitSlop={6}
                        accessibilityLabel={`Remove ${att.name}`}
                        style={styles.assetActionBtn}
                      >
                        <Icon name="x" size={16} color={colors.muted} />
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              ) : null}

              {focus && <View style={styles.focusRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={'Change focus: ' + focusLabel(focus)}
                  disabled={opening || isBusy} onPress={() => setFocusOpen(true)} style={[styles.focusPill, {backgroundColor: colors.wash}]}>
                  <Icon name="target" size={14} color={colors.ink}/>
                  <Text numberOfLines={1} style={[styles.selectedToolText,{color:colors.ink, flexShrink: 1}]}>
                    {checkedFocus ? focusLabel(focus) : 'Check focus'}
                  </Text>
                  <Icon name="chevron-down" size={14} color={colors.muted}/>
                </Pressable>
                <Pressable disabled={opening || isBusy} onPress={() => setFocus(null)} accessibilityLabel="Clear focus" accessibilityRole="button" style={styles.toolCircleBtn}>
                  <Icon name="x" size={16} color={colors.ink}/>
                </Pressable>
              </View>}
              {/* Selected tool chip */}
              {selectedToolMeta && selectedToolMeta.id !== 'web' ? (
                <View style={styles.selectedToolRow}>
                  <View style={[styles.selectedToolChip, { backgroundColor: colors.wash }]}>
                    <Icon name={selectedToolMeta.icon} size={13} color={colors.ink} />
                    <Text style={[styles.selectedToolText, { color: colors.ink }]}>
                      {selectedToolMeta.label}
                    </Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Clear tool" onPress={() => setSelectedToolId(null)} hitSlop={6}>
                      <Icon name="x" size={13} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <TextInput
                ref={inputRef}
                value={draftText}
                onChangeText={setDraftText}
                editable={!opening}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                placeholder={attachments.some(a => a.kind === 'image') && selectedToolId !== 'scan'
                  ? 'Ask about the image…' : webSearchEnabled ? 'Search the web…' : 'Ask Copilot…'}
                placeholderTextColor={colors.placeholder}
                multiline
                maxLength={1500}
                returnKeyType="default"
                onKeyPress={(e) => {
                  if (
                    Platform.OS === 'web' &&
                    e.nativeEvent.key === 'Enter' &&
                    !(e.nativeEvent as any).shiftKey
                  ) {
                    e.preventDefault?.();
                    if (!isBusy && !sendGuard.blocked) {
                      void handleSend();
                    }
                  }
                }}
                accessibilityLabel="Message Copilot"
                style={[styles.composerInput, { color: colors.ink },
                  Platform.OS === 'web' && {outlineStyle:'none'} as any]}
              />

              <View style={styles.composerToolsRow}>
                <Pressable
                  onPress={() => setPlusOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Add context"
                  style={({ pressed }) => [
                    styles.toolCircleBtn,
                    { backgroundColor: pressed ? colors.shade : colors.wash },
                  ]}
                >
                  <Icon name="plus" size={20} color={colors.ink} />
                </Pressable>

                <Pressable
                  onPress={() => setToolsOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Tools"
                  style={({ pressed }) => [
                    styles.toolsPillBtn,
                    { backgroundColor: pressed ? colors.shade : colors.wash },
                  ]}
                >
                  <Icon name="sliders" size={15} color={colors.ink} />
                  {!isCompactWidth && <Text style={[styles.toolsPillText, { color: colors.ink }]}>Tools</Text>}
                </Pressable>

                {!focus && <Pressable accessibilityLabel="Focus this chat" accessibilityRole="button"
                  disabled={opening || isBusy} onPress={() => { Keyboard.dismiss(); setFocusOpen(true); }}
                  style={({ pressed }) => [styles.toolsPillBtn, { backgroundColor: pressed ? colors.shade : colors.wash, paddingHorizontal: 10 }]}>
                  <Icon name="target" size={16} color={colors.ink} />
                  {width >= 350 && <Text style={[styles.toolsPillText, { color: colors.ink }]}>Focus</Text>}
                </Pressable>}
                <View style={{ flex: 1 }} />

                {/* Web Search Globe Toggle */}
                <Pressable
                  onPress={() => {
                    if (webSearchEnabled && selectedToolId === 'web') setSelectedToolId(null);
                    setWebSearchEnabled(!webSearchEnabled);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Search the web"
                  accessibilityState={{ selected: webSearchEnabled }}
                  style={[
                    webSearchEnabled && width >= 400 ? styles.webPillActive : styles.toolCircleBtn,
                    {
                      backgroundColor: webSearchEnabled ? colors.ink : 'transparent',
                    },
                  ]}
                >
                  <Icon
                    name="globe"
                    size={webSearchEnabled ? 15 : 20}
                    color={webSearchEnabled ? colors.paper : colors.ink}
                  />
                  {webSearchEnabled && width >= 400 ? (
                    <Text style={[styles.toolsPillText, { color: colors.paper }]}>Web</Text>
                  ) : null}
                </Pressable>

                {/* Send / Stop button with strict V12 attachment guard */}
                <Pressable
                  onPress={() => {
                    if (isBusy) handleStopGeneration();
                    else void handleSend();
                  }}
                  disabled={opening || (!isBusy && sendGuard.blocked)}
                  accessibilityRole="button"
                  accessibilityLabel={isBusy ? 'Stop response' : 'Send message'}
                  accessibilityHint={!isBusy && sendGuard.blocked ? sendGuard.reason : undefined}
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor: colors.ink,
                      opacity: !isBusy && sendGuard.blocked ? 0.36 : 1,
                    },
                  ]}
                >
                  <Icon name={isBusy ? 'stop' : 'up'} size={19} color={colors.paper} />
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>

      {/* V12 Drawers, Sheets & Modals */}
      {focusOpen && <CopilotFocusSheet role={roleScope} profile={actorProfile} {...choices}
        focus={focus} loading={profileLoading} onRefresh={() => setProfileReload(n => n+1)}
        onClose={() => setFocusOpen(false)} onPick={chooseFocus} />}
      <CopilotChatsDrawer key={"CopilotChatsDrawer-" + scope}
        visible={drawerOpen}
        roleScope={roleScope}
        activeThreadId={activeThreadId}
        onClose={() => setDrawerOpen(false)}
        onSelectThread={(id) => void handleSelectThread(id)}
        onOpenSaved={() => setSavedOpen(true)}
        onOpenMemory={() => setMemoryOpen(true)}
        onOpenPlaybook={() => setPlaybookOpen(true)}
      />

      <CopilotSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        privateMode={privateMode}
        onTogglePrivate={(next) => {
          historyRequest.current++;
          setOpening(false);
          if (isBusy) handleStopGeneration();
          setPrivateMode(next);
          showToast(next ? 'Private chat started' : 'Standard chat restored');
        }}
        onOpenMemory={() => setMemoryOpen(true)}
        onOpenSaved={() => setSavedOpen(true)}
        onOpenPlaybook={() => setPlaybookOpen(true)}
      />

      <CopilotAddContextSheet
        visible={plusOpen}
        roleScope={roleScope}
        onClose={() => setPlusOpen(false)}
        onPickCamera={detailed => void handlePickImage(true, detailed)}
        onPickPhotos={detailed => void handlePickImage(false, detailed)}
        onPickFiles={() => void handlePickFile()}
        onQuickPrompt={(prompt, toolId) => void handleSend({ overrideText: prompt, overrideToolId: toolId })}
        onOpenSaved={() => setSavedOpen(true)}
        onOpenPlaybook={() => setPlaybookOpen(true)}
      />

      <CopilotToolsModal
        visible={toolsOpen}
        roleScope={roleScope}
        onClose={() => setToolsOpen(false)}
        onSelectTool={handleSelectToolFromPalette}
      />

      <CopilotMemoryModal key={"CopilotMemoryModal-" + scope}
        visible={memoryOpen}
        roleScope={roleScope}
        onClose={() => setMemoryOpen(false)}
      />

      <CopilotSavedPromptsModal key={"CopilotSavedPromptsModal-" + scope}
        visible={savedOpen}
        roleScope={roleScope}
        onClose={() => setSavedOpen(false)}
        onUsePrompt={(prompt) => {
          if (!currentChat()) return;
          if (draftText.trim()) return showToast('Finish or clear your current draft first.');
          setDraftText(prompt);
          inputRef.current?.focus();
        }}
      />

      <CopilotPlaybookSheet key={"CopilotPlaybookSheet-" + scope}
        visible={playbookOpen}
        roleScope={roleScope}
        onClose={() => setPlaybookOpen(false)}
      />

      <CopilotSourcesModal
        visible={Boolean(sourcesModal)}
        sources={sourcesModal?.sources ?? []}
        initialIndex={sourcesModal?.index ?? null}
        onClose={() => setSourcesModal(null)}
      />

      <CopilotProtectedHandoverModal
        visible={Boolean(handoverReceipt)}
        receipt={handoverReceipt}
        roleScope={roleScope}
        onClose={() => setHandoverReceipt(null)}
      />

      <CopilotAttachmentPreviewModal
        visible={Boolean(previewAttachment)}
        attachment={previewAttachment}
        onClose={() => setPreviewId(null)}
        onRetry={(att) => void startDurableUpload(att)}
        onRemove={handleRemoveAttachment}
      />

      <CopilotBubbleMenuModal key={"CopilotBubbleMenuModal-" + scope + '-' + epoch}
        visible={Boolean(bubbleMenu)}
        msg={bubbleMenu?.msg ?? null}
        anchorTop={bubbleMenu?.top ?? 180}
        onClose={() => setBubbleMenu(null)}
        onCopy={(txt) => copyTextCrossPlatform(txt, ok => showToast(ok ? 'Copied message' : 'Could not copy message'))}
        onReply={(m) => {
          setQuotedText(m.content.slice(0, 280), m.id);
          inputRef.current?.focus();
        }}
        onEditAsNew={restoreDraft}
        onSavePrompt={(m) => {
          if (privateMode || m.privacy === 'private' || detectAccidentalCredentialClient(m.content)) {
            showToast('Private or sensitive messages cannot be saved as prompts.');
            return;
          }
          void saveCopilotPrompt(
            { title: m.content.slice(0, 42), prompt: m.content },
            roleScope
          )
            .then(() => showToast('Saved to prompts'))
            .catch(() => showToast('Could not save prompt'));
        }}
      />

      {/* Long-press Copy to select a passage. */}
      <BottomSheet visible={!!selection} onClose={()=>setSelection('')} title="Select text">
        <ScrollView style={{maxHeight:height*.55}}><Text selectable style={{color:colors.ink,fontSize:16,lineHeight:25,paddingBottom:24}}>{selection}</Text></ScrollView>
      </BottomSheet>
      <BottomSheet visible={!!dislikeMsgId} onClose={()=>setDislikeMsgId(null)} title="What went wrong?">
        {!!dislikeMsgId && <CopilotFeedbackCard busy={!!ratingId} onSubmit={(reasons,comment)=>{
          const m=messages.find(x=>x.id===dislikeMsgId);
          if(m) void rateReply(m,'down',reasons,comment);
        }} onSkip={()=>setDislikeMsgId(null)}/>}
      </BottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  mainColumn: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    zIndex: 2,
  },
  headerIconBtn: {
    width: 43,
    height: 43,
    borderRadius: 21.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 40,
    paddingHorizontal: 10,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.45,
  },
  scrollContent: {
    paddingBottom: 14,
  },
  scrollContentWelcome: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  welcomeWrap: {
    flexGrow:1,
    alignItems: 'center',
    width: '100%',
    paddingVertical: 6,
  },
  cloudWrap: {
    marginTop:'auto',
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeHello: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    letterSpacing: -0.3,
    marginTop: 4,
    marginBottom: 10,
    textAlign: 'center',
  },
  welcomeHeadlineWrap: {
    alignItems: 'center',
    maxWidth: '100%',
  },
  welcomeLine1: {
    fontFamily: fonts.bold,
    letterSpacing: -1.4,
    textAlign: 'center',
  },
  welcomeLine2: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: -1.1,
    textAlign: 'center',
  },
  ideasSection: {
    width: '100%',
  },
  ideasHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 35,
  },
  kicker: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  refreshText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  ideaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 53,
    paddingVertical: 9,
  },
  ideaTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ideaText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    letterSpacing: -0.24,
  },
  turnsWrap: {
    paddingTop: 10,
    paddingBottom: 14,
  },
  privateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  privateBannerText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  userBubbleOuter: {
    width: '100%',
    alignItems: 'flex-end',
    marginTop: 8,
    marginBottom: 19,
  },
  userBubble: {
    borderTopLeftRadius: 23,
    borderTopRightRadius: 23,
    borderBottomLeftRadius: 23,
    borderBottomRightRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 17,
  },
  userText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22.2,
    textAlign: 'left',
  },
  quotedInline: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    marginBottom: 6,
  },
  quotedInlineText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  sentAttWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  sentAttChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 4,
    paddingHorizontal: 8,
    maxWidth: '100%',
  },
  sentAttThumb: {
    width: 22,
    height: 22,
    borderRadius: 5,
  },
  sentAttName: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    maxWidth: 160,
  },
  assistantTurn: {
    width: '100%',
    marginBottom: 22,
  },
  byRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 14,
  },
  byLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  replyBody: {
    gap: 8,
  },
  workWrap: {
    gap: 10,
  },
  workRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  workLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  workSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  tasksBox: {
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 15,
    gap: 6,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 30,
  },
  taskDot: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  sourcesChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 7,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  sourcesChipText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  recover: {flexDirection:'row', alignSelf:'flex-start', alignItems:'center', gap:8, borderRadius:22, paddingHorizontal:15, minHeight:44},
  responseBar: {
    flexDirection:'row', flexWrap:'wrap', alignItems:'center', marginLeft:-8, gap:1,
  },
  responseIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpLatestBtn: {
    minHeight:44,
    minWidth:44,
    justifyContent:'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  jumpLatestText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  composerOuter: {
    paddingTop: 6,
    paddingBottom: 11,
    zIndex: 25,
  },
  composerBox: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  quoteDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderLeftWidth: 2,
    paddingLeft: 9,
    paddingVertical: 4,
    marginHorizontal: 4,
    marginBottom: 7,
  },
  quoteDockText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 19,
    padding: 8,
    marginBottom: 7,
  },
  assetThumbPress: {
    flexShrink: 0,
  },
  assetThumb: {
    width: 39,
    height: 44,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assetName: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  assetState: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  assetProgressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 5,
  },
  assetProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  assetActionBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, gap: 6 },
  focusPill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, minHeight: 40, borderRadius: 19 },
  selectedToolRow: {
    flexDirection: 'row',
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  selectedToolChip: {
    maxWidth:'100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  selectedToolText: {
    flexShrink:1,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  composerInput: {
    minHeight: 42,
    maxHeight: 108,
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 9,
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: -0.3,
  },
  composerToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolCircleBtn: {
    width: 39,
    height: 39,
    borderRadius: 19.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 39,
    borderRadius: 24,
    paddingHorizontal: 13,
  },
  webPillActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 39,
    borderRadius: 24,
    paddingHorizontal: 13,
  },
  toolsPillText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  sendBtn: {
    width: 39,
    height: 39,
    borderRadius: 19.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

});
