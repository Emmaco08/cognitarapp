import { apiRequest, ApiError } from './client';
import { ExamItem, ExamQuestion, LiveSessionItem, UserRole } from './types';

function assertNotAdminAuthoring(role?: UserRole) {
  if (role === 'admin') {
    throw new ApiError('Administrators can only author Common Entrance exams. Regular and JAMB papers are written by teachers.', {
      status: 403,
      code: 'ADMIN_AUTHORING_FORBIDDEN',
    });
  }
}

export async function fetchExams(query?: {
  status?: string;
  class_name?: string;
  search?: string;
  exam_type?: string;
}): Promise<{ exams: ExamItem[] }> {
  const data = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'GET',
    query,
  });
  return { exams: Array.isArray(data.exams) ? data.exams : Array.isArray(data) ? data : [] };
}

export async function fetchExamDetail(examId: number): Promise<{
  exam: ExamItem;
  questions: ExamQuestion[];
  collaborators?: Array<{ id: number; full_name: string; role_level: string }>;
}> {
  const data = await apiRequest<any>(`/api/v1/portal/exams/${examId}`, { method: 'GET' });
  return {
    exam: data.exam ?? data,
    questions: Array.isArray(data.questions) ? data.questions : [],
    collaborators: Array.isArray(data.collaborators) ? data.collaborators : [],
  };
}

export async function createRegularExam(
  payload: {
    title: string;
    subject: string;
    target_class: string;
    duration_minutes: number;
    instructions?: string;
    allow_calculator?: boolean;
    shuffle_questions?: boolean;
    shuffle_options?: boolean;
    show_result_immediately?: boolean;
  },
  actorRole?: UserRole
): Promise<{ ok: boolean; exam: ExamItem }> {
  assertNotAdminAuthoring(actorRole);
  return apiRequest('/api/v1/portal/exams', {
    method: 'POST',
    body: payload,
  });
}

export async function updateExam(
  examId: number,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; exam?: ExamItem }> {
  return apiRequest(`/api/v1/portal/exams/${examId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function bulkUpdateExams(payload: {
  exam_ids: number[];
  action: 'activate' | 'deactivate' | 'release_results' | 'hide_results' | 'delete';
}): Promise<{ ok: boolean; updated_count?: number }> {
  return apiRequest('/api/v1/portal/exams', {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteExam(examId: number): Promise<{ ok: boolean }> {
  return apiRequest('/api/v1/portal/exams', {
    method: 'DELETE',
    query: { exam_id: examId },
  });
}

export async function fetchExamQuestions(examId: number): Promise<{ questions: ExamQuestion[] }> {
  const data = await apiRequest<any>(`/api/v1/portal/exams/${examId}/questions`, { method: 'GET' });
  return { questions: Array.isArray(data.questions) ? data.questions : Array.isArray(data) ? data : [] };
}

export async function saveExamQuestion(
  examId: number,
  question: Partial<ExamQuestion> & { id?: number },
  actorRole?: UserRole
): Promise<{ ok: boolean; question: ExamQuestion }> {
  assertNotAdminAuthoring(actorRole);
  const method = question.id ? 'PATCH' : 'POST';
  return apiRequest(`/api/v1/portal/exams/${examId}/questions`, {
    method,
    body: question,
  });
}

export async function deleteExamQuestion(
  examId: number,
  questionId: number,
  actorRole?: UserRole
): Promise<{ ok: boolean }> {
  assertNotAdminAuthoring(actorRole);
  return apiRequest(`/api/v1/portal/exams/${examId}/questions`, {
    method: 'DELETE',
    query: { question_id: questionId },
  });
}

export async function bulkImportQuestions(
  examId: number,
  payload: {
    questions: Array<Partial<ExamQuestion>>;
    replace?: boolean;
    undo_token?: string;
  },
  actorRole?: UserRole
): Promise<{ ok: boolean; imported_count: number; undo_token?: string }> {
  assertNotAdminAuthoring(actorRole);
  return apiRequest(`/api/v1/portal/exams/${examId}/questions/bulk`, {
    method: 'POST',
    body: payload,
  });
}

export async function fetchJambCatalog(): Promise<{
  subjects: Array<{ name: string; years: number[]; available_count: number; topics?: string[] }>;
  modes: Array<{ id: string; label: string; description: string }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/standardized/catalog', { method: 'GET' });
  return {
    subjects: Array.isArray(data.subjects) ? data.subjects : [],
    modes: Array.isArray(data.modes)
      ? data.modes
      : [
          { id: 'full_mock', label: 'Full JAMB Mock', description: 'English + 3 subjects · 180 questions · 120 mins' },
          { id: 'subject', label: 'Subject Practice', description: 'Focus on one subject with timed JAMB pacing' },
          { id: 'topic', label: 'Topic Drill', description: 'Targeted topic questions from verified past papers' },
          { id: 'custom', label: 'Custom JAMB Test', description: 'Choose subjects, question count, year and duration' },
        ],
  };
}

export async function createJambExam(
  payload: {
    title: string;
    target_class: string;
    mode: string;
    subjects: string[];
    year?: number | 'mixed';
    question_count?: number;
    duration_minutes?: number;
    topic?: string;
  },
  actorRole?: UserRole
): Promise<{ ok: boolean; exam: ExamItem }> {
  assertNotAdminAuthoring(actorRole);
  return apiRequest('/api/v1/portal/standardized/exams', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchLiveSupport(examId?: number): Promise<{
  sessions: LiveSessionItem[];
  resume_requests_count: number;
  paused_count: number;
}> {
  const data = await apiRequest<any>('/api/v1/portal/support', {
    method: 'GET',
    query: examId ? { exam_id: examId } : undefined,
  });
  const sessions: LiveSessionItem[] = Array.isArray(data.sessions) ? data.sessions : [];
  return {
    sessions,
    resume_requests_count: data.resume_requests_count ?? sessions.filter((s) => s.resume_requested).length,
    paused_count: data.paused_count ?? sessions.filter((s) => s.is_paused).length,
  };
}

export async function sendSupportAction(payload: {
  action:
    | 'pause'
    | 'resume'
    | 'approve_resume'
    | 'add_time'
    | 'subtract_time'
    | 'reset_warnings'
    | 'force_submit'
    | 'pause_all'
    | 'resume_all';
  attempt_id?: number;
  exam_id?: number;
  minutes?: number;
  reason?: string;
}): Promise<{ ok: boolean; message?: string }> {
  return apiRequest('/api/v1/portal/support', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchResults(query?: {
  exam_id?: number;
  class_name?: string;
  search?: string;
}): Promise<{
  results: Array<{
    attempt_id: number;
    student_id: number;
    student_name: string;
    class_name: string;
    exam_id: number;
    exam_title: string;
    subject: string;
    score: number;
    total_questions: number;
    percentage: number;
    grade?: string;
    released: boolean;
    submitted_at?: string;
  }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/results', {
    method: 'GET',
    query,
  });
  return { results: Array.isArray(data.results) ? data.results : [] };
}

export async function performResultsAction(payload: {
  action: 'toggle_release' | 'bulk_release' | 'bulk_hide' | 'force_submit' | 'get_script';
  attempt_id?: number;
  exam_id?: number;
  exam_ids?: number[];
  released?: boolean;
}): Promise<any> {
  return apiRequest('/api/v1/portal/results', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchAnalytics(query?: { class_name?: string; exam_id?: number }): Promise<any> {
  return apiRequest('/api/v1/portal/analytics', {
    method: 'GET',
    query,
  });
}
