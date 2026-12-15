import { apiRequest, ApiError } from './client';
import { normalizeStaffQuestion } from './exams';
import {
  CopilotMemoryItem,
  CopilotMessage,
  CopilotProposal,
  CopilotSavedPrompt,
  CopilotThread,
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

function normalizeProposal(raw: any): CopilotProposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const detailsText = Array.isArray(raw.details)
    ? raw.details.map(String).filter(Boolean).join(' · ')
    : '';
  return {
    id: raw.id ? String(raw.id) : undefined,
    action_type: String(raw.action_type ?? raw.type ?? ''),
    title: String(raw.title ?? 'Confirm action'),
    summary: String(raw.summary ?? detailsText ?? ''),
    payload: (raw.params && typeof raw.params === 'object'
      ? raw.params
      : raw.payload && typeof raw.payload === 'object'
      ? raw.payload
      : {}) as Record<string, unknown>,
    destructive: Boolean(raw.cautionary ?? raw.destructive),
    executed: Boolean(raw.executed),
    result_summary: raw.result_summary ? String(raw.result_summary) : undefined,
  };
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
  if (direct.length > 0) {
    return direct
      .map((s: any) => ({ title: String(s?.title ?? s?.url ?? 'Source'), url: String(s?.url ?? '') }))
      .filter((s: { url: string }) => Boolean(s.url));
  }
  const trace = Array.isArray(data?.tool_trace) ? data.tool_trace : [];
  const extracted: Array<{ title: string; url: string }> = [];
  for (const t of trace) {
    if (Array.isArray(t?.sources)) {
      for (const s of t.sources) {
        if (s?.url) extracted.push({ title: String(s.title ?? s.url), url: String(s.url) });
      }
    }
  }
  return extracted.length > 0 ? extracted : undefined;
}

export async function fetchCopilotWelcome(role?: UserRole): Promise<{
  greeting?: string;
  suggestions?: Array<{ id?: string; label: string; prompt?: string; icon?: string }>;
  briefing_hint?: string;
}> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-welcome', { method: 'GET' });
  const starters = Array.isArray(data?.starters)
    ? data.starters
    : Array.isArray(data?.suggestions)
    ? data.suggestions
    : [];
  return {
    greeting: data?.greeting ?? (data?.greeting_lead ? `${data.greeting_lead} ${data.greeting_name || ''}`.trim() : undefined),
    suggestions: starters.map((s: any, idx: number) => ({
      id: s?.id ?? String(idx),
      label: String(s?.label ?? ''),
      prompt: String(s?.prompt ?? s?.label ?? ''),
      icon: s?.icon ?? undefined,
    })),
    briefing_hint: data?.briefing_hint,
  };
}

export async function sendCopilotMessage(
  payload: {
    message: string;
    thread_id?: string | null;
    tool_id?: string | null;
    exam_id?: number | null;
    attachment_text?: string | null;
    attachment_name?: string | null;
    quoted_text?: string | null;
    use_agent?: boolean;
  },
  role?: UserRole
): Promise<{
  ok: boolean;
  thread_id?: string;
  reply: string;
  proposal?: CopilotProposal | null;
  plan_steps?: Array<{ label: string; status: 'pending' | 'done' | 'active' }>;
  sources?: Array<{ title: string; url: string }>;
  message_id?: string;
}> {
  assertStaffRole(role);

  // Compose rich prompt with quote/tool context while keeping backend copilot-agent schema exact
  let promptText = payload.message.trim();
  if (payload.quoted_text) {
    promptText = `Regarding: "${payload.quoted_text.trim()}"\n\n${promptText}`;
  }
  const attachments =
    payload.attachment_text && payload.attachment_name
      ? [{ name: payload.attachment_name, kind: 'text', text: payload.attachment_text }]
      : undefined;

  // Always call the server-side persisted Portal Copilot Agent (never the desktop single-step /copilot-chat relay)
  const data = await apiRequest<any>('/api/v1/ai/copilot-agent', {
    method: 'POST',
    body: {
      prompt: promptText,
      message: promptText,
      thread_id: payload.thread_id ?? undefined,
      stream: false,
      page_context: {
        exam_id: payload.exam_id ?? undefined,
        tool_id: payload.tool_id ?? undefined,
        surface: 'mobile',
      },
      ...(attachments ? { attachments } : {}),
    },
    timeoutMs: 60000,
  });

  const baseReply = String(
    data?.reply_markdown ?? data?.reply ?? data?.message ?? data?.content ?? ''
  ).trim();
  const closing = typeof data?.closing_question === 'string' && data.closing_question.trim()
    ? `\n\n${data.closing_question.trim()}`
    : '';
  const rawProposal =
    (Array.isArray(data?.proposed_actions) && data.proposed_actions[0]) ||
    data?.proposal ||
    data?.action_card ||
    null;

  return {
    ok: Boolean(data?.ok ?? true),
    thread_id: data?.thread_id ?? payload.thread_id ?? undefined,
    reply: `${baseReply}${closing}`.trim(),
    proposal: normalizeProposal(rawProposal),
    plan_steps: normalizePlanSteps(data?.plan_steps ?? data?.plan_card),
    sources: extractSources(data),
    message_id: data?.message_id ? String(data.message_id) : undefined,
  };
}

export async function executeCopilotAction(
  payload: {
    action_type: string;
    action_payload: Record<string, unknown>;
    thread_id?: string | null;
    confirmed: true;
  },
  role?: UserRole
): Promise<{ ok: boolean; summary: string; data?: unknown }> {
  assertStaffRole(role);
  const blockedAdminActions = new Set([
    'create_regular_exam',
    'create_jamb_exam',
    'add_regular_questions',
    'create_exam',
    'create_jamb_cbt_exam',
    'insert_questions_to_exam',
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
      confirmed: true,
    },
  });
  return {
    ok: Boolean(res?.ok ?? true),
    summary: String(res?.summary ?? res?.message ?? 'Action completed.'),
    data: res,
  };
}

export async function parseQuestionsWithAI(
  payload: { text: string; exam_id?: number },
  role?: UserRole
): Promise<{ questions: Array<Record<string, unknown>> }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/parse-questions', {
    method: 'POST',
    body: { text: payload.text },
    timeoutMs: 45000,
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
    // Already chat-bubble formatted?
    if (rec?.role === 'user' || rec?.role === 'assistant') {
      messages.push({
        id: String(rec.id ?? `m-${messages.length}`),
        role: rec.role,
        content: String(rec.content ?? ''),
        created_at: rec.created_at,
        proposal: normalizeProposal(rec.proposal),
        plan_steps: normalizePlanSteps(rec.plan_steps ?? rec.plan_card),
        sources: extractSources(rec),
        feedback: rec.feedback === 'up' || rec.feedback === 'down' ? rec.feedback : null,
      });
      continue;
    }

    // Backend copilot-threads/[threadId] stores turn-pair rows ({ id, prompt, reply_markdown, ... })
    const turnId = String(rec?.id ?? `t-${messages.length}`);
    if (rec?.prompt) {
      messages.push({
        id: `${turnId}-u`,
        role: 'user',
        content: String(rec.prompt),
        created_at: rec.created_at,
      });
    }
    const replyMd = String(rec?.reply_markdown ?? '').trim();
    const closing = typeof rec?.closing_question === 'string' && rec.closing_question.trim()
      ? `\n\n${rec.closing_question.trim()}`
      : '';
    const firstAction = Array.isArray(rec?.actions) && rec.actions[0] ? rec.actions[0] : null;
    if (replyMd || firstAction) {
      messages.push({
        id: turnId,
        role: 'assistant',
        content: `${replyMd}${closing}`.trim() || 'Done.',
        created_at: rec.created_at,
        proposal: normalizeProposal(firstAction),
        plan_steps: normalizePlanSteps(rec?.plan_card),
        sources: extractSources(rec),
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

export async function fetchCopilotPlaybooks(
  role?: UserRole
): Promise<{ playbooks: Array<{ id: string | number; title: string; body: string; category?: string }> }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-playbooks', { method: 'GET' });
  const rawList = Array.isArray(data?.playbooks) ? data.playbooks : [];
  return {
    playbooks: rawList.map((p: any) => ({
      id: p?.id ?? '',
      title: String(p?.title ?? p?.category ?? 'School guideline'),
      body: String(p?.body ?? p?.content ?? ''),
      category: p?.category ? String(p.category) : undefined,
    })),
  };
}

export async function saveCopilotPlaybook(
  payload: { id?: string | number; title: string; body: string; category?: string },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  const isUpdate = Boolean(payload.id);
  return apiRequest('/api/v1/ai/copilot-playbooks', {
    method: isUpdate ? 'PATCH' : 'POST',
    body: {
      ...(isUpdate ? { id: payload.id } : {}),
      category: payload.category || payload.title || 'general',
      content: payload.body,
    },
  });
}

export async function sendCopilotFeedback(
  payload: {
    message_id?: string;
    thread_id?: string;
    rating: 'up' | 'down';
    reason?: string;
  },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-feedback', {
    method: 'POST',
    body: {
      message_id: payload.message_id,
      thread_id: payload.thread_id,
      feedback: payload.rating,
      reasons: payload.reason ? [payload.reason] : [],
      comment: payload.reason || '',
    },
  });
}
