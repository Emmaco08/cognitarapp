import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  CopilotMessage,
  CopilotProposal,
  executeCopilotAction,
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
import { useTourStore } from '../../stores/tourStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, motionMs } from '../../theme/tokens';
import {
  CircleButton,
  Icon,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  Tag,
  TourTarget,
} from '../ui';
import { CopilotParticles } from '../art/CopilotParticles';
import type { CopilotShape } from '../art/particleMath';
import { InlineMathText } from '../exam/InlineMathText';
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

const WORK_STAGES: Array<{ shape: CopilotShape; label: string }> = [
  { shape: 'lens', label: 'Finding records' },
  { shape: 'page', label: 'Reviewing results' },
  { shape: 'knot', label: 'Preparing summary' },
];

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

/** Word-by-word reveal for plain replies <= 900 chars (conversation.js line 373, v9.css line 152) */
function FlowWordToken({
  word,
  delay,
  style,
}: {
  word: string;
  delay: number;
  style: any;
}) {
  const { reduceMotion } = useTheme();
  const op = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      op.value = 1;
      return;
    }
    op.value = 0;
    const anim = withTiming(1, { duration: 330, easing: EASE_BROWSER });
    op.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [delay, reduceMotion, op]);

  const animStyle = useAnimatedStyle(() => ({ opacity: op.value }));

  return <Animated.Text style={[style, animStyle]}>{word}</Animated.Text>;
}

function FlowWordsReply({
  text,
  animate,
  style,
}: {
  text: string;
  animate: boolean;
  style: any;
}) {
  const { reduceMotion } = useTheme();
  const hasRichTokens =
    text.length > 900 || text.includes('$') || text.includes('\\') || text.includes('```');

  if (!animate || reduceMotion || hasRichTokens) {
    return <InlineMathText text={text} style={style} />;
  }

  const words = text.match(/\S+\s*|\s+/g) || [text];
  const step = Math.min(27, 470 / Math.max(1, words.length));

  return (
    <View style={styles.flowWordsWrap}>
      {words.map((w, j) => (
        <FlowWordToken key={j} word={w} delay={Math.round(j * step)} style={style} />
      ))}
    </View>
  );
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

/** Small working particle cloud flying from the welcome cloud center over 590ms JS (conversation.js line 181) */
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

/** Smooth 380ms segment bar inside Copilot working indicator (v9.css line 45) */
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

/** Exact V11 anchored floating contextual messageMenu (conversation.js lines 214-227, v9.css lines 76-79) */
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
              {msg.content.length > 88 ? `${msg.content.slice(0, 88)}…` : msg.content}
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
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { colors, edge, width, height, reduceMotion, isAppActive, isShortHeight, isCompactWidth } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);
  const tourActive = useTourStore((s) => s.active);

  const topicLog = useCopilotStore((s) => s.topicLog);
  const suggestionOffset = useCopilotStore((s) => s.suggestionOffset);
  const activeThreadId = useCopilotStore((s) => s.activeThreadId);
  const messages = useCopilotStore((s) => s.messages);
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
  const appendMessage = useCopilotStore((s) => s.appendMessage);
  const updateMessage = useCopilotStore((s) => s.updateMessage);
  const setActiveThread = useCopilotStore((s) => s.setActiveThread);
  const recordTopicFromMessage = useCopilotStore((s) => s.recordTopicFromMessage);
  const rotateSuggestions = useCopilotStore((s) => s.rotateSuggestions);
  const startNewChat = useCopilotStore((s) => s.startNewChat);

  const [headlineIndex, setHeadlineIndex] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [workStep, setWorkStep] = useState(0);
  const [menuState, setMenuState] = useState<FloatingMenuState | null>(null);
  const [freshReplyId, setFreshReplyId] = useState<string | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const welcomeCloudRef = useRef<View>(null);
  const askBoxRef = useRef<View>(null);
  const assistantTurnRefs = useRef<Record<string, View | null>>({});
  const sendOriginRef = useRef<SendHandoffOrigin | null>(null);
  const cachedComposerTopRef = useRef<number | null>(null);
  const cachedWelcomeCenterRef = useRef<{ x: number; y: number } | null>(null);

  // M070 welcome container entrance (y:36, sc:.93, op:0 -> rest, 660ms JS)
  const welcomeProg = useSharedValue(reduceMotion ? 1 : 0);
  const showingWelcome = messages.length === 0 && !isBusy;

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
  }, [showingWelcome, isFocused, reduceMotion, welcomeProg]);

  const welcomeAnimStyle = useAnimatedStyle(() => {
    const p = welcomeProg.value;
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 36 }, { scale: 0.93 + 0.07 * p }],
    };
  });

  // Reanimated micro-animations for rotating headline & refresh spinner
  const headlineOpacity = useSharedValue(1);
  const headlineY = useSharedValue(0);
  const refreshRot = useSharedValue(0);

  const basePath = roleScope === 'teacher' ? '/(teacher)' : '/(admin)';
  const firstName = (user?.full_name || 'there').trim().split(/\s+/)[0];
  const recentKeys = useMemo(() => topicLog.map((t) => t.key), [topicLog]);
  const rankedTopics = useMemo(
    () => rankCopilotTopics(roleScope, recentKeys),
    [roleScope, recentKeys]
  );

  const visibleSuggestions = useMemo(() => {
    if (!rankedTopics.length) return [];
    return Array.from({ length: Math.min(4, rankedTopics.length) }, (_, i) => {
      return rankedTopics[(suggestionOffset + i) % rankedTopics.length];
    });
  }, [rankedTopics, suggestionOffset]);

  const headlines = useMemo(
    () => getCopilotHeadlines(roleScope, recentKeys[0]),
    [roleScope, recentKeys]
  );

  // Rotate headline every 6900ms when idle, focused, active, not typing, and not reduced motion
  useEffect(() => {
    if (
      reduceMotion ||
      !isAppActive ||
      !isFocused ||
      tourActive ||
      inputFocused ||
      draftText.length > 0 ||
      messages.length > 0
    ) {
      return;
    }
    const id = setInterval(() => {
      setHeadlineIndex((idx) => (idx + 1) % headlines.length);
      headlineOpacity.value = 0;
      headlineY.value = 10;
      headlineOpacity.value = withTiming(1, { duration: 620, easing: EASE_JS });
      headlineY.value = withTiming(0, { duration: 620, easing: EASE_JS });
    }, motionMs.copilotPromptInterval);
    return () => clearInterval(id);
  }, [
    reduceMotion,
    isAppActive,
    isFocused,
    tourActive,
    inputFocused,
    draftText,
    messages.length,
    headlines.length,
    headlineOpacity,
    headlineY,
  ]);

  // Step through 3 thinking phases while waiting for API reply
  useEffect(() => {
    if (!isBusy) {
      setWorkStep(0);
      return;
    }
    const t1 = setTimeout(() => setWorkStep(1), 640);
    const t2 = setTimeout(() => setWorkStep(2), 1400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isBusy]);

  const headlineAnimStyle = useAnimatedStyle(() => ({
    opacity: headlineOpacity.value,
    transform: [{ translateY: headlineY.value }],
  }));

  const refreshIconAnim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${refreshRot.value}deg` }],
  }));

  const activeHeadline = headlines[headlineIndex % headlines.length];
  const activeTool = COPILOT_TOOLS.find((t) => t.id === selectedToolId);

  const scrollToEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion }), 100);
  };

  const handleRotateSuggestions = () => {
    rotateSuggestions(rankedTopics.length);
    if (!reduceMotion) {
      refreshRot.value = withSequence(
        withTiming(-200, { duration: 1 }),
        withTiming(0, { duration: 500, easing: EASE_JS })
      );
    }
  };

  const handleAttachFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'text/*',
          'application/json',
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      let textContent = '';
      if (Platform.OS !== 'web' && asset.uri && /\.(txt|csv|json|md)$/i.test(asset.name)) {
        textContent = await FileSystem.readAsStringAsync(asset.uri).catch(() => '');
      }
      setAttachment({ name: asset.name, text: textContent.slice(0, 12000) });
      showToast(`Attached ${asset.name}`);
    } catch {
      showToast('Could not attach file.');
    }
  };

  const handleSend = async (overrideText?: string, overrideToolId?: string) => {
    const text = (overrideText ?? draftText).trim();
    const toolId = overrideToolId ?? selectedToolId;
    if (!text || isBusy) return;

    const composerTop = cachedComposerTopRef.current ?? Math.max(420, height - 180);
    const cloudCenter = showingWelcome
      ? (cachedWelcomeCenterRef.current ?? { x: width / 2, y: isShortHeight ? 168 : 214 })
      : null;

    const userMsgId = `u-${Date.now()}`;
    sendOriginRef.current = {
      msgId: userMsgId,
      composerTop,
      cloudCenterX: cloudCenter?.x,
      cloudCenterY: cloudCenter?.y,
    };

    appendMessage({
      id: userMsgId,
      role: 'user',
      content: text,
      tool_id: toolId ?? undefined,
      attachment_name: attachment?.name,
      quoted_text: quotedText ?? undefined,
    });

    setDraftText('');
    const currentAttachment = attachment;
    const currentQuote = quotedText;
    setAttachment(null);
    setQuotedText(null);
    setSelectedToolId(null);
    setIsBusy(true);
    scrollToEnd();

    try {
      const res = await sendCopilotMessage(
        {
          message: text,
          thread_id: activeThreadId,
          tool_id: toolId,
          attachment_name: currentAttachment?.name ?? null,
          attachment_text: currentAttachment?.text ?? null,
          quoted_text: currentQuote ?? null,
          use_agent: Boolean(toolId),
        },
        roleScope
      );

      if (res.thread_id) {
        setActiveThread(res.thread_id);
      }

      const replyId = res.message_id || `a-${Date.now()}`;
      setFreshReplyId(replyId);
      appendMessage({
        id: replyId,
        role: 'assistant',
        content: res.reply || 'Done.',
        proposal: res.proposal ?? null,
        plan_steps: res.plan_steps,
        sources: res.sources,
      });

      await recordTopicFromMessage(text, roleScope, toolId, res.thread_id ?? activeThreadId ?? undefined);
      scrollToEnd();
    } catch (err: any) {
      const errId = `err-${Date.now()}`;
      setFreshReplyId(errId);
      appendMessage({
        id: errId,
        role: 'assistant',
        content: err?.message || 'Unable to reach Copilot right now. Please try again.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleApproveProposal = async (msg: CopilotMessage, proposal: CopilotProposal) => {
    if (executingId) return;
    setExecutingId(msg.id);
    try {
      const res = await executeCopilotAction(
        {
          action_type: proposal.action_type,
          action_payload: proposal.payload,
          thread_id: activeThreadId,
          confirmed: true,
        },
        roleScope
      );
      updateMessage(msg.id, {
        proposal: {
          ...proposal,
          executed: true,
          result_summary: res.summary || 'Action completed.',
        },
      });
      showToast(res.summary || 'Action applied');
    } catch (err: any) {
      showToast(err?.message || 'Could not execute action.');
    } finally {
      setExecutingId(null);
    }
  };

  const handleFeedback = async (msg: CopilotMessage, rating: 'up' | 'down') => {
    updateMessage(msg.id, { feedback: rating });
    try {
      await sendCopilotFeedback(
        {
          message_id: msg.id,
          thread_id: activeThreadId ?? undefined,
          rating,
        },
        roleScope
      );
      showToast(rating === 'up' ? 'Thanks for the feedback' : 'Feedback noted');
    } catch {
      // Quietly accept UI feedback state
    }
  };

  const handleCopy = async (content: string) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        await Share.share({ message: content });
      }
      showToast('Copied');
    } catch {
      showToast('Copied');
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

  const currentStage = WORK_STAGES[Math.min(workStep, WORK_STAGES.length - 1)];

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Bar (.aiBar: transparent 42x42 icons with 23px strokes) */}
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
            sendOriginRef.current = null;
            setFreshReplyId(null);
            startNewChat();
          }}
        />
      </View>

      {/* Main Content: Welcome (.todayAI) or Active Conversation */}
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
              <CopilotParticles
                height={isShortHeight ? 127 : 196}
                paused={!isFocused}
              />
            </View>

            <View style={styles.helloBox}>
              <Text numberOfLines={1} style={[styles.greetingSmall, { color: colors.muted }]}>
                {getCopilotGreeting(firstName)}
              </Text>
              <Animated.View style={headlineAnimStyle}>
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
              </Animated.View>
            </View>

            <View style={styles.smartTasks}>
              <View style={styles.pickHead}>
                <Text style={[styles.pickLabel, { color: colors.muted }]}>
                  {recentKeys.length > 0 ? 'Based on recent requests' : 'Suggested for you'}
                </Text>
                <Pressable
                  onPress={handleRotateSuggestions}
                  accessibilityRole="button"
                  accessibilityLabel="Show more suggestions"
                  style={styles.refreshBtn}
                >
                  <Animated.View style={refreshIconAnim}>
                    <Icon name="refresh" size={16} color={colors.muted} />
                  </Animated.View>
                </Pressable>
              </View>

              <View style={styles.startersGrid}>
                {visibleSuggestions.map((topic, idx) => (
                  <StaggerItem
                    key={`${topic.key}-${suggestionOffset}`}
                    family="starter"
                    index={idx}
                    triggerKey={suggestionOffset}
                    style={{ width: '48.5%', flexGrow: 1 }}
                  >
                    <Pressable
                      onPress={() => handleSend(topic.label, topic.key)}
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
            {messages.map((msg) => {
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
              const planSteps =
                msg.plan_steps && msg.plan_steps.length > 0
                  ? msg.plan_steps
                  : ['Set up the draft', 'Add questions', 'Verify the keys'];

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
                    <FlowWordsReply
                      text={msg.content}
                      animate={isFresh}
                      style={[styles.replyText, { color: colors.ink }]}
                    />

                    {msg.sources && msg.sources.length > 0 ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <View style={styles.sourcesWrap}>
                          {msg.sources.slice(0, 4).map((src, idx) => (
                            <Tag key={idx} label={src.title} />
                          ))}
                        </View>
                      </StaggerItem>
                    ) : null}

                    {msg.proposal ? (
                      <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                        <RiseView
                          y={8}
                          duration={410}
                          curve="js"
                          triggerKey={`${msg.id}:${executingId === msg.id ? 'work' : msg.proposal.executed ? 'done' : 'ready'}`}
                        >
                          <View
                            style={[
                              styles.proposalCard,
                              { backgroundColor: colors.paper, borderColor: colors.rule },
                            ]}
                          >
                            <View style={styles.proposalTop}>
                              <View style={styles.proposalBadge}>
                                <Icon name="layers" size={15} color={colors.muted} />
                                <Text style={[styles.proposalKind, { color: colors.muted }]}>
                                  Exam plan
                                </Text>
                              </View>
                              <Tag
                                label={msg.proposal.executed ? 'Complete' : 'For approval'}
                                inverted={msg.proposal.executed}
                              />
                            </View>
                            <Text style={[styles.proposalTitle, { color: colors.ink }]}>
                              {msg.proposal.title}
                            </Text>
                            <Text style={[styles.proposalSummary, { color: colors.muted }]}>
                              {msg.proposal.result_summary || msg.proposal.summary}
                            </Text>

                            {!msg.proposal.executed && executingId !== msg.id ? (
                              <View style={styles.stepList}>
                                {planSteps.slice(0, 3).map((stepItem, sIdx) => {
                                  const label =
                                    typeof stepItem === 'string' ? stepItem : stepItem.label;
                                  return (
                                    <View key={`${sIdx}-${label}`} style={styles.stepRow}>
                                      <View style={[styles.stepNum, { borderColor: colors.rule }]}>
                                        <Text style={[styles.stepNumText, { color: colors.ink }]}>
                                          {sIdx + 1}
                                        </Text>
                                      </View>
                                      <Text style={[styles.stepLabel, { color: colors.ink }]}>
                                        {label}
                                      </Text>
                                    </View>
                                  );
                                })}
                              </View>
                            ) : null}

                            {executingId === msg.id ? (
                              <>
                                <View style={styles.planWorkRow}>
                                  <CopilotParticles
                                    small
                                    shape="book"
                                    width={48}
                                    height={48}
                                    paused={!isFocused}
                                  />
                                  <RiseView y={6} duration={350} curve="js">
                                    <Text style={[styles.planWorkLabel, { color: colors.ink }]}>
                                      Applying plan...
                                    </Text>
                                  </RiseView>
                                </View>
                                <ProgressBar percent={66} height={3} style={{ marginTop: 10 }} />
                              </>
                            ) : null}

                            {!msg.proposal.executed ? (
                              <View style={styles.proposalActions}>
                                <SecondaryButton
                                  title="Discard"
                                  compact
                                  onPress={() => updateMessage(msg.id, { proposal: null })}
                                  style={{ flex: 0.45 }}
                                />
                                <PrimaryButton
                                  title={executingId === msg.id ? 'Applying...' : 'Approve & run'}
                                  icon="arrow-right"
                                  variant="compact"
                                  loading={executingId === msg.id}
                                  onPress={() => handleApproveProposal(msg, msg.proposal!)}
                                  style={{ flex: 1 }}
                                />
                              </View>
                            ) : null}
                          </View>
                        </RiseView>
                      </StaggerItem>
                    ) : null}

                    <StaggerItem family="copilotReply" index={childSeq++} disabled={!isFresh}>
                      <View style={styles.responseBar}>
                        <Pressable
                          onPress={() => handleCopy(msg.content)}
                          accessibilityLabel="Copy reply"
                          style={({ pressed }) => [
                            styles.responseBtn,
                            pressed ? { backgroundColor: colors.shade } : null,
                          ]}
                        >
                          <Icon name="copy" size={17} color={colors.muted} />
                        </Pressable>
                        <Pressable
                          onPress={() => setQuotedText(msg.content.slice(0, 140))}
                          accessibilityLabel="Reply"
                          style={({ pressed }) => [
                            styles.responseBtn,
                            pressed ? { backgroundColor: colors.shade } : null,
                          ]}
                        >
                          <Icon name="undo" size={17} color={colors.muted} />
                        </Pressable>
                        <Pressable
                          onPress={() => handleFeedback(msg, msg.feedback === 'up' ? 'down' : 'up')}
                          accessibilityLabel="Rate answer"
                          style={({ pressed }) => [
                            styles.responseBtn,
                            pressed ? { backgroundColor: colors.shade } : null,
                          ]}
                        >
                          <Icon
                            name="star"
                            size={17}
                            color={msg.feedback === 'up' ? colors.ink : colors.muted}
                          />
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
                          accessibilityLabel="More actions"
                          style={({ pressed }) => [
                            styles.responseBtn,
                            pressed ? { backgroundColor: colors.shade } : null,
                          ]}
                        >
                          <Icon name="more" size={17} color={colors.muted} />
                        </Pressable>
                      </View>
                    </StaggerItem>
                  </Pressable>
                </View>
              );
            })}

            {isBusy ? (
              <View style={[styles.aiWorking, { overflow: 'visible' }]}>
                <FlyingWorkCloud
                  originX={sendOriginRef.current?.cloudCenterX}
                  originY={sendOriginRef.current?.cloudCenterY}
                  shape={currentStage.shape}
                  paused={!isFocused}
                />
                <View style={styles.workStatus}>
                  <RiseView y={6} duration={300} curve="js" triggerKey={workStep}>
                    <Text style={[styles.workLabel, { color: colors.ink }]}>
                      {currentStage.label}
                    </Text>
                  </RiseView>
                  <View style={styles.workBars}>
                    {[0, 1, 2].map((idx) => (
                      <WorkProgressSegment key={idx} lit={idx <= workStep} />
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Bottom Ask Box Composer (exact v9.css lines 17-27) */}
      <View
        ref={askBoxRef}
        collapsable={false}
        onLayout={() => {
          askBoxRef.current?.measureInWindow((_x, y) => {
            if (y > 0) cachedComposerTopRef.current = y;
          });
        }}
        style={[styles.askWrap, { backgroundColor: colors.paper }]}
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
              placeholder="Ask Copilot…"
              placeholderTextColor={colors.placeholder}
              multiline
              maxLength={3000}
              style={[styles.askInput, { color: colors.ink }]}
              testID="copilot-input"
            />

            <View style={styles.composerRow}>
              {roleScope === 'teacher' ? (
                <Pressable
                  onPress={handleAttachFile}
                  accessibilityRole="button"
                  accessibilityLabel="Attach a question file"
                  style={({ pressed }) => [
                    styles.outlinedCircle,
                    { borderColor: colors.rule, opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Icon name="plus" size={18} color={colors.ink} />
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => handleSend('360 school operations audit', 'audit-school')}
                  accessibilityRole="button"
                  accessibilityLabel="School overview"
                  style={({ pressed }) => [
                    styles.outlinedCircle,
                    { borderColor: colors.rule, opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Icon name="shield" size={18} color={colors.ink} />
                </Pressable>
              )}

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

              {/* Solid ink Send button with UPWARD arrow (M069 seal 400ms CSS, v9.css line 26-27) */}
              <SealView duration={400} triggerKey={isBusy ? 'stop' : 'send'}>
                <Pressable
                  onPress={() => (isBusy ? setIsBusy(false) : handleSend())}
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

      {/* Anchored Floating Contextual Message Menu (450ms long-press or More button, 310ms JS) */}
      <CopilotMessageMenu
        menuState={menuState}
        onClose={() => setMenuState(null)}
        onCopy={handleCopy}
        onReply={(excerpt) => setQuotedText(excerpt)}
        onEdit={(text) => setDraftText(text)}
        onSavePrompt={handleSavePrompt}
        onAskAgain={() => {
          const lastUser = [...messages].reverse().find((m) => m.role === 'user');
          if (lastUser) handleSend(lastUser.content, lastUser.tool_id);
        }}
      />
    </KeyboardAvoidingView>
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
    paddingBottom: 12,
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
    marginBottom: 8,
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
  replyText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 26.5,
    letterSpacing: -0.22,
  },
  sourcesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  proposalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    marginVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  proposalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  proposalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  proposalKind: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  proposalTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.8,
    marginTop: 14,
  },
  proposalSummary: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },
  stepList: {
    marginTop: 15,
    marginBottom: 4,
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  stepLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  planWorkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginTop: 14,
  },
  planWorkLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  proposalActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 15,
  },
  responseBar: {
    flexDirection: 'row',
    gap: 2,
    marginLeft: -8,
    marginTop: 2,
    marginBottom: 8,
  },
  responseBtn: {
    width: 39,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiWorking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  workStatus: {
    gap: 8,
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
  askWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 19,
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
  flowWordsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
