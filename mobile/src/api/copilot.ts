import { metadataOnly, safeChart } from './copilotDraftReview';
import { focusContext, type CopilotFocus } from './copilotContext';
import { readUploadSession } from './uploadSession';
import { Platform } from 'react-native';
import { apiRequest, ApiError, getApiBaseUrl, getStoredToken, notifyUnauthorized } from './client';
import { normalizeStaffQuestion } from './exams';
import {
  answerLetter, cleanOption, hasResearchEvidence, isInsertAction, isSourceLink, patchKey, questionIssue,
} from './copilotReview';
import {
  CopilotActorProfile,
  CopilotFollowupItem,
  CopilotInputCard,
  CopilotMemoryEvent,
  CopilotMemoryItem,
  CopilotMessage,
  CopilotPlanCard,
  CopilotPrintableCard,
  CopilotProposal,
  CopilotQuestionPatch,
  CopilotSavedPrompt,
  CopilotSourceItem,
  CopilotThread,
  CopilotV12LearningSuggestion,
  CopilotV12MemorySettings,
  CopilotV12Receipt,
  CopilotV12Status,
  CopilotVisualBlock,
  UserRole,
} from './types';

const ACCIDENTAL_CREDENTIAL_RE =
  /(?:\b(?:temp_?password|initial_?password|password|passcode|pin|api_?key)\s*(?:is|=|:)\s*\S{4,}|\b(?:set|use)\s+(?:his|her|their|the)\s+password\s+to\s+\S{4,}|\b(?:sbp_|sk-|ghp_)[A-Za-z0-9_-]{16,}\b)/i;

export function detectAccidentalCredentialClient(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  return ACCIDENTAL_CREDENTIAL_RE.test(s);
}

export function generateClientUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function assertStaffRole(role?: UserRole) {
  if (role !== 'teacher' && role !== 'admin') {
    throw new ApiError('Copilot is only available to teachers and school administrators.', {
      status: 403,
      code: 'STUDENT_COPILOT_FORBIDDEN',
    });
  }
}

export function normalizeProposal(raw: any): CopilotProposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const detailsArr = Array.isArray(raw.details)
    ? raw.details.map(String).filter(Boolean)
    : undefined;
  const detailsText = detailsArr ? detailsArr.join(' · ') : '';
  const rawState = String(raw.persisted_state ?? raw.state ?? '').trim().toLowerCase();
  const state: CopilotProposal['state'] =
    rawState === 'applied' || rawState === 'done'
      ? 'applied'
      : rawState === 'undone'
      ? 'undone'
      : rawState === 'cancelled'
      ? 'cancelled'
      : rawState === 'readonly'
      ? 'readonly'
      : raw.executed
      ? 'applied'
      : 'pending';
  return {
    id: raw.id ? String(raw.id) : undefined,
    action_type: String(raw.action_type ?? raw.type ?? ''),
    title: String(raw.title ?? 'Confirm action'),
    summary: String(raw.summary ?? detailsText ?? ''),
    details: detailsArr,
    payload: (raw.params && typeof raw.params === 'object'
      ? raw.params
      : raw.payload && typeof raw.payload === 'object'
      ? raw.payload
      : {}) as Record<string, unknown>,
    destructive: Boolean(raw.cautionary ?? raw.destructive),
    reversible: raw.reversible !== undefined ? Boolean(raw.reversible) : undefined,
    executed: state === 'applied',
    state,
    result_summary: raw.result_summary ?? raw.resultMsg ?? raw.persisted_message ? String(raw.result_summary ?? raw.resultMsg ?? raw.persisted_message) : undefined,
    href: raw.href ? String(raw.href) : undefined,
    undo_payload: raw.undo_payload && typeof raw.undo_payload === 'object' ? raw.undo_payload : null,
    receipt: normalizeV12Receipt(raw.result_meta
      ? { ...raw.result_meta, public_summary: raw.persisted_message }
      : raw.receipt),
    idempotency_key: raw.idempotency_key ? String(raw.idempotency_key) : undefined,
  };
}

export function normalizeInputCard(raw: any): CopilotInputCard | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.fields) || !raw.fields.length) return null;
  const rawState = String(raw.persisted_state ?? raw.state ?? '').trim().toLowerCase();
  const state: CopilotInputCard['state'] =
    rawState === 'applied' || rawState === 'done'
      ? 'applied'
      : rawState === 'undone'
      ? 'undone'
      : rawState === 'cancelled'
      ? 'cancelled'
      : 'pending';
  return {
    action_type: String(raw.action_type ?? ''),
    title: String(raw.title ?? 'Quick form'),
    subtitle: raw.subtitle ? String(raw.subtitle) : undefined,
    submit_label: raw.submit_label ? String(raw.submit_label) : undefined,
    preset_params: raw.preset_params && typeof raw.preset_params === 'object' ? raw.preset_params : undefined,
    fields: raw.fields.map((f: any) => {
      const rawType = String(f?.type ?? 'text').toLowerCase();
      const normalizedType =
        rawType === 'number' ||
        rawType === 'select' ||
        rawType === 'multiselect' ||
        rawType === 'multi_select' ||
        rawType === 'checkbox_group' ||
        rawType === 'textarea' ||
        rawType === 'password' ||
        rawType === 'boolean'
          ? (rawType as
              | 'number'
              | 'select'
              | 'multiselect'
              | 'multi_select'
              | 'checkbox_group'
              | 'textarea'
              | 'password'
              | 'boolean')
          : 'text';
      return {
        name: String(f?.name ?? ''),
        label: String(f?.label ?? f?.name ?? ''),
        type: normalizedType,
        required: Boolean(f?.required),
        placeholder: f?.placeholder ? String(f.placeholder) : undefined,
        value:
          f?.value !== undefined && f?.value !== null
            ? f.value
            : f?.default !== undefined && f?.default !== null
            ? f.default
            : normalizedType === 'multiselect' ||
              normalizedType === 'multi_select' ||
              normalizedType === 'checkbox_group'
            ? []
            : '',
        default: f?.default,
        options: Array.isArray(f?.options) ? f.options : undefined,
        min: f?.min != null ? Number(f.min) : undefined,
        max: f?.max != null ? Number(f.max) : undefined,
      };
    }),
    state,
    result_message: raw.result_message ?? raw.persisted_message ? String(raw.result_message ?? raw.persisted_message) : undefined,
    undo_payload: raw.undo_payload && typeof raw.undo_payload === 'object' ? raw.undo_payload : null,
    receipt: normalizeV12Receipt(raw.result_meta
      ? { ...raw.result_meta, public_summary: raw.persisted_message }
      : raw.receipt),
    idempotency_key: raw.idempotency_key ? String(raw.idempotency_key) : undefined,
  };
}

export function normalizePlanCard(raw: any): CopilotPlanCard | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps) || !raw.steps.length) return null;
  const rawState = String(raw.persisted_state ?? raw.state ?? '').trim().toLowerCase();
  const state: CopilotPlanCard['state'] =
    rawState === 'applied' || rawState === 'done'
      ? 'applied'
      : rawState === 'undone'
      ? 'undone'
      : rawState === 'cancelled'
      ? 'cancelled'
      : 'pending';
  return {
    title: String(raw.title ?? 'Action plan'),
    subtitle: raw.subtitle ? String(raw.subtitle) : undefined,
    steps: raw.steps.map((s: any) => ({
      action_type: s?.action_type ? String(s.action_type) : undefined,
      title: s?.title ? String(s.title) : undefined,
      label: String(typeof s === 'string' ? s : s?.title ?? s?.label ?? s?.summary ?? ''),
      summary: s?.summary ? String(s.summary) : undefined,
      details: Array.isArray(s?.details) ? s.details.map(String) : undefined,
      params: s?.params && typeof s.params === 'object' ? s.params : undefined,
      status: state === 'applied' ? 'done' : s?.status === 'done' || s?.status === 'active' || s?.status === 'failed' ? s.status : 'pending',
    })),
    state,
    result_message: raw.result_message ?? raw.persisted_message ? String(raw.result_message ?? raw.persisted_message) : undefined,
    undo_payload: raw.undo_payload && typeof raw.undo_payload === 'object' ? raw.undo_payload : null,
    receipt: normalizeV12Receipt(raw.result_meta
      ? { ...raw.result_meta, public_summary: raw.persisted_message }
      : raw.receipt),
    idempotency_key: raw.idempotency_key ? String(raw.idempotency_key) : undefined,
  };
}

export function normalizeQuestionPatch(raw: any): CopilotQuestionPatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawOps = Array.isArray(raw.ops) ? raw.ops : Array.isArray(raw.questions) ? raw.questions : Array.isArray(raw.items) ? raw.items : [];
  if (!rawOps.length) return null;
  const rawState = String(raw.persisted_state ?? raw.state ?? '').trim().toLowerCase();
  const state: CopilotQuestionPatch['state'] =
    rawState === 'applied' || rawState === 'done'
      ? 'applied'
      : rawState === 'undone'
      ? 'undone'
      : rawState === 'cancelled'
      ? 'cancelled'
      : 'pending';
  return {
    summary: raw.summary ? String(raw.summary) : undefined,
    target_mode: raw.target_mode === 'staged' || raw.target_mode === 'live' ? raw.target_mode : undefined,
    target_exam_kind: raw.target_exam_kind === 'ce_exam' ? 'ce_exam' : 'exam',
    source_mode: raw.source_mode ? String(raw.source_mode) : undefined,
    target_exam_id: raw.target_exam_id != null ? Number(raw.target_exam_id) : null,
    target_section_id: raw.target_section_id != null ? Number(raw.target_section_id) : null,
    exam_name: raw.exam_name ? String(raw.exam_name) : undefined,
    section_name: raw.section_name ? String(raw.section_name) : undefined,
    class_name: raw.class_name ? String(raw.class_name) : undefined,
    default_target: raw.default_target ? String(raw.default_target) : undefined,
    requested_new_name: raw.requested_new_name ? String(raw.requested_new_name) : undefined,
    passage_group: raw.passage_group && typeof raw.passage_group === 'object' ? raw.passage_group : null,
    ops: rawOps
      .map((op: any) => {
        const src =
          op?.question && typeof op.question === 'object' && !Array.isArray(op.question)
            ? op.question
            : op;
        const optsArr = Array.isArray(src?.options) ? src.options : [];
        const rawQuestion = src?.question ?? src?.question_text ?? src?.text ?? '';
        const questionText = typeof rawQuestion === 'string' ? rawQuestion.trim() : '';
        const answer = answerLetter(src?.answer ?? src?.correct_option);
        return {
          op: op?.op ? String(op.op) : 'add',
          action: op?.action ? String(op.action) : undefined,
          section: src?.section
            ? String(src.section)
            : src?.section_name
            ? String(src.section_name)
            : op?.section
            ? String(op.section)
            : op?.section_name
            ? String(op.section_name)
            : 'Section A',
          section_name: src?.section_name
            ? String(src.section_name)
            : op?.section_name
            ? String(op.section_name)
            : undefined,
          question: questionText,
          option1: cleanOption(src?.option1 ?? src?.option_a ?? optsArr[0]),
          option2: cleanOption(src?.option2 ?? src?.option_b ?? optsArr[1]),
          option3: cleanOption(src?.option3 ?? src?.option_c ?? optsArr[2]),
          option4: cleanOption(src?.option4 ?? src?.option_d ?? optsArr[3]),
          answer,
          explanation: src?.explanation ? String(src.explanation) : '',
          difficulty: src?.difficulty ? String(src.difficulty) : 'medium',
          mandatory: Boolean(src?.mandatory),
          points: src?.points != null ? Number(src.points) : 1,
          target_id: op?.target_id != null ? Number(op.target_id) : src?.target_id != null ? Number(src.target_id) : undefined,
          // The server can substitute A upstream. Require explicit human selection.
          flagged: true,
          flag_reason: !answer
            ? 'Answer missing. Select the correct option before importing.'
            : String(op?.flag_reason || src?.flag_reason || src?.verification?.note ||
                'Check the suggested answer before adding this question.'),
          confidence:
            typeof src?.confidence === 'number'
              ? src.confidence
              : typeof op?.confidence === 'number'
              ? op.confidence
              : undefined,
          excluded: Boolean(op?.excluded || src?.excluded),
          source_page:
            [op?.source_page, src?.source_page, op?.page, src?.page].find(v => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))),
          verification:
            (() => { const v = op?.verification ?? src?.verification; return v && typeof v === 'object' ? {ok: v.ok === true, status: typeof v.status === 'string' ? v.status : undefined, note: typeof v.note === 'string' ? v.note : undefined} : undefined; })(),
        };
      }),
    state,
    result_message: raw.result_message ?? raw.persisted_message ? String(raw.result_message ?? raw.persisted_message) : undefined,
    undo_payload: raw.undo_payload && typeof raw.undo_payload === 'object' ? raw.undo_payload : null,
    receipt: normalizeV12Receipt(raw.result_meta
      ? { ...raw.result_meta, public_summary: raw.persisted_message }
      : raw.receipt),
    idempotency_key: raw.idempotency_key ? String(raw.idempotency_key) : undefined,
  };
}

const WEB_ONLY_NAV_TEXT_RE =
  /(?:\/(?:admin|teacher|student)\/[a-z0-9/_-]+|\b(?:left\s+(?:sidebar|nav|navigation|menu)|navigation\s+bar)\b|\b(?:open|take\s+(?:me|you)\s+to|go\s+to|move\s+to|navigate\s+to|switch\s+to|jump\s+to|visit)\s+(?:the\s+)?[a-z0-9 &/'-]{1,42}\s+(?:page|dashboard|portal|screen|tab|view|section)\b|\bwould\s+you\s+like\s+me\s+to\s+open\s+(?:the\s+)?[a-z0-9 &/'-]{1,42}\s+(?:page|tab|section|view)\b)/i;

export function isWebOnlyNavigationText(text?: string | null): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  return WEB_ONLY_NAV_TEXT_RE.test(s);
}

function normalizeFollowups(raw: any): CopilotFollowupItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((f: any) => {
      if (typeof f === 'string') return { label: f.trim(), prompt: f.trim() };
      const label = String(f?.label ?? f?.prompt ?? '').trim();
      const prompt = String(f?.prompt ?? f?.label ?? '').trim();
      return label && prompt ? { label, prompt } : null;
    })
    .filter((item): item is CopilotFollowupItem =>
      Boolean(item && !isWebOnlyNavigationText(item.label) && !isWebOnlyNavigationText(item.prompt))
    );
}

function normalizePlanSteps(raw: any): Array<{ label: string; status: 'pending' | 'done' | 'active' }> | undefined {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.steps)
    ? raw.steps
    : null;
  if (!list || !list.length) return undefined;
  return list.map((s: any) => ({
    label: String(typeof s === 'string' ? s : s?.label ?? s?.title ?? s?.text ?? ''),
    status: s?.status === 'done' || s?.status === 'active' ? s.status : 'pending',
  }));
}

function extractSources(data: any): CopilotSourceItem[] | undefined {
  const byUrl = new Map<string, CopilotSourceItem>();
  const collect = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item?.ok === false || item?.error || item?.status === 'failed' || !isSourceLink(item?.url)) continue;
      const excerpt = cleanOption(item.excerpt) || cleanOption(item.snippet);
      if (byUrl.has(item.url) && (!excerpt || byUrl.get(item.url)?.excerpt)) continue;
      byUrl.set(item.url, {
        url: item.url,
        title: cleanOption(item.title) || item.url,
        domain: item.url.split('/')[2],
        excerpt: excerpt || undefined,
        published_at: cleanOption(item.published_at ?? item.published ?? item.date) || undefined,
      });
    }
  };
  collect(data?.sources);
  collect(data?.web_sources);
  for (const b of Array.isArray(data?.visual_blocks) ? data.visual_blocks : []) {
    if (b?.type === 'web_sources' && b.ok !== false && !b.error && b.status !== 'failed') collect(b.items);
  }
  for (const t of Array.isArray(data?.tool_trace) ? data.tool_trace : []) {
    if (t?.ok !== false && !t?.error && t?.status !== 'failed') collect(t?.sources);
  }
  return byUrl.size ? Array.from(byUrl.values()) : undefined;
}

export function normalizeV12Receipt(raw: any): CopilotV12Receipt | null {
  if (!raw || typeof raw !== 'object' || !raw.operation_id) return null;
  const rawStatus = String(raw.status || 'unknown').trim().toLowerCase();
  const validStatuses: CopilotV12Status[] = [
    'succeeded',
    'pending_approval',
    'partial',
    'failed',
    'denied',
    'conflict',
    'unknown',
  ];
  const status: CopilotV12Status = (validStatuses as string[]).includes(rawStatus)
    ? (rawStatus as CopilotV12Status)
    : 'unknown';
  return {
    operation_id: String(raw.operation_id),
    status,
    counts:
      raw.counts && typeof raw.counts === 'object'
        ? {
            requested: Number(raw.counts.requested ?? 0),
            applied: Number(raw.counts.applied ?? 0),
            pending: Number(raw.counts.pending ?? 0),
            failed: Number(raw.counts.failed ?? 0),
          }
        : undefined,
    resource_ref: raw.resource_ref ? String(raw.resource_ref) : undefined,
    version: raw.version ? String(raw.version) : undefined,
    public_summary: String(raw.public_summary ?? raw.message ?? ''),
    handover_available: status === 'succeeded' && Boolean(raw.handover_available && raw.handover_id),
    handover_id: status === 'succeeded' && raw.handover_id ? String(raw.handover_id) : undefined,
    handover_policy:
      status === 'succeeded'
        ? raw.handover_policy === 'custom'
          ? 'custom'
          : raw.handover_policy === 'auto'
          ? 'auto'
          : undefined
        : undefined,
    handover_expires_at:
      status === 'succeeded' && raw.handover_expires_at ? String(raw.handover_expires_at) : undefined,
    handover_subject:
      status === 'succeeded' && raw.handover_subject && typeof raw.handover_subject === 'object'
        ? {
            account_kind: raw.handover_subject.account_kind || 'student',
            username: String(raw.handover_subject.username || ''),
            full_name: String(raw.handover_subject.full_name || ''),
            class_name: raw.handover_subject.class_name
              ? String(raw.handover_subject.class_name)
              : undefined,
          }
        : undefined,
    undo_available: raw.undo_available !== undefined ? Boolean(raw.undo_available) : undefined,
  };
}

export function normalizeAgentTurnPayload(
  data: any,
  fallbackThreadId?: string | null,
  context: { history?: boolean; webRequested?: boolean; prompt?: string } = {}
) {
  const hasExplicitOk = data && typeof data === 'object' && 'ok' in data;
  const ok = hasExplicitOk ? data.ok === true : false;
  const baseReply = String(
    data?.reply_markdown ?? data?.reply ?? data?.message ?? data?.content ?? ''
  ).trim();
  const rawClosingQuestion =
    typeof data?.closing_question === 'string' ? data.closing_question.trim() : '';
  const closingQuestion = isWebOnlyNavigationText(rawClosingQuestion) ? '' : rawClosingQuestion;
  const rawActions = Array.isArray(data?.proposed_actions)
    ? data.proposed_actions
    : Array.isArray(data?.actions)
    ? data.actions
    : data?.proposal
    ? [data.proposal]
    : data?.action_card
    ? [data.action_card]
    : [];
  // Historical rows lack "ok". Live replies must explicitly succeed.
  const usable = (ok || (context.history && !hasExplicitOk)) && !data?.error && !data?.error_code;
  const proposedActions = ((usable ? rawActions : []).map(normalizeProposal).filter(Boolean) as CopilotProposal[]).filter(
    (a) => a.action_type !== 'navigate' && a.action_type !== 'open_page' && !isInsertAction(a.action_type)
  );
  const inputCard = usable && !isInsertAction(data?.input_card?.action_type) ? normalizeInputCard(data?.input_card) : null;
  const plan = usable ? normalizePlanCard(data?.plan_card) : null;
  const planCard = plan?.steps.some(step => isInsertAction(step.action_type)) ? null : plan;
  const editOnly = metadataOnly(String(context.prompt ?? data?.prompt ?? ''));
  const rawPatch = data?.question_patch ?? data?.patch;
  const unexpectedPatch = editOnly && rawPatch && !['applied','done','undone','cancelled'].includes(String(rawPatch.persisted_state ?? rawPatch.state ?? ''));
  const questionPatch = usable && !unexpectedPatch ? normalizeQuestionPatch(rawPatch) : null;
  const sources = extractSources(data);
  // Show sanitized sources once, through the native reader.
  const visualBlocks: CopilotVisualBlock[] = Array.isArray(data?.visual_blocks)
    ? data.visual_blocks.slice(0, 16).map((b: any) => b?.type === 'bar_chart' ? safeChart(b) : b).filter((b: any) => b && b.type !== 'web_sources') : [];
  const research = context.webRequested || data?.web_search === true ||
    /(?:^|\s)\/web\b|\bresearch\b|\bsearch (?:the )?(?:web|internet)\b/i.test(String(data?.prompt ?? '')) ||
    /web|research/i.test(String(rawPatch?.source_mode ?? '')) ||
    (Array.isArray(data?.tool_trace) && data.tool_trace.some((t: any) => t?.tool === 'web_search' || t?.tool === 'read_webpage')) ||
    (Array.isArray(data?.visual_blocks) && data.visual_blocks.some((b: any) => b?.type === 'web_sources')) ||
    Array.isArray(data?.web_sources) || Boolean(sources);
  let blockedReason = '';
  if (unexpectedPatch) {
    blockedReason = 'You asked to edit the existing paper, not add questions. This question batch is not available to apply.' +
      (proposedActions.length || inputCard ? ' Review the settings below before applying them.' : ' Which paper setting and new value should I use?') +
      (/\btopic\b/i.test(String(context.prompt ?? data?.prompt ?? '')) ? ' For the topic, do you mean the paper title, its subject, or the content of existing questions?' : '');
  } else if (rawPatch && (!usable || !questionPatch)) {
    blockedReason = 'No usable questions came back. Ask Copilot to try again.';
  } else if (questionPatch?.state === 'pending') {
    if (research && (!hasResearchEvidence(sources) || data?.offline_or_empty || data?.research_failed)) {
      blockedReason = 'No source excerpts were available to check. Try another web search before adding questions.';
    } else if (questionPatch.ops.some(q => q.op !== 'add')) {
      blockedReason = 'This draft includes edits that cannot be applied here. Open the paper to review them.';
    } else {
      questionPatch.research = Boolean(research);
    }
  }
  const printableCard: CopilotPrintableCard | null =
    data?.printable_card && typeof data.printable_card === 'object' ? data.printable_card : null;
  const memoryEvents: CopilotMemoryEvent[] = Array.isArray(data?.memory_events) ? data.memory_events : [];

  // Support both legacy followups array and V12 { mode, items } object
  const rawFollowupsField = data?.followups;
  const followupsList = Array.isArray(rawFollowupsField)
    ? rawFollowupsField
    : Array.isArray(rawFollowupsField?.items)
    ? rawFollowupsField.items
    : [];
  const followups = normalizeFollowups(followupsList);
  const postFollowups = normalizeFollowups(data?.post_followups);
  const rawFMode = String(
    data?.followup_mode ??
      (rawFollowupsField && typeof rawFollowupsField === 'object' && !Array.isArray(rawFollowupsField)
        ? rawFollowupsField.mode
        : undefined) ??
      (followups.length ? 'cards' : 'none')
  )
    .trim()
    .toLowerCase();
  const followupMode: 'yes_no' | 'cards' | 'none' =
    rawFMode === 'yes_no' && closingQuestion && followups.length > 0
      ? 'yes_no'
      : followups.length > 0 && rawFMode !== 'none'
      ? 'cards'
      : 'none';
  const toolTrace = Array.isArray(data?.tool_trace)
    ? data.tool_trace.map((t: any) => ({ tool: String(t?.tool ?? ''), label: t?.label ? String(t.label) : undefined }))
    : undefined;
  const learningSuggestion: CopilotV12LearningSuggestion | null =
    data?.learning_suggestion &&
    typeof data.learning_suggestion === 'object' &&
    data.learning_suggestion.pattern_key &&
    data.learning_suggestion.content
      ? {
          pattern_key: String(data.learning_suggestion.pattern_key),
          category: String(data.learning_suggestion.category || 'tone'),
          content: String(data.learning_suggestion.content),
          reason: String(data.learning_suggestion.reason || 'Noticed across recent chats'),
        }
      : null;

  const empty = !baseReply && !blockedReason && !inputCard && !proposedActions.length && !planCard &&
    !questionPatch && !visualBlocks.length && !printableCard && !data?.receipt && !closingQuestion;
  return {
    ok: ok && !empty,
    thread_id: data?.thread_id ?? fallbackThreadId ?? undefined,
    thread_title: data?.thread_title ? String(data.thread_title) : undefined,
    reply:
      blockedReason || baseReply || (empty ? 'Copilot returned no answer. Check the request and try again.' : ''),
    proposal: proposedActions[0] ?? null,
    proposed_actions: proposedActions.length ? proposedActions : undefined,
    input_card: inputCard,
    plan_card: planCard,
    plan_steps: normalizePlanSteps(data?.plan_steps ?? data?.plan_card),
    question_patch: blockedReason ? null : questionPatch,
    visual_blocks: visualBlocks.length ? visualBlocks : undefined,
    printable_card: printableCard,
    memory_events: memoryEvents.length ? memoryEvents : undefined,
    followup_mode: followupMode,
    closing_question: closingQuestion || undefined,
    followups: followups.length ? followups : undefined,
    post_followups: postFollowups.length ? postFollowups : undefined,
    learning_suggestion: learningSuggestion,
    receipt: normalizeV12Receipt(data?.receipt),
    error_code: data?.error_code ? String(data.error_code) : data?.error || data?.ok === false ? 'unverified'
      : empty ? 'empty_response' : undefined,
    privacy: data?.privacy === 'private' ? ('private' as const) : ('standard' as const),
    sources,
    tool_trace: toolTrace,
    message_id: data?.message_id ? String(data.message_id) : undefined,
  };
}

export type CopilotSendResult = ReturnType<typeof normalizeAgentTurnPayload>;

export interface NdjsonStreamState {
  buffer: string;
  activeRunId: string | null;
  lastSeq: number;
  donePayload: any;
  streamError: string | null;
  lastStatusLabel: string;
}

export function createNdjsonStreamState(): NdjsonStreamState {
  return {
    buffer: '',
    activeRunId: null,
    lastSeq: 0,
    donePayload: null,
    streamError: null,
    lastStatusLabel: '',
  };
}

/**
 * Pure strict V12 NDJSON chunk parser:
 * - Handles partial lines, split UTF-8 records, trailing lines without newline
 * - Drops duplicate seq numbers and rejects stale/mismatched run_id envelopes
 */
export function feedNdjsonChunk(
  state: NdjsonStreamState,
  chunk: string,
  flushTrailing: boolean,
  onStatus?: (label: string, meta?: { phase?: string; glyph?: string; seq?: number }) => void
): void {
  state.buffer += chunk;
  const parts = state.buffer.split('\n');
  state.buffer = flushTrailing ? '' : parts.pop() ?? '';

  for (const rawLine of parts) {
    const line = rawLine.trim();
    if (!line) continue;
    let ev: any = null;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (!ev || typeof ev !== 'object') continue;

    // Enforce single active run_id & monotonic seq deduplication
    if (typeof ev.run_id === 'string' && ev.run_id) {
      if (!state.activeRunId) {
        state.activeRunId = ev.run_id;
      } else if (ev.run_id !== state.activeRunId) {
        continue; // Drop stale/foreign run event
      }
    }
    if (typeof ev.seq === 'number' && Number.isFinite(ev.seq)) {
      if (ev.seq <= state.lastSeq) {
        continue; // Drop duplicate/out-of-order event
      }
      state.lastSeq = ev.seq;
    }

    const kind = ev.event ?? ev.type;
    if (kind === 'status' && typeof ev.label === 'string' && ev.label.trim()) {
      const cleanLabel = ev.label.trim();
      if (cleanLabel !== state.lastStatusLabel) {
        state.lastStatusLabel = cleanLabel;
        onStatus?.(cleanLabel, {
          phase: typeof ev.phase === 'string' ? ev.phase : undefined,
          glyph: typeof ev.glyph === 'string' ? ev.glyph : undefined,
          seq: typeof ev.seq === 'number' ? ev.seq : undefined,
        });
      }
    } else if (kind === 'done' && ev.payload && typeof ev.payload === 'object') {
      state.donePayload = ev.payload;
    } else if (kind === 'error') {
      state.streamError = String(ev.message || 'Copilot request failed.');
    } else if (flushTrailing && !state.donePayload && 'ok' in ev) {
      state.donePayload = ev;
    }
  }
}

export async function fetchCopilotProfile(role?: UserRole): Promise<CopilotActorProfile | null> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-threads', {
    method: 'GET',
    query: { include_profile: '1' },
  });
  return normalizeCopilotProfile(data?.profile, role);
}

function normalizeCopilotProfile(p: any, role?: UserRole): CopilotActorProfile | null {
  if (!p || typeof p !== 'object' || role !== p.role || !p.username) return null;
  return {
    display_name: String(p.display_name ?? ''),
    username: String(p.username ?? ''),
    role: p.role === 'admin' ? 'admin' : 'teacher',
    school_name: String(p.school_name ?? ''),
    current_term: String(p.current_term ?? ''),
    academic_session: String(p.academic_session ?? ''),
    assigned_classes: Array.isArray(p.assigned_classes) ? p.assigned_classes.map(String) : [],
    available_classes: Array.isArray(p.available_classes)
      ? p.available_classes.map(String)
      : Array.isArray(p.assigned_classes)
      ? p.assigned_classes.map(String)
      : [],
    form_class: String(p.form_class ?? ''),
    subjects: Array.isArray(p.subjects) ? p.subjects.map(String) : [],
    registered_subjects: Array.isArray(p.registered_subjects) ? p.registered_subjects.map(String) : [],
    exam_count: Number(p.exam_count ?? 0),
    ce_exam_count: p.ce_exam_count != null ? Number(p.ce_exam_count) : undefined,
    active_exam_count: Number(p.active_exam_count ?? NaN),
    pending_approvals_count: Number(p.pending_approvals_count ?? NaN),
    accessible_exams: Array.isArray(p.accessible_exams) ? p.accessible_exams : [],
    accessible_ce_exams: Array.isArray(p.accessible_ce_exams) ? p.accessible_ce_exams : [],
  };
}

function sendNdjsonRequest(
  url: string,
  bodyObj: Record<string, unknown>,
  token: string | null,
  onStatus?: (label: string, meta?: { phase?: string; glyph?: string; seq?: number }) => void,
  timeoutMs = 75000,
  signal?: AbortSignal
): Promise<any> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Response stopped.', { code: 'ABORTED' }));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'application/x-ndjson, application/json');
    xhr.setRequestHeader('X-CogniTara-Client', 'mobile');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    if (Platform.OS === 'web') {
      xhr.withCredentials = true;
    }

    let consumed = 0;
    const streamState = createNdjsonStreamState();

    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {}
      reject(new ApiError('Response stopped.', { code: 'ABORTED' }));
    };
    signal?.addEventListener('abort', handleAbort, { once: true });
    const cleanup = () => {
      signal?.removeEventListener('abort', handleAbort);
    };

    const consumeDelta = (fullText: string, flush: boolean) => {
      const delta = fullText.length > consumed ? fullText.slice(consumed) : '';
      consumed = fullText.length;
      if (delta || flush) {
        feedNdjsonChunk(streamState, delta, flush, onStatus);
      }
    };

    xhr.onprogress = () => {
      void getStoredToken().then((live) => {
        if (token && live !== token) {
          cleanup();
          try { xhr.abort(); } catch {}
          reject(new ApiError('Session changed.', { code: 'session_changed' }));
          return;
        }
        try {
          consumeDelta(xhr.responseText || '', false);
        } catch {
          // Ignore partial chunk read error
        }
      });
    };

    xhr.onload = () => {
      cleanup();
      void getStoredToken().then((live) => {
        if (token && live !== token) {
          reject(new ApiError('Session changed.', { code: 'session_changed' }));
          return;
        }
        const fullText = xhr.responseText || '';
        consumeDelta(fullText, true);

        if (xhr.status < 200 || xhr.status >= 300) {
          if (xhr.status === 401) {
            notifyUnauthorized();
          }
          let parsedErr: any = null;
          try {
            parsedErr = JSON.parse(fullText);
          } catch {}
          reject(
            new ApiError(
              parsedErr?.message || parsedErr?.error || streamState.streamError || `Request failed (${xhr.status})`,
              { status: xhr.status, code: parsedErr?.code || parsedErr?.error, data: parsedErr }
            )
          );
          return;
        }

        if (streamState.streamError && !streamState.donePayload) {
          reject(new ApiError(streamState.streamError, { status: 502 }));
          return;
        }

        if (streamState.donePayload) {
          resolve(streamState.donePayload);
          return;
        }

        try {
          const parsed = JSON.parse(fullText);
          resolve(parsed);
        } catch {
          reject(new ApiError('Copilot returned an empty or malformed response.', { status: 502, code: 'MALFORMED_RESPONSE' }));
        }
      });
    };

    xhr.onerror = () => {
      cleanup();
      reject(new ApiError('Connection interrupted. Check your internet and try again.', { isNetwork: true }));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new ApiError('Copilot took too long to respond. Try again or continue later.', { isNetwork: true, code: 'TIMEOUT' }));
    };

    xhr.send(JSON.stringify(bodyObj));
  });
}

export function buildCopilotPromptText(
  message: string,
  toolId?: string | null,
  quotedText?: string | null
): string {
  let promptText = message.trim();
  const cleanTool = String(toolId || '').trim().replace(/^\/+/, '');
  if (cleanTool && !promptText.startsWith('/')) {
    promptText = promptText ? `/${cleanTool} ${promptText}` : `/${cleanTool}`;
  }
  // The portal trims requests at 1,500 characters. Preserve the actual
  // question and leading command. A quote may take only the remaining space.
  const quote = quotedText?.trim();
  const prefix = '\n\nQuoted context: ';
  const remaining = 1500 - promptText.length - prefix.length;
  if (quote && remaining > 8) {
    promptText += prefix + (quote.length > remaining ? quote.slice(0, remaining - 1) + '…' : quote);
  }
  return promptText;
}

export async function sendCopilotMessage(
  payload: {
    message: string;
    thread_id?: string | null;
    tool_id?: string | null;
    focus?: CopilotFocus | null;
    exam_id?: number | null;
    attachment_ids?: string[];
    attachment_text?: string | null;
    attachment_name?: string | null;
    attachment_kind?: 'image' | 'document' | 'pdf';
    attachment_base64?: string | null;
    attachment_images?: string[];
    quoted_text?: string | null;
    reply_to?: string | null;
    choice_id?: string | null;
    client_turn_id?: string;
    privacy?: 'standard' | 'private';
    web_search?: boolean;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    use_agent?: boolean;
    signal?: AbortSignal;
    onStatus?: (label: string, meta?: { phase?: string; glyph?: string; seq?: number }) => void;
  },
  role?: UserRole
): Promise<CopilotSendResult> {
  assertStaffRole(role);

  const promptText = buildCopilotPromptText(payload.message, payload.tool_id, payload.quoted_text);
  if (promptText.length > 1500) throw new ApiError('Shorten your message to fit the selected tool.', { status: 400 });
  if (detectAccidentalCredentialClient(promptText)) {
    throw new ApiError('Remove the password or key before sending.', { status: 400 });
  }
  const hasDurableIds = Array.isArray(payload.attachment_ids) && payload.attachment_ids.length > 0;
  const hasInlineAttachment = Boolean(
    !hasDurableIds &&
      payload.attachment_name &&
      (payload.attachment_text || payload.attachment_base64 || (payload.attachment_images && payload.attachment_images.length))
  );
  const attachments = hasInlineAttachment
    ? [
        {
          filename: payload.attachment_name,
          kind: payload.attachment_kind ?? (payload.attachment_images?.length ? 'image' : 'document'),
          extracted_text: payload.attachment_text ?? '',
          ...(payload.attachment_base64 ? { file_base64: payload.attachment_base64 } : {}),
          ...(payload.attachment_images?.length ? { images: payload.attachment_images } : {}),
        },
      ]
    : undefined;

  const isPrivate = payload.privacy === 'private';

  const requestBody: Record<string, unknown> = {
    prompt: promptText,
    message: promptText,
    client_turn_id: payload.client_turn_id || generateClientUuid(),
    privacy: isPrivate ? 'private' : 'standard',
    thread_id: isPrivate ? undefined : payload.thread_id ?? undefined,
    reply_to: payload.reply_to ?? undefined,
    choice_id: payload.choice_id ?? undefined,
    web_search: payload.web_search === true ? true : undefined,
    history: payload.history ?? undefined,
    page_context: {
      ...(payload.focus ? focusContext(payload.focus, role) : { exam_id: payload.exam_id ?? undefined }),
      tool_id: payload.tool_id ?? undefined,
      surface: 'mobile',
      platform: 'mobile',
      ...(isPrivate ? { privacy: 'private' } : {}),
    },
    ...(hasDurableIds ? { attachment_ids: payload.attachment_ids } : {}),
    ...(attachments ? { attachments } : {}),
  };

  let data: any;
  if (typeof XMLHttpRequest !== 'undefined' && (payload.onStatus || payload.signal)) {
    const token = await getStoredToken();
    const url = `${getApiBaseUrl()}/api/v1/ai/copilot-agent`;
    data = await sendNdjsonRequest(url, requestBody, token, payload.onStatus, 75000, payload.signal);
  } else {
    data = await apiRequest<any>('/api/v1/ai/copilot-agent', {
      method: 'POST',
      headers: { 'X-CogniTara-Client': 'mobile' },
      body: { ...requestBody, stream: false },
      signal: payload.signal,
      timeoutMs: 75000,
    });
  }

  if (payload.signal?.aborted) throw new ApiError('Response stopped.', { code: 'ABORTED' });
  if ((payload.thread_id && data?.thread_id && !isPrivate && data.thread_id !== payload.thread_id) ||
      (data?.turn_id && data.turn_id !== requestBody.client_turn_id)) {
    throw new ApiError('This response belongs to a different chat. Open the conversation again.', { status: 409 });
  }
  return normalizeAgentTurnPayload({ ...data, prompt: promptText }, isPrivate ? null : payload.thread_id, {
    webRequested: payload.web_search === true || payload.tool_id === 'web',
  });
}

export interface CopilotExecuteResult {
  ok: boolean;
  status: CopilotV12Status;
  summary: string;
  receipt: CopilotV12Receipt;
  undo_payload?: Record<string, unknown> | null;
  post_followups?: CopilotFollowupItem[];
  href?: string;
  created_exam_id?: number;
  created_exam_name?: string;
  failed_items?: Array<Record<string, unknown>>;
  data?: any;
}

/**
 * Strictly validates execution responses per V12 INTELLIGENCE.md:
 * - Never infers success from HTTP 200 or missing `ok`
 * - Binds a unique `idempotency_key` per confirmed step
 * - Distinguishes succeeded, pending_approval, partial, failed, denied, conflict, unknown
 */
export function interpretExecuteResponse(
  res: any,
  fallbackOperationId: string
): CopilotExecuteResult {
  if (!res || typeof res !== 'object' || !('ok' in res)) {
    return {
      ok: false,
      status: 'unknown',
      summary: 'Could not verify whether this change completed. Check the operation status before retrying.',
      receipt: {
        operation_id: fallbackOperationId,
        status: 'unknown',
        public_summary: 'Could not verify whether this change completed.',
      },
      data: res,
    };
  }

  const parsedReceipt = normalizeV12Receipt(res.receipt);
  const explicitOk = res.ok === true;
  const rawTopStatus = String(res.status || '').trim().toLowerCase();
  const validTopStatuses: CopilotV12Status[] = [
    'succeeded',
    'pending_approval',
    'partial',
    'failed',
    'denied',
    'conflict',
    'unknown',
  ];
  const derivedStatus: CopilotV12Status = parsedReceipt
    ? parsedReceipt.status
    : (validTopStatuses as string[]).includes(rawTopStatus)
    ? (rawTopStatus as CopilotV12Status)
    : explicitOk
    ? res.pending_approval
      ? 'pending_approval'
      : 'succeeded'
    : 'failed';

  const summary = String(
    parsedReceipt?.public_summary ||
      res.summary ||
      res.message ||
      (explicitOk ? 'Action completed.' : 'Action could not be completed.')
  );

  const receipt: CopilotV12Receipt = parsedReceipt ?? {
    operation_id: String(res.operation_id || fallbackOperationId),
    status: derivedStatus,
    public_summary: summary,
    handover_available: derivedStatus === 'succeeded' && Boolean(res.handover_available && res.handover_id),
    handover_id: derivedStatus === 'succeeded' && res.handover_id ? String(res.handover_id) : undefined,
    undo_available: Boolean(res.undo_payload),
  };

  const verifiedOk =
    explicitOk &&
    (derivedStatus === 'succeeded' ||
      derivedStatus === 'pending_approval' ||
      derivedStatus === 'partial');

  return {
    ok: verifiedOk,
    status: derivedStatus,
    summary,
    receipt,
    undo_payload: res.undo_payload && typeof res.undo_payload === 'object' ? res.undo_payload : null,
    post_followups: verifiedOk ? normalizeFollowups(res.post_followups) : [],
    href: res.href ? String(res.href) : undefined,
    created_exam_id: res.created_exam_id != null ? Number(res.created_exam_id) : undefined,
    created_exam_name: res.created_exam_name ? String(res.created_exam_name) : undefined,
    failed_items: Array.isArray(res.failed) ? res.failed : undefined,
    data: res,
  };
}

// Lock before the first await: a second tap can arrive before React paints the spinner.
const writesInFlight = new Set<string>();

export async function executeCopilotAction(
  payload: {
    action_type: string;
    action_payload: Record<string, unknown>;
    thread_id?: string | null;
    message_id?: string | null;
    card_kind?: 'action' | 'patch' | 'input_card' | 'plan' | 'plan_card';
    action_index?: number;
    idempotency_key?: string;
    undo?: boolean;
    undo_payload?: Record<string, unknown> | null;
    confirmed: true;
  },
  role?: UserRole
): Promise<CopilotExecuteResult> {
  assertStaffRole(role);
  if (payload.confirmed !== true) {
    throw new ApiError('Review and confirm this action first.', { status: 400 });
  }
  const blockedAdminActions = new Set([
    'create_regular_exam',
    'create_jamb_exam',
    'add_regular_questions',
    'insert_questions_to_exam',
    'create_exam',
    'create_jamb_cbt_exam',
  ]);
  const steps = payload.action_type === 'execute_plan' && Array.isArray(payload.action_payload.steps)
    ? payload.action_payload.steps : [];
  if (role === 'admin' && (blockedAdminActions.has(payload.action_type) ||
      steps.some(step => blockedAdminActions.has(step?.action_type)))) {
    throw new ApiError('Administrators can only execute authoring actions on Common Entrance exams.', {
      status: 403,
      code: 'ADMIN_COPILOT_AUTHORING_FORBIDDEN',
    });
  }
  const insert = isInsertAction(payload.action_type);
  const questions = payload.action_payload.questions;
  if (insert && !payload.undo && (
    !role || !payload.message_id || payload.card_kind !== 'patch' ||
    !Array.isArray(questions) || !questions.length || questions.length > 100 ||
    questions.some(q => questionIssue(q) || q.flagged || q.excluded || q.verification?.ok === false)
  )) {
    throw new ApiError('Review questions and answer keys before adding to a paper.', { status: 400 });
  }
  if (payload.action_type === 'execute_plan' && Array.isArray(payload.action_payload.steps) &&
    payload.action_payload.steps.some(step => isInsertAction(step?.action_type))) {
    throw new ApiError('Review questions in the question card first.', { status: 400 });
  }
  const idemKey = payload.idempotency_key?.trim() || (
    insert && payload.message_id
      ? patchKey(payload.thread_id, payload.message_id, Boolean(payload.undo))
      : generateClientUuid()
  );
  const operationId = generateClientUuid();
  if (writesInFlight.has(idemKey)) throw new ApiError('Already saving. Wait for the receipt.');
  writesInFlight.add(idemKey);
  try {
    const res = await apiRequest<any>('/api/v1/ai/copilot-execute', {
      method: 'POST',
      body: {
        action_type: payload.action_type,
        params: payload.action_payload ?? {},
        thread_id: payload.thread_id ?? undefined,
        message_id: payload.message_id ?? undefined,
        card_kind: payload.card_kind ?? undefined,
        action_index: payload.action_index ?? 0,
        idempotency_key: idemKey,
        operation_id: operationId,
        undo: Boolean(payload.undo),
        undo_payload: payload.undo_payload ?? undefined,
        confirmed: true,
      },
      timeoutMs: 45000,
    });
    const result = interpretExecuteResponse(res, operationId);
    if (insert && !payload.undo && result.status === 'succeeded') {
      const count = res?.inserted_count ?? res?.receipt?.counts?.applied;
      if (!result.ok || !res?.receipt?.operation_id || !Number.isInteger(count) ||
        count !== (questions as unknown[]).length || res?.receipt?.counts?.failed) {
        const status = result.ok && Number.isInteger(count) && count > 0 ? 'partial' : 'unknown';
        const summary = 'The server did not confirm the full question count. Check the paper before trying again.';
        return { ok: false, status, summary, receipt: {
          operation_id: result.receipt.operation_id, status, public_summary: summary,
        } };
      }
    }
    return result;
  } catch (err: any) {
    if (err instanceof ApiError && err.status === 409) {
      const errData = (err.data && typeof err.data === 'object' ? err.data : {}) as Record<string, unknown>;
      return {
        ok: false,
        status: 'conflict',
        summary:
          err.message ||
          'This record changed or this confirmation was already used with different details. Review the latest state before submitting again.',
        receipt: normalizeV12Receipt(errData.receipt) ?? {
          operation_id: operationId,
          status: 'conflict',
          public_summary: err.message || 'Conflict detected.',
        },
        data: err.data,
      };
    }
    if (err instanceof ApiError && (err.isNetwork || err.status >= 500 || err.status === 408)) {
      return {
        ok: false,
        status: 'unknown',
        summary:
          'Connection dropped after dispatch. Check the operation status before submitting again so nothing is duplicated.',
        receipt: {
          operation_id: operationId,
          status: 'unknown',
          public_summary: 'Connection interrupted before confirmation receipt arrived.',
        },
      };
    }
    throw err;
  } finally {
    writesInFlight.delete(idemKey);
  }
}

export async function dismissCopilotCard(
  payload: {
    message_id?: string;
    card_kind: 'action' | 'patch' | 'input_card' | 'plan';
    action_index?: number;
    state?: 'cancelled' | 'undone';
    message?: string;
  },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  if (!payload.message_id) return { ok: true };
  return apiRequest('/api/v1/ai/copilot-feedback', {
    method: 'POST',
    body: {
      message_id: payload.message_id,
      card_state: {
        card_kind: payload.card_kind,
        state: payload.state ?? 'cancelled',
        action_index: payload.action_index ?? 0,
        message: payload.message ?? 'Dismissed',
      },
    },
  });
}

export async function parseQuestionsWithAI(
  payload: {
    text?: string;
    file_base64?: string;
    file_name?: string;
    images?: string[];
    force_ai?: boolean;
    instruction_hint?: string;
    exam_id?: number;
  },
  role?: UserRole
): Promise<{
  questions: Array<Record<string, unknown>>;
  provider?: string;
  exam_meta?: {
    name?: string;
    exam_class?: string;
    subject_tag?: string;
    duration?: number;
  } | null;
}> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/parse-questions', {
    method: 'POST',
    body: {
      ...(payload.text ? { text: payload.text } : {}),
      ...(payload.file_base64 ? { file_base64: payload.file_base64 } : {}),
      ...(payload.file_name ? { file_name: payload.file_name } : {}),
      ...(Array.isArray(payload.images) && payload.images.length ? { images: payload.images } : {}),
      ...(payload.force_ai ? { force_ai: true } : {}),
      ...(payload.instruction_hint ? { instruction_hint: payload.instruction_hint } : {}),
    },
    timeoutMs: 60000,
  });
  if (data?.ok !== true || !Array.isArray(data.questions) || !data.questions.length) {
    throw new ApiError(data?.message || 'No usable questions were extracted. Check the document and try again.');
  }
  return {
    provider: typeof data?.provider === 'string' ? data.provider : undefined,
    exam_meta: data?.exam_meta && typeof data.exam_meta === 'object' ? data.exam_meta : null,
    questions: data.questions.map((q: any) => {
      const letter = answerLetter(q?.correct_option ?? q?.answer);
      return {
        ...normalizeStaffQuestion(q),
        // Parsing is not a verified exam record: do not guess A on incomplete keys.
        correct_option: letter,
        answer_detected: q?.answer_detected !== false && Boolean(letter),
        question_text: typeof q?.question_text === 'string' ? q.question_text.trim() : cleanOption(q?.question),
        option_a: cleanOption(q?.option_a ?? q?.option1),
        option_b: cleanOption(q?.option_b ?? q?.option2),
        option_c: cleanOption(q?.option_c ?? q?.option3),
        option_d: cleanOption(q?.option_d ?? q?.option4),
      };
    }),
  };
}

export async function fetchCopilotThreads(role?: UserRole): Promise<{ threads: CopilotThread[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-threads', { method: 'GET' });
  const rawList = Array.isArray(data?.threads) ? data.threads : [];
  return {
    threads: rawList.map((t: any) => ({
      id: String(t?.id ?? ''),
      title: String(t?.title || t?.last_prompt || 'Conversation'),
      updated_at: t?.updated_at ?? t?.created_at ?? undefined,
      message_count: Number(t?.turn_count ?? t?.message_count ?? 0),
      pinned: Boolean(t?.pinned),
    })),
  };
}

export async function fetchCopilotThreadDetail(
  threadId: string,
  role?: UserRole
): Promise<{ thread: CopilotThread; messages: CopilotMessage[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>(`/api/v1/ai/copilot-threads/${threadId}`, { method: 'GET' });
  if (data?.ok === false || !Array.isArray(data?.messages) ||
      (data?.thread?.id != null && String(data.thread.id) !== threadId)) {
    throw new ApiError('Could not verify this conversation.', { status: 409 });
  }
  const rawRecords = data.messages;
  const messages: CopilotMessage[] = [];

  for (const rec of rawRecords) {
    if (rec?.role === 'user' || rec?.role === 'assistant') {
      const previous = messages[messages.length - 1];
      const normalized = normalizeAgentTurnPayload(rec, threadId, { history: true, prompt: rec.role === 'assistant' && previous?.role === 'user' ? previous.content : undefined });
      messages.push({
        id: String(rec.id ?? `m-${messages.length}`),
        role: rec.role,
        content: rec.role === 'assistant' ? normalized.reply : String(rec.content ?? ''),
        created_at: rec.created_at,
        proposal: normalized.proposal,
        proposed_actions: normalized.proposed_actions,
        input_card: normalized.input_card,
        plan_card: normalized.plan_card,
        plan_steps: normalized.plan_steps,
        question_patch: normalized.question_patch,
        visual_blocks: normalized.visual_blocks,
        printable_card: normalized.printable_card,
        memory_events: normalized.memory_events,
        followup_mode: normalized.followup_mode,
        closing_question: normalized.closing_question,
        followups: normalized.followups,
        post_followups: normalized.post_followups,
        sources: normalized.sources,
        tool_trace: normalized.tool_trace,
        error_code: normalized.error_code,
        receipt: normalized.receipt,
        feedback: rec.feedback === 'up' || rec.feedback === 'down' ? rec.feedback : null,
      });
      continue;
    }

    const turnId = String(rec?.id ?? `t-${messages.length}`);
    const attNames = Array.isArray(rec?.attachments)
      ? rec.attachments.map((a: any) => String(a?.filename ?? a?.name ?? '')).filter(Boolean).join(', ')
      : '';
    if (rec?.prompt) {
      messages.push({
        id: `${turnId}-u`,
        role: 'user',
        content: String(rec.prompt),
        attachment_name: attNames || undefined,
        created_at: rec.created_at,
      });
    }
    const normalized = normalizeAgentTurnPayload(rec, threadId, { history: true });
    if (
      normalized.reply ||
      normalized.input_card ||
      normalized.proposed_actions?.length ||
      normalized.plan_card ||
      normalized.question_patch ||
      normalized.visual_blocks?.length ||
      normalized.printable_card
    ) {
      messages.push({
        id: turnId,
        role: 'assistant',
        content: normalized.reply,
        created_at: rec.created_at,
        proposal: normalized.proposal,
        proposed_actions: normalized.proposed_actions,
        input_card: normalized.input_card,
        plan_card: normalized.plan_card,
        plan_steps: normalized.plan_steps,
        question_patch: normalized.question_patch,
        visual_blocks: normalized.visual_blocks,
        printable_card: normalized.printable_card,
        memory_events: normalized.memory_events,
        followup_mode: normalized.followup_mode,
        closing_question: normalized.closing_question,
        followups: normalized.followups,
        post_followups: normalized.post_followups,
        sources: normalized.sources,
        tool_trace: normalized.tool_trace,
        error_code: normalized.error_code,
        receipt: normalized.receipt,
        feedback: rec?.feedback === 'up' || rec?.feedback === 'down' ? rec.feedback : null,
      });
    }
  }

  return {
    thread: {
      id: String(data?.thread?.id ?? threadId),
      title: String(data?.thread?.title ?? 'Conversation'),
      updated_at: data?.thread?.updated_at,
      pinned: Boolean(data?.thread?.pinned),
    },
    messages,
  };
}

export async function updateCopilotThread(
  threadId: string,
  updates: { title?: string; pinned?: boolean },
  role?: UserRole
): Promise<{ ok: boolean; thread?: CopilotThread }> {
  assertStaffRole(role);
  return apiRequest(`/api/v1/ai/copilot-threads/${threadId}`, {
    method: 'PATCH',
    body: updates,
  });
}

export async function deleteCopilotThread(threadId: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest(`/api/v1/ai/copilot-threads/${threadId}`, { method: 'DELETE' });
}

export async function fetchCopilotMemories(role?: UserRole): Promise<{ memories: CopilotMemoryItem[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-memories', { method: 'GET' });
  return { memories: Array.isArray(data?.memories) ? data.memories : [] };
}

export async function addCopilotMemory(content: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'POST',
    body: { content, category: 'preference' },
  });
}

export async function deleteCopilotMemory(id: string | number, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'DELETE',
    query: { id },
  });
}

export async function fetchCopilotSavedPrompts(role?: UserRole): Promise<{ prompts: CopilotSavedPrompt[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-saved-prompts', { method: 'GET' });
  const rawList = Array.isArray(data?.saved_prompts)
    ? data.saved_prompts
    : Array.isArray(data?.prompts)
    ? data.prompts
    : [];
  return { prompts: rawList };
}

export async function saveCopilotPrompt(
  payload: { title: string; prompt: string; tool_id?: string },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-saved-prompts', {
    method: 'POST',
    body: {
      title: payload.title,
      prompt: payload.prompt,
    },
  });
}

export async function deleteCopilotPrompt(id: string | number, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-saved-prompts', {
    method: 'DELETE',
    query: { id },
  });
}

export interface CopilotPlaybookRule {
  id: string | number;
  title: string;
  body: string;
  category?: string;
  active: boolean;
}

export async function fetchCopilotPlaybooks(
  role?: UserRole
): Promise<{ can_edit: boolean; playbooks: CopilotPlaybookRule[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-playbooks', { method: 'GET' });
  const rawList = Array.isArray(data?.playbooks) ? data.playbooks : [];
  return {
    can_edit: role === 'admin' && data?.can_edit === true,
    playbooks: rawList.map((p: any) => ({
      id: p?.id ?? '',
      title: String(p?.title ?? p?.category ?? 'School guideline'),
      body: String(p?.body ?? p?.content ?? ''),
      category: p?.category ? String(p.category) : 'general',
      active: p?.active !== undefined ? Boolean(p.active) : true,
    })),
  };
}

export async function saveCopilotPlaybook(
  payload: { id?: string | number; title?: string; body?: string; category?: string; active?: boolean },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  const isUpdate = Boolean(payload.id);
  return apiRequest('/api/v1/ai/copilot-playbooks', {
    method: isUpdate ? 'PATCH' : 'POST',
    body: {
      ...(isUpdate ? { id: payload.id } : {}),
      ...(payload.category || payload.title ? { category: payload.category || payload.title || 'general' } : {}),
      ...(payload.body !== undefined ? { content: payload.body } : {}),
      ...(payload.active !== undefined ? { active: payload.active } : {}),
    },
  });
}

export async function deleteCopilotPlaybook(id: string | number, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-playbooks', {
    method: 'DELETE',
    query: { id },
  });
}

export async function sendCopilotFeedback(
  payload: {
    message_id?: string;
    thread_id?: string;
    rating: 'up' | 'down' | '';
    reason?: string;
    reasons?: string[];
    comment?: string;
  },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  const reasonsList =
    Array.isArray(payload.reasons) && payload.reasons.length > 0
      ? payload.reasons
      : payload.reason
      ? [payload.reason]
      : [];
  return apiRequest('/api/v1/ai/copilot-feedback', {
    method: 'POST',
    body: {
      message_id: payload.message_id,
      thread_id: payload.thread_id,
      feedback: payload.rating,
      reasons: reasonsList,
      comment: payload.comment ?? payload.reason ?? '',
      page_type: 'mobile',
    },
  });
}

export interface CopilotWelcomeResponse {
  ok: boolean;
  greeting_lead: string;
  greeting_name: string;
  headline_prefix: string;
  headline_accent: string;
  starters: Array<{ icon: string; label: string; prompt: string }>;
  source: 'ai' | 'local';
  cached?: boolean;
}

const WELCOME_ICON_MAP: Record<string, string> = {
  spark: 'spark',
  shield: 'shield',
  users: 'users',
  edit: 'edit',
  clock: 'clock',
  chart: 'chart',
  bolt: 'activity',
  check: 'check-circle',
  layers: 'layers',
};

export async function fetchCopilotWelcome(
  role?: UserRole,
  opts?: { refresh?: boolean; pageType?: string; examId?: number | null }
): Promise<CopilotWelcomeResponse> {
  assertStaffRole(role);
  const localHour = new Date().getHours();
  const data = await apiRequest<any>('/api/v1/ai/copilot-welcome', {
    method: 'GET',
    query: {
      local_hour: localHour,
      page_type: opts?.pageType || 'dashboard',
      surface: 'mobile',
      refresh: opts?.refresh ? '1' : '0',
      ...(opts?.examId ? { exam_id: opts.examId } : {}),
    },
  });
  const rawStarters = Array.isArray(data?.starters) ? data.starters : [];
  const starters = rawStarters
    .map((s: any) => ({
      icon: WELCOME_ICON_MAP[String(s?.icon || 'spark').toLowerCase()] || 'spark',
      label: String(s?.label || '').trim(),
      prompt: String(s?.prompt || s?.label || '').trim(),
    }))
    .filter(
      (s: { icon: string; label: string; prompt: string }) =>
        s.label.length > 0 &&
        s.prompt.length > 0 &&
        !isWebOnlyNavigationText(s.label) &&
        !isWebOnlyNavigationText(s.prompt)
    )
    .slice(0, 4);
  return {
    ok: Boolean(data?.ok ?? true),
    greeting_lead: String(data?.greeting_lead || '').trim(),
    greeting_name: String(data?.greeting_name || '').trim(),
    headline_prefix: String(data?.headline_prefix || '').trim(),
    headline_accent: String(data?.headline_accent || '').trim(),
    starters,
    source: data?.source === 'ai' ? 'ai' : 'local',
    cached: Boolean(data?.cached),
  };
}

// ---------------------------------------------------------------------------
// V12 Protocol APIs: Cursor Paging, Durable Uploads, Protected Handover,
// Operation Reconciliation, and Separate Memory & Pattern Learning Controls
// ---------------------------------------------------------------------------

export interface CopilotThreadsCursorPage {
  items: CopilotThread[];
  profile?: CopilotActorProfile | null;
  next_cursor: string | null;
  has_more: boolean;
}

export async function fetchCopilotThreadsPage(
  opts: { query?: string; cursor?: string | null; limit?: number; includeProfile?: boolean } = {},
  role?: UserRole
): Promise<CopilotThreadsCursorPage> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-threads', {
    method: 'GET',
    query: {
      ...(opts.query ? { q: opts.query } : {}),
      ...(opts.cursor ? { cursor: opts.cursor } : {}),
      limit: opts.limit ?? 24,
      ...(opts.includeProfile ? { include_profile: '1' } : {}),
    },
  });
  const rawList = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.threads)
    ? data.threads
    : [];
  const items: CopilotThread[] = rawList.map((t: any) => ({
    id: String(t?.id ?? ''),
    title: String(t?.title || t?.last_prompt || 'Conversation'),
    updated_at: t?.updated_at ?? t?.created_at ?? undefined,
    message_count: Number(t?.turn_count ?? t?.message_count ?? 0),
    pinned: Boolean(t?.pinned),
  }));
  return {
    items,
    ...(opts.includeProfile ? {profile: normalizeCopilotProfile(data?.profile, role)} : {}),
    next_cursor: typeof data?.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null,
    has_more: Boolean(data?.has_more && data?.next_cursor),
  };
}

export interface DurableUploadResult {
  upload_id: string;
  filename: string;
  mime_type: string;
  kind: 'image' | 'pdf' | 'document';
  size_bytes: number;
  state: 'uploading' | 'checking' | 'ready' | 'failed' | 'expired';
  preview_available: boolean;
  expires_at: string;
}

export async function uploadCopilotFile(
  payload: {
    filename: string;
    mime_type?: string;
    data_url?: string;
    file_base64?: string;
    extracted_text?: string;
    signal?: AbortSignal;
    onProgress?: (percent: number) => void;
    onChecking?: () => void;
  },
  role?: UserRole
): Promise<DurableUploadResult> {
  assertStaffRole(role);
  const bodyObj = {
    filename: payload.filename,
    mime_type: payload.mime_type,
    data_url: payload.data_url,
    file_base64: payload.file_base64,
    extracted_text: payload.extracted_text,
    auto_complete: true,
  };

  const cancelled = () => new ApiError('Upload cancelled.', { code: 'ABORTED' });
  if (payload.signal?.aborted) throw cancelled();
  let created: any;
  if (typeof XMLHttpRequest !== 'undefined' && payload.onProgress) {
    const token = await getStoredToken();
    const url = `${getApiBaseUrl()}/api/v1/ai/copilot-uploads`;
    created = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.timeout = 45000;
      if (payload.signal?.aborted) return reject(cancelled());
      const abort = () => { xhr.abort(); reject(cancelled()); };
      payload.signal?.addEventListener('abort', abort, {once:true});
      xhr.onloadend = () => payload.signal?.removeEventListener('abort', abort);
      xhr.onabort = () => reject(cancelled());
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('X-CogniTara-Client', 'mobile');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      if (Platform.OS === 'web') xhr.withCredentials = true;

      if (xhr.upload) {
        xhr.upload.onload = () => payload.onChecking?.();
        let last = 0;
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.min(100, Math.floor((ev.loaded / ev.total) * 100));
            if (pct > last) {
              last = pct;
              if (pct === 100) payload.onChecking?.();
              else payload.onProgress?.(pct);
            }
          }
        };
      }
      xhr.onload = () => {
        let parsed: any = null;
        try {
          parsed = JSON.parse(xhr.responseText || '{}');
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && readUploadSession(parsed)) {
          resolve(parsed);
        } else {
          if (xhr.status === 401) {
            void getStoredToken().then((currentToken) => {
              if (token && currentToken === token) {
                notifyUnauthorized();
              }
            }).catch(() => {});
          }
          reject(
            new ApiError(parsed?.message || `Upload failed (${xhr.status})`, {
              status: xhr.status,
              code: parsed?.error,
            })
          );
        }
      };
      xhr.onerror = () => reject(new ApiError('Upload interrupted. Check your connection and retry.', { isNetwork: true }));
      xhr.ontimeout = () => reject(new ApiError('Upload timed out. Tap retry to upload again.', { isNetwork: true }));
      xhr.send(JSON.stringify(bodyObj));
    });
    if (token !== await getStoredToken()) throw cancelled();
  } else {
    created = await apiRequest<any>('/api/v1/ai/copilot-uploads', {
      method: 'POST',
      body: bodyObj,
      signal: payload.signal,
      timeoutMs: 45000,
    });
    if (!readUploadSession(created)) {
      throw new ApiError(created?.message || 'Could not upload file.');
    }
  }

  if (payload.signal?.aborted) throw cancelled();
  const initial = readUploadSession(created);
  if (initial.state === 'ready') return initial as DurableUploadResult;
  if (initial.state !== 'checking') throw new ApiError('The file could not be verified. Please retry.');
  const uploadId = String(initial.upload_id);
  payload.onChecking?.();

  const completed = await apiRequest<any>(`/api/v1/ai/copilot-uploads/${uploadId}/complete`, {
    method: 'POST',
    timeoutMs: 30000,
    signal: payload.signal,
  });
  if (payload.signal?.aborted) throw cancelled();
  if (!readUploadSession(completed, uploadId)) {
    throw new ApiError(completed?.message || 'File verification failed.');
  }
  return readUploadSession(completed, uploadId) as DurableUploadResult;
}

export async function fetchCopilotUploadPreview(
  uploadId: string,
  role?: UserRole
): Promise<{ preview_data_url?: string; preview_text?: string; upload?: DurableUploadResult }> {
  assertStaffRole(role);
  const res = await apiRequest<any>(`/api/v1/ai/copilot-uploads/${uploadId}`, {
    method: 'GET',
    query: { preview: '1' },
  });
  return {
    upload: readUploadSession(res) ?? undefined,
    preview_data_url: res?.preview_data_url ? String(res.preview_data_url) : undefined,
    preview_text: res?.preview_text ? String(res.preview_text) : undefined,
  };
}

export async function deleteCopilotUpload(uploadId: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest(`/api/v1/ai/copilot-uploads/${uploadId}`, { method: 'DELETE' });
}

export interface HandoverRevealResult {
  ok: boolean;
  code?: string;
  message?: string;
  username?: string;
  full_name?: string;
  class_name?: string;
  account_kind?: string;
  temporary_password?: string;
  must_change_on_first_login?: boolean;
}

export async function revealHandoverSecret(
  handoverId: string,
  role?: UserRole
): Promise<HandoverRevealResult> {
  assertStaffRole(role);
  const res = await apiRequest<any>('/api/v1/ai/copilot-handover', {
    method: 'POST',
    body: { action: 'reveal', handover_id: handoverId },
  });
  if (!res || res.ok !== true) {
    return {
      ok: false,
      code: res?.code || res?.error || 'unavailable',
      message: res?.message || 'Sign-in details are no longer available.',
    };
  }
  return {
    ok: true,
    username: String(res.username || ''),
    full_name: String(res.full_name || ''),
    class_name: res.class_name ? String(res.class_name) : undefined,
    account_kind: res.account_kind ? String(res.account_kind) : undefined,
    temporary_password: String(res.temporary_password || ''),
    must_change_on_first_login: Boolean(res.must_change_on_first_login),
  };
}

export async function setHandoverPassword(
  handoverId: string,
  password: string,
  role?: UserRole
): Promise<{ ok: boolean; message?: string; username?: string }> {
  assertStaffRole(role);
  const res = await apiRequest<any>('/api/v1/ai/copilot-handover', {
    method: 'POST',
    body: { action: 'set_password', handover_id: handoverId, password },
  });
  return {
    ok: res?.ok === true,
    message: res?.message ? String(res.message) : undefined,
    username: res?.username ? String(res.username) : undefined,
  };
}

export async function revokeHandover(handoverId: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  const res = await apiRequest<any>('/api/v1/ai/copilot-handover', {
    method: 'POST',
    body: { action: 'revoke', handover_id: handoverId },
  });
  return { ok: res?.ok === true };
}

export async function reconcileCopilotOperation(
  operationId: string,
  role?: UserRole
): Promise<{ ok: boolean; found: boolean; receipt?: CopilotV12Receipt | null; response_body?: any }> {
  assertStaffRole(role);
  const res = await apiRequest<any>(`/api/v1/ai/copilot-operations/${encodeURIComponent(operationId)}`, {
    method: 'GET',
  });
  // This portal returns a flattened response with no "found" field.
  const receipt = normalizeV12Receipt(res?.receipt);
  const found = res?.found !== false && receipt?.operation_id === operationId;
  return {
    ok: res?.ok === true,
    found,
    receipt: found ? receipt : null,
    response_body: found ? res?.response_body ?? res : undefined,
  };
}

// Production returns flat flags. Gateways may return a nested settings object.
// Never turn recall back on by default when a malformed response is received.
function readMemorySettings(data: any): CopilotV12MemorySettings {
  if (data?.ok !== true) throw new ApiError('Could not verify memory settings.');
  const s = data.settings ?? data;
  const recall = s.allow_recall ?? s.memory_enabled;
  return {
    memory_enabled: (s.memory_enabled ?? recall) === true,
    allow_recall: recall === true && s.memory_enabled !== false,
    allow_learning: s.allow_learning === true,
    allow_recent_context: s.allow_recent_context === true,
  };
}

export async function fetchCopilotMemoriesV12(
  role?: UserRole
): Promise<{ memories: CopilotMemoryItem[]; settings: CopilotV12MemorySettings }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-memories', { method: 'GET' });
  return {
    memories: Array.isArray(data?.memories) ? data.memories : [],
    settings: readMemorySettings(data),
  };
}

export async function updateCopilotMemorySettings(
  patch: Partial<CopilotV12MemorySettings>,
  role?: UserRole
): Promise<CopilotV12MemorySettings> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-memories', {
    method: 'PATCH',
    body: patch,
  });
  const saved = readMemorySettings(data);
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && ((data.settings ?? data)[key] !== value ||
        saved[key as keyof CopilotV12MemorySettings] !== value)) {
      throw new ApiError('Could not confirm that preference.');
    }
  }
  return saved;
}

export async function editCopilotMemory(
  id: string | number,
  content: string,
  category?: string,
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'PATCH',
    body: { id, content, ...(category ? { category } : {}) },
  });
}

export async function resolveCopilotLearningSuggestion(
  patternKey: string,
  decision: 'accept' | 'decline',
  role?: UserRole
): Promise<{ ok: boolean; memory?: CopilotMemoryItem }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'POST',
    body: { learning_decision: decision, pattern_key: patternKey },
  });
}

export async function clearCopilotRecentContext(role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'DELETE',
    query: { scope: 'recent_context' },
  });
}
