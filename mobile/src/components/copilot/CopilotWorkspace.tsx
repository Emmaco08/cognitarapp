import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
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
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  CopilotMessage,
  CopilotProposal,
  dismissCopilotCard,
  executeCopilotAction,
  fetchCopilotProfile,
  fetchCopilotWelcome,
  saveCopilotPrompt,
  sendCopilotFeedback,
  sendCopilotMessage,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
import {
  COPILOT_TOOLS,
  getCopilotGreeting,
  getCopilotHeadlines,
  rankCopilotTopics,
  useCopilotStore,
} from '../../stores/copilotStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { formatGreetingName } from '../../utils/rbac';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Icon,
  Tag,
  TourTarget,
} from '../ui';
import { CopilotParticles } from '../art/CopilotParticles';
import type { CopilotShape } from '../art/particleMath';
import { setNextNavIntent } from '../../motion/navigationIntent';
import {
  EASE_BROWSER,
  EASE_JS,
  RiseView,
  sampleOffsets,
  SealView,
  StaggerItem,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { CopilotMarkdown } from './CopilotMarkdown';
import {
  CopilotFeedbackCard,
  FollowupControls,
  MemoryEventsStrip,
  PlanCardView,
  PrintableCardView,
  ProposedActionCard,
  QuestionPatchCard,
  QuickFormCard,
  ThumbDownIcon,
  ThumbUpIcon,
  VisualBlocksView,
} from './CopilotCards';
import { CopilotPlaybookSheet } from './CopilotSubScreens';
import { CopilotWorkStage, resolveWorkPlan, shapeForServerStatus } from './CopilotWorkPlanner';

interface SendHandoffOrigin {
  msgId: string;
  composerTop: number;
  cloudCenterX?: number;
  cloudCenterY?: number;
}

interface FloatingMenuState {
  msg: CopilotMessage;
  anchorTop: number;
}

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

/** Outgoing user bubble that flies upward from composer top over 490ms JS (conversation.js line 178) */
function FlyingUserBubble({
  msg,
  originComposerTop,
  onLongPressMeasure,
}: {
  msg: CopilotMessage;
  originComposerTop: number | null;
  onLongPressMeasure: (msg: CopilotMessage, topY: number) => void;
}) {
  const { colors, reduceMotion } = useTheme();
  const ref = useRef<View>(null);
  const shouldFly = originComposerTop !== null && !reduceMotion;
  const startDy = shouldFly ? Math.max(120, originComposerTop - 104) : 0;

  const progress = useSharedValue(shouldFly ? 0 : 1);

  useEffect(() => {
    if (!shouldFly) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: V11_DURATIONS.copilotBubbleFly,
      easing: EASE_JS,
    });
  }, [shouldFly, progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: 0.2 + 0.8 * p,
      transform: [
        { translateY: (1 - p) * startDy },
        { scale: 0.89 + 0.11 * p },
      ],
    };
  });

  return (
    <View ref={ref} collapsable={false} style={{ alignSelf: 'flex-end', maxWidth: '87%', zIndex: 3 }}>
      <Animated.View style={animStyle}>
        <Pressable
          delayLongPress={V11_DURATIONS.copilotHoldMs}
          onLongPress={() => {
            ref.current?.measureInWindow((_x, y) => {
              onLongPressMeasure(msg, y);
            });
          }}
          style={[styles.userBubble, { backgroundColor: colors.wash, maxWidth: '100%' }]}
        >
          {msg.quoted_text ? (
            <View style={[styles.quotedInline, { borderLeftColor: colors.muted }]}>
              <Icon name="undo" size={14} color={colors.muted} />
              <Text numberOfLines={2} style={[styles.quotedInlineText, { color: colors.muted }]}>
                {msg.quoted_text}
              </Text>
            </View>
          ) : null}
          {msg.attachment_name ? (
            <Tag label={msg.attachment_name} style={{ marginBottom: 6 }} />
          ) : null}
          <Text style={[styles.userText, { color: colors.ink }]}>{msg.content}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Small working particle cloud flying from the welcome cloud center over 590ms JS */
function FlyingWorkCloud({
  originX,
  originY,
  shape,
  paused,
}: {
  originX?: number;
  originY?: number;
  shape: CopilotShape;
  paused: boolean;
}) {
  const { reduceMotion, edge } = useTheme();
  const hasOrigin = originX !== undefined && originY !== undefined && !reduceMotion;
  const targetCenterX = edge + 38.5;
  const targetCenterY = 186;
  const startDx = hasOrigin ? (originX ?? targetCenterX) - targetCenterX : 0;
  const startDy = hasOrigin ? (originY ?? targetCenterY) - targetCenterY : 0;

  const progress = useSharedValue(hasOrigin ? 0 : 1);

  useEffect(() => {
    if (!hasOrigin) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: V11_DURATIONS.copilotCanvasFly,
      easing: EASE_JS,
    });
  }, [hasOrigin, progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: 0.55 + 0.45 * p,
      transform: [
        { translateX: (1 - p) * startDx },
        { translateY: (1 - p) * startDy },
        { scale: 2.7 - 1.7 * p },
      ],
    };
  });

  return (
    <View collapsable={false} style={{ zIndex: 4, overflow: 'visible' }}>
      <Animated.View style={animStyle}>
        <CopilotParticles small shape={shape} width={77} height={77} paused={paused} />
      </Animated.View>
    </View>
  );
}

function WorkProgressSegment({ lit }: { lit: boolean }) {
  const { colors, reduceMotion } = useTheme();
  const op = useSharedValue(lit ? 1 : 0.28);

  useEffect(() => {
    if (reduceMotion) {
      op.value = lit ? 1 : 0.28;
      return;
    }
    op.value = withTiming(lit ? 1 : 0.28, { duration: 380, easing: EASE_BROWSER });
  }, [lit, reduceMotion, op]);

  const animStyle = useAnimatedStyle(() => ({ opacity: op.value }));

  return (
    <Animated.View
      style={[
        styles.workBar,
        { backgroundColor: lit ? colors.ink : colors.muted },
        animStyle,
      ]}
    />
  );
}

/** Exact V11 anchored floating contextual messageMenu */
function CopilotMessageMenu({
  menuState,
  onClose,
  onCopy,
  onReply,
  onEdit,
  onSavePrompt,
  onAskAgain,
}: {
  menuState: FloatingMenuState | null;
  onClose: () => void;
  onCopy: (text: string) => void;
  onReply: (text: string) => void;
  onEdit: (text: string) => void;
  onSavePrompt: (text: string) => void;
  onAskAgain: () => void;
}) {
  const { colors, width, height, reduceMotion } = useTheme();
  const [panelH, setPanelH] = useState(260);
  const bgOp = useSharedValue(0);
  const prog = useSharedValue(0);

  useEffect(() => {
    if (!menuState) return;
    if (reduceMotion) {
      bgOp.value = 1;
      prog.value = 1;
      return;
    }
    bgOp.value = 0;
    prog.value = 0;
    bgOp.value = withTiming(1, { duration: 200, easing: EASE_BROWSER });
    prog.value = withTiming(1, { duration: V11_DURATIONS.copilotContextMenu, easing: EASE_JS });
  }, [menuState, reduceMotion, bgOp, prog]);

  const bgAnim = useAnimatedStyle(() => ({ opacity: bgOp.value }));
  const cardAnim = useAnimatedStyle(() => {
    const p = prog.value;
    const sc = sampleOffsets(p, [0, 0.7, 1], [0.89, 1.018, 1]);
    return {
      opacity: p,
      transform: [{ scale: sc }],
    };
  });

  if (!menuState) return null;
  const { msg, anchorTop } = menuState;
  const isUser = msg.role === 'user';
  const clampedTop = Math.max(12, Math.min(anchorTop - 12, height - panelH - 20));
  const menuW = Math.min(248, width * 0.79);

  const actions: Array<{ icon: string; label: string; onPress: () => void }> = [
    { icon: 'copy', label: 'Copy text', onPress: () => onCopy(msg.content) },
    { icon: 'undo', label: 'Reply', onPress: () => onReply(msg.content.slice(0, 140)) },
    ...(isUser
      ? [
          { icon: 'edit', label: 'Edit & resend', onPress: () => onEdit(msg.content) },
          { icon: 'star', label: 'Save prompt', onPress: () => onSavePrompt(msg.content) },
        ]
      : [
          { icon: 'star', label: 'Save prompt', onPress: () => onSavePrompt(msg.content.slice(0, 160)) },
          { icon: 'refresh', label: 'Ask again', onPress: () => onAskAgain() },
        ]),
  ];

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.menuOverlayRoot}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: 'rgba(0,0,0,0.28)',
              ...(Platform.OS === 'web'
                ? ({ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' } as any)
                : {}),
            },
            bgAnim,
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 40) setPanelH(h);
          }}
          style={[
            styles.floatingMenuCard,
            {
              width: menuW,
              top: clampedTop,
              backgroundColor: colors.paper,
              borderColor: colors.rule,
              ...(isUser ? { right: 18 } : { left: 18 }),
            },
            cardAnim,
          ]}
        >
          <View style={[styles.floatingMenuExcerptWrap, { borderBottomColor: colors.rule }]}>
            <Text numberOfLines={2} style={[styles.floatingMenuExcerpt, { color: colors.muted }]}>
              {msg.content.length > 88 ? `${msg.content.slice(0, 88)}...` : msg.content}
            </Text>
          </View>
          {actions.map((act) => (
            <Pressable
              key={act.label}
              onPress={() => {
                onClose();
                act.onPress();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.floatingMenuBtn,
                pressed ? { backgroundColor: colors.wash } : null,
              ]}
            >
              <Icon name={act.icon} size={18} color={colors.ink} />
              <Text style={[styles.floatingMenuBtnText, { color: colors.ink }]}>{act.label}</Text>
            </Pressable>
          ))}
        </Animated.View>
      </View>
    </Modal>
  );
}

export const CopilotWorkspace: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { colors, edge, width, height, reduceMotion, isAppActive, isShortHeight, isCompactWidth } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const topicLog = useCopilotStore((s) => s.topicLog);
  const activeThreadId = useCopilotStore((s) => s.activeThreadId);
  const messages = useCopilotStore((s) => s.messages);
  const actorProfile = useCopilotStore((s) => s.actorProfile);
  const aiWelcome = useCopilotStore((s) => s.aiWelcome);
  const aiWelcomeLoading = useCopilotStore((s) => s.aiWelcomeLoading);
  const aiWelcomeNeedsRefresh = useCopilotStore((s) => s.aiWelcomeNeedsRefresh);
  const draftText = useCopilotStore((s) => s.draftText);
  const selectedToolId = useCopilotStore((s) => s.selectedToolId);
  const attachment = useCopilotStore((s) => s.attachment);
  const quotedText = useCopilotStore((s) => s.quotedText);
  const isBusy = useCopilotStore((s) => s.isBusy);

  const setDraftText = useCopilotStore((s) => s.setDraftText);
  const setSelectedToolId = useCopilotStore((s) => s.setSelectedToolId);
  const setAttachment = useCopilotStore((s) => s.setAttachment);
  const setQuotedText = useCopilotStore((s) => s.setQuotedText);
  const setIsBusy = useCopilotStore((s) => s.setIsBusy);
  const setActorProfile = useCopilotStore((s) => s.setActorProfile);
  const setAiWelcome = useCopilotStore((s) => s.setAiWelcome);
  const setAiWelcomeLoading = useCopilotStore((s) => s.setAiWelcomeLoading);
  const markAiWelcomeNeedsRefresh = useCopilotStore((s) => s.markAiWelcomeNeedsRefresh);
  const appendMessage = useCopilotStore((s) => s.appendMessage);
  const updateMessage = useCopilotStore((s) => s.updateMessage);
  const setActiveThread = useCopilotStore((s) => s.setActiveThread);
  const recordTopicFromMessage = useCopilotStore((s) => s.recordTopicFromMessage);
  const startNewChat = useCopilotStore((s) => s.startNewChat);

  const [inputFocused, setInputFocused] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [executingKey, setExecutingKey] = useState<string | null>(null);
  const [workStages, setWorkStages] = useState<CopilotWorkStage[]>([{ shape: 'robot', label: 'Thinking...' }]);
  const [workStep, setWorkStep] = useState(0);
  const [liveStatus, setLiveStatus] = useState<{ shape: CopilotShape; label: string; count: number } | null>(null);
  const [menuState, setMenuState] = useState<FloatingMenuState | null>(null);
  const [freshReplyId, setFreshReplyId] = useState<string | null>(null);
  const [writingDoneMap, setWritingDoneMap] = useState<Record<string, boolean>>({});
  const [particlesReady, setParticlesReady] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [dislikeOpenId, setDislikeOpenId] = useState<string | null>(null);
  const [dislikeBusy, setDislikeBusy] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [welcomeGenCount, setWelcomeGenCount] = useState(0);

  const accountScopeKey = user
    ? `${user.school_code || ''}|${user.role || ''}|${user.username || ''}`
    : '';

  const scrollRef = useRef<ScrollView>(null);
  const welcomeCloudRef = useRef<View>(null);
  const askBoxRef = useRef<View>(null);
  const assistantTurnRefs = useRef<Record<string, View | null>>({});
  const sendOriginRef = useRef<SendHandoffOrigin | null>(null);
  const cachedComposerTopRef = useRef<number | null>(null);
  const cachedWelcomeCenterRef = useRef<{ x: number; y: number } | null>(null);
  const requestSeqRef = useRef(0);
  const welcomeReqRef = useRef(0);

  // Defer particle canvas mount by 1 animation frame so tapping the Copilot tab paints immediately (<16ms)
  useEffect(() => {
    if (!isFocused) return;
    if (particlesReady) return;
    const raf = requestAnimationFrame(() => setParticlesReady(true));
    return () => cancelAnimationFrame(raf);
  }, [isFocused, particlesReady]);

  // Strict multi-account isolation: abort in-flight streams and wipe local UI state on account switch
  useEffect(() => {
    requestSeqRef.current += 1;
    welcomeReqRef.current += 1;
    sendOriginRef.current = null;
    setFreshReplyId(null);
    setWritingDoneMap({});
    setLiveStatus(null);
    setMenuState(null);
    setDislikeOpenId(null);
    setPlusMenuOpen(false);
    setPlaybookOpen(false);
    setCopiedMsgId(null);
  }, [accountScopeKey]);

  // Hydrate Copilot actor profile (exams, CE exams, school classes) for question patch picker
  useEffect(() => {
    if (!isFocused || !user) return;
    let active = true;
    fetchCopilotProfile(roleScope)
      .then((prof) => {
        if (active && prof) setActorProfile(prof);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isFocused, roleScope, accountScopeKey, setActorProfile]);

  // Track keyboard state cleanly so askWrap padding tightens with zero bottom gap on Android
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, () => {
      setKeyboardOpen(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const s2 = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  const welcomeProg = useSharedValue(reduceMotion ? 1 : 0);
  const showingWelcome = messages.length === 0 && !isBusy;

  // Entrance anim runs only when transitioning into welcome (NOT on every bottom-tab revisit -> zero blink!)
  useEffect(() => {
    if (!showingWelcome) return;
    if (reduceMotion) {
      welcomeProg.value = 1;
      return;
    }
    welcomeProg.value = 0;
    welcomeProg.value = withTiming(1, {
      duration: V11_DURATIONS.copilotWelcome,
      easing: EASE_JS,
    });
  }, [showingWelcome, reduceMotion, welcomeProg]);

  const welcomeAnimStyle = useAnimatedStyle(() => {
    const p = welcomeProg.value;
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 26 }, { scale: 0.95 + 0.05 * p }],
    };
  });

  const headlineOpacity = useSharedValue(1);
  const headlineY = useSharedValue(0);
  const refreshRot = useSharedValue(0);

  const loadAiWelcome = async (forceRefresh: boolean) => {
    if (!user) return;
    const reqId = ++welcomeReqRef.current;
    setAiWelcomeLoading(true);
    try {
      const res = await fetchCopilotWelcome(roleScope, { refresh: forceRefresh });
      if (welcomeReqRef.current !== reqId) return;
      if (res && (res.headline_prefix || res.starters.length > 0)) {
        setAiWelcome({
          greeting_lead: res.greeting_lead,
          greeting_name: res.greeting_name,
          headline_prefix: res.headline_prefix,
          headline_accent: res.headline_accent,
          starters: res.starters,
          source: res.source,
          fetched_at: Date.now(),
        });
        setWelcomeGenCount((c) => c + 1);
        if (!reduceMotion && forceRefresh) {
          headlineOpacity.value = 0;
          headlineY.value = 8;
          headlineOpacity.value = withTiming(1, { duration: 320, easing: EASE_JS });
          headlineY.value = withTiming(0, { duration: 320, easing: EASE_JS });
        }
      }
    } catch {
      // Keep existing welcome or clean fallback silently
    } finally {
      if (welcomeReqRef.current === reqId) {
        setAiWelcomeLoading(false);
      }
    }
  };

  // Load AI-personalized welcome ONCE when missing, OR refresh ONLY after a chat/action completes when back on New Chat (NEVER while viewing!)
  useEffect(() => {
    if (!isFocused || !user || !showingWelcome) return;
    if (!aiWelcome && !aiWelcomeLoading) {
      void loadAiWelcome(false);
    } else if (aiWelcome && aiWelcomeNeedsRefresh && !aiWelcomeLoading) {
      void loadAiWelcome(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, showingWelcome, accountScopeKey, aiWelcomeNeedsRefresh]);

  const basePath = roleScope === 'teacher' ? '/(teacher)' : '/(admin)';
  const greetingDisplayName = formatGreetingName(user?.full_name, roleScope);
  const recentKeys = useMemo(() => topicLog.map((t) => t.key), [topicLog]);
  const rankedTopics = useMemo(
    () => rankCopilotTopics(roleScope, recentKeys),
    [roleScope, recentKeys]
  );

  const visibleSuggestions = useMemo(() => {
    if (aiWelcome && aiWelcome.starters.length > 0) {
      return aiWelcome.starters.slice(0, 4).map((s, idx) => ({
        key: `ai-${idx}-${s.label}`,
        icon: s.icon || 'spark',
        label: s.label,
        prompt: s.prompt,
      }));
    }
    return rankedTopics.slice(0, 4).map((t) => ({
      key: t.key,
      icon: t.icon,
      label: t.label,
      prompt: t.prompt,
    }));
  }, [aiWelcome, rankedTopics]);

  const fallbackHeadlines = useMemo(
    () => getCopilotHeadlines(roleScope, recentKeys[0]),
    [roleScope, recentKeys]
  );

  // Slash command live suggestions when typing `/...`
  const slashMatches = useMemo(() => {
    if (!draftText.startsWith('/')) return [];
    const needle = draftText.slice(1).trim().toLowerCase();
    return COPILOT_TOOLS.filter(
      (t) =>
        t.roles.includes(roleScope) &&
        (!needle ||
          t.id.toLowerCase().includes(needle) ||
          t.label.toLowerCase().includes(needle) ||
          t.description.toLowerCase().includes(needle))
    ).slice(0, 5);
  }, [draftText, roleScope]);

  // Gently advance fallback work stage ONLY if server hasn't streamed live status yet AND plan has >1 stage
  useEffect(() => {
    if (!isBusy) {
      setWorkStep(0);
      setLiveStatus(null);
      return;
    }
    if (liveStatus || workStages.length <= 1) return;
    const t1 = setTimeout(() => setWorkStep(1), 1100);
    const t2 = workStages.length > 2 ? setTimeout(() => setWorkStep(2), 2400) : null;
    return () => {
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [isBusy, liveStatus, workStages.length]);

  const headlineAnimStyle = useAnimatedStyle(() => ({
    opacity: headlineOpacity.value,
    transform: [{ translateY: headlineY.value }],
  }));

  const refreshIconAnim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${refreshRot.value}deg` }],
  }));

  const activeGreetingText = useMemo(() => {
    if (aiWelcome?.greeting_lead) {
      const lead = aiWelcome.greeting_lead.replace(/,\s*$/, '');
      const name = aiWelcome.greeting_name || greetingDisplayName;
      return `${lead}, ${name}`;
    }
    return getCopilotGreeting(user?.full_name || '', new Date().getHours(), roleScope);
  }, [aiWelcome, greetingDisplayName, user?.full_name, roleScope]);

  const activeHeadline = useMemo(() => {
    if (aiWelcome?.headline_prefix || aiWelcome?.headline_accent) {
      const prefix = (aiWelcome.headline_prefix || '').trim();
      const accent = (aiWelcome.headline_accent || '').trim();
      return {
        prefix: prefix ? `${prefix} ` : '',
        accent,
      };
    }
    return fallbackHeadlines[0];
  }, [aiWelcome, fallbackHeadlines]);

  const activeTool = COPILOT_TOOLS.find((t) => t.id === selectedToolId);

  const scrollToEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion }), 110);
  };

  const invalidateSchoolData = () => {
    markAiWelcomeNeedsRefresh(true);
    queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
    queryClient.invalidateQueries({ queryKey: ['admin-exams'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-students'] });
    queryClient.invalidateQueries({ queryKey: ['admin-ce'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-ce'] });
    queryClient.invalidateQueries({ queryKey: ['school-settings'] });
    queryClient.invalidateQueries({ queryKey: ['admin-control'] });
    fetchCopilotProfile(roleScope)
      .then((prof) => {
        if (prof) setActorProfile(prof);
      })
      .catch(() => {});
  };

  const handleInternalRoute = (href: string) => {
    if (/^https?:\/\//i.test(href)) {
      Linking.openURL(href).catch(() => {});
      return;
    }
    const target = mapPortalHrefToMobileRoute(href, roleScope);
    if (target) {
      setNextNavIntent('push');
      router.push(target as any);
    }
  };

  const handleRotateSuggestions = () => {
    if (aiWelcomeLoading) return;
    if (!reduceMotion) {
      refreshRot.value = withSequence(
        withTiming(-240, { duration: 1 }),
        withTiming(0, { duration: 540, easing: EASE_JS })
      );
    }
    void loadAiWelcome(true);
  };

  const handleAttachFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'text/*',
          'application/json',
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'image/png',
          'image/jpeg',
          'image/webp',
        ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.name || 'upload';
      const lower = name.toLowerCase();
      const isImage = /\.(png|jpe?g|webp)$/i.test(lower) || String(asset.mimeType || '').startsWith('image/');
      const isPdf = lower.endsWith('.pdf') || asset.mimeType === 'application/pdf';
      const isPlainText = /\.(txt|csv|json|md)$/i.test(lower);

      if (Platform.OS === 'web') {
        const resp = await fetch(asset.uri);
        if (isPlainText) {
          const text = await resp.text();
          setAttachment({ name, kind: 'document', text: text.slice(0, 20000), size_bytes: asset.size });
        } else {
          const blob = await resp.blob();
          const dataUrl: string = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
          if (isImage) {
            setAttachment({ name, kind: 'image', images: [dataUrl], size_bytes: asset.size });
          } else {
            const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            setAttachment({ name, kind: isPdf ? 'pdf' : 'document', file_base64: b64, size_bytes: asset.size });
          }
        }
      } else if (asset.uri) {
        if (isPlainText) {
          const textContent = await FileSystem.readAsStringAsync(asset.uri).catch(() => '');
          setAttachment({ name, kind: 'document', text: textContent.slice(0, 20000), size_bytes: asset.size });
        } else {
          const b64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          }).catch(() => '');
          if (isImage) {
            const mime = lower.endsWith('.png')
              ? 'image/png'
              : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
            setAttachment({
              name,
              kind: 'image',
              images: b64 ? [`data:${mime};base64,${b64}`] : [],
              size_bytes: asset.size,
            });
          } else {
            setAttachment({
              name,
              kind: isPdf ? 'pdf' : 'document',
              file_base64: b64,
              size_bytes: asset.size,
            });
          }
        }
      }
      showToast(`Attached ${name}`);
    } catch {
      showToast('Could not attach file.');
    }
  };

  const handleAttachImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission is required to attach an image.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.78,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.fileName || `photo_${Date.now()}.jpg`;
      const mime = asset.mimeType || (name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
      let dataUrl = asset.base64 ? `data:${mime};base64,${asset.base64}` : '';
      if (!dataUrl && asset.uri) {
        if (Platform.OS === 'web') {
          const resp = await fetch(asset.uri);
          const blob = await resp.blob();
          dataUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
        } else {
          const b64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          }).catch(() => '');
          if (b64) dataUrl = `data:${mime};base64,${b64}`;
        }
      }
      if (!dataUrl) {
        showToast('Could not read selected image.');
        return;
      }
      setAttachment({
        name,
        kind: 'image',
        images: [dataUrl],
        size_bytes: asset.fileSize,
      });
      showToast(`Attached ${name}`);
    } catch {
      showToast('Could not attach photo.');
    }
  };

  const handleSend = async (overrideText?: string, overrideToolId?: string) => {
    let text = (overrideText ?? draftText).trim();
    const toolId = overrideToolId ?? selectedToolId;
    if (!text && attachment) {
      text =
        attachment.kind === 'image'
          ? 'Extract questions from the attached image.'
          : 'Extract questions from the attached file.';
    }
    if (!text || isBusy) return;

    // Handle natural "yes" / "no" typed response to an active yes_no closing question
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (
      !overrideText &&
      lastAssistant?.followup_mode === 'yes_no' &&
      lastAssistant.followups &&
      lastAssistant.followups.length > 0
    ) {
      if (/^(no|nope|nah|not now|cancel)[!.,\s]*$/i.test(text)) {
        updateMessage(lastAssistant.id, { followup_mode: 'none', followups: [] });
        setDraftText('');
        showToast('Okay, skipped.');
        return;
      }
      if (/^(yes|yeah|yep|sure|ok|okay|please do|go ahead)[!.,\s]*$/i.test(text)) {
        text = lastAssistant.followups[0].prompt || text;
        updateMessage(lastAssistant.id, { followup_mode: 'none' });
      }
    }

    const composerTop = cachedComposerTopRef.current ?? Math.max(420, height - 180);
    const cloudCenter = showingWelcome
      ? (cachedWelcomeCenterRef.current ?? { x: width / 2, y: isShortHeight ? 168 : 214 })
      : null;

    const currentAttachment = attachment;
    const currentQuote = quotedText;

    // Dynamic prompt-aware work plan (never canned 3-step copy on "hi"!)
    const plannedStages = resolveWorkPlan(text, toolId, Boolean(currentAttachment), roleScope);
    setWorkStages(plannedStages);
    setWorkStep(0);
    setLiveStatus(null);

    const userMsgId = `u-${Date.now()}`;
    sendOriginRef.current = {
      msgId: userMsgId,
      composerTop,
      cloudCenterX: cloudCenter?.x,
      cloudCenterY: cloudCenter?.y,
    };

    const recentHistory = messages
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }))
      .filter((m) => m.content.trim().length > 0);

    appendMessage({
      id: userMsgId,
      role: 'user',
      content: text,
      tool_id: toolId ?? undefined,
      attachment_name: currentAttachment?.name,
      quoted_text: currentQuote ?? undefined,
    });

    setDraftText('');
    setAttachment(null);
    setQuotedText(null);
    setSelectedToolId(null);
    setIsBusy(true);
    scrollToEnd();

    const seq = ++requestSeqRef.current;

    try {
      const res = await sendCopilotMessage(
        {
          message: text,
          thread_id: activeThreadId,
          tool_id: toolId,
          attachment_name: currentAttachment?.name ?? null,
          attachment_kind: currentAttachment?.kind,
          attachment_text: currentAttachment?.text ?? null,
          attachment_base64: currentAttachment?.file_base64 ?? null,
          attachment_images: currentAttachment?.images,
          quoted_text: currentQuote ?? null,
          history: recentHistory,
          use_agent: true,
          onStatus: (label) => {
            if (requestSeqRef.current !== seq) return;
            const shape = shapeForServerStatus(label);
            setLiveStatus((prev) => ({
              shape,
              label: label.replace(/\.+$/, ''),
              count: (prev?.count ?? 0) + 1,
            }));
          },
        },
        roleScope
      );

      if (requestSeqRef.current !== seq) return;

      if (res.thread_id) {
        setActiveThread(res.thread_id);
      }

      const replyId = res.message_id || `a-${Date.now()}`;
      setFreshReplyId(replyId);
      setWritingDoneMap((prev) => ({
        ...prev,
        [replyId]: !(res.reply || '').trim().length || reduceMotion,
      }));
      appendMessage({
        id: replyId,
        role: 'assistant',
        content: res.reply,
        proposal: res.proposal ?? null,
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
        sources: res.sources,
        tool_trace: res.tool_trace,
      });

      markAiWelcomeNeedsRefresh(true);
      await recordTopicFromMessage(text, roleScope, toolId, res.thread_id ?? activeThreadId ?? undefined);
      scrollToEnd();
    } catch (err: any) {
      if (requestSeqRef.current !== seq) return;
      const errId = `err-${Date.now()}`;
      setFreshReplyId(errId);
      setWritingDoneMap((prev) => ({ ...prev, [errId]: true }));
      appendMessage({
        id: errId,
        role: 'assistant',
        content: err?.message || 'Unable to reach Copilot right now. Please try again.',
      });
    } finally {
      if (requestSeqRef.current === seq) {
        setIsBusy(false);
        setLiveStatus(null);
      }
    }
  };

  const handleSubmitQuickForm = async (msg: CopilotMessage, values: Record<string, unknown>) => {
    if (!msg.input_card || executingKey) return;
    const key = `form:${msg.id}`;
    setExecutingKey(key);
    try {
      const res = await executeCopilotAction(
        {
          action_type: msg.input_card.action_type,
          action_payload: values,
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'input_card',
          confirmed: true,
        },
        roleScope
      );
      updateMessage(msg.id, {
        input_card: {
          ...msg.input_card,
          state: 'applied',
          result_message: res.summary,
          undo_payload: res.undo_payload ?? null,
        },
        post_followups: res.post_followups && res.post_followups.length ? res.post_followups : msg.post_followups,
      });
      invalidateSchoolData();
      showToast(res.summary || 'Saved');
    } catch (err: any) {
      showToast(err?.message || 'Could not complete form.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleUndoQuickForm = async (msg: CopilotMessage) => {
    if (!msg.input_card?.undo_payload || executingKey) return;
    setExecutingKey(`form:${msg.id}`);
    try {
      const res = await executeCopilotAction(
        {
          action_type: msg.input_card.action_type,
          action_payload: {},
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'input_card',
          undo: true,
          undo_payload: msg.input_card.undo_payload,
          confirmed: true,
        },
        roleScope
      );
      updateMessage(msg.id, {
        input_card: { ...msg.input_card, state: 'undone', result_message: res.summary },
      });
      invalidateSchoolData();
      showToast(res.summary || 'Undone');
    } catch (err: any) {
      showToast(err?.message || 'Could not undo.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleApproveProposal = async (msg: CopilotMessage, proposal: CopilotProposal, actionIndex: number) => {
    if (executingKey) return;
    const key = `act:${msg.id}:${actionIndex}`;
    setExecutingKey(key);
    try {
      const res = await executeCopilotAction(
        {
          action_type: proposal.action_type,
          action_payload: proposal.payload,
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'action',
          action_index: actionIndex,
          confirmed: true,
        },
        roleScope
      );
      const updatedProp: CopilotProposal = {
        ...proposal,
        executed: true,
        state: 'applied',
        result_summary: res.summary || 'Action completed.',
        undo_payload: res.undo_payload ?? null,
        href: res.href ?? proposal.href,
      };
      const list = msg.proposed_actions?.length ? [...msg.proposed_actions] : [proposal];
      list[actionIndex] = updatedProp;
      updateMessage(msg.id, {
        proposal: actionIndex === 0 ? updatedProp : msg.proposal,
        proposed_actions: list,
        post_followups: res.post_followups && res.post_followups.length ? res.post_followups : msg.post_followups,
      });
      invalidateSchoolData();
      showToast(res.summary || 'Action applied');
    } catch (err: any) {
      showToast(err?.message || 'Could not execute action.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleUndoProposal = async (msg: CopilotMessage, proposal: CopilotProposal, actionIndex: number) => {
    if (!proposal.undo_payload || executingKey) return;
    setExecutingKey(`act:${msg.id}:${actionIndex}`);
    try {
      const res = await executeCopilotAction(
        {
          action_type: proposal.action_type,
          action_payload: proposal.payload,
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'action',
          action_index: actionIndex,
          undo: true,
          undo_payload: proposal.undo_payload,
          confirmed: true,
        },
        roleScope
      );
      const updatedProp: CopilotProposal = {
        ...proposal,
        executed: false,
        state: 'undone',
        result_summary: res.summary || 'Undone.',
      };
      const list = msg.proposed_actions?.length ? [...msg.proposed_actions] : [proposal];
      list[actionIndex] = updatedProp;
      updateMessage(msg.id, {
        proposal: actionIndex === 0 ? updatedProp : msg.proposal,
        proposed_actions: list,
      });
      invalidateSchoolData();
      showToast(res.summary || 'Undone');
    } catch (err: any) {
      showToast(err?.message || 'Could not undo action.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleExecutePlan = async (msg: CopilotMessage) => {
    if (!msg.plan_card || executingKey) return;
    setExecutingKey(`plan:${msg.id}`);
    try {
      const res = await executeCopilotAction(
        {
          action_type: 'execute_plan',
          action_payload: {
            title: msg.plan_card.title,
            steps: msg.plan_card.steps,
          },
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'plan_card',
          confirmed: true,
        },
        roleScope
      );
      updateMessage(msg.id, {
        plan_card: {
          ...msg.plan_card,
          state: 'applied',
          result_message: res.summary,
          undo_payload: res.undo_payload ?? null,
          steps: msg.plan_card.steps.map((s) => ({ ...s, status: 'done' })),
        },
        post_followups: res.post_followups && res.post_followups.length ? res.post_followups : msg.post_followups,
      });
      invalidateSchoolData();
      showToast(res.summary || 'Plan complete');
    } catch (err: any) {
      showToast(err?.message || 'Could not run plan.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleApplyPatch = async (
    msg: CopilotMessage,
    params: Record<string, unknown>,
    actionType: string
  ) => {
    if (!msg.question_patch || executingKey) return;
    setExecutingKey(`patch:${msg.id}`);
    try {
      const res = await executeCopilotAction(
        {
          action_type: actionType,
          action_payload: params,
          thread_id: activeThreadId,
          message_id: msg.id,
          card_kind: 'patch',
          confirmed: true,
        },
        roleScope
      );
      updateMessage(msg.id, {
        question_patch: {
          ...msg.question_patch,
          state: 'applied',
          result_message: res.summary,
          undo_payload: res.undo_payload ?? null,
        },
        post_followups: res.post_followups && res.post_followups.length ? res.post_followups : msg.post_followups,
      });
      invalidateSchoolData();
      showToast(res.summary || 'Questions added');
    } catch (err: any) {
      showToast(err?.message || 'Could not add questions.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleFeedback = async (msg: CopilotMessage, rating: 'up' | 'down') => {
    const nextRating = msg.feedback === rating ? null : rating;
    updateMessage(msg.id, { feedback: nextRating });
    if (nextRating === 'down') {
      setDislikeOpenId(msg.id);
    } else if (dislikeOpenId === msg.id) {
      setDislikeOpenId(null);
    }
    try {
      await sendCopilotFeedback(
        {
          message_id: msg.id,
          thread_id: activeThreadId ?? undefined,
          rating: nextRating ?? '',
        },
        roleScope
      );
      if (nextRating === 'up') showToast('Marked helpful');
      else if (nextRating === null) showToast('Feedback cleared');
    } catch {
      // Quietly keep UI state
    }
  };

  const handleSubmitDislikeDetails = async (
    msg: CopilotMessage,
    reasons: string[],
    comment: string
  ) => {
    setDislikeBusy(true);
    try {
      await sendCopilotFeedback(
        {
          message_id: msg.id,
          thread_id: activeThreadId ?? undefined,
          rating: 'down',
          reasons,
          comment,
        },
        roleScope
      );
      setDislikeOpenId(null);
      showToast('Thanks for your feedback');
    } catch {
      setDislikeOpenId(null);
      showToast('Feedback saved');
    } finally {
      setDislikeBusy(false);
    }
  };

  const handleCopy = async (content: string, msgId?: string) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        await Share.share({ message: content });
      }
      if (msgId) {
        setCopiedMsgId(msgId);
        setTimeout(() => {
          setCopiedMsgId((cur) => (cur === msgId ? null : cur));
        }, 1800);
      }
      showToast('Copied');
    } catch {
      showToast('Copied');
    }
  };

  const handleShare = async (content: string) => {
    try {
      await Share.share({ message: content });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleRegenerateFor = (assistantIndex: number) => {
    if (isBusy) return;
    for (let i = assistantIndex - 1; i >= 0; i--) {
      const m = messages[i];
      if (m && m.role === 'user' && m.content.trim()) {
        handleSend(m.content, m.tool_id);
        return;
      }
    }
  };

  const handleSavePrompt = async (content: string) => {
    try {
      await saveCopilotPrompt(
        {
          title: content.slice(0, 42),
          prompt: content,
        },
        roleScope
      );
      showToast('Prompt saved');
    } catch {
      showToast('Could not save prompt right now.');
    }
  };

  const openMenuAt = (msg: CopilotMessage, topY: number) => {
    setMenuState({ msg, anchorTop: topY > 0 ? topY : 220 });
  };

  const fallbackStage = workStages[Math.min(workStep, workStages.length - 1)] ?? {
    shape: 'robot' as CopilotShape,
    label: 'Thinking...',
  };
  const activeWorkShape = liveStatus?.shape ?? fallbackStage.shape;
  const activeWorkLabel = liveStatus?.label ?? fallbackStage.label;
  const workSegmentCount = liveStatus ? Math.min(3, Math.max(1, liveStatus.count)) : workStages.length;
  const litSegmentIndex = liveStatus ? Math.min(workSegmentCount - 1, liveStatus.count - 1) : workStep;

  const Container = Platform.OS === 'ios' ? KeyboardAvoidingView : View;
  const containerExtraProps = Platform.OS === 'ios' ? { behavior: 'padding' as const } : {};

  return (
    <Container
      style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}
      {...containerExtraProps}
    >
      {/* Top Bar (.aiBar) */}
      <View style={[styles.topBar, { paddingHorizontal: Math.max(14, edge - 4) }]}>
        <CircleButton
          icon="sidebar"
          size={42}
          iconSize={23}
          transparent
          accessibilityLabel="Chat menu"
          onPress={() => {
            setNextNavIntent('copilot-library');
            router.push(`${basePath}/copilot-library` as any);
          }}
        />
        <RiseView y={15} duration={V11_DURATIONS.topTitle} curve="css" triggerKey={isFocused ? 1 : 0}>
          <Text style={[styles.topTitle, { color: colors.ink }]}>Copilot</Text>
        </RiseView>
        <CircleButton
          icon="edit"
          size={42}
          iconSize={23}
          transparent
          accessibilityLabel="New chat"
          onPress={() => {
            requestSeqRef.current += 1;
            sendOriginRef.current = null;
            setFreshReplyId(null);
            setLiveStatus(null);
            startNewChat();
          }}
        />
      </View>

      {/* Main Content */}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: edge },
          messages.length === 0 ? styles.welcomeScroll : null,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {showingWelcome ? (
          <Animated.View
            style={[
              styles.welcomeWrap,
              isShortHeight ? { gap: 10 } : null,
              welcomeAnimStyle,
            ]}
          >
            <View
              ref={welcomeCloudRef}
              collapsable={false}
              onLayout={() => {
                welcomeCloudRef.current?.measureInWindow((x, y, w, h) => {
                  if (w > 0 && h > 0) {
                    cachedWelcomeCenterRef.current = { x: x + w / 2, y: y + h / 2 };
                  }
                });
              }}
              style={{ width: '100%', alignItems: 'center' }}
            >
              {particlesReady ? (
                <CopilotParticles
                  height={isShortHeight ? 127 : 196}
                  paused={!isFocused || !isAppActive}
                />
              ) : (
                <View style={{ height: isShortHeight ? 127 : 196, width: '100%' }} />
              )}
            </View>

            <View style={styles.helloBox}>
              <Text numberOfLines={1} style={[styles.greetingSmall, { color: colors.muted }]}>
                {activeGreetingText}
              </Text>
              <Animated.View style={headlineAnimStyle}>
                {aiWelcomeLoading && !aiWelcome ? (
                  <View style={{ alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <View
                      style={{
                        width: 196,
                        height: 28,
                        borderRadius: 10,
                        backgroundColor: colors.wash,
                      }}
                    />
                    <View
                      style={{
                        width: 146,
                        height: 26,
                        borderRadius: 10,
                        backgroundColor: colors.wash,
                      }}
                    />
                  </View>
                ) : (
                  <Text
                    style={[
                      styles.headline,
                      isShortHeight ? { fontSize: 28, lineHeight: 34 } : null,
                      { color: colors.ink },
                    ]}
                  >
                    {activeHeadline.prefix}
                    <Text style={[styles.headlineAccent, isShortHeight ? { fontSize: 31 } : null]}>
                      {activeHeadline.accent}
                    </Text>
                  </Text>
                )}
              </Animated.View>
            </View>

            <View style={styles.smartTasks}>
              <View style={styles.pickHead}>
                <Text style={[styles.pickLabel, { color: colors.muted }]}>
                  {aiWelcome?.source === 'ai'
                    ? 'Tailored to your recent activity'
                    : 'Suggested for you'}
                </Text>
                <Pressable
                  onPress={handleRotateSuggestions}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh personalized suggestions"
                  style={styles.refreshBtn}
                >
                  <Animated.View style={refreshIconAnim}>
                    <Icon name="refresh" size={16} color={colors.muted} />
                  </Animated.View>
                </Pressable>
              </View>

              <View style={styles.startersGrid}>
                {aiWelcomeLoading && !aiWelcome
                  ? [0, 1, 2, 3].map((slot) => (
                      <View
                        key={`skel-${slot}`}
                        style={[
                          styles.starterBtn,
                          {
                            width: '48.5%',
                            flexGrow: 1,
                            backgroundColor: colors.wash,
                            borderColor: 'transparent',
                            opacity: 0.72,
                          },
                          isShortHeight ? { minHeight: 48 } : null,
                        ]}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 9,
                            backgroundColor: colors.shade,
                          }}
                        />
                        <View
                          style={{
                            flex: 1,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: colors.shade,
                          }}
                        />
                      </View>
                    ))
                  : visibleSuggestions.map((topic, idx) => (
                      <StaggerItem
                        key={`${topic.key}-${welcomeGenCount}`}
                        family="starter"
                        index={idx}
                        triggerKey={welcomeGenCount}
                        style={{ width: '48.5%', flexGrow: 1 }}
                      >
                        <Pressable
                          onPress={() => handleSend(topic.prompt || topic.label)}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.starterBtn,
                            { width: '100%' },
                            isShortHeight ? { minHeight: 48 } : null,
                            isCompactWidth ? { paddingHorizontal: 9, gap: 6 } : null,
                            {
                              backgroundColor: pressed ? colors.paper : colors.wash,
                              borderColor: pressed ? colors.ink : 'transparent',
                            },
                          ]}
                        >
                          <Icon name={topic.icon} size={18} color={colors.ink} strokeWidth={1.7} />
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.starterText,
                              isCompactWidth ? { fontSize: 12 } : null,
                              { color: colors.ink },
                            ]}
                          >
                            {topic.label}
                          </Text>
                        </Pressable>
                      </StaggerItem>
                    ))}
              </View>
            </View>
          </Animated.View>
        ) : (
          <View style={[styles.threadList, { overflow: 'visible' }]}>
            {messages.map((msg, msgIdx) => {
              if (msg.role === 'user') {
                const origin = sendOriginRef.current;
                const originTop =
                  origin && origin.msgId === msg.id ? origin.composerTop : null;
                return (
                  <FlyingUserBubble
                    key={msg.id}
                    msg={msg}
                    originComposerTop={originTop}
                    onLongPressMeasure={openMenuAt}
                  />
                );
              }

              const isFresh = freshReplyId === msg.id;
              const isLastTurn = msgIdx === messages.length - 1;
              const hasProse = msg.content.trim().length > 0;
              const isWritingDone = !isFresh || !hasProse || Boolean(writingDoneMap[msg.id]);
              const proposals = msg.proposed_actions?.length
                ? msg.proposed_actions
                : msg.proposal
                ? [msg.proposal]
                : [];
              const hasWebSourcesBlock = Boolean(
                msg.visual_blocks?.some((b) => b.type === 'web_sources')
              );

              let childSeq = 0;

              return (
                <View
                  key={msg.id}
                  ref={(node) => {
                    assistantTurnRefs.current[msg.id] = node;
                  }}
                  collapsable={false}
                >
                  <Pressable
                    delayLongPress={V11_DURATIONS.copilotHoldMs}
                    onLongPress={() => {
                      const target = assistantTurnRefs.current[msg.id];
                      if (target) {
                        target.measureInWindow((_x, y) => openMenuAt(msg, y));
                      } else {
                        openMenuAt(msg, 220);
                      }
                    }}
                    style={styles.assistantTurn}
                  >
                    {hasProse ? (
                      <CopilotMarkdown
                        text={msg.content}
                        animate={isFresh}
                        onInternalRoute={handleInternalRoute}
                        onWritingProgress={isLastTurn ? scrollToEnd : undefined}
                        onWritingComplete={() => {
                          setWritingDoneMap((prev) => (prev[msg.id] ? prev : { ...prev, [msg.id]: true }));
                          if (isLastTurn) scrollToEnd();
                        }}
                      />
                    ) : null}

                    {isWritingDone && msg.memory_events && msg.memory_events.length > 0 ? (
                      <MemoryEventsStrip events={msg.memory_events} />
                    ) : null}

                    {isWritingDone && msg.visual_blocks && msg.visual_blocks.length > 0 ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <VisualBlocksView blocks={msg.visual_blocks} />
                      </StaggerItem>
                    ) : null}

                    {isWritingDone && !hasWebSourcesBlock && msg.sources && msg.sources.length > 0 ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <View style={styles.sourcesWrap}>
                          {msg.sources.slice(0, 4).map((src, idx) => (
                            <Pressable
                              key={idx}
                              onPress={() => Linking.openURL(src.url).catch(() => {})}
                            >
                              <Tag label={src.title} />
                            </Pressable>
                          ))}
                        </View>
                      </StaggerItem>
                    ) : null}

                    {isWritingDone && msg.printable_card ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <PrintableCardView card={msg.printable_card} onNotify={showToast} />
                      </StaggerItem>
                    ) : null}

                    {/* Quick Form (input_card: Add teacher, Add student, Create CE, etc.) */}
                    {isWritingDone && msg.input_card ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <QuickFormCard
                          card={msg.input_card}
                          busy={executingKey === `form:${msg.id}`}
                          onSubmit={(vals) => handleSubmitQuickForm(msg, vals)}
                          onCancel={() => {
                            updateMessage(msg.id, {
                              input_card: { ...msg.input_card!, state: 'cancelled' },
                            });
                            dismissCopilotCard({ message_id: msg.id, card_kind: 'input_card' }, roleScope).catch(() => {});
                          }}
                          onUndo={() => handleUndoQuickForm(msg)}
                        />
                      </StaggerItem>
                    ) : null}

                    {/* Multi-step Plan Card (plan_card) */}
                    {isWritingDone && msg.plan_card ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <PlanCardView
                          plan={msg.plan_card}
                          busy={executingKey === `plan:${msg.id}`}
                          isFocused={isFocused}
                          onExecute={() => handleExecutePlan(msg)}
                          onDiscard={() => {
                            updateMessage(msg.id, {
                              plan_card: { ...msg.plan_card!, state: 'cancelled' },
                            });
                            dismissCopilotCard({ message_id: msg.id, card_kind: 'plan' }, roleScope).catch(() => {});
                          }}
                          onUndo={async () => {
                            if (!msg.plan_card?.undo_payload) return;
                            setExecutingKey(`plan:${msg.id}`);
                            try {
                              const res = await executeCopilotAction(
                                {
                                  action_type: 'execute_plan',
                                  action_payload: {},
                                  thread_id: activeThreadId,
                                  message_id: msg.id,
                                  card_kind: 'plan_card',
                                  undo: true,
                                  undo_payload: msg.plan_card.undo_payload,
                                  confirmed: true,
                                },
                                roleScope
                              );
                              updateMessage(msg.id, {
                                plan_card: { ...msg.plan_card, state: 'undone', result_message: res.summary },
                              });
                              invalidateSchoolData();
                              showToast(res.summary || 'Plan undone');
                            } catch (err: any) {
                              showToast(err?.message || 'Could not undo plan.');
                            } finally {
                              setExecutingKey(null);
                            }
                          }}
                        />
                      </StaggerItem>
                    ) : null}

                    {/* Question Patch / Common Entrance Question Picker */}
                    {isWritingDone && msg.question_patch ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <QuestionPatchCard
                          patch={msg.question_patch}
                          profile={actorProfile}
                          roleScope={roleScope}
                          busy={executingKey === `patch:${msg.id}`}
                          onApply={(params, actType) => handleApplyPatch(msg, params, actType)}
                          onDiscard={() => {
                            updateMessage(msg.id, {
                              question_patch: { ...msg.question_patch!, state: 'cancelled' },
                            });
                            dismissCopilotCard({ message_id: msg.id, card_kind: 'patch' }, roleScope).catch(() => {});
                          }}
                          onUndo={async () => {
                            if (!msg.question_patch?.undo_payload) return;
                            setExecutingKey(`patch:${msg.id}`);
                            try {
                              const actType =
                                msg.question_patch.target_exam_kind === 'ce_exam' || roleScope === 'admin'
                                  ? 'insert_ce_questions'
                                  : 'insert_questions_to_exam';
                              const res = await executeCopilotAction(
                                {
                                  action_type: actType,
                                  action_payload: {},
                                  thread_id: activeThreadId,
                                  message_id: msg.id,
                                  card_kind: 'patch',
                                  undo: true,
                                  undo_payload: msg.question_patch.undo_payload,
                                  confirmed: true,
                                },
                                roleScope
                              );
                              updateMessage(msg.id, {
                                question_patch: {
                                  ...msg.question_patch,
                                  state: 'undone',
                                  result_message: res.summary,
                                },
                              });
                              invalidateSchoolData();
                              showToast(res.summary || 'Questions removed');
                            } catch (err: any) {
                              showToast(err?.message || 'Could not undo.');
                            } finally {
                              setExecutingKey(null);
                            }
                          }}
                        />
                      </StaggerItem>
                    ) : null}

                    {/* Proposed Actions */}
                    {isWritingDone &&
                      proposals.map((prop, pIdx) => (
                        <StaggerItem key={`prop-${pIdx}`} family="copilotReply" index={childSeq++} disabled={!isFresh}>
                          <ProposedActionCard
                            proposal={prop}
                            busy={executingKey === `act:${msg.id}:${pIdx}`}
                            onApprove={() => handleApproveProposal(msg, prop, pIdx)}
                            onDiscard={() => {
                              const list = proposals.map((p, i) =>
                                i === pIdx ? { ...p, state: 'cancelled' as const } : p
                              );
                              updateMessage(msg.id, {
                                proposal: pIdx === 0 ? list[0] : msg.proposal,
                                proposed_actions: list,
                              });
                              dismissCopilotCard(
                                { message_id: msg.id, card_kind: 'action', action_index: pIdx },
                                roleScope
                              ).catch(() => {});
                            }}
                            onUndo={() => handleUndoProposal(msg, prop, pIdx)}
                            onOpenRoute={handleInternalRoute}
                          />
                        </StaggerItem>
                      ))}

                    {/* Yes/No Prompt or Follow-up Suggestion Pills (glides in smoothly right after writing completes) */}
                    {isWritingDone && isLastTurn && !isBusy ? (
                      <FollowupControls
                        mode={msg.followup_mode}
                        closingQuestion={msg.closing_question}
                        followups={msg.followups}
                        postFollowups={msg.post_followups}
                        onPickPrompt={(prompt) => {
                          updateMessage(msg.id, { followup_mode: 'none', followups: [], post_followups: [] });
                          handleSend(prompt);
                        }}
                        onDismissYesNo={() => {
                          updateMessage(msg.id, { followup_mode: 'none', followups: [] });
                        }}
                      />
                    ) : null}

                    {/* Portal-Parity Reply Action Row: Thumbs Up, Thumbs Down, Regenerate, Copy, Share, More */}
                    {isWritingDone ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <View style={styles.responseBar}>
                          <Pressable
                            onPress={() => handleFeedback(msg, 'up')}
                            accessibilityRole="button"
                            accessibilityLabel="Helpful"
                            accessibilityState={{ selected: msg.feedback === 'up' }}
                            style={({ pressed }) => [
                              msg.feedback === 'up' ? styles.responsePillActive : styles.responseBtn,
                              msg.feedback === 'up'
                                ? { backgroundColor: colors.ink }
                                : pressed
                                ? { backgroundColor: colors.shade }
                                : null,
                            ]}
                          >
                            <ThumbUpIcon
                              size={15}
                              color={msg.feedback === 'up' ? colors.paper : colors.muted}
                              filled={msg.feedback === 'up'}
                            />
                            {msg.feedback === 'up' ? (
                              <Text style={[styles.responsePillText, { color: colors.paper }]}>Liked</Text>
                            ) : null}
                          </Pressable>

                          <Pressable
                            onPress={() => handleFeedback(msg, 'down')}
                            accessibilityRole="button"
                            accessibilityLabel="Not helpful"
                            accessibilityState={{ selected: msg.feedback === 'down' }}
                            style={({ pressed }) => [
                              msg.feedback === 'down' ? styles.responsePillActive : styles.responseBtn,
                              msg.feedback === 'down'
                                ? { backgroundColor: colors.ink }
                                : pressed
                                ? { backgroundColor: colors.shade }
                                : null,
                            ]}
                          >
                            <ThumbDownIcon
                              size={15}
                              color={msg.feedback === 'down' ? colors.paper : colors.muted}
                              filled={msg.feedback === 'down'}
                            />
                            {msg.feedback === 'down' ? (
                              <Text style={[styles.responsePillText, { color: colors.paper }]}>Disliked</Text>
                            ) : null}
                          </Pressable>

                          <Pressable
                            onPress={() => handleRegenerateFor(msgIdx)}
                            accessibilityRole="button"
                            accessibilityLabel="Regenerate response"
                            style={({ pressed }) => [
                              styles.responseBtn,
                              pressed ? { backgroundColor: colors.shade } : null,
                            ]}
                          >
                            <Icon name="refresh" size={16} color={colors.muted} />
                          </Pressable>

                          <Pressable
                            onPress={() => handleCopy(msg.content, msg.id)}
                            accessibilityRole="button"
                            accessibilityLabel="Copy reply"
                            style={({ pressed }) => [
                              styles.responseBtn,
                              pressed ? { backgroundColor: colors.shade } : null,
                            ]}
                          >
                            <Icon
                              name={copiedMsgId === msg.id ? 'check' : 'copy'}
                              size={16}
                              color={copiedMsgId === msg.id ? colors.ink : colors.muted}
                            />
                          </Pressable>

                          <Pressable
                            onPress={() => handleShare(msg.content)}
                            accessibilityRole="button"
                            accessibilityLabel="Share reply"
                            style={({ pressed }) => [
                              styles.responseBtn,
                              pressed ? { backgroundColor: colors.shade } : null,
                            ]}
                          >
                            <Icon name="external" size={16} color={colors.muted} />
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              const target = assistantTurnRefs.current[msg.id];
                              if (target) {
                                target.measureInWindow((_x, y) => openMenuAt(msg, y));
                              } else {
                                openMenuAt(msg, 220);
                              }
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="More actions"
                            style={({ pressed }) => [
                              styles.responseBtn,
                              pressed ? { backgroundColor: colors.shade } : null,
                            ]}
                          >
                            <Icon name="more" size={16} color={colors.muted} />
                          </Pressable>
                        </View>

                        {dislikeOpenId === msg.id ? (
                          <CopilotFeedbackCard
                            busy={dislikeBusy}
                            onSubmit={(reasons, comment) =>
                              handleSubmitDislikeDetails(msg, reasons, comment)
                            }
                            onSkip={() => setDislikeOpenId(null)}
                          />
                        ) : null}
                      </StaggerItem>
                    ) : null}
                  </Pressable>
                </View>
              );
            })}

            {isBusy ? (
              <View style={[styles.aiWorking, { overflow: 'visible' }]}>
                <FlyingWorkCloud
                  originX={sendOriginRef.current?.cloudCenterX}
                  originY={sendOriginRef.current?.cloudCenterY}
                  shape={activeWorkShape}
                  paused={!isFocused || !isAppActive}
                />
                <View style={styles.workStatus}>
                  <RiseView y={6} duration={280} curve="js" triggerKey={activeWorkLabel}>
                    <Text style={[styles.workLabel, { color: colors.ink }]}>
                      {activeWorkLabel}
                    </Text>
                  </RiseView>
                  {workSegmentCount > 1 ? (
                    <View style={styles.workBars}>
                      {Array.from({ length: workSegmentCount }).map((_, idx) => (
                        <WorkProgressSegment key={idx} lit={idx <= litSegmentIndex} />
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Live Slash-Command Palette above Composer */}
      {slashMatches.length > 0 ? (
        <View
          style={[
            styles.slashTray,
            { backgroundColor: colors.paper, borderColor: colors.rule, marginHorizontal: 14 },
          ]}
        >
          {slashMatches.map((tool) => (
            <Pressable
              key={tool.id}
              onPress={() => {
                setSelectedToolId(tool.id);
                setDraftText('');
              }}
              style={({ pressed }) => [
                styles.slashRow,
                { backgroundColor: pressed ? colors.wash : 'transparent' },
              ]}
            >
              <Icon name={tool.icon} size={16} color={colors.ink} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.slashTitle, { color: colors.ink }]}>
                  /{tool.id} · {tool.label}
                </Text>
                <Text numberOfLines={1} style={[styles.slashSub, { color: colors.muted }]}>
                  {tool.description}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Bottom Ask Box Composer */}
      <View
        ref={askBoxRef}
        collapsable={false}
        onLayout={() => {
          askBoxRef.current?.measureInWindow((_x, y) => {
            if (y > 0) cachedComposerTopRef.current = y;
          });
        }}
        style={[
          styles.askWrap,
          {
            backgroundColor: colors.paper,
            paddingBottom: keyboardOpen ? 8 : 19,
          },
        ]}
      >
        <TourTarget id="copilot.askBox">
          <View
            style={[
              styles.askBox,
              {
                backgroundColor: inputFocused ? colors.paper : colors.wash,
                borderColor: inputFocused ? colors.rule : 'transparent',
              },
            ]}
          >
            {quotedText ? (
              <View style={[styles.quotedInline, { borderLeftColor: colors.muted, marginHorizontal: 6, marginTop: 10 }]}>
                <Icon name="undo" size={15} color={colors.muted} />
                <Text numberOfLines={1} style={[styles.quotedInlineText, { color: colors.ink, flex: 1 }]}>
                  {quotedText}
                </Text>
                <Pressable onPress={() => setQuotedText(null)} accessibilityLabel="Remove reply">
                  <Icon name="x" size={15} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}

            {attachment ? (
              <View style={[styles.inlineChip, { backgroundColor: colors.paper }]}>
                <Icon name="file-plus" size={14} color={colors.ink} />
                <Text numberOfLines={1} style={[styles.inlineChipText, { color: colors.ink }]}>
                  {attachment.name}
                </Text>
                <Pressable onPress={() => setAttachment(null)} accessibilityLabel="Remove file">
                  <Icon name="x" size={15} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}

            {activeTool ? (
              <View style={[styles.inlineChip, { backgroundColor: colors.paper }]}>
                <Icon name={activeTool.icon} size={14} color={colors.ink} />
                <Text numberOfLines={1} style={[styles.inlineChipText, { color: colors.ink }]}>
                  /{activeTool.id} · {activeTool.label}
                </Text>
                <Pressable onPress={() => setSelectedToolId(null)} accessibilityLabel="Clear tool">
                  <Icon name="x" size={15} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}

            <TextInput
              value={draftText}
              onChangeText={setDraftText}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder="Ask Copilot..."
              placeholderTextColor={colors.placeholder}
              multiline
              maxLength={3000}
              style={[styles.askInput, { color: colors.ink }]}
              testID="copilot-input"
            />

            <View style={styles.composerRow}>
              <Pressable
                onPress={() => setPlusMenuOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="More Copilot options"
                testID="copilot-plus-btn"
                style={({ pressed }) => [
                  styles.outlinedCircle,
                  {
                    borderColor: selectedToolId === 'web' ? colors.ink : colors.rule,
                    backgroundColor: selectedToolId === 'web' ? colors.wash : 'transparent',
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Icon name="plus" size={18} color={colors.ink} />
              </Pressable>

              <Pressable
                onPress={() => {
                  setNextNavIntent('copilot-toolbox');
                  router.push(`${basePath}/copilot-toolbox` as any);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.toolPick,
                  { borderColor: colors.rule, opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Icon name="sliders" size={17} color={colors.ink} />
                <Text style={[styles.toolBtnText, { color: colors.ink }]}>Tools</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setNextNavIntent('copilot-library');
                  router.push(`${basePath}/copilot-library` as any);
                }}
                accessibilityRole="button"
                accessibilityLabel="Chat history"
                style={({ pressed }) => [
                  styles.recentChatBtn,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Icon name="clock" size={18} color={colors.ink} />
              </Pressable>

              <SealView duration={400} triggerKey={isBusy ? 'stop' : 'send'}>
                <Pressable
                  onPress={() => {
                    if (isBusy) {
                      requestSeqRef.current += 1;
                      setIsBusy(false);
                      setLiveStatus(null);
                    } else {
                      handleSend();
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={isBusy ? 'Stop generating' : 'Send message'}
                  testID="copilot-send-btn"
                  style={({ pressed }) => [
                    styles.sendBtn,
                    {
                      backgroundColor: colors.ink,
                      transform: [{ scale: pressed ? 0.93 : 1 }],
                    },
                  ]}
                >
                  <View style={!isBusy ? styles.upArrow : undefined}>
                    <Icon
                      name={isBusy ? 'stop' : 'arrow-right'}
                      size={18}
                      color={colors.paper}
                    />
                  </View>
                </Pressable>
              </SealView>
            </View>
          </View>
        </TourTarget>
      </View>

      {/* Portal-Parity + Composer Action Sheet */}
      <BottomSheet
        visible={plusMenuOpen}
        title="Copilot actions"
        medallionIcon="sparkle"
        adminSeal={roleScope === 'admin'}
        onClose={() => setPlusMenuOpen(false)}
      >
        <Deck>
          <Cell
            icon="upload"
            title="Attach document"
            subtitle="PDF, Word (.docx), CSV, or text file"
            onPress={() => {
              setPlusMenuOpen(false);
              handleAttachFile();
            }}
          />
          <Cell
            icon="file-plus"
            title="Attach photo"
            subtitle="Scan a handwritten or printed question paper"
            borderTop
            onPress={() => {
              setPlusMenuOpen(false);
              handleAttachImage();
            }}
          />
          <Cell
            icon="search"
            title={selectedToolId === 'web' ? 'Disable live web search' : 'Search the live web (/web)'}
            subtitle="Pull current syllabus updates, news, and sources"
            right={selectedToolId === 'web' ? <Tag label="On" filled /> : undefined}
            borderTop
            onPress={() => {
              setSelectedToolId(selectedToolId === 'web' ? null : 'web');
              setPlusMenuOpen(false);
              showToast(selectedToolId === 'web' ? 'Web search off' : 'Web search enabled');
            }}
          />
          <Cell
            icon="sliders"
            title="Quick workflows & commands"
            subtitle="Browse all slash tools for your role"
            borderTop
            onPress={() => {
              setPlusMenuOpen(false);
              setNextNavIntent('copilot-toolbox');
              router.push(`${basePath}/copilot-toolbox` as any);
            }}
          />
          <Cell
            icon="star"
            title="Saved prompts"
            subtitle="Reuse your favourite prompts"
            borderTop
            onPress={() => {
              setPlusMenuOpen(false);
              setNextNavIntent('push');
              router.push(`${basePath}/copilot-favorites` as any);
            }}
          />
          <Cell
            icon="book"
            title="School style playbook"
            subtitle={roleScope === 'admin' ? 'Manage school-wide AI rules' : 'View school AI guidelines'}
            borderTop
            onPress={() => {
              setPlusMenuOpen(false);
              setPlaybookOpen(true);
            }}
          />
          <Cell
            icon="settings"
            title="Memory & preferences"
            subtitle="Standing instructions Copilot remembers"
            borderTop
            onPress={() => {
              setPlusMenuOpen(false);
              setNextNavIntent('push');
              router.push(`${basePath}/copilot-memory` as any);
            }}
          />
        </Deck>
      </BottomSheet>

      <CopilotPlaybookSheet
        visible={playbookOpen}
        roleScope={roleScope}
        onClose={() => setPlaybookOpen(false)}
      />

      <CopilotMessageMenu
        menuState={menuState}
        onClose={() => setMenuState(null)}
        onCopy={(txt) => handleCopy(txt)}
        onReply={(excerpt) => setQuotedText(excerpt)}
        onEdit={(text) => setDraftText(text)}
        onSavePrompt={handleSavePrompt}
        onAskAgain={() => {
          const lastUser = [...messages].reverse().find((m) => m.role === 'user');
          if (lastUser) handleSend(lastUser.content, lastUser.tool_id);
        }}
      />
    </Container>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  topTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.4,
  },
  scrollContent: {
    paddingBottom: 14,
  },
  welcomeScroll: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  welcomeWrap: {
    alignItems: 'center',
    gap: 18,
    paddingTop: 6,
  },
  helloBox: {
    width: '100%',
    alignItems: 'center',
  },
  greetingSmall: {
    fontFamily: fonts.medium,
    fontSize: 15,
    letterSpacing: -0.35,
    marginBottom: 6,
  },
  headline: {
    fontFamily: fonts.bold,
    fontSize: 35,
    lineHeight: 43,
    letterSpacing: -2.1,
    textAlign: 'center',
  },
  headlineAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 39,
    letterSpacing: -1.8,
  },
  smartTasks: {
    width: '100%',
    paddingBottom: 10,
  },
  pickHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 1,
    paddingBottom: 6,
  },
  pickLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: -0.2,
  },
  refreshBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6,
  },
  startersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  starterBtn: {
    width: '48.5%',
    flexGrow: 1,
    minHeight: 54,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  starterText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16.5,
    letterSpacing: -0.34,
  },
  threadList: {
    paddingTop: 6,
    gap: 14,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '87%',
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 23,
    borderBottomRightRadius: 6,
    marginTop: 8,
    marginBottom: 4,
  },
  userText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22.8,
  },
  quotedInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 10,
    borderLeftWidth: 2,
    marginBottom: 8,
  },
  quotedInlineText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
  },
  assistantTurn: {
    gap: 8,
  },
  sourcesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  responseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginLeft: -8,
    marginTop: 4,
    marginBottom: 8,
  },
  responseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  responsePillActive: {
    height: 32,
    borderRadius: 999,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginHorizontal: 2,
  },
  responsePillText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  aiWorking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  workStatus: {
    gap: 8,
    flex: 1,
  },
  workLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  workBars: {
    flexDirection: 'row',
    gap: 4,
  },
  workBar: {
    height: 2,
    width: 22,
    borderRadius: 2,
  },
  slashTray: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 6,
    marginBottom: 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -2 },
    elevation: 4,
  },
  slashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
  },
  slashTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
  },
  slashSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 1,
  },
  askWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  askBox: {
    borderWidth: 1,
    borderRadius: 25,
    paddingHorizontal: 11,
    paddingTop: 4,
    paddingBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.043,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  inlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 13,
    marginTop: 6,
  },
  inlineChipText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  askInput: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 23,
    minHeight: 49,
    maxHeight: 103,
    paddingHorizontal: 9,
    paddingTop: 12,
    paddingBottom: 5,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  outlinedCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolPick: {
    height: 38,
    borderRadius: 30,
    borderWidth: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  toolBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  recentChatBtn: {
    marginLeft: 'auto',
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upArrow: {
    transform: [{ rotate: '-90deg' }],
  },
  menuOverlayRoot: {
    flex: 1,
    position: 'relative',
  },
  floatingMenuCard: {
    position: 'absolute',
    borderRadius: 24,
    borderWidth: 1,
    padding: 7,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  floatingMenuExcerptWrap: {
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  floatingMenuExcerpt: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  floatingMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 44,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  floatingMenuBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
});
