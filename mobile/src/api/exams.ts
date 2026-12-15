import { apiRequest, ApiError } from './client';
import { ExamItem, ExamQuestion, ExamSection, LiveSessionItem, UserRole } from './types';

function assertNotAdminAuthoring(role?: UserRole) {
  if (role === 'admin') {
    throw new ApiError('Administrators can only author Common Entrance exams. Regular and JAMB papers are written by teachers.', {
      status: 403,
      code: 'ADMIN_AUTHORING_FORBIDDEN',
    });
  }
}

export function resolveOptionLetter(
  rawAnswer: unknown,
  o1: string,
  o2: string,
  o3: string,
  o4: string
): string {
  const ans = String(rawAnswer ?? '').trim();
  if (!ans) return 'A';
  const up = ans.toUpperCase();
  if (up === 'A' || up === 'B' || up === 'C' || up === 'D' || up === 'E') return up;
  const norm = (s: string) => s.trim().toLowerCase();
  const aNorm = norm(ans);
  if (o1 && norm(o1) === aNorm) return 'A';
  if (o2 && norm(o2) === aNorm) return 'B';
  if (o3 && norm(o3) === aNorm) return 'C';
  if (o4 && norm(o4) === aNorm) return 'D';
  return 'A';
}

export function normalizeStaffExam(raw: any, sections?: ExamSection[]): ExamItem {
  const examBody = String(raw?.exam_body || '').trim().toLowerCase();
  const isJamb = Boolean(raw?.is_jamb || examBody);
  const calcType = String(raw?.calculator_type ?? (raw?.allow_calculator === false ? 'none' : 'basic')).toLowerCase();
  // Always prioritize school-scoped local_id over global Postgres BIGSERIAL id!
  const id = Number(raw?.local_id ?? raw?.exam_id ?? raw?.id ?? 0);
  const title = String(raw?.title ?? raw?.name ?? `Exam #${id}`).trim();
  const stdSubjects: string[] | undefined = Array.isArray(raw?.subjects)
    ? raw.subjects.map((s: any) => (typeof s === 'string' ? s : String(s?.name || ''))).filter(Boolean)
    : Array.isArray(raw?.std_config_json?.subjects)
    ? raw.std_config_json.subjects.map((s: any) => String(s?.name || '')).filter(Boolean)
    : Array.isArray(raw?.std_config?.subjects)
    ? raw.std_config.subjects.map((s: any) => String(s?.name || '')).filter(Boolean)
    : undefined;

  return {
    id,
    title,
    subject: String(raw?.subject ?? raw?.subject_tag ?? (isJamb ? 'JAMB UTME' : title)),
    target_class: String(raw?.target_class ?? raw?.exam_class ?? raw?.class ?? ''),
    duration_minutes: Number(raw?.duration_minutes ?? raw?.duration ?? 60),
    question_count: Number(raw?.question_count ?? 0),
    is_active: raw?.is_active !== undefined ? Boolean(raw.is_active) : Boolean(raw?.active),
    deactivated: Boolean(raw?.deactivated),
    is_standardized: Boolean(raw?.is_standardized || isJamb),
    is_jamb: isJamb,
    exam_type: isJamb ? 'jamb' : raw?.exam_type ?? 'regular',
    calculator_type: calcType,
    allow_calculator: typeof raw?.allow_calculator === 'boolean' ? raw.allow_calculator : calcType !== 'none',
    shuffle_questions: raw?.shuffle_questions !== undefined ? Boolean(raw.shuffle_questions) : Boolean(raw?.randomize_questions),
    shuffle_options: raw?.shuffle_options !== undefined ? Boolean(raw.shuffle_options) : Boolean(raw?.randomize_options),
    show_result_immediately:
      raw?.show_result_immediately !== undefined
        ? Boolean(raw.show_result_immediately)
        : String(raw?.result_release_policy || 'immediate') === 'immediate',
    results_released: raw?.results_released !== undefined ? Boolean(raw.results_released) : false,
    anti_cheat_enabled: String(raw?.anti_cheating_profile || 'medium').toLowerCase() !== 'off',
    max_warnings: Number(raw?.max_warnings ?? 5),
    instructions: raw?.instructions ?? undefined,
    created_by_name: raw?.created_by_name ?? raw?.teacher_name ?? undefined,
    created_by_id: raw?.created_by_id ?? (raw?.teacher_local_id != null ? Number(raw.teacher_local_id) : undefined),
    subjects: stdSubjects,
    sections: sections ?? (Array.isArray(raw?.sections) ? raw.sections.map(normalizeSection) : undefined),
    updated_at: raw?.updated_at ?? undefined,
  };
}

export function normalizeSection(raw: any): ExamSection {
  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    title: String(raw?.title ?? raw?.section_name ?? 'Section'),
    instructions: raw?.instructions ?? undefined,
    subject_name: raw?.subject_name ?? undefined,
    question_count: raw?.question_count != null ? Number(raw.question_count) : undefined,
    duration_minutes: raw?.duration_minutes != null ? Number(raw.duration_minutes) : undefined,
    order_index: raw?.order_index ?? (raw?.section_order != null ? Number(raw.section_order) : undefined),
  };
}

export function normalizeStaffQuestion(raw: any): ExamQuestion {
  const id = Number(raw?.local_id ?? raw?.id ?? 0);
  const o1 = String(raw?.option_a ?? raw?.option1 ?? '');
  const o2 = String(raw?.option_b ?? raw?.option2 ?? '');
  const o3 = String(raw?.option_c ?? raw?.option3 ?? '');
  const o4 = String(raw?.option_d ?? raw?.option4 ?? '');
  const correctLetter = raw?.correct_option
    ? String(raw.correct_option).trim().toUpperCase()
    : resolveOptionLetter(raw?.answer, o1, o2, o3, o4);

  return {
    id,
    question_key: String(id),
    exam_id: raw?.exam_local_id != null ? Number(raw.exam_local_id) : raw?.exam_id != null ? Number(raw.exam_id) : undefined,
    section_id: raw?.section_local_id != null ? Number(raw.section_local_id) : raw?.section_id ?? null,
    section_title: raw?.section_title ?? raw?.section_name ?? null,
    section_name: raw?.section_name ?? raw?.section_title ?? null,
    group_id: raw?.group_local_id != null ? Number(raw.group_local_id) : raw?.group_id ?? null,
    question_text: String(raw?.question_text ?? raw?.question ?? ''),
    option_a: o1,
    option_b: o2,
    option_c: o3,
    option_d: o4,
    option_e: raw?.option_e ?? null,
    correct_option: correctLetter,
    explanation: raw?.explanation ?? null,
    passage_text: raw?.passage_text ?? null,
    image_url: raw?.image_url ?? (raw?.image_data || null),
    diagram_url: raw?.diagram_url ?? (raw?.image_data || null),
    difficulty: raw?.difficulty ?? 'medium',
    marks: raw?.points != null ? Number(raw.points) : raw?.marks != null ? Number(raw.marks) : 1,
  };
}

function toBackendQuestionPayload(q: Partial<ExamQuestion>): Record<string, unknown> {
  const o1 = String(q.option_a ?? (q as any).option1 ?? '').trim();
  const o2 = String(q.option_b ?? (q as any).option2 ?? '').trim();
  const o3 = String(q.option_c ?? (q as any).option3 ?? '').trim();
  const o4 = String(q.option_d ?? (q as any).option4 ?? '').trim();
  const rawImg = q.image_url ?? (q as any).image_data;
  const image_data = typeof rawImg === 'string' && rawImg.startsWith('data:image/') ? rawImg : undefined;
  return {
    ...(q.id ? { local_id: Number(q.id) } : {}),
    question: String(q.question_text ?? (q as any).question ?? '').trim(),
    option1: o1,
    option2: o2,
    option3: o3,
    option4: o4,
    answer: String(q.correct_option ?? (q as any).answer ?? 'A').trim(),
    explanation: q.explanation ?? '',
    ...(image_data !== undefined ? { image_data } : {}),
    ...(q.section_id ? { section_local_id: Number(q.section_id) } : {}),
    ...(q.group_id ? { group_local_id: Number(q.group_id) } : {}),
    ...(q.difficulty ? { difficulty: q.difficulty } : {}),
  };
}

export async function fetchExams(query?: {
  status?: string;
  class_name?: string;
  search?: string;
  exam_type?: string;
}): Promise<{ exams: ExamItem[]; classes?: string[]; subjects?: Array<{ id: number; name: string }> }> {
  const data = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'GET',
    query,
  });
  const rawList = Array.isArray(data?.exams) ? data.exams : Array.isArray(data) ? data : [];
  return {
    exams: rawList.map((e: any) => normalizeStaffExam(e)),
    classes: Array.isArray(data?.classes) ? data.classes.map(String) : undefined,
    subjects: Array.isArray(data?.subjects)
      ? data.subjects.map((s: any) => ({ id: Number(s?.local_id ?? s?.id ?? 0), name: String(s?.name ?? '') }))
      : undefined,
  };
}

export async function fetchExamDetail(examId: number): Promise<{
  exam: ExamItem;
  questions: ExamQuestion[];
  collaborators?: Array<{ id: number; full_name: string; role_level: string }>;
}> {
  const data = await apiRequest<any>(`/api/v1/portal/exams/${examId}`, { method: 'GET' });
  const sections: ExamSection[] = Array.isArray(data?.sections)
    ? data.sections.map(normalizeSection)
    : [];
  const exam = normalizeStaffExam(data?.exam ?? data, sections);
  const questions = Array.isArray(data?.questions)
    ? data.questions.map(normalizeStaffQuestion)
    : [];
  const collaborators = Array.isArray(data?.collaborators)
    ? data.collaborators.map((c: any) => ({
        id: Number(c?.teacher_local_id ?? c?.id ?? 0),
        full_name: String(c?.teacher_name ?? c?.full_name ?? c?.teacher_username ?? 'Teacher'),
        role_level: String(c?.access_role ?? c?.role_level ?? 'editor'),
      }))
    : [];
  return { exam, questions, collaborators };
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
  const res = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'POST',
    body: {
      name: payload.title.trim(),
      exam_class: payload.target_class,
      target_class: payload.target_class,
      subject_tag: payload.subject,
      duration: payload.duration_minutes,
      calculator_type: payload.allow_calculator ? 'basic' : 'none',
      randomize_questions: payload.shuffle_questions ?? true,
      randomize_options: payload.shuffle_options ?? true,
      result_release_policy: payload.show_result_immediately === false ? 'withheld' : 'immediate',
      active: false,
    },
  });
  return {
    ok: Boolean(res?.ok ?? true),
    exam: normalizeStaffExam(res?.exam ?? res),
  };
}

export async function updateExam(
  examId: number,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; exam?: ExamItem }> {
  const action = typeof payload.action === 'string' ? payload.action : '';

  // Structural / collaboration / lifecycle actions go to PATCH /api/v1/portal/exams/[examId]
  if (action) {
    let mappedBody: Record<string, unknown> = { ...payload };
    if (action === 'add_section') {
      mappedBody = {
        action: 'add_section',
        section_name: payload.section_name ?? payload.section_title ?? 'New section',
        questions_to_show: payload.questions_to_show ?? 0,
      };
    } else if (action === 'transfer' || action === 'transfer_exam') {
      mappedBody = {
        action: 'transfer_exam',
        to_teacher_local_id: Number(payload.to_teacher_local_id ?? payload.new_owner_id ?? 0),
      };
    }
    const res = await apiRequest<any>(`/api/v1/portal/exams/${examId}`, {
      method: 'PATCH',
      body: mappedBody,
    });
    return {
      ok: Boolean(res?.ok ?? true),
      exam: res?.exam ? normalizeStaffExam(res.exam) : undefined,
    };
  }

  // Standard property updates go to PATCH /api/v1/portal/exams with local_id
  const mapped: Record<string, unknown> = { local_id: examId };
  if (payload.title !== undefined || payload.name !== undefined) mapped.name = payload.title ?? payload.name;
  if (payload.target_class !== undefined || payload.exam_class !== undefined) mapped.exam_class = payload.target_class ?? payload.exam_class;
  if (payload.subject !== undefined || payload.subject_tag !== undefined) mapped.subject_tag = payload.subject ?? payload.subject_tag;
  if (payload.duration_minutes !== undefined || payload.duration !== undefined) mapped.duration = Number(payload.duration_minutes ?? payload.duration);
  if (payload.is_active !== undefined || payload.active !== undefined) mapped.active = Boolean(payload.is_active ?? payload.active);
  if (payload.deactivated !== undefined) mapped.deactivated = Boolean(payload.deactivated);
  if (payload.is_paused_all !== undefined) mapped.is_paused_all = Boolean(payload.is_paused_all);
  if (payload.results_released !== undefined) mapped.results_released = Boolean(payload.results_released);
  if (payload.allow_calculator !== undefined) mapped.calculator_type = payload.allow_calculator ? 'basic' : 'none';
  if (payload.calculator_type !== undefined) mapped.calculator_type = payload.calculator_type;
  if (payload.shuffle_questions !== undefined) mapped.randomize_questions = Boolean(payload.shuffle_questions);
  if (payload.shuffle_options !== undefined) mapped.randomize_options = Boolean(payload.shuffle_options);
  if (payload.show_result_immediately !== undefined) {
    mapped.result_release_policy = payload.show_result_immediately ? 'immediate' : 'withheld';
  }

  const res = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'PATCH',
    body: mapped,
  });
  return {
    ok: Boolean(res?.ok ?? true),
    exam: res?.exam ? normalizeStaffExam(res.exam) : undefined,
  };
}

export async function bulkUpdateExams(payload: {
  exam_ids: number[];
  action: 'activate' | 'deactivate' | 'release_results' | 'hide_results' | 'delete';
}): Promise<{ ok: boolean; updated_count?: number }> {
  const ids = payload.exam_ids.filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) return { ok: true, updated_count: 0 };

  if (payload.action === 'release_results' || payload.action === 'hide_results') {
    const release = payload.action === 'release_results';
    await Promise.all(
      ids.map((local_id) =>
        apiRequest('/api/v1/portal/exams', {
          method: 'PATCH',
          body: { local_id, results_released: release },
        })
      )
    );
    return { ok: true, updated_count: ids.length };
  }

  const actionMap: Record<'activate' | 'deactivate' | 'delete', string> = {
    activate: 'bulk_start',
    deactivate: 'bulk_stop',
    delete: 'bulk_delete',
  };
  const res = await apiRequest<any>(`/api/v1/portal/exams/${ids[0]}`, {
    method: 'PATCH',
    body: {
      action: actionMap[payload.action],
      exam_ids: ids,
    },
  });
  return {
    ok: Boolean(res?.ok ?? true),
    updated_count: Number(res?.updated ?? res?.updated_count ?? ids.length),
  };
}

export async function deleteExam(examId: number): Promise<{ ok: boolean }> {
  return apiRequest('/api/v1/portal/exams', {
    method: 'DELETE',
    query: { local_id: examId },
  });
}

export async function fetchExamQuestions(examId: number): Promise<{ questions: ExamQuestion[] }> {
  const data = await apiRequest<any>(`/api/v1/portal/exams/${examId}/questions`, { method: 'GET' });
  const rawList = Array.isArray(data?.questions) ? data.questions : Array.isArray(data) ? data : [];
  return { questions: rawList.map(normalizeStaffQuestion) };
}

export async function saveExamQuestion(
  examId: number,
  question: Partial<ExamQuestion> & { id?: number | string },
  actorRole?: UserRole
): Promise<{ ok: boolean; question: ExamQuestion }> {
  assertNotAdminAuthoring(actorRole);
  const numericId = question.id ? Number(question.id) : 0;
  const method = numericId > 0 ? 'PATCH' : 'POST';
  const res = await apiRequest<any>(`/api/v1/portal/exams/${examId}/questions`, {
    method,
    body: toBackendQuestionPayload({ ...question, id: numericId > 0 ? numericId : undefined }),
  });
  return {
    ok: Boolean(res?.ok ?? true),
    question: normalizeStaffQuestion(res?.question ?? { ...question, local_id: res?.local_id ?? numericId }),
  };
}

export async function deleteExamQuestion(
  examId: number,
  questionId: number,
  actorRole?: UserRole
): Promise<{ ok: boolean }> {
  assertNotAdminAuthoring(actorRole);
  return apiRequest(`/api/v1/portal/exams/${examId}/questions`, {
    method: 'DELETE',
    query: { local_id: questionId },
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
  const mappedQuestions = payload.questions.map(toBackendQuestionPayload);
  const res = await apiRequest<any>(`/api/v1/portal/exams/${examId}/questions`, {
    method: 'POST',
    body: { questions: mappedQuestions },
  });
  return {
    ok: Boolean(res?.ok ?? true),
    imported_count: Number(res?.added ?? res?.imported_count ?? mappedQuestions.length),
    undo_token: res?.undo_token,
  };
}

export async function fetchJambCatalog(): Promise<{
  subjects: Array<{ name: string; years: number[]; available_count: number; topics?: string[] }>;
  modes: Array<{ id: string; label: string; description: string }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/standardized/catalog', { method: 'GET' });
  const topYears: number[] = Array.isArray(data?.years) ? data.years.map(Number) : [];
  const subjects = Array.isArray(data?.subjects)
    ? data.subjects.map((s: any) => ({
        name: String(s?.name ?? ''),
        years: Array.isArray(s?.years) ? s.years.map(Number) : topYears,
        available_count: Number(s?.available_questions ?? s?.available_count ?? 0),
        topics: Array.isArray(s?.topics) ? s.topics.map(String) : undefined,
      }))
    : [];

  return {
    subjects,
    modes: Array.isArray(data?.modes)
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
  const res = await apiRequest<any>('/api/v1/portal/standardized/exams', {
    method: 'POST',
    body: {
      name: payload.title.trim(),
      target_class: payload.target_class,
      mode: payload.mode,
      subjects: payload.subjects,
      year_mode: payload.year && payload.year !== 'mixed' ? 'fixed' : 'mixed',
      target_year: typeof payload.year === 'number' ? payload.year : undefined,
      question_count: payload.question_count,
      duration_minutes: payload.duration_minutes,
      topic: payload.topic,
    },
  });
  const examId = Number(res?.exam?.local_id ?? res?.exam?.id ?? res?.exam_id ?? res?.local_id ?? 0);
  const normalizedExam = res?.exam
    ? normalizeStaffExam(res.exam)
    : normalizeStaffExam({
        local_id: examId,
        name: res?.name ?? payload.title,
        exam_class: payload.target_class,
        duration: payload.duration_minutes ?? 120,
        exam_body: 'jamb',
        active: true,
        subjects: payload.subjects,
      });
  return { ok: Boolean(res?.ok ?? true), exam: normalizedExam };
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
  const rawSessions = Array.isArray(data?.sessions) ? data.sessions : [];
  const sessions: LiveSessionItem[] = rawSessions.map((s: any) => {
    const isPaused = Boolean(s?.is_paused);
    const resumeReq = Boolean(s?.resume_requested);
    return {
      attempt_id: String(s?.attempt_id ?? s?.id ?? ''),
      student_id: Number(s?.student_local_id ?? s?.student_id ?? 0),
      student_name: String(s?.student_name ?? s?.student_username ?? 'Student'),
      username: s?.username ?? s?.student_username ?? undefined,
      class_name: String(s?.class_name ?? s?.student_class ?? s?.exam_class ?? ''),
      exam_id: Number(s?.exam_local_id ?? s?.exam_id ?? 0),
      exam_title: String(s?.exam_title ?? s?.exam_name ?? 'Exam'),
      subject: s?.subject ?? s?.exam_name ?? undefined,
      status: resumeReq ? 'resume_requested' : isPaused ? 'paused' : 'in_progress',
      is_paused: isPaused,
      resume_requested: resumeReq,
      answered_count: Number(s?.answered_count ?? 0),
      total_questions: Number(s?.total_questions ?? s?.total ?? 0),
      remaining_seconds: Number(s?.remaining_seconds ?? 0),
      warnings_count: Number(s?.warnings_count ?? 0),
      last_sync_at: s?.last_sync_at ?? s?.started_at ?? undefined,
    };
  });

  const filtered = examId ? sessions.filter((s) => s.exam_id === examId) : sessions;
  return {
    sessions: filtered,
    resume_requests_count: data?.stats?.resume_requests ?? filtered.filter((s) => s.resume_requested).length,
    paused_count: data?.stats?.paused ?? filtered.filter((s) => s.is_paused).length,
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
    | 'resume_all'
    | 'force_submit_all';
  attempt_id?: string;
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
    attempt_id: string;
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
    query: query?.exam_id ? { exam_id: query.exam_id } : undefined,
  });
  const rawList = Array.isArray(data?.results) ? data.results : [];
  return {
    results: rawList
      .filter((r: any) => r?.submitted !== false)
      .map((r: any) => ({
        attempt_id: String(r?.attempt_id ?? r?.id ?? ''),
        student_id: Number(r?.student_local_id ?? r?.student_id ?? 0),
        student_name: String(r?.student_name ?? r?.student_username ?? 'Student'),
        class_name: String(r?.class_name ?? r?.student_class ?? r?.exam_class ?? ''),
        exam_id: Number(r?.exam_local_id ?? r?.exam_id ?? 0),
        exam_title: String(r?.exam_title ?? r?.exam_name ?? 'Exam'),
        subject: String(r?.subject ?? r?.exam_name ?? ''),
        score: Number(r?.score ?? 0),
        total_questions: Number(r?.total_questions ?? r?.total ?? 0),
        percentage: Number(r?.percentage ?? 0),
        grade: r?.grade ?? r?.grade_label ?? undefined,
        released: Boolean(r?.released ?? r?.results_released),
        submitted_at: r?.submitted_at ?? r?.completed_at ?? undefined,
      })),
  };
}

export async function performResultsAction(payload: {
  action: 'toggle_release' | 'bulk_release' | 'bulk_hide' | 'force_submit' | 'get_script';
  attempt_id?: string;
  exam_id?: number;
  exam_ids?: number[];
  released?: boolean;
}): Promise<any> {
  if (payload.action === 'bulk_release' || payload.action === 'bulk_hide') {
    const ids = (payload.exam_ids ?? (payload.exam_id ? [payload.exam_id] : [])).filter(
      (id) => Number.isInteger(id) && id > 0
    );
    const release = payload.action === 'bulk_release';
    await Promise.all(
      ids.map((local_id) =>
        apiRequest('/api/v1/portal/exams', {
          method: 'PATCH',
          body: { local_id, results_released: release },
        })
      )
    );
    return { ok: true, updated: ids.length };
  }

  return apiRequest('/api/v1/portal/results', {
    method: 'POST',
    body: {
      action: payload.action,
      attempt_id: payload.attempt_id,
      results_released: payload.released,
    },
  });
}

export async function fetchAnalytics(query?: { class_name?: string; exam_id?: number }): Promise<any> {
  const raw = await apiRequest<any>('/api/v1/portal/analytics', {
    method: 'GET',
    query: {
      className: query?.class_name,
      examId: query?.exam_id,
    },
  });
  const kpis = raw?.kpis ?? raw?.summary ?? {};
  const classStats = Array.isArray(raw?.class_stats)
    ? raw.class_stats
    : Array.isArray(raw?.classes)
    ? raw.classes
    : [];
  return {
    ...raw,
    summary: {
      total_students: Number(kpis.total_students ?? 0),
      total_exams: Number(kpis.total_exams ?? 0),
      total_attempts: Number(kpis.total_attempts ?? 0),
      average_score: kpis.average_score != null ? Number(kpis.average_score) : null,
      distinctions: Number(kpis.distinctions ?? 0),
    },
    classes: classStats.map((c: any) => ({
      name: String(c?.name ?? ''),
      average: Number(c?.average ?? 0),
      pass_rate: c?.pass_rate != null ? Number(c.pass_rate) : undefined,
      attempts: c?.attempts != null ? Number(c.attempts) : undefined,
    })),
  };
}
