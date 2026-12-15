import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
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
  Easing,
  useAnimatedStyle,
  useSharedValue,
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
  BottomSheet,
  Cell,
  CircleButton,
  Icon,
  PrimaryButton,
  SecondaryButton,
  Tag,
  TourTarget,
} from '../ui';
import { CopilotParticles } from '../art/CopilotParticles';
import { InlineMathText } from '../exam/InlineMathText';

const WORK_STAGES: Array<{ shape: 'knot' | 'atom' | 'page'; label: string }> = [
  { shape: 'knot', label: 'Thinking' },
  { shape: 'atom', label: 'Connecting details' },
  { shape: 'page', label: 'Preparing reply' },
];

export const CopilotWorkspace: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { colors, edge, reduceMotion, isAppActive, isShortHeight, isCompactWidth } = useTheme();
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
  const [menuMsg, setMenuMsg] = useState<CopilotMessage | null>(null);
  const scrollRef = useRef<ScrollView>(null);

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
      headlineOpacity.value = withTiming(1, {
        duration: 620,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
      headlineY.value = withTiming(0, {
        duration: 620,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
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
        withTiming(0, { duration: 500, easing: Easing.bezier(0.2, 0.85, 0.23, 1) })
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

    const userMsgId = `u-${Date.now()}`;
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

      appendMessage({
        id: res.message_id || `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply || 'Done.',
        proposal: res.proposal ?? null,
        plan_steps: res.plan_steps,
        sources: res.sources,
      });

      await recordTopicFromMessage(text, roleScope, toolId, res.thread_id ?? activeThreadId ?? undefined);
      scrollToEnd();
    } catch (err: any) {
      appendMessage({
        id: `err-${Date.now()}`,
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

  const currentStage = WORK_STAGES[Math.min(workStep, WORK_STAGES.length - 1)];

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Bar (.aiBar — transparent 42x42 icons with 23px strokes) */}
      <View style={[styles.topBar, { paddingHorizontal: Math.max(14, edge - 4) }]}>
        <CircleButton
          icon="sidebar"
          size={42}
          iconSize={23}
          transparent
          accessibilityLabel="Chat menu"
          onPress={() => router.push(`${basePath}/copilot-library` as any)}
        />
        <Text style={[styles.topTitle, { color: colors.ink }]}>Copilot</Text>
        <CircleButton
          icon="edit"
          size={42}
          iconSize={23}
          transparent
          accessibilityLabel="New chat"
          onPress={() => startNewChat()}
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
        {messages.length === 0 && !isBusy ? (
          <View style={[styles.welcomeWrap, isShortHeight ? { gap: 10 } : null]}>
            <CopilotParticles
              height={isShortHeight ? 127 : 196}
              paused={!isFocused}
            />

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
                {visibleSuggestions.map((topic) => (
                  <Pressable
                    key={topic.key}
                    onPress={() => handleSend(topic.label, topic.key)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.starterBtn,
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
                ))}
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.threadList}>
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <Pressable
                    key={msg.id}
                    onLongPress={() => setMenuMsg(msg)}
                    style={[styles.userBubble, { backgroundColor: colors.wash }]}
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
                );
              }

              const planSteps =
                msg.plan_steps && msg.plan_steps.length > 0
                  ? msg.plan_steps
                  : ['Set up the draft', 'Add questions', 'Verify the keys'];

              return (
                <Pressable
                  key={msg.id}
                  onLongPress={() => setMenuMsg(msg)}
                  style={styles.assistantTurn}
                >
                  <InlineMathText
                    text={msg.content}
                    style={[styles.replyText, { color: colors.ink }]}
                  />

                  {msg.sources && msg.sources.length > 0 ? (
                    <View style={styles.sourcesWrap}>
                      {msg.sources.slice(0, 4).map((src, idx) => (
                        <Tag key={idx} label={src.title} />
                      ))}
                    </View>
                  ) : null}

                  {msg.proposal ? (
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
                        <View style={styles.planWorkRow}>
                          <CopilotParticles
                            small
                            shape="book"
                            width={48}
                            height={48}
                            paused={!isFocused}
                          />
                          <Text style={[styles.planWorkLabel, { color: colors.ink }]}>
                            Applying plan...
                          </Text>
                        </View>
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
                  ) : null}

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
                      onPress={() => setMenuMsg(msg)}
                      accessibilityLabel="More actions"
                      style={({ pressed }) => [
                        styles.responseBtn,
                        pressed ? { backgroundColor: colors.shade } : null,
                      ]}
                    >
                      <Icon name="more" size={17} color={colors.muted} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}

            {isBusy ? (
              <View style={styles.aiWorking}>
                <CopilotParticles
                  small
                  shape={currentStage.shape}
                  width={77}
                  height={77}
                  paused={!isFocused}
                />
                <View style={styles.workStatus}>
                  <Text style={[styles.workLabel, { color: colors.ink }]}>
                    {currentStage.label}
                  </Text>
                  <View style={styles.workBars}>
                    {[0, 1, 2].map((idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.workBar,
                          { backgroundColor: idx <= workStep ? colors.ink : colors.shade },
                        ]}
                      />
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Bottom Ask Box Composer (exact v9.css lines 17-27) */}
      <View style={[styles.askWrap, { backgroundColor: colors.paper }]}>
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
                onPress={() => router.push(`${basePath}/copilot-toolbox` as any)}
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
                onPress={() => router.push(`${basePath}/copilot-library` as any)}
                accessibilityRole="button"
                accessibilityLabel="Chat history"
                style={({ pressed }) => [
                  styles.recentChatBtn,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Icon name="clock" size={18} color={colors.ink} />
              </Pressable>

              {/* Solid ink Send button with UPWARD arrow (rotate -90deg), exact v9.css line 27 */}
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
            </View>
          </View>
        </TourTarget>
      </View>

      {/* Message Actions Sheet (long-press or More button) */}
      <BottomSheet
        visible={Boolean(menuMsg)}
        title="Message actions"
        onClose={() => setMenuMsg(null)}
      >
        {menuMsg ? (
          <>
            <Text numberOfLines={2} style={[styles.menuExcerpt, { color: colors.muted }]}>
              {menuMsg.content}
            </Text>
            <Cell
              icon="copy"
              title="Copy text"
              compact
              onPress={() => {
                handleCopy(menuMsg.content);
                setMenuMsg(null);
              }}
            />
            <Cell
              icon="undo"
              title="Reply"
              compact
              borderTop
              onPress={() => {
                setQuotedText(menuMsg.content.slice(0, 140));
                setMenuMsg(null);
              }}
            />
            {menuMsg.role === 'user' ? (
              <>
                <Cell
                  icon="edit"
                  title="Edit & resend"
                  compact
                  borderTop
                  onPress={() => {
                    setDraftText(menuMsg.content);
                    setMenuMsg(null);
                  }}
                />
                <Cell
                  icon="star"
                  title="Save prompt"
                  compact
                  borderTop
                  onPress={() => {
                    handleSavePrompt(menuMsg.content);
                    setMenuMsg(null);
                  }}
                />
              </>
            ) : (
              <>
                <Cell
                  icon="star"
                  title="Save prompt"
                  compact
                  borderTop
                  onPress={() => {
                    handleSavePrompt(menuMsg.content.slice(0, 160));
                    setMenuMsg(null);
                  }}
                />
                <Cell
                  icon="refresh"
                  title="Ask again"
                  compact
                  borderTop
                  onPress={() => {
                    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                    setMenuMsg(null);
                    if (lastUser) handleSend(lastUser.content, lastUser.tool_id);
                  }}
                />
              </>
            )}
          </>
        ) : null}
      </BottomSheet>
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
  menuExcerpt: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
});
