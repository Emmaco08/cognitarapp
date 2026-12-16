import { Platform } from 'react-native';
import { apiRequest, ApiError, getApiBaseUrl, getStoredToken } from './client';
import { normalizeStaffQuestion } from './exams';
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
  CopilotThread,
  CopilotVisualBlock,
  UserRole,
} from './types';

function assertStaffRole(role?: UserRole) {
  if (role === 'student') {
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
  const rawState = String(raw.state ?? raw.persisted_state ?? '').trim().toLowerCase();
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
  };
}

export function normalizeInputCard(raw: any): CopilotInputCard | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.fields) || !raw.fields.length) return null;
  const rawState = String(raw.state ?? raw.persisted_state ?? '').trim().toLowerCase();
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
  };
}

export function normalizePlanCard(raw: any): CopilotPlanCard | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps) || !raw.steps.length) return null;
  const rawState = String(raw.state ?? raw.persisted_state ?? '').trim().toLowerCase();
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
  };
}

export function normalizeQuestionPatch(raw: any): CopilotQuestionPatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawOps = Array.isArray(raw.ops) ? raw.ops : Array.isArray(raw.questions) ? raw.questions : Array.isArray(raw.items) ? raw.items : [];
  if (!rawOps.length) return null;
  const rawState = String(raw.state ?? raw.persisted_state ?? '').trim().toLowerCase();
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
          option1: String(src?.option1 ?? src?.option_a ?? optsArr[0] ?? '').trim(),
          option2: String(src?.option2 ?? src?.option_b ?? optsArr[1] ?? '').trim(),
          option3: String(src?.option3 ?? src?.option_c ?? optsArr[2] ?? '').trim(),
          option4: String(src?.option4 ?? src?.option_d ?? optsArr[3] ?? '').trim(),
          answer: String(src?.answer ?? src?.correct_option ?? 'A').trim(),
          explanation: src?.explanation ? String(src.explanation) : '',
          difficulty: src?.difficulty ? String(src.difficulty) : 'medium',
          mandatory: Boolean(src?.mandatory),
          points: src?.points != null ? Number(src.points) : 1,
          target_id: op?.target_id != null ? Number(op.target_id) : src?.target_id != null ? Number(src.target_id) : undefined,
          verification:
            op?.verification && typeof op.verification === 'object'
              ? op.verification
              : src?.verification && typeof src.verification === 'object'
              ? src.verification
              : undefined,
        };
      })
      .filter((item: any) => item.question.length > 0),
    state,
    result_message: raw.result_message ?? raw.persisted_message ? String(raw.result_message ?? raw.persisted_message) : undefined,
    undo_payload: raw.undo_payload && typeof raw.undo_payload === 'object' ? raw.undo_payload : null,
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

function extractSources(data: any): Array<{ title: string; url: string }> | undefined {
  const direct = Array.isArray(data?.sources)
    ? data.sources
    : Array.isArray(data?.web_sources)
    ? data.web_sources
    : [];
  const extracted: Array<{ title: string; url: string }> = [];
  for (const s of direct) {
    if (s?.url) extracted.push({ title: String(s.title ?? s.url), url: String(s.url) });
  }
  const vblocks = Array.isArray(data?.visual_blocks) ? data.visual_blocks : [];
  for (const b of vblocks) {
    if (b?.type === 'web_sources' && Array.isArray(b.items)) {
      for (const s of b.items) {
        if (s?.url) extracted.push({ title: String(s.title ?? s.domain ?? s.url), url: String(s.url) });
      }
    }
  }
  const trace = Array.isArray(data?.tool_trace) ? data.tool_trace : [];
  for (const t of trace) {
    if (Array.isArray(t?.sources)) {
      for (const s of t.sources) {
        if (s?.url) extracted.push({ title: String(s.title ?? s.url), url: String(s.url) });
      }
    }
  }
  const seen = new Set<string>();
  const deduped = extracted.filter((s) => {
    if (!s.url || seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  });
  return deduped.length > 0 ? deduped : undefined;
}

export function normalizeAgentTurnPayload(data: any, fallbackThreadId?: string | null) {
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
  const proposedActions = (rawActions.map(normalizeProposal).filter(Boolean) as CopilotProposal[]).filter(
    (a) => a.action_type !== 'navigate' && a.action_type !== 'open_page'
  );
  const inputCard = normalizeInputCard(data?.input_card);
  const planCard = normalizePlanCard(data?.plan_card);
  const questionPatch = normalizeQuestionPatch(data?.question_patch ?? data?.patch);
  const visualBlocks: CopilotVisualBlock[] = Array.isArray(data?.visual_blocks) ? data.visual_blocks : [];
  const printableCard: CopilotPrintableCard | null =
    data?.printable_card && typeof data.printable_card === 'object' ? data.printable_card : null;
  const memoryEvents: CopilotMemoryEvent[] = Array.isArray(data?.memory_events) ? data.memory_events : [];
  const followups = normalizeFollowups(data?.followups);
  const postFollowups = normalizeFollowups(data?.post_followups);
  const rawFMode = String(data?.followup_mode ?? (followups.length ? 'cards' : 'none')).trim().toLowerCase();
  const followupMode: 'yes_no' | 'cards' | 'none' =
    rawFMode === 'yes_no' && closingQuestion && followups.length > 0
      ? 'yes_no'
      : followups.length > 0 && rawFMode !== 'none'
      ? 'cards'
      : 'none';
  const toolTrace = Array.isArray(data?.tool_trace)
    ? data.tool_trace.map((t: any) => ({ tool: String(t?.tool ?? ''), label: t?.label ? String(t.label) : undefined }))
    : undefined;

  return {
    ok: Boolean(data?.ok ?? true),
    thread_id: data?.thread_id ?? fallbackThreadId ?? undefined,
    thread_title: data?.thread_title ? String(data.thread_title) : undefined,
    reply: baseReply || (inputCard || proposedActions.length || planCard || questionPatch ? '' : 'Done.'),
    proposal: proposedActions[0] ?? null,
    proposed_actions: proposedActions.length ? proposedActions : undefined,
    input_card: inputCard,
    plan_card: planCard,
    plan_steps: normalizePlanSteps(data?.plan_steps ?? data?.plan_card),
    question_patch: questionPatch,
    visual_blocks: visualBlocks.length ? visualBlocks : undefined,
    printable_card: printableCard,
    memory_events: memoryEvents.length ? memoryEvents : undefined,
    followup_mode: followupMode,
    closing_question: closingQuestion || undefined,
    followups: followups.length ? followups : undefined,
    post_followups: postFollowups.length ? postFollowups : undefined,
    sources: extractSources(data),
    tool_trace: toolTrace,
    message_id: data?.message_id ? String(data.message_id) : undefined,
  };
}

export type CopilotSendResult = ReturnType<typeof normalizeAgentTurnPayload>;

export async function fetchCopilotProfile(role?: UserRole): Promise<CopilotActorProfile | null> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-threads', {
    method: 'GET',
    query: { include_profile: '1' },
  });
  const p = data?.profile;
  if (!p || typeof p !== 'object') return null;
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
    exam_count: Number(p.exam_count ?? 0),
    ce_exam_count: p.ce_exam_count != null ? Number(p.ce_exam_count) : undefined,
    active_exam_count: Number(p.active_exam_count ?? 0),
    pending_approvals_count: Number(p.pending_approvals_count ?? 0),
    accessible_exams: Array.isArray(p.accessible_exams) ? p.accessible_exams : [],
    accessible_ce_exams: Array.isArray(p.accessible_ce_exams) ? p.accessible_ce_exams : [],
  };
}

function sendNdjsonRequest(
  url: string,
  bodyObj: Record<string, unknown>,
  token: string | null,
  onStatus?: (label: string) => void,
  timeoutMs = 75000
): Promise<any> {
  return new Promise((resolve, reject) => {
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
    let buffer = '';
    let donePayload: any = null;
    let streamError: string | null = null;

    const processChunk = (fullText: string) => {
      if (fullText.length <= consumed) return;
      const chunk = fullText.slice(consumed);
      consumed = fullText.length;
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        try {
          const ev = JSON.parse(line);
          if (ev?.event === 'status' && typeof ev.label === 'string' && ev.label.trim()) {
            onStatus?.(ev.label.trim());
          } else if (ev?.event === 'done' && ev.payload) {
            donePayload = ev.payload;
          } else if (ev?.event === 'error') {
            streamError = String(ev.message || 'Copilot request failed.');
          }
        } catch {
          // Wait for complete JSON
        }
      }
    };

    xhr.onprogress = () => {
      try {
        processChunk(xhr.responseText || '');
      } catch {
        // Ignore partial chunk read error
      }
    };

    xhr.onload = () => {
      const fullText = xhr.responseText || '';
      processChunk(fullText);
      const trailing = buffer.trim();
      if (trailing) {
        try {
          const ev = JSON.parse(trailing);
          if (ev?.event === 'done' && ev.payload) donePayload = ev.payload;
          else if (ev?.event === 'error') streamError = String(ev.message || 'Copilot request failed.');
          else if (!donePayload && typeof ev === 'object') donePayload = ev;
        } catch {
          // Try full body parse below
        }
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        let parsedErr: any = null;
        try {
          parsedErr = JSON.parse(fullText);
        } catch {}
        reject(
          new ApiError(
            parsedErr?.message || parsedErr?.error || streamError || `Request failed (${xhr.status})`,
            { status: xhr.status, code: parsedErr?.code, data: parsedErr }
          )
        );
        return;
      }

      if (streamError && !donePayload) {
        reject(new ApiError(streamError, { status: 502 }));
        return;
      }

      if (donePayload) {
        resolve(donePayload);
        return;
      }

      try {
        resolve(JSON.parse(fullText));
      } catch {
        reject(new ApiError('Copilot returned an empty response.', { status: 502 }));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Connection interrupted. Please check your internet and try again.', { isNetwork: true }));
    };
    xhr.ontimeout = () => {
      reject(new ApiError('Copilot took too long to respond. Please try again.', { isNetwork: true }));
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
  if (quotedText && quotedText.trim()) {
    promptText = `Regarding: "${quotedText.trim()}"\n\n${promptText}`;
  }
  return promptText;
}

export async function sendCopilotMessage(
  payload: {
    message: string;
    thread_id?: string | null;
    tool_id?: string | null;
    exam_id?: number | null;
    attachment_text?: string | null;
    attachment_name?: string | null;
    attachment_kind?: 'image' | 'document' | 'pdf';
    attachment_base64?: string | null;
    attachment_images?: string[];
    quoted_text?: string | null;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    use_agent?: boolean;
    onStatus?: (label: string) => void;
  },
  role?: UserRole
): Promise<CopilotSendResult> {
  assertStaffRole(role);

  const promptText = buildCopilotPromptText(payload.message, payload.tool_id, payload.quoted_text);
  const hasAttachment = Boolean(
    payload.attachment_name &&
      (payload.attachment_text || payload.attachment_base64 || (payload.attachment_images && payload.attachment_images.length))
  );
  const attachments = hasAttachment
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

  const requestBody: Record<string, unknown> = {
    prompt: promptText,
    message: promptText,
    thread_id: payload.thread_id ?? undefined,
    history: payload.history ?? undefined,
    page_context: {
      exam_id: payload.exam_id ?? undefined,
      tool_id: payload.tool_id ?? undefined,
      surface: 'mobile',
      platform: 'mobile',
    },
    ...(attachments ? { attachments } : {}),
  };

  let data: any;
  if (typeof XMLHttpRequest !== 'undefined' && payload.onStatus) {
    const token = await getStoredToken();
    const url = `${getApiBaseUrl()}/api/v1/ai/copilot-agent`;
    data = await sendNdjsonRequest(url, requestBody, token, payload.onStatus, 75000);
  } else {
    data = await apiRequest<any>('/api/v1/ai/copilot-agent', {
      method: 'POST',
      headers: { 'X-CogniTara-Client': 'mobile' },
      body: { ...requestBody, stream: false },
      timeoutMs: 75000,
    });
  }

  return normalizeAgentTurnPayload(data, payload.thread_id);
}

export async function executeCopilotAction(
  payload: {
    action_type: string;
    action_payload: Record<string, unknown>;
    thread_id?: string | null;
    message_id?: string | null;
    card_kind?: 'action' | 'patch' | 'input_card' | 'plan' | 'plan_card';
    action_index?: number;
    undo?: boolean;
    undo_payload?: Record<string, unknown> | null;
    confirmed: true;
  },
  role?: UserRole
): Promise<{
  ok: boolean;
  summary: string;
  undo_payload?: Record<string, unknown> | null;
  post_followups?: CopilotFollowupItem[];
  href?: string;
  created_exam_id?: number;
  created_exam_name?: string;
  data?: any;
}> {
  assertStaffRole(role);
  const blockedAdminActions = new Set([
    'create_regular_exam',
    'create_jamb_exam',
    'add_regular_questions',
    'create_exam',
    'create_jamb_cbt_exam',
  ]);
  if (role === 'admin' && blockedAdminActions.has(payload.action_type)) {
    throw new ApiError('Administrators can only execute authoring actions on Common Entrance exams.', {
      status: 403,
      code: 'ADMIN_COPILOT_AUTHORING_FORBIDDEN',
    });
  }
  const res = await apiRequest<any>('/api/v1/ai/copilot-execute', {
    method: 'POST',
    body: {
      action_type: payload.action_type,
      params: payload.action_payload ?? {},
      thread_id: payload.thread_id ?? undefined,
      message_id: payload.message_id ?? undefined,
      card_kind: payload.card_kind ?? undefined,
      action_index: payload.action_index ?? 0,
      undo: Boolean(payload.undo),
      undo_payload: payload.undo_payload ?? undefined,
      confirmed: true,
    },
    timeoutMs: 45000,
  });
  return {
    ok: Boolean(res?.ok ?? true),
    summary: String(res?.summary ?? res?.message ?? 'Action completed.'),
    undo_payload: res?.undo_payload && typeof res.undo_payload === 'object' ? res.undo_payload : null,
    post_followups: normalizeFollowups(res?.post_followups),
    href: res?.href ? String(res.href) : undefined,
    created_exam_id: res?.created_exam_id != null ? Number(res.created_exam_id) : undefined,
    created_exam_name: res?.created_exam_name ? String(res.created_exam_name) : undefined,
    data: res,
  };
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
  payload: { text?: string; file_base64?: string; file_name?: string; exam_id?: number },
  role?: UserRole
): Promise<{ questions: Array<Record<string, unknown>> }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/parse-questions', {
    method: 'POST',
    body: {
      ...(payload.text ? { text: payload.text } : {}),
      ...(payload.file_base64 ? { file_base64: payload.file_base64 } : {}),
      ...(payload.file_name ? { file_name: payload.file_name } : {}),
    },
    timeoutMs: 60000,
  });
  const rawQuestions = Array.isArray(data?.questions) ? data.questions : [];
  return {
    questions: rawQuestions.map((q: any) => ({
      ...q,
      ...normalizeStaffQuestion(q),
    })),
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
  const rawRecords = Array.isArray(data?.messages) ? data.messages : [];
  const messages: CopilotMessage[] = [];

  for (const rec of rawRecords) {
    if (rec?.role === 'user' || rec?.role === 'assistant') {
      const normalized = normalizeAgentTurnPayload(rec, threadId);
      messages.push({
        id: String(rec.id ?? `m-${messages.length}`),
        role: rec.role,
        content: String(rec.content ?? normalized.reply ?? ''),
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
    const normalized = normalizeAgentTurnPayload(rec, threadId);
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
    can_edit: Boolean(data?.can_edit ?? role === 'admin'),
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
