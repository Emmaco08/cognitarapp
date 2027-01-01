import { apiRequest, ApiError } from './client';
import {
  ExamItem,
  ExamPassageGroup,
  ExamQuestion,
  ExamSection,
  LiveSessionItem,
  ReviewScriptItem,
  UserRole,
} from './types';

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

export function normalizePassageGroup(raw: any): ExamPassageGroup {
  const name = String(raw?.group_name ?? raw?.name ?? raw?.title ?? 'Passage group');
  const content = String(raw?.group_content ?? raw?.passage_text ?? raw?.content ?? '');
  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    exam_id: raw?.exam_local_id != null ? Number(raw.exam_local_id) : raw?.exam_id != null ? Number(raw.exam_id) : undefined,
    section_id: raw?.section_local_id != null ? Number(raw.section_local_id) : raw?.section_id ?? null,
    group_name: name,
    name,
    group_type: String(raw?.group_type ?? 'comprehension'),
    group_content: content,
    passage_text: content,
    instructions: raw?.instruction_text
      ? String(raw.instruction_text)
      : raw?.instructions
      ? String(raw.instructions)
      : undefined,
    group_image_data: raw?.group_image_data || null,
    display_order: raw?.display_order != null ? Number(raw.display_order) : 0,
  };
}

export function normalizeSection(raw: any): ExamSection {
  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    title: String(raw?.title ?? raw?.section_name ?? 'Section'),
    instructions: raw?.instructions ?? undefined,
    subject_name: raw?.subject_name ?? undefined,
    question_count: raw?.question_count != null ? Number(raw.question_count) : undefined,
    questions_to_show: raw?.questions_to_show != null ? Number(raw.questions_to_show) : 0,
    randomize: raw?.randomize !== undefined ? Boolean(raw.randomize) : true,
    active: raw?.active !== undefined ? Boolean(raw.active) : true,
    duration_minutes: raw?.duration_minutes != null ? Number(raw.duration_minutes) : undefined,
    order_index: raw?.order_index ?? (raw?.section_order != null ? Number(raw.section_order) : undefined),
  };
}

export function normalizeStaffExam(raw: any, sections?: ExamSection[], groups?: ExamPassageGroup[]): ExamItem {
  const examBody = String(raw?.exam_body || '').trim().toLowerCase();
  const isJamb = Boolean(raw?.is_jamb || examBody);
  const calcType = String(raw?.calculator_type ?? (raw?.allow_calculator === false ? 'none' : 'basic')).toLowerCase();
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
    specialisation: raw?.specialisation ? String(raw.specialisation) : null,
    duration_minutes: Number(raw?.duration_minutes ?? raw?.duration ?? 60),
    question_count: Number(raw?.question_count ?? 0),
    is_active: raw?.is_active !== undefined ? Boolean(raw.is_active) : Boolean(raw?.active),
    deactivated: Boolean(raw?.deactivated),
    deactivation_note: raw?.deactivation_note ? String(raw.deactivation_note) : null,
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
    anti_cheat_enabled: !['none', 'off'].includes(String(raw?.anti_cheating_profile || 'medium').toLowerCase()),
    anti_cheating_profile: raw?.anti_cheating_profile ? String(raw.anti_cheating_profile) : 'medium',
    max_warnings: Number(raw?.max_warnings ?? 5),
    instructions: raw?.instructions ?? undefined,
    created_by_name: raw?.created_by_name ?? raw?.teacher_name ?? undefined,
    created_by_id: raw?.created_by_id ?? (raw?.teacher_local_id != null ? Number(raw.teacher_local_id) : undefined),
    attempt_count: raw?.attempt_count != null ? Number(raw.attempt_count) : undefined,
    live_count: raw?.live_count != null ? Number(raw.live_count) : undefined,
    average_score: raw?.average_score != null ? Number(raw.average_score) : null,
    subjects: stdSubjects,
    sections: sections ?? (Array.isArray(raw?.sections) ? raw.sections.map(normalizeSection) : undefined),
    groups: groups ?? (Array.isArray(raw?.groups) ? raw.groups.map(normalizePassageGroup) : undefined),
    updated_at: raw?.updated_at ?? undefined,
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
    group_name: raw?.group_name ?? raw?.group_title ?? null,
    group_title: raw?.group_name ?? raw?.group_title ?? null,
    question_text: String(raw?.question_text ?? raw?.question ?? ''),
    option_a: o1,
    option_b: o2,
    option_c: o3,
    option_d: o4,
    option_e: raw?.option_e ?? null,
    correct_option: correctLetter,
    explanation: raw?.explanation ?? null,
    passage_text: raw?.passage_text ?? raw?.group_content ?? null,
    image_url: raw?.image_url ?? (raw?.image_data || null),
    diagram_url: raw?.diagram_url ?? (raw?.image_data || null),
    difficulty: raw?.difficulty ?? 'medium',
    marks: raw?.points != null ? Number(raw.points) : raw?.marks != null ? Number(raw.marks) : 1,
    points: raw?.points != null ? Number(raw.points) : raw?.marks != null ? Number(raw.marks) : 1,
    mandatory: Boolean(raw?.mandatory),
  };
}

function toBackendQuestionPayload(q: Partial<ExamQuestion>): Record<string, unknown> {
  const o1 = String(q.option_a ?? (q as any).option1 ?? '').trim();
  const o2 = String(q.option_b ?? (q as any).option2 ?? '').trim();
  const o3 = String(q.option_c ?? (q as any).option3 ?? '').trim();
  const o4 = String(q.option_d ?? (q as any).option4 ?? '').trim();
  const hasExplicitRemove =
    Boolean((q as any).remove_image) ||
    ('image_url' in q && (q.image_url === null || q.image_url === '')) ||
    ('image_data' in (q as any) && ((q as any).image_data === null || (q as any).image_data === ''));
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
    ...(q.passage_text !== undefined ? { passage_text: q.passage_text } : {}),
    ...(image_data !== undefined ? { image_data } : {}),
    ...(hasExplicitRemove && image_data === undefined ? { remove_image: true } : {}),
    ...(q.section_id !== undefined ? { section_local_id: q.section_id ? Number(q.section_id) : null } : {}),
    ...(q.group_id !== undefined ? { group_local_id: q.group_id ? Number(q.group_id) : null } : {}),
    ...(q.difficulty ? { difficulty: q.difficulty } : {}),
    ...(q.mandatory !== undefined ? { mandatory: Boolean(q.mandatory) } : {}),
    ...(q.points != null || q.marks != null ? { points: Number(q.points ?? q.marks ?? 1) } : {}),
  };
}

// Some gateways can return an HTML sign-in page or an error envelope with
// status 200. An empty array is valid; a missing array is not an empty term.
function requiredRows(data: any, key: string, acceptBareArray = false): any[] {
  const rows = acceptBareArray && Array.isArray(data) ? data : data?.[key];
  if (data?.ok === false || !Array.isArray(rows)) {
    throw new ApiError('The portal returned an incomplete list.', { status: 502, code: 'invalid_' + key });
  }
  return rows;
}

export async function fetchExams(query?: {
  status?: string;
  class_name?: string;
  search?: string;
  exam_type?: string;
}): Promise<{
  exams: ExamItem[];
  classes?: string[];
  all_classes?: string[];
  specialisations_by_class?: Record<string, string[]>;
  subjects?: Array<{ id: number; name: string }>;
  school_policy?: Record<string, any>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'GET',
    query,
  });
  const rawList = requiredRows(data, 'exams', true);
  return {
    exams: rawList.map((e: any) => normalizeStaffExam(e)),
    classes: Array.isArray(data?.classes) ? data.classes.map(String) : undefined,
    all_classes: Array.isArray(data?.all_classes) ? data.all_classes.map(String) : undefined,
    specialisations_by_class:
      data?.specialisations_by_class && typeof data.specialisations_by_class === 'object'
        ? (data.specialisations_by_class as Record<string, string[]>)
        : undefined,
    subjects: Array.isArray(data?.subjects)
      ? data.subjects.map((s: any) => ({ id: Number(s?.local_id ?? s?.id ?? 0), name: String(s?.name ?? '') }))
      : undefined,
    school_policy: data?.school_policy && typeof data.school_policy === 'object' ? data.school_policy : undefined,
  };
}

export async function fetchExamDetail(examId: number): Promise<{
  exam: ExamItem;
  questions: ExamQuestion[];
  sections: ExamSection[];
  groups: ExamPassageGroup[];
  collaborators: Array<{ id: number; full_name: string; username?: string; role_level: string }>;
  attempts?: Array<Record<string, any>>;
  teachers?: Array<{ id: number; full_name: string; username?: string }>;
}> {
  const data = await apiRequest<any>(`/api/v1/portal/exams/${examId}`, { method: 'GET' });
  const sections: ExamSection[] = Array.isArray(data?.sections)
    ? data.sections.map(normalizeSection)
    : [];
  const groups: ExamPassageGroup[] = Array.isArray(data?.groups)
    ? data.groups.map(normalizePassageGroup)
    : [];
  const exam = normalizeStaffExam(data?.exam ?? data, sections, groups);
  const questions = Array.isArray(data?.questions)
    ? data.questions.map(normalizeStaffQuestion)
    : [];
  const collaborators = Array.isArray(data?.collaborators)
    ? data.collaborators.map((c: any) => ({
        id: Number(c?.teacher_local_id ?? c?.id ?? 0),
        full_name: String(c?.teacher_name ?? c?.full_name ?? c?.teacher_username ?? 'Teacher'),
        username: c?.teacher_username ? String(c.teacher_username) : undefined,
        role_level: String(c?.access_role ?? c?.role_level ?? 'editor'),
      }))
    : [];
  const teachers = Array.isArray(data?.teachers)
    ? data.teachers.map((t: any) => ({
        id: Number(t?.local_id ?? t?.id ?? 0),
        full_name: String(t?.full_name ?? t?.username ?? 'Teacher'),
        username: t?.username ? String(t.username) : undefined,
      }))
    : undefined;
  return {
    exam,
    questions,
    sections,
    groups,
    collaborators,
    attempts: Array.isArray(data?.attempts) ? data.attempts : undefined,
    teachers,
  };
}

export async function createRegularExam(
  payload: {
    title: string;
    subject: string;
    target_class: string;
    specialisation?: string | null;
    duration_minutes: number;
    instructions?: string;
    calculator_type?: 'none' | 'basic' | 'scientific';
    allow_calculator?: boolean;
    shuffle_questions?: boolean;
    shuffle_options?: boolean;
    show_result_immediately?: boolean;
    max_warnings?: number;
    anti_cheating_profile?: string;
    sections?: Array<{ section_name: string; questions_to_show?: number; randomize?: boolean }>;
    questions?: Array<Partial<ExamQuestion> & { section_name?: string }>;
  },
  actorRole?: UserRole
): Promise<{ ok: boolean; exam: ExamItem }> {
  assertNotAdminAuthoring(actorRole);
  const calcType = payload.calculator_type ?? (payload.allow_calculator ? 'basic' : 'none');
  const res = await apiRequest<any>('/api/v1/portal/exams', {
    method: 'POST',
    body: {
      name: payload.title.trim(),
      exam_class: payload.target_class,
      target_class: payload.target_class,
      specialisation: payload.specialisation || 'General',
      subject_tag: payload.subject,
      duration: payload.duration_minutes,
      calculator_type: calcType,
      randomize_questions: payload.shuffle_questions ?? true,
      randomize_options: payload.shuffle_options ?? true,
      result_release_policy: payload.show_result_immediately === false ? 'withheld' : 'immediate',
      max_warnings: payload.max_warnings ?? 5,
      anti_cheating_profile: payload.anti_cheating_profile ?? 'medium',
      active: false,
      ...(Array.isArray(payload.sections) && payload.sections.length ? { sections: payload.sections } : {}),
      ...(Array.isArray(payload.questions) && payload.questions.length
        ? {
            questions: payload.questions.map((q) => ({
              ...toBackendQuestionPayload(q),
              ...(q.section_name ? { section_name: q.section_name } : {}),
            })),
          }
        : {}),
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
): Promise<{ ok: boolean; exam?: ExamItem; message?: string }> {
  const action = typeof payload.action === 'string' ? payload.action : '';

  if (action) {
    let mappedBody: Record<string, unknown> = { ...payload };
    if (action === 'add_section') {
      mappedBody = {
        action: 'add_section',
        section_name: payload.section_name ?? payload.section_title ?? 'New section',
        questions_to_show: Number(payload.questions_to_show ?? 0),
        randomize: payload.randomize !== undefined ? Boolean(payload.randomize) : true,
      };
    } else if (action === 'update_section') {
      mappedBody = {
        action: 'update_section',
        section_local_id: Number(payload.section_local_id ?? payload.section_id ?? 0),
        section_name: payload.section_name ?? payload.section_title,
        questions_to_show: payload.questions_to_show != null ? Number(payload.questions_to_show) : undefined,
        randomize: payload.randomize,
        active: payload.active,
      };
    } else if (action === 'toggle_section_active') {
      mappedBody = {
        action: 'toggle_section_active',
        section_local_id: Number(payload.section_local_id ?? payload.section_id ?? 0),
        active: Boolean(payload.active),
      };
    } else if (action === 'delete_section') {
      mappedBody = {
        action: 'delete_section',
        section_local_id: Number(payload.section_local_id ?? payload.section_id ?? 0),
      };
    } else if (action === 'add_group') {
      const rawGt = String(payload.group_type ?? 'comprehension').trim().toLowerCase();
      const groupType = rawGt === 'sequential' ? 'sequence' : rawGt || 'comprehension';
      mappedBody = {
        action: 'add_group',
        group_name: payload.group_name,
        group_type: groupType,
        group_content: payload.group_content ?? payload.passage_text ?? '',
        instruction_text: payload.instruction_text ?? payload.instructions ?? '',
        section_local_id: payload.section_local_id ? Number(payload.section_local_id) : null,
      };
    } else if (action === 'update_group') {
      const rawGt = payload.group_type != null ? String(payload.group_type).trim().toLowerCase() : '';
      const groupType = rawGt === 'sequential' ? 'sequence' : rawGt || undefined;
      mappedBody = {
        action: 'update_group',
        group_local_id: Number(payload.group_local_id ?? payload.group_id ?? 0),
        group_name: payload.group_name,
        ...(groupType ? { group_type: groupType } : {}),
        group_content: payload.group_content ?? payload.passage_text,
        instruction_text: payload.instruction_text ?? payload.instructions,
        section_local_id: payload.section_local_id !== undefined ? (payload.section_local_id ? Number(payload.section_local_id) : null) : undefined,
      };
    } else if (action === 'delete_group') {
      mappedBody = {
        action: 'delete_group',
        group_local_id: Number(payload.group_local_id ?? payload.group_id ?? 0),
      };
    } else if (action === 'transfer' || action === 'transfer_exam') {
      const keepCoTeacher = Boolean(payload.keep_old_as_co_teacher ?? payload.keep_as_collaborator);
      mappedBody = {
        action: 'transfer_exam',
        to_teacher_local_id: Number(payload.to_teacher_local_id ?? payload.new_owner_id ?? 0),
        keep_old_as_co_teacher: keepCoTeacher,
        keep_as_collaborator: keepCoTeacher,
      };
    } else if (action === 'add_collaborator') {
      mappedBody = {
        action: 'add_collaborator',
        teacher_local_id: Number(payload.teacher_local_id ?? payload.teacher_id ?? 0),
        access_role: String(payload.access_role ?? payload.role_level ?? 'editor'),
      };
    } else if (action === 'remove_collaborator') {
      mappedBody = {
        action: 'remove_collaborator',
        teacher_local_id: Number(payload.teacher_local_id ?? payload.teacher_id ?? 0),
      };
    } else if (action === 'deactivate') {
      mappedBody = {
        action: 'deactivate',
        deactivation_note: String(payload.deactivation_note ?? payload.note ?? '').trim(),
      };
    } else if (action === 'reactivate') {
      mappedBody = { action: 'reactivate' };
    }
    const res = await apiRequest<any>(`/api/v1/portal/exams/${examId}`, {
      method: 'PATCH',
      body: mappedBody,
    });
    return {
      ok: Boolean(res?.ok ?? true),
      exam: res?.exam ? normalizeStaffExam(res.exam) : undefined,
      message: res?.message,
    };
  }

  const mapped: Record<string, unknown> = { local_id: examId };
  if (payload.title !== undefined || payload.name !== undefined) mapped.name = payload.title ?? payload.name;
  if (payload.target_class !== undefined || payload.exam_class !== undefined) mapped.exam_class = payload.target_class ?? payload.exam_class;
  if (payload.specialisation !== undefined) mapped.specialisation = payload.specialisation;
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
  if (payload.max_warnings !== undefined) mapped.max_warnings = Number(payload.max_warnings);
  if (payload.anti_cheating_profile !== undefined) mapped.anti_cheating_profile = payload.anti_cheating_profile;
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
    message: res?.message,
  };
}

export async function duplicateExamAsDraft(
  examId: number,
  actorRole?: UserRole
): Promise<{ ok: boolean; exam: ExamItem }> {
  assertNotAdminAuthoring(actorRole);
  const detail = await fetchExamDetail(examId);
  const created = await createRegularExam(
    {
      title: `${detail.exam.title} (Copy)`,
      subject: detail.exam.subject,
      target_class: detail.exam.target_class,
      specialisation: detail.exam.specialisation,
      duration_minutes: detail.exam.duration_minutes,
      calculator_type: (detail.exam.calculator_type as 'none' | 'basic' | 'scientific') || 'none',
      shuffle_questions: detail.exam.shuffle_questions,
      shuffle_options: detail.exam.shuffle_options,
      show_result_immediately: detail.exam.show_result_immediately,
      max_warnings: detail.exam.max_warnings,
      anti_cheating_profile: detail.exam.anti_cheating_profile,
    },
    actorRole
  );
  if (detail.questions.length > 0 && created.exam?.id) {
    await bulkImportQuestions(
      created.exam.id,
      {
        questions: detail.questions.map((q) => ({
          question_text: q.question_text,
          option_a: q.option_a,
          option_b: q.option_b,
          option_c: q.option_c,
          option_d: q.option_d,
          correct_option: q.correct_option,
          explanation: q.explanation,
          difficulty: q.difficulty,
          mandatory: q.mandatory,
          points: q.points,
          image_url: q.image_url,
        })),
      },
      actorRole
    );
  }
  return created;
}

export async function bulkUpdateExams(payload: {
  exam_ids: number[];
  action: 'activate' | 'deactivate' | 'soft_deactivate' | 'restore' | 'release_results' | 'hide_results' | 'delete';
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

  const actionMap: Record<'activate' | 'deactivate' | 'soft_deactivate' | 'restore' | 'delete', string> = {
    activate: 'bulk_start',
    deactivate: 'bulk_stop',
    soft_deactivate: 'bulk_deactivate',
    restore: 'bulk_reactivate',
    delete: 'bulk_delete',
  };
  const res = await apiRequest<any>('/api/v1/portal/exams/bulk', {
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
  const rawList = requiredRows(data, 'questions', true);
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
  const count = res?.added ?? res?.imported_count;
  if (res?.ok !== true || !Number.isSafeInteger(count) || count !== mappedQuestions.length) {
    throw new ApiError('Import count not confirmed. Check the paper before retrying.', { code: 'IMPORT_UNCONFIRMED' });
  }
  return {
    ok: true,
    imported_count: count,
    undo_token: res?.undo_token,
  };
}

export async function fetchJambCatalog(): Promise<{
  subjects: Array<{ id: number; code: string; name: string; years: number[]; available_count: number; topics?: string[] }>;
  modes: Array<{ id: string; label: string; description: string }>;
  classes?: string[];
}> {
  const data = await apiRequest<any>('/api/v1/portal/standardized/catalog', { method: 'GET' });
  const topYears: number[] = Array.isArray(data?.years) ? data.years.map(Number) : [];
  const subjects = Array.isArray(data?.subjects)
    ? data.subjects.map((s: any) => ({
        id: Number(s?.id ?? 0),
        code: String(s?.code ?? '').toLowerCase(),
        name: String(s?.name ?? '').trim(),
        years: Array.isArray(s?.years) ? s.years.map(Number) : topYears,
        available_count: Number(s?.available_questions ?? s?.available_count ?? 0),
        topics: Array.isArray(s?.topics) ? s.topics.map(String) : undefined,
      }))
    : [];

  return {
    subjects,
    classes: Array.isArray(data?.classes) ? data.classes.map(String) : undefined,
    modes: Array.isArray(data?.modes)
      ? data.modes
      : [
          { id: 'full_mock', label: 'Full JAMB Mock', description: 'English + 3 subjects · 180 questions' },
          { id: 'subject', label: 'Subject Practice', description: 'Focus on one subject with timed JAMB pacing' },
          { id: 'topic', label: 'Topic Drill', description: 'Targeted topic questions from verified past papers' },
          { id: 'custom', label: 'Custom JAMB Test', description: 'Choose up to 4 subjects and a time limit' },
        ],
  };
}

export async function fetchJambTopics(subjectId: number): Promise<Array<{ id: number; name: string; count: number }>> {
  if (!Number.isSafeInteger(subjectId) || subjectId <= 0) return [];
  const data = await apiRequest<{ topics?: Array<{ id: number; name: string; question_count: number }> }>(
    '/api/v1/portal/standardized/catalog',
    { method: 'GET', query: { subject_id: subjectId } }
  );
  return (Array.isArray(data?.topics) ? data.topics : [])
    .map((topic) => ({
      id: Number(topic?.id),
      name: String(topic?.name ?? '').trim(),
      count: Number(topic?.question_count ?? 0),
    }))
    .filter((topic) => Number.isSafeInteger(topic.id) && topic.id > 0 && topic.name && topic.count > 0);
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
    topic_id?: number;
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
      year_mode: typeof payload.year === 'number' ? 'specific' : 'random',
      target_year: typeof payload.year === 'number' ? payload.year : undefined,
      question_count: payload.question_count,
      duration_minutes: payload.duration_minutes,
      topic_ids: payload.mode === 'topic' && payload.topic_id ? [payload.topic_id] : undefined,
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
  const rawSessions = requiredRows(data, 'sessions');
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
  include_in_progress?: boolean;
}): Promise<{
  results: Array<{
    attempt_id: string;
    student_id: number;
    student_name: string;
    username?: string;
    class_name: string;
    exam_id: number;
    exam_title: string;
    subject: string;
    score: number;
    total_questions: number;
    percentage: number;
    grade?: string;
    released: boolean;
    submitted: boolean;
    warnings_count?: number;
    submitted_at?: string;
  }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/results', {
    method: 'GET',
    query: query?.exam_id ? { exam_id: query.exam_id } : undefined,
  });
  const rawList = requiredRows(data, 'results');
  return {
    results: rawList
      .filter((r: any) => (query?.include_in_progress ? true : r?.submitted !== false))
      .map((r: any) => ({
        attempt_id: String(r?.attempt_id ?? r?.id ?? ''),
        student_id: Number(r?.student_local_id ?? r?.student_id ?? 0),
        student_name: String(r?.student_name ?? r?.student_username ?? 'Student'),
        username: r?.student_username ? String(r.student_username) : undefined,
        class_name: String(r?.class_name ?? r?.student_class ?? r?.exam_class ?? ''),
        exam_id: Number(r?.exam_local_id ?? r?.exam_id ?? 0),
        exam_title: String(r?.exam_title ?? r?.exam_name ?? 'Exam'),
        subject: String(r?.subject ?? r?.exam_name ?? ''),
        score: Number(r?.score ?? 0),
        total_questions: Number(r?.total_questions ?? r?.total ?? 0),
        percentage: Number(r?.percentage ?? 0),
        grade: r?.grade ?? r?.grade_label ?? undefined,
        released: Boolean(r?.released ?? r?.results_released),
        submitted: r?.submitted !== false,
        warnings_count: Number(r?.warnings_count ?? 0),
        submitted_at: r?.submitted_at ?? r?.completed_at ?? r?.started_at ?? undefined,
      })),
  };
}

export async function performResultsAction(payload: {
  action: 'toggle_release' | 'bulk_release' | 'bulk_hide' | 'force_submit' | 'get_script' | 'reset_attempt';
  attempt_id?: string;
  exam_id?: number;
  exam_ids?: number[];
  released?: boolean;
}): Promise<{
  ok: boolean;
  message?: string;
  updated?: number;
  script?: {
    attempt_id: string;
    exam_id: number;
    exam_name: string;
    exam_body?: string;
    student_name: string;
    student_class?: string;
    score: number;
    total: number;
    percentage: number;
    grade_label?: string;
    warnings_count?: number;
    jamb_result?: Record<string, any> | null;
    items: ReviewScriptItem[];
  };
}> {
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

export async function fetchAnalytics(query?: {
  exam_id?: number;
  class_name?: string;
}): Promise<{
  average_score: number;
  pass_rate: number | null;
  students_assessed: number | null;
  total_attempts: number;
  active_exams: number;
  class_breakdown: Array<{ class_name: string; average: number; attempts: number }>;
  subject_breakdown: Array<{ subject: string; average: number; attempts: number }>;
  hardest_questions: Array<{ question_id: number; text: string; accuracy: number; attempts: number }>;
  at_risk_students: Array<{ student_id: number; name: string; class_name: string; average: number }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/analytics', {
    method: 'GET',
    query,
  });
  // Current portal uses kpis; previous servers return overview or top-level totals.
  // Never show a failed or truncated response as a term with no submissions.
  const ov = data?.kpis ?? data?.overview ?? data;
  const attempts = ov?.total_attempts;
  const mean = ov?.avg_percentage ?? ov?.average_score;
  if (data?.ok === false || attempts == null || attempts === '' ||
      !Number.isSafeInteger(Number(attempts)) || Number(attempts) < 0 ||
      (Number(attempts) > 0 && (mean == null || mean === '' || !Number.isFinite(Number(mean))))) {
    throw new ApiError('Incomplete analytics report.', { status: 502, code: 'invalid_analytics' });
  }
  const rawClasses = Array.isArray(data?.class_stats)
    ? data.class_stats
    : Array.isArray(data?.class_breakdown)
    ? data.class_breakdown
    : [];
  const rawSubjects = Array.isArray(data?.exam_stats)
    ? data.exam_stats
    : Array.isArray(data?.subject_breakdown)
    ? data.subject_breakdown
    : [];
  const rawHardest = Array.isArray(data?.hardest_questions) ? data.hardest_questions : [];
  const rawAtRisk = Array.isArray(data?.needs_attention)
    ? data.needs_attention
    : Array.isArray(data?.at_risk_students) ? data.at_risk_students : [];

  return {
    average_score: Number(mean ?? 0),
    // The current server publishes per-class percentages, not a school pass rate.
    pass_rate: ov.pass_rate != null && Number.isFinite(Number(ov.pass_rate)) ? Number(ov.pass_rate) : null,
    students_assessed: ov.students_assessed != null && Number.isFinite(Number(ov.students_assessed))
      ? Number(ov.students_assessed) : null,
    total_attempts: Number(attempts),
    active_exams: Number(ov?.active_exams ?? 0),
    class_breakdown: rawClasses.map((c: any) => ({
      class_name: String(c?.class_name ?? c?.name ?? c?.exam_class ?? c?.student_class ?? 'General'),
      average: Number(c?.average ?? c?.avg_percentage ?? 0),
      attempts: Number(c?.attempts ?? c?.attempt_count ?? 0),
    })),
    subject_breakdown: rawSubjects.map((s: any) => ({
      subject: String(s?.subject ?? s?.exam_name ?? s?.name ?? 'Exam'),
      average: Number(s?.average ?? s?.avg_percentage ?? 0),
      attempts: Number(s?.attempts ?? s?.attempt_count ?? 0),
    })),
    hardest_questions: rawHardest.map((q: any, idx: number) => ({
      question_id: Number(q?.question_id ?? q?.local_id ?? idx + 1),
      text: String(q?.text ?? q?.question ?? ''),
      accuracy: Number(q?.accuracy ?? 0),
      attempts: Number(q?.attempts ?? 0),
    })),
    at_risk_students: rawAtRisk.map((st: any, idx: number) => ({
      student_id: Number(st?.student_id ?? st?.local_id ?? idx + 1),
      name: String(st?.name ?? st?.full_name ?? 'Student'),
      class_name: String(st?.class_name ?? st?.student_class ?? ''),
      average: Number(st?.average ?? st?.avg ?? st?.avg_percentage ?? 0),
    })),
  };
}
