import { apiRequest, ApiError } from './client';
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

export async function fetchCopilotWelcome(role?: UserRole): Promise<{
  suggestions?: Array<{ id?: string; label: string; prompt?: string; icon?: string }>;
  briefing_hint?: string;
}> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-welcome', { method: 'GET' });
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
  const endpoint = payload.use_agent ? '/api/v1/ai/copilot-agent' : '/api/v1/ai/copilot-chat';
  const data = await apiRequest<any>(endpoint, {
    method: 'POST',
    body: payload,
    timeoutMs: 45000,
  });
  return {
    ok: true,
    thread_id: data.thread_id ?? payload.thread_id ?? undefined,
    reply: data.reply ?? data.message ?? data.content ?? '',
    proposal: data.proposal ?? data.action_card ?? null,
    plan_steps: Array.isArray(data.plan_steps) ? data.plan_steps : undefined,
    sources: Array.isArray(data.sources) ? data.sources : undefined,
    message_id: data.message_id,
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
  if (role === 'admin' && ['create_regular_exam', 'create_jamb_exam', 'add_regular_questions'].includes(payload.action_type)) {
    throw new ApiError('Administrators can only execute authoring actions on Common Entrance exams.', {
      status: 403,
      code: 'ADMIN_COPILOT_AUTHORING_FORBIDDEN',
    });
  }
  return apiRequest('/api/v1/ai/copilot-execute', {
    method: 'POST',
    body: payload,
  });
}

export async function parseQuestionsWithAI(
  payload: { text: string; exam_id?: number },
  role?: UserRole
): Promise<{ questions: Array<Record<string, unknown>> }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/parse-questions', {
    method: 'POST',
    body: payload,
    timeoutMs: 45000,
  });
  return { questions: Array.isArray(data.questions) ? data.questions : [] };
}

export async function fetchCopilotThreads(role?: UserRole): Promise<{ threads: CopilotThread[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-threads', { method: 'GET' });
  return { threads: Array.isArray(data.threads) ? data.threads : [] };
}

export async function fetchCopilotThreadDetail(
  threadId: string,
  role?: UserRole
): Promise<{ thread: CopilotThread; messages: CopilotMessage[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>(`/api/v1/ai/copilot-threads/${threadId}`, { method: 'GET' });
  return {
    thread: data.thread ?? { id: threadId, title: 'Conversation' },
    messages: Array.isArray(data.messages) ? data.messages : [],
  };
}

export async function deleteCopilotThread(threadId: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest(`/api/v1/ai/copilot-threads/${threadId}`, { method: 'DELETE' });
}

export async function fetchCopilotMemories(role?: UserRole): Promise<{ memories: CopilotMemoryItem[] }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-memories', { method: 'GET' });
  return { memories: Array.isArray(data.memories) ? data.memories : [] };
}

export async function addCopilotMemory(content: string, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-memories', {
    method: 'POST',
    body: { content },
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
  return { prompts: Array.isArray(data.prompts) ? data.prompts : [] };
}

export async function saveCopilotPrompt(
  payload: { title: string; prompt: string; tool_id?: string },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-saved-prompts', {
    method: 'POST',
    body: payload,
  });
}

export async function deleteCopilotPrompt(id: string | number, role?: UserRole): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-saved-prompts', {
    method: 'DELETE',
    query: { id },
  });
}

export async function fetchCopilotPlaybooks(role?: UserRole): Promise<{ playbooks: Array<{ id: string | number; title: string; body: string }> }> {
  assertStaffRole(role);
  const data = await apiRequest<any>('/api/v1/ai/copilot-playbooks', { method: 'GET' });
  return { playbooks: Array.isArray(data.playbooks) ? data.playbooks : [] };
}

export async function saveCopilotPlaybook(
  payload: { id?: string | number; title: string; body: string },
  role?: UserRole
): Promise<{ ok: boolean }> {
  assertStaffRole(role);
  return apiRequest('/api/v1/ai/copilot-playbooks', {
    method: 'POST',
    body: payload,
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
    body: payload,
  });
}
