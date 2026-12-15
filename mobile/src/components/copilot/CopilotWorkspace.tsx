import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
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
  Note,
  PrimaryButton,
  SecondaryButton,
  Tag,
  TourTarget,
} from '../ui';
import { CopilotParticles } from '../art/CopilotParticles';
import { InlineMathText } from '../exam/InlineMathText';

export const CopilotWorkspace: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, edge, reduceMotion, isAppActive, isShortHeight } = useTheme();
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
  const scrollRef = useRef<ScrollView>(null);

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

  // Rotate headline every 6900ms when idle, active, not typing, and not reduced motion
  useEffect(() => {
    if (
      reduceMotion ||
      !isAppActive ||
      tourActive ||
      inputFocused ||
      draftText.length > 0 ||
      messages.length > 0
    ) {
      return;
    }
    const id = setInterval(() => {
      setHeadlineIndex((idx) => (idx + 1) % headlines.length);
    }, motionMs.copilotPromptInterval);
    return () => clearInterval(id);
  }, [reduceMotion, isAppActive, tourActive, inputFocused, draftText, messages.length, headlines.length]);

  const activeHeadline = headlines[headlineIndex % headlines.length];
  const activeTool = COPILOT_TOOLS.find((t) => t.id === selectedToolId);

  const scrollToEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion }), 100);
  };

  const handleAttachFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'application/json', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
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

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingHorizontal: edge }]}>
        <CircleButton
          icon="sidebar"
          accessibilityLabel="Chat menu"
          onPress={() => router.push(`${basePath}/copilot-library` as any)}
        />
        <Text style={[styles.topTitle, { color: colors.ink }]}>Copilot</Text>
        <CircleButton
          icon="edit"
          accessibilityLabel="New chat"
          onPress={() => startNewChat()}
        />
      </View>

      {/* Main Content: Welcome or Conversation */}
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
          <View style={styles.welcomeWrap}>
            <CopilotParticles height={isShortHeight ? 124 : 168} />

            <View style={styles.helloBox}>
              <Text numberOfLines={1} style={[styles.greetingSmall, { color: colors.muted }]}>
                {getCopilotGreeting(firstName)}
              </Text>
              <Text style={[styles.headline, { color: colors.ink }]}>
                {activeHeadline.prefix}
                <Text style={styles.headlineAccent}>{activeHeadline.accent}</Text>
              </Text>
            </View>

            <View style={styles.smartTasks}>
              <View style={styles.pickHead}>
                <Text style={[styles.pickLabel, { color: colors.muted }]}>
                  {recentKeys.length > 0 ? 'Based on recent requests' : 'Suggested for you'}
                </Text>
                <CircleButton
                  icon="refresh"
                  size={34}
                  iconSize={16}
                  transparent
                  accessibilityLabel="Show more suggestions"
                  onPress={() => rotateSuggestions(rankedTopics.length)}
                />
              </View>

              <View style={styles.startersGrid}>
                {visibleSuggestions.map((topic) => (
                  <Pressable
                    key={topic.key}
                    onPress={() => handleSend(topic.label, topic.key)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.starterBtn,
                      {
                        backgroundColor: pressed ? colors.paper : colors.wash,
                        borderColor: pressed ? colors.ink : 'transparent',
                      },
                    ]}
                  >
                    <Icon name={topic.icon} size={18} color={colors.ink} strokeWidth={1.7} />
                    <Text numberOfLines={2} style={[styles.starterText, { color: colors.ink }]}>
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
                    onLongPress={() => handleSavePrompt(msg.content)}
                    style={[styles.userBubble, { backgroundColor: colors.wash }]}
                  >
                    {msg.quoted_text ? (
                      <Text numberOfLines={2} style={[styles.quotePreview, { color: colors.muted, borderLeftColor: colors.rule }]}>
                        {msg.quoted_text}
                      </Text>
                    ) : null}
                    {msg.attachment_name ? (
                      <Tag label={msg.attachment_name} style={{ marginBottom: 6 }} />
                    ) : null}
                    <Text style={[styles.userText, { color: colors.ink }]}>{msg.content}</Text>
                  </Pressable>
                );
              }

              return (
                <View key={msg.id} style={styles.assistantTurn}>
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
                    <View style={[styles.proposalCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
                      <View style={styles.proposalTop}>
                        <View style={styles.proposalBadge}>
                          <Icon name="layers" size={15} color={colors.ink} />
                          <Text style={[styles.proposalKind, { color: colors.ink }]}>Action plan</Text>
                        </View>
                        <Tag
                          label={msg.proposal.executed ? 'Completed' : 'For approval'}
                          inverted={msg.proposal.executed}
                        />
                      </View>
                      <Text style={[styles.proposalTitle, { color: colors.ink }]}>
                        {msg.proposal.title}
                      </Text>
                      <Text style={[styles.proposalSummary, { color: colors.muted }]}>
                        {msg.proposal.result_summary || msg.proposal.summary}
                      </Text>
                      {!msg.proposal.executed ? (
                        <View style={styles.proposalActions}>
                          <SecondaryButton
                            title="Discard"
                            compact
                            onPress={() => updateMessage(msg.id, { proposal: null })}
                          />
                          <PrimaryButton
                            title={executingId === msg.id ? 'Applying...' : 'Approve & run'}
                            icon="check"
                            variant="compact"
                            loading={executingId === msg.id}
                            onPress={() => handleApproveProposal(msg, msg.proposal!)}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={styles.replyActions}>
                    <CircleButton
                      icon="undo"
                      size={34}
                      iconSize={16}
                      transparent
                      accessibilityLabel="Quote reply"
                      onPress={() => setQuotedText(msg.content.slice(0, 140))}
                    />
                    <CircleButton
                      icon="check-circle"
                      size={34}
                      iconSize={16}
                      transparent
                      inverted={msg.feedback === 'up'}
                      accessibilityLabel="Helpful"
                      onPress={() => handleFeedback(msg, 'up')}
                    />
                    <CircleButton
                      icon="x-circle"
                      size={34}
                      iconSize={16}
                      transparent
                      inverted={msg.feedback === 'down'}
                      accessibilityLabel="Not helpful"
                      onPress={() => handleFeedback(msg, 'down')}
                    />
                    <CircleButton
                      icon="star"
                      size={34}
                      iconSize={16}
                      transparent
                      accessibilityLabel="Save prompt"
                      onPress={() => handleSavePrompt(msg.content.slice(0, 140))}
                    />
                  </View>
                </View>
              );
            })}

            {isBusy ? (
              <View style={styles.thinkingRow}>
                <CopilotParticles small shape="knot" />
                <Text style={[styles.thinkingText, { color: colors.muted }]}>
                  Thinking...
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Bottom Ask Box Composer */}
      <View style={[styles.askWrap, { backgroundColor: colors.paper, paddingHorizontal: Math.max(12, edge - 6) }]}>
        <TourTarget id="copilot.askBox">
          <View
            style={[
              styles.askBox,
              {
                backgroundColor: colors.paper,
                borderColor: inputFocused ? colors.muted : colors.rule,
              },
            ]}
          >
            {quotedText ? (
              <View style={[styles.inlineChip, { backgroundColor: colors.wash }]}>
                <Icon name="undo" size={14} color={colors.muted} />
                <Text numberOfLines={1} style={[styles.inlineChipText, { color: colors.ink }]}>
                  {quotedText}
                </Text>
                <Pressable onPress={() => setQuotedText(null)} accessibilityLabel="Remove reply">
                  <Icon name="x" size={15} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}

            {attachment ? (
              <View style={[styles.inlineChip, { backgroundColor: colors.wash }]}>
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
              <View style={[styles.inlineChip, { backgroundColor: colors.wash }]}>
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
              {roleScope === 'teacher' ? (
                <CircleButton
                  icon="plus"
                  size={36}
                  iconSize={18}
                  accessibilityLabel="Attach a question file"
                  onPress={handleAttachFile}
                />
              ) : (
                <CircleButton
                  icon="shield"
                  size={36}
                  iconSize={18}
                  accessibilityLabel="School overview"
                  onPress={() => handleSend('360 school operations audit', 'audit-school')}
                />
              )}

              <Pressable
                onPress={() => router.push(`${basePath}/copilot-toolbox` as any)}
                accessibilityRole="button"
                style={[styles.toolBtn, { backgroundColor: colors.wash }]}
              >
                <Icon name="sliders" size={16} color={colors.ink} />
                <Text style={[styles.toolBtnText, { color: colors.ink }]}>Tools</Text>
              </Pressable>

              <CircleButton
                icon="clock"
                size={36}
                iconSize={17}
                transparent
                accessibilityLabel="Chat history"
                onPress={() => router.push(`${basePath}/copilot-library` as any)}
              />

              <View style={{ marginLeft: 'auto' }}>
                <CircleButton
                  icon={isBusy ? 'stop' : 'arrow-right'}
                  size={38}
                  iconSize={18}
                  inverted
                  disabled={!isBusy && !draftText.trim()}
                  accessibilityLabel={isBusy ? 'Stop generating' : 'Send message'}
                  onPress={() => (isBusy ? setIsBusy(false) : handleSend())}
                  testID="copilot-send-btn"
                />
              </View>
            </View>
          </View>
        </TourTarget>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  topTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.35,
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
    gap: 16,
    paddingTop: 4,
  },
  helloBox: {
    width: '100%',
    alignItems: 'center',
  },
  greetingSmall: {
    fontFamily: fonts.medium,
    fontSize: 15,
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  headline: {
    fontFamily: fonts.bold,
    fontSize: 33,
    lineHeight: 40,
    letterSpacing: -1.8,
    textAlign: 'center',
  },
  headlineAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 36,
  },
  smartTasks: {
    width: '100%',
    marginTop: 6,
  },
  pickHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 6,
  },
  pickLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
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
    lineHeight: 17,
    letterSpacing: -0.25,
  },
  threadList: {
    paddingTop: 6,
    gap: 16,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 20,
    borderBottomRightRadius: 4,
  },
  userText: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    lineHeight: 21,
  },
  quotePreview: {
    fontFamily: fonts.medium,
    fontSize: 12,
    borderLeftWidth: 2,
    paddingLeft: 8,
    marginBottom: 6,
  },
  assistantTurn: {
    gap: 10,
  },
  replyText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 24,
  },
  sourcesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  proposalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  proposalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  proposalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  proposalKind: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  proposalTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.3,
  },
  proposalSummary: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  proposalActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  replyActions: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 2,
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  thinkingText: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
  },
  askWrap: {
    paddingTop: 6,
    paddingBottom: 12,
  },
  askBox: {
    borderWidth: 1,
    borderRadius: 25,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 9,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 5 },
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
    fontSize: 12,
  },
  askInput: {
    fontFamily: fonts.medium,
    fontSize: 16,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 8,
    paddingTop: 10,
    paddingBottom: 6,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  toolBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});
