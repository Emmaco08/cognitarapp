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
  Share,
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
  fetchCopilotProfile,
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
  rankCopilotTopics,
  useCopilotStore,
} from '../../stores/copilotStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { BottomSheet, Icon, Tag } from '../ui';
import { fetchCopilotWelcome } from '../../api/copilot';
import { patchKey } from '../../api/copilotReview';
import { CopilotParticles } from '../art/CopilotParticles';
import { setNextNavIntent } from '../../motion/navigationIntent';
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
    return clean;
  }
  const lower = clean.toLowerCase();
  if (roleScope === 'admin') {
    if (lower.includes('/teachers') || lower.includes('/students') || lower.includes('/add-teacher') || lower.includes('/add-student')) {
      return '/(admin)/(tabs)/people';
    }
    if (lower.includes('/pending')) return '/(admin)/pending-list';
    if (lower.includes('/common-entrance')) return '/(admin)/entrance';
    if (lower.includes('/school-settings')) return '/(admin)/settings';
    if (lower.includes('/support')) return '/(admin)/live';
    if (lower.includes('/results') || lower.includes('/exam-attempts')) return '/(admin)/reports';
    if (lower.includes('/analytics')) return '/(admin)/analytics';
    if (lower.includes('/usage')) return '/(admin)/usage';
    if (lower.includes('/warning')) return '/(admin)/warnings';
    if (lower.includes('/audit') || lower.includes('/logs')) return '/(admin)/logs';
    if (lower.includes('/cloud')) return '/(admin)/cloud';
    if (lower.includes('/exams')) return '/(admin)/(tabs)/papers';
    return '/(admin)/(tabs)/home';
  }
  if (lower.includes('/create-exam')) return '/(teacher)/create';
  if (lower.includes('/import-exam')) return '/(teacher)/import';
  if (lower.includes('/jamb')) return '/(teacher)/jamb';
  if (lower.includes('/support')) return '/(teacher)/live';
  if (lower.includes('/progression')) return '/(teacher)/progression';
  if (lower.includes('/analytics') || lower.includes('/results')) return '/(teacher)/results';
  if (lower.includes('/common-entrance')) return '/(teacher)/entrance';
  if (lower.includes('/student')) return '/(teacher)/(tabs)/classes';
  if (lower.includes('/exams')) return '/(teacher)/(tabs)/papers';
  return '/(teacher)/(tabs)/home';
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

function copyTextCrossPlatform(text: string, onDone: () => void) {
  void Clipboard.setStringAsync(text).then(ok => {
    if (ok) onDone();
    else void Share.share({message:text});
  }).catch(()=>Share.share({message:text}).catch(()=>{}));
}

/** V12.1 right-aligned outgoing user bubble with 520ms E flight and 450ms long-press */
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
    prog.value = withTiming(1, { duration: 520, easing: EASE_V12 });
  }, [shouldFly, prog]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.15 + 0.85 * prog.value,
    transform: [
      { translateY: (1 - prog.value) * 65 },
      { scale: 0.91 + 0.09 * prog.value },
    ],
  }));

  return (
    <View ref={ref} collapsable={false} style={styles.userBubbleOuter}>
      <Animated.View style={[{ maxWidth: '88%' }, animStyle]}>
        <View
          style={[styles.userBubble, { backgroundColor: colors.wash }]}
        >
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
                    <Image source={{ uri: att.preview_uri }} style={styles.sentAttThumb} />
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

          <Text selectable style={[styles.userText, { color: colors.ink }]}>{msg.content}</Text>
        </View>
        <Pressable accessibilityLabel="Message actions" hitSlop={7} style={{alignSelf:'flex-end',paddingHorizontal:10,paddingVertical:4}}
          onPress={()=>ref.current?.measureInWindow((_x,y)=>onLongPressMeasure(msg,y))}>
          <Text style={{color:colors.muted,letterSpacing:2}}>•••</Text>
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
  const [previewAttachment, setPreviewAttachment] = useState<CopilotUploadAttachment | null>(null);
  const [bubbleMenu, setBubbleMenu] = useState<{ msg: CopilotMessage; top: number } | null>(null);
  const [moreActionsMsg, setMoreActionsMsg] = useState<CopilotMessage | null>(null);
  const [dislikeMsgId, setDislikeMsgId] = useState<string | null>(null);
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
  const incoming = useRef(false);
  const lastRetapRef = useRef(centerRetapNonce);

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

  // Tab-entry subtle lift (+12 -> 0, opacity 0.2 -> 1 in 365ms E)
  const tabReveal = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (isFocused) {
      if (reduceMotion) {
        tabReveal.value = 1;
      } else {
        tabReveal.value = 0;
        tabReveal.value = withTiming(1, { duration: 365, easing: EASE_V12 });
      }
    }
  }, [isFocused, reduceMotion, tabReveal]);

  const contentRevealStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.8 * tabReveal.value,
    transform: [{ translateY: (1 - tabReveal.value) * 12 }],
  }));

  // Hydrate profile, recent threads, and V12 memory settings quietly in the background (NEVER blocks frame 1!)
  useEffect(() => {
    if (!isFocused || !user) return;
    let active = true;
    void fetchCopilotProfile(roleScope)
      .then((p) => {
        if (active && p) setActorProfile(p);
      })
      .catch(() => {});
    void fetchCopilotThreadsPage({ limit: 8 }, roleScope)
      .then((res) => {
        if (active) setThreads(res.items);
      })
      .catch(() => {});
    void fetchCopilotMemoriesV12(roleScope)
      .then((res) => {
        if (active) setMemorySettings(res.settings);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isFocused, user, roleScope, setActorProfile, setThreads, setMemorySettings]);

  // Center tab re-tap: scroll to latest if in conversation, or morph welcome sculpture +1!
  useEffect(() => {
    if (centerRetapNonce !== lastRetapRef.current) {
      lastRetapRef.current = centerRetapNonce;
      if (messages.length > 0) {
        scrollRef.current?.scrollToEnd({ animated: !reduceMotion });
      } else {
        setCloudMorphNonce((n) => n + 1);
      }
    }
  }, [centerRetapNonce, messages.length, reduceMotion]);

  const scrollToEndIfSticky = useCallback(() => {
    if (!nearBottomRef.current) return;
    setTimeout(() => {
      if(nearBottomRef.current)scrollRef.current?.scrollToEnd({ animated: !reduceMotion });
    }, 36);
  }, [reduceMotion]);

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
  const canSuggest = isFocused && memorySettings.allow_recall && !privateMode && memorySettings.allow_recent_context && !messages.length;
  useEffect(() => {
    let current = true;
    setIdeas([]);
    if (!canSuggest || !user) return;
    void fetchCopilotWelcome(roleScope, {refresh: false, examId})
      .then(data => {
        if (current && data.ok && data.source === 'ai') {
          setIdeas(data.starters.slice(0,3).map((item,i)=>({...item,key:'ai-'+i})));
        }
      }).catch(() => {});
    return () => { current = false; };
  }, [user, roleScope, examId, canSuggest, suggestionOffset, welcomeGreetingIndex]);

  const visibleSuggestions = canSuggest ? ideas : [];
  const lastContinuityThread: CopilotThread | null = useMemo(() => {
    if (privateMode || !memorySettings.allow_recent_context || resumePromptDismissed) return null;
    if (messages.length > 0 || attachments.length > 0) return null;
    return threads[0] ?? null;
  }, [privateMode, memorySettings.allow_recent_context, resumePromptDismissed, messages.length, attachments.length, threads]);

  const selectedToolMeta = useMemo(
    () => COPILOT_TOOLS.find((t) => t.id === selectedToolId) ?? null,
    [selectedToolId]
  );

  const sendGuard = useMemo(
    () => isCopilotSendBlocked(draftText, attachments, legacyAttachment),
    [draftText, attachments, legacyAttachment]
  );

  // Durable Upload Helper (Pick -> uploading % -> checking -> ready | failed)
  const startDurableUpload = useCallback(
    async (item: CopilotUploadAttachment) => {
      updateUploadAttachment(item.local_id, {
        state: 'uploading',
        progress: 12,
        error_message: undefined,
      });
      try {
        const res = await uploadCopilotFile(
          {
            filename: item.name,
            mime_type: item.mime_type,
            data_url: item.data_url,
            file_base64: item.file_base64,
            extracted_text: item.text,
            onProgress: (pct) => {
              updateUploadAttachment(item.local_id, { state: 'uploading', progress: pct });
            },
            onChecking: () => {
              updateUploadAttachment(item.local_id, { state: 'checking', progress: 100 });
            },
          },
          roleScope
        );
        updateUploadAttachment(item.local_id, {
          upload_id: res.upload_id,
          state: 'ready',
          progress: 100,
          size_bytes: res.size_bytes,
          expires_at: res.expires_at,
          error_message: undefined,
        });
      } catch (err: any) {
        updateUploadAttachment(item.local_id, {
          state: 'failed',
          progress: 0,
          error_message: err?.message || 'Upload failed. Tap retry.',
        });
      }
    },
    [roleScope, updateUploadAttachment]
  );

  const handlePickImage = async (fromCamera: boolean) => {
    if (attachments.length >= 5) {
      showToast('You can attach up to 5 files per message.');
      return;
    }
    try {
      const perm = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast(fromCamera ? 'Camera permission is required.' : 'Photo library permission is required.');
        return;
      }
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.72 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            base64: true,
            quality: 0.72,
          });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      const name = asset.fileName || `photo_${Date.now()}.jpg`;
      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = asset.base64 ? `data:${mime};base64,${asset.base64}` : undefined;
      const localItem: CopilotUploadAttachment = {
        local_id: generateClientUuid(),
        name,
        kind: 'image',
        mime_type: mime,
        size_bytes: asset.fileSize ?? (asset.base64 ? Math.round(asset.base64.length * 0.75) : 0),
        state: 'uploading',
        progress: 10,
        preview_uri: asset.uri,
        data_url: dataUrl,
      };
      addUploadAttachment(localItem);
      void startDurableUpload(localItem);
    } catch {
      showToast('Could not read image.');
    }
  };

  const handlePickFile = async () => {
    if (attachments.length >= 5) {
      showToast('You can attach up to 5 files per message.');
      return;
    }
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      const name = asset.name || `document_${Date.now()}.pdf`;
      const mime = asset.mimeType || 'application/octet-stream';
      const isImg = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name);
      const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);

      let b64 = '';
      if (Platform.OS !== 'web' && asset.uri) {
        b64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: 'base64' }).catch(() => '');
      }
      const localItem: CopilotUploadAttachment = {
        local_id: generateClientUuid(),
        name,
        kind: isImg ? 'image' : isPdf ? 'pdf' : 'document',
        mime_type: mime,
        size_bytes: asset.size ?? 0,
        state: 'uploading',
        progress: 10,
        preview_uri: isImg ? asset.uri : undefined,
        data_url: isImg && b64 ? `data:${mime};base64,${b64}` : undefined,
        file_base64: !isImg && b64 ? b64 : undefined,
      };
      addUploadAttachment(localItem);
      void startDurableUpload(localItem);
    } catch {
      showToast('Could not read selected file.');
    }
  };

  const handleRemoveAttachment = (localId: string) => {
    const found = attachments.find((a) => a.local_id === localId);
    removeUploadAttachment(localId);
    if (found?.upload_id) {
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
        content: lastMsg.content || 'Stopped before finishing.',
      });
    }
  };

  const historyRequest=useRef(0);
  const [opening,setOpening]=useState(false);
  const handleNewChat = () => {
    historyRequest.current++;
    setOpening(false);
    stopAudio();
    incoming.current=false;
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
    setDrawerOpen(false);setOpening(true);stopAudio();setShowJumpLatest(false);
    scrollRef.current?.scrollTo({y:0,animated:false});
    incoming.current=false;
    setUnread(false);
    if (isBusy) handleStopGeneration();
    try {
      const detail = await fetchCopilotThreadDetail(threadId, roleScope);
      if(request!==historyRequest.current)return;
      setActiveThread(detail.thread.id, detail.messages);
      setAnimatingReplyId(null);
      setFlyingMsgId(null);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      }, 60);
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
    if (isBusy || opening) return;

    // Enforce strict V12 attachment ready gate on ALL send paths (touch, IME, suggestions, tools, retry)
    const hasUnready = attachments.some((a) => a.state !== 'ready');
    if (hasUnready) {
      showToast('Wait for attachments to finish checking, or remove failed files before sending.');
      return;
    }

    const rawText = (opts?.overrideText ?? draftText).trim();
    const activeTool = opts?.overrideToolId !== undefined ? opts.overrideToolId : selectedToolId;
    const readyUploadIds = attachments
      .filter((a) => a.state === 'ready' && a.upload_id)
      .map((a) => a.upload_id!);

    if (!rawText && readyUploadIds.length === 0 && !legacyAttachment) {
      return;
    }

    // Retire yes/no choice pills on the originating assistant turn if triggered from Yes
    if (opts?.sourceChoiceMsgId) {
      updateMessage(opts.sourceChoiceMsgId, { choice_resolved: 'yes' });
    }

    Keyboard.dismiss();

    // V12 Client-side Accidental Credential Guard (blocks before dispatch & history!)
    if (detectAccidentalCredentialClient(rawText)) {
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
      scrollToEndIfSticky();
      return;
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    const displayContent = rawText || `Uploaded ${attachments.map((a) => a.name).join(', ')}`;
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
      tool_id: activeTool ?? undefined,
      quoted_text: currentQuote ?? undefined,
      reply_to_id: currentReplyTo ?? undefined,
      privacy: privateMode ? 'private' : 'standard',
      attachments_meta: sentAttachmentsMeta.length ? sentAttachmentsMeta : undefined,
      attachment_name: legacyAttachment?.name,
    });

    appendMessage({
      id: assistantMsgId,
      role: 'assistant',
      content: firstStage.label,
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

    if (!privateMode && memorySettings.allow_recent_context) {
      void recordTopicFromMessage(displayContent, roleScope, activeTool, activeThreadId ?? undefined);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    // 8-second silence waiting state (MOTION.md #34)
    const armWaitingTimer = () => {
      if (waitingTimerRef.current) clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = setTimeout(() => {
        updateMessage(assistantMsgId, { waiting_long: true });
      }, 8000);
    };
    armWaitingTimer();


    try {
      const historyPayload = messages
        .filter((m) => !m.is_streaming && m.content)
        .slice(-14)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendCopilotMessage(
        {
          message: rawText,
          thread_id: privateMode ? null : activeThreadId,
          tool_id: useWeb && !activeTool ? 'web' : activeTool,
          exam_id: examId ?? undefined,
          attachment_ids: readyUploadIds.length ? readyUploadIds : undefined,
          attachment_name: !readyUploadIds.length ? legacyAttachment?.name : undefined,
          attachment_kind: !readyUploadIds.length ? legacyAttachment?.kind : undefined,
          attachment_text: !readyUploadIds.length ? legacyAttachment?.text : undefined,
          attachment_base64: !readyUploadIds.length ? legacyAttachment?.file_base64 : undefined,
          attachment_images: !readyUploadIds.length ? legacyAttachment?.images : undefined,
          quoted_text: currentQuote,
          reply_to: currentReplyTo,
          choice_id: opts?.choiceId,
          client_turn_id: generateClientUuid(),
          privacy: privateMode ? 'private' : 'standard',
          web_search: useWeb,
          history: historyPayload,
          signal: controller.signal,
          onStatus: (label, meta) => {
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

      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }

      if (!privateMode && res.thread_id && res.thread_id !== activeThreadId) {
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
        error_code: res.error_code,
        sources: res.sources,
        tool_trace: res.tool_trace,
      });

      if (!privateMode) {
        void fetchCopilotThreadsPage({ limit: 8 }, roleScope)
          .then((r) => setThreads(r.items))
          .catch(() => {});
      }
    } catch (err: any) {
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
      abortRef.current = null;
      setIsBusy(false);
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
    if (current.activeThreadId !== activeThreadId || current.privateMode !== privateMode) return;
    const before = current.messages.find(m => m.id === params.msgId);
    if (!before) return;
    if (params.cardKind === 'patch') {
      const patch = before.question_patch;
      if (!patch || (params.undo
        ? patch.state !== 'applied' || !patch.undo_payload
        : patch.state !== 'pending' || patch.receipt)) return;
    }
    cardLock.current = true;
    setCardBusyKey(busyKey);
    const idem = params.idempotencyKey || (params.cardKind === 'patch'
      ? patchKey(activeThreadId, params.msgId, Boolean(params.undo))
      : generateClientUuid());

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
      if (current.accountScopeKey !== latest.accountScopeKey || current.activeThreadId !== latest.activeThreadId ||
        current.privateMode !== latest.privateMode) return;
      const targetMsg = latest.messages.find((m) => m.id === params.msgId);
      if (!targetMsg) return;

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
      if (current.accountScopeKey !== latest.accountScopeKey || current.activeThreadId !== latest.activeThreadId ||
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
        } else if (target?.proposal?.receipt?.operation_id === operationId) {
          updateMessage(msgId, {
            proposal: { ...target.proposal, receipt: res.receipt },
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

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const isNear = distFromBottom < (nearBottomRef.current ? 105 : 46);
    if(isNear)setUnread(false);
    nearBottomRef.current = isNear;
    if (messages.length > 0) {
      setShowJumpLatest(!isNear);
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
      setDraftText(tool.label);
    }
    inputRef.current?.focus();
  };

  const isCompactHeight = height <= 670;
  const isCompactWidth = width <= 354;
  const padH = isCompactWidth ? 16 : 22;
  const headlineSize = isCompactHeight ? 29 : Math.min(41, Math.max(32, Math.round(width * 0.094)));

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
          <Animated.View style={[{ flex: 1 }, contentRevealStyle]}>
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
              onLayout={e=>{viewport.current=e.nativeEvent.layout.height;}}
              onScrollBeginDrag={()=>{incoming.current=false;}}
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

                    const actions = [...proposals,msg.input_card,msg.plan_card,msg.question_patch].filter(Boolean);
                    const resolved = actions.length>0 && actions.every(a=>a?.state==='applied'||a?.state==='cancelled'||a?.state==='undone');
                    const promptOnly = resolved && /\b(?:confirm|review below|fill in|click|approve|tap|ready to)\b/i.test(msg.content);
                    return (
                      <View key={msg.id} style={styles.assistantTurn} onLayout={e=>{
                        if(!isLatestAssistant || msg.is_streaming || !incoming.current)return;
                        incoming.current=false;
                        const {height:h,y}=e.nativeEvent.layout;
                        if(viewport.current && h>viewport.current*.85){
                          setShowJumpLatest(true);
                          requestAnimationFrame(()=>scrollRef.current?.scrollTo({y:Math.max(0,y-18),animated:!reduceMotion}));
                        }else scrollToEndIfSticky();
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
                          <Animated.View entering={msg.id===animatingReplyId && !reduceMotion ? FadeInDown.duration(420).easing(Easing.out(Easing.cubic)).withInitialValues({opacity:0,transform:[{translateY:9}]}) : undefined} style={styles.replyBody}>
                            {msg.content && !promptOnly ? (
                              <View>
                              <CopilotMarkdown
                                text={msg.content}
                                onInternalRoute={(p) => {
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

                            {msg.learning_suggestion ? (
                              <CopilotLearningSuggestionCard
                                suggestion={msg.learning_suggestion}
                                decision={msg.learning_decision}
                                onAccept={() => {
                                  updateMessage(msg.id, { learning_decision: 'accepted' });
                                  void resolveCopilotLearningSuggestion(
                                    msg.learning_suggestion!.pattern_key,
                                    'accept',
                                    roleScope
                                  ).catch(() => {});
                                  showToast('Preference remembered');
                                }}
                                onDecline={() => {
                                  updateMessage(msg.id, { learning_decision: 'declined' });
                                  void resolveCopilotLearningSuggestion(
                                    msg.learning_suggestion!.pattern_key,
                                    'decline',
                                    roleScope
                                  ).catch(() => {});
                                }}
                              />
                            ) : null}

                            {/* V12.1 FollowupControls: Mode A cards or Mode B right-aligned [Yes] [No] pair */}
                            <FollowupControls
                              mode={msg.post_followups?.length?'cards':msg.followup_mode}
                              closingQuestion={msg.closing_question}
                              followups={msg.followups}
                              postFollowups={msg.post_followups}
                              choiceResolved={msg.choice_resolved}
                              disabled={!isLatestAssistant}
                              onPickPrompt={(prompt) => {
                                void handleSend({
                                  overrideText: prompt,
                                  sourceChoiceMsgId: msg.followup_mode === 'yes_no' ? msg.id : undefined,
                                });
                              }}
                              onDismissYesNo={() => {
                                // V12.1: Retire both Yes and No locally without sending affirmative text or writing
                                updateMessage(msg.id, { choice_resolved: 'no' });
                              }}
                            />

                            {/* Assistant action bar: Copy, Read aloud, More actions */}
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
                                  copyTextCrossPlatform(msg.content, () => showToast('Copied answer'))
                                }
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
                              <Pressable
                                onPress={() => setMoreActionsMsg(msg)}
                                accessibilityRole="button"
                                accessibilityLabel="More actions"
                                style={styles.responseIconBtn}
                              >
                                <Icon name="more" size={17} color={colors.muted} />
                              </Pressable>
                            </View>

                          </Animated.View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            {/* Jump to latest pill when user scrolled up */}
            {showJumpLatest && messages.length>0 && (
              <Animated.View entering={reduceMotion?undefined:FadeInDown.duration(190)} exiting={reduceMotion?undefined:FadeOut.duration(120)}
                style={{position:'absolute',bottom:10,alignSelf:'center'}}>
                <Pressable onPress={()=>{nearBottomRef.current=true;setUnread(false);setShowJumpLatest(false);scrollRef.current?.scrollToEnd({animated:!reduceMotion});}}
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
                        accessibilityLabel="Remove quote"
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
                        onPress={() => setPreviewAttachment(att)}
                        style={styles.assetThumbPress}
                      >
                        {att.kind === 'image' && (att.preview_uri || att.data_url) ? (
                          <Image
                            source={{ uri: att.preview_uri || att.data_url }}
                            style={styles.assetThumb}
                          />
                        ) : (
                          <View style={[styles.assetThumb, { backgroundColor: colors.paper }]}>
                            <Icon name={att.kind === 'image' ? 'image' : 'doc'} size={18} color={colors.ink} />
                          </View>
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => setPreviewAttachment(att)}
                        style={{ flex: 1, minWidth: 0 }}
                      >
                        <Text numberOfLines={1} style={[styles.assetName, { color: colors.ink }]}>
                          {att.name}
                        </Text>
                        <Text numberOfLines={1} style={[styles.assetState, { color: colors.muted }]}>
                          {att.state === 'uploading'
                            ? `Uploading ${att.progress}%`
                            : att.state === 'checking'
                            ? 'Checking file...'
                            : att.state === 'ready'
                            ? 'Ready'
                            : att.error_message || 'Upload failed'}
                        </Text>
                        {att.state === 'uploading' || att.state === 'checking' ? (
                          <View style={[styles.assetProgressTrack, { backgroundColor: colors.rule }]}>
                            <View
                              style={[
                                styles.assetProgressFill,
                                {
                                  backgroundColor: colors.ink,
                                  width: `${Math.max(8, att.progress)}%`,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </Pressable>

                      {att.state === 'failed' ? (
                        <Pressable
                          onPress={() => void startDurableUpload(att)}
                          hitSlop={6}
                          accessibilityLabel={`Retry ${att.name}`}
                          style={styles.assetActionBtn}
                        >
                          <Icon name="refresh" size={16} color={colors.ink} />
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={() => handleRemoveAttachment(att.local_id)}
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

              {/* Selected tool chip */}
              {selectedToolMeta && selectedToolMeta.id !== 'web' ? (
                <View style={styles.selectedToolRow}>
                  <View style={[styles.selectedToolChip, { backgroundColor: colors.wash }]}>
                    <Icon name={selectedToolMeta.icon} size={13} color={colors.ink} />
                    <Text style={[styles.selectedToolText, { color: colors.ink }]}>
                      {selectedToolMeta.label}
                    </Text>
                    <Pressable onPress={() => setSelectedToolId(null)} hitSlop={6}>
                      <Icon name="x" size={13} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <TextInput
                ref={inputRef}
                value={draftText}
                onChangeText={setDraftText}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                placeholder={webSearchEnabled ? 'Search the web...' : 'Ask Copilot...'}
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
                style={[styles.composerInput, { color: colors.ink }]}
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
                  <Text style={[styles.toolsPillText, { color: colors.ink }]}>Tools</Text>
                </Pressable>

                <View style={{ flex: 1 }} />

                {/* Web Search Globe Toggle */}
                <Pressable
                  onPress={() => setWebSearchEnabled(!webSearchEnabled)}
                  accessibilityRole="button"
                  accessibilityLabel="Search the web"
                  accessibilityState={{ selected: webSearchEnabled }}
                  style={[
                    webSearchEnabled ? styles.webPillActive : styles.toolCircleBtn,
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
                  {webSearchEnabled ? (
                    <Text style={[styles.toolsPillText, { color: colors.paper }]}>Web</Text>
                  ) : null}
                </Pressable>

                {/* Send / Stop button with strict V12 attachment guard */}
                <Pressable
                  onPress={() => {
                    incoming.current=false;
    setUnread(false);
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
      <CopilotChatsDrawer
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
        onPickCamera={() => void handlePickImage(true)}
        onPickPhotos={() => void handlePickImage(false)}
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

      <CopilotMemoryModal
        visible={memoryOpen}
        roleScope={roleScope}
        onClose={() => setMemoryOpen(false)}
      />

      <CopilotSavedPromptsModal
        visible={savedOpen}
        roleScope={roleScope}
        onClose={() => setSavedOpen(false)}
        onUsePrompt={(prompt) => {
          setDraftText(prompt);
          inputRef.current?.focus();
        }}
      />

      <CopilotPlaybookSheet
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
        onClose={() => setPreviewAttachment(null)}
        onRetry={(att) => void startDurableUpload(att)}
        onRemove={handleRemoveAttachment}
      />

      <CopilotBubbleMenuModal
        visible={Boolean(bubbleMenu)}
        msg={bubbleMenu?.msg ?? null}
        anchorTop={bubbleMenu?.top ?? 180}
        onClose={() => setBubbleMenu(null)}
        onCopy={(txt) => copyTextCrossPlatform(txt, () => showToast('Copied message'))}
        onReply={(m) => {
          setQuotedText(m.content.slice(0, 140), m.id);
          inputRef.current?.focus();
        }}
        onEditAsNew={(m) => {
          setDraftText(m.content);
          inputRef.current?.focus();
        }}
        onSavePrompt={(m) => {
          void saveCopilotPrompt(
            { title: m.content.slice(0, 42), prompt: m.content },
            roleScope
          )
            .then(() => showToast('Saved to prompts'))
            .catch(() => showToast('Could not save prompt'));
        }}
      />

      {/* Assistant More Actions bottom sheet (Reply, Retry, Helpful, Report issue) */}
      <BottomSheet visible={!!selection} onClose={()=>setSelection('')} title="Select text">
        <ScrollView style={{maxHeight:height*.55}}><Text selectable style={{color:colors.ink,fontSize:16,lineHeight:25,paddingBottom:24}}>{selection}</Text></ScrollView>
      </BottomSheet>
      <BottomSheet visible={!!dislikeMsgId} onClose={()=>setDislikeMsgId(null)} title="What went wrong?">
        {!!dislikeMsgId && <CopilotFeedbackCard busy={!!ratingId} onSubmit={(reasons,comment)=>{
          const m=messages.find(x=>x.id===dislikeMsgId);
          if(m) void rateReply(m,'down',reasons,comment);
        }} onSkip={()=>setDislikeMsgId(null)}/>}
      </BottomSheet>
      <BottomSheet
        visible={Boolean(moreActionsMsg)}
        onClose={() => setMoreActionsMsg(null)}
        title="Reply actions"
      >
        {moreActionsMsg ? (
          <View style={styles.moreSheetList}>
            <Pressable style={[styles.moreSheetRow,{borderBottomColor:colors.rule}]} onPress={()=>{copyTextCrossPlatform(moreActionsMsg.content,()=>showToast('Copied answer'));setMoreActionsMsg(null);}}>
              <Icon name="copy" size={18} color={colors.ink}/><Text style={[styles.moreSheetText,{color:colors.ink}]}>Copy answer</Text>
            </Pressable>
            <Pressable style={[styles.moreSheetRow,{borderBottomColor:colors.rule}]} onPress={()=>{const text=moreActionsMsg.content;setMoreActionsMsg(null);setTimeout(()=>setSelection(text),260);}}>
              <Icon name="edit" size={18} color={colors.ink}/><Text style={[styles.moreSheetText,{color:colors.ink}]}>Select text</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const m = moreActionsMsg;
                setMoreActionsMsg(null);
                setQuotedText(m.content.slice(0, 140), m.id);
                inputRef.current?.focus();
              }}
              style={[styles.moreSheetRow, { borderBottomColor: colors.rule }]}
            >
              <Icon name="undo" size={18} color={colors.ink} />
              <Text style={[styles.moreSheetText, { color: colors.ink }]}>Reply to this</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const idx = messages.findIndex((x) => x.id === moreActionsMsg.id);
                const prevUser = idx > 0 ? messages[idx - 1] : null;
                setMoreActionsMsg(null);
                if (prevUser?.role === 'user') {
                  void handleSend({ overrideText: prevUser.content });
                }
              }}
              style={[styles.moreSheetRow, { borderBottomColor: colors.rule }]}
            >
              <Icon name="refresh" size={18} color={colors.ink} />
              <Text style={[styles.moreSheetText, { color: colors.ink }]}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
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
    marginTop: 6,
    marginBottom: 24,
  },
  userBubble: {
    borderTopLeftRadius: 23,
    borderTopRightRadius: 23,
    borderBottomLeftRadius: 23,
    borderBottomRightRadius: 5,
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
  responseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  responseIconBtn: {
    width: 38,
    height: 38,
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
    borderRadius: 27,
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
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedToolRow: {
    flexDirection: 'row',
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  selectedToolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  selectedToolText: {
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
  moreSheetList: {
    gap: 2,
  },
  moreSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 50,
    borderBottomWidth: 1,
  },
  moreSheetText: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
  },
});
