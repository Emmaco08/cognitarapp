import { apiRequest, getApiBaseUrl } from './client';
import { normalizeSchool, normalizeUser } from './auth';
import {
  ExamItem,
  ExamQuestion,
  StartExamResponse,
  StudentDashboardData,
  StudentResultDetail,
  StudentResultSummary,
  SubmitAttemptResponse,
  SyncAttemptResponse,
} from './types';

function resolveMediaUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.startsWith('data:') || s.startsWith('http://') || s.startsWith('https://') || s.startsWith('file://')) {
    return s;
  }
  if (s.startsWith('/')) {
    return `${getApiBaseUrl()}${s}`;
  }
  return s;
}

export function normalizeStudentExam(raw: any): ExamItem {
  const examBody = String(raw?.exam_body || '').trim().toLowerCase();
  const isJamb = Boolean(raw?.is_jamb || examBody === 'jamb' || examBody);
  const calcType = String(raw?.calculator_type ?? (raw?.allow_calculator === false ? 'none' : 'basic')).toLowerCase();
  const allowCalculator =
    typeof raw?.allow_calculator === 'boolean' ? raw.allow_calculator : calcType !== 'none';
  const rawStatus = String(raw?.attempt_status || 'not_started').toLowerCase();
  const isPaused = Boolean(raw?.is_paused);
  let attemptStatus: ExamItem['attempt_status'] = 'not_started';
  if (rawStatus === 'completed' || rawStatus === 'submitted') {
    attemptStatus = 'submitted';
  } else if (rawStatus === 'timed_out') {
    attemptStatus = 'timed_out';
  } else if (rawStatus === 'force_submitted') {
    attemptStatus = 'force_submitted';
  } else if (isPaused) {
    attemptStatus = 'paused';
  } else if (rawStatus === 'in_progress' || rawStatus === 'paused') {
    attemptStatus = rawStatus as ExamItem['attempt_status'];
  }

  const subjects: string[] | undefined = Array.isArray(raw?.subjects)
    ? raw.subjects.map((s: any) => (typeof s === 'string' ? s : String(s?.name || ''))).filter(Boolean)
    : Array.isArray(raw?.std_summary?.subjects)
    ? raw.std_summary.subjects.map((s: any) => String(s?.name || '')).filter(Boolean)
    : undefined;

  const title = String(raw?.title ?? raw?.name ?? `Exam #${raw?.local_id ?? raw?.id ?? ''}`).trim();
  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    title,
    subject: String(raw?.subject ?? raw?.subject_tag ?? (isJamb ? 'JAMB UTME' : title)),
    target_class: String(raw?.target_class ?? raw?.exam_class ?? ''),
    duration_minutes: Number(raw?.duration_minutes ?? raw?.duration ?? 30),
    question_count: Number(raw?.question_count ?? 0),
    is_active: raw?.is_active !== undefined ? Boolean(raw.is_active) : raw?.active !== false,
    is_standardized: Boolean(raw?.is_standardized || examBody),
    is_jamb: isJamb,
    exam_type: isJamb ? 'jamb' : raw?.exam_type ?? 'regular',
    calculator_type: calcType,
    allow_calculator: allowCalculator,
    results_released: raw?.results_released !== undefined ? Boolean(raw.results_released) : undefined,
    anti_cheat_enabled:
      raw?.anti_cheat_enabled !== undefined
        ? Boolean(raw.anti_cheat_enabled)
        : !['none', 'off'].includes(String(raw?.anti_cheating_profile || 'medium').toLowerCase()),
    max_warnings: Number(raw?.max_warnings ?? 5),
    attempt_id: raw?.attempt_id != null ? String(raw.attempt_id) : null,
    attempt_status: attemptStatus,
    answered_count: raw?.answered_count !== undefined ? Number(raw.answered_count) : undefined,
    remaining_seconds: raw?.remaining_seconds !== undefined ? Number(raw.remaining_seconds) : null,
    subjects,
  };
}

function resultNumber(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function isResultReleased(raw: any): boolean {
  // A conflicting release flag must not reveal a withheld result.
  return (raw?.results_released ?? raw?.released) === true &&
    (raw?.released == null || raw.released === true);
}

function resultSubject(row: any) {
  const score = resultNumber(row?.correct_count ?? row?.raw_correct ?? row?.score ?? row?.correct);
  const total = resultNumber(row?.total_questions ?? row?.raw_total ?? row?.total ?? row?.questions);
  const scaled = resultNumber(row?.jamb_score ?? row?.scaled_score ?? row?.jamb_scaled);
  return {
    subject: String(row?.subject ?? row?.subject_name ?? row?.name ?? ''),
    score: score ?? 0,
    total: total ?? 0,
    jamb_scaled: scaled ?? undefined,
    percentage: resultNumber(row?.percentage) ??
      (score != null && total != null && total > 0 ? Math.round((score / total) * 1000) / 10 : undefined),
  };
}

export function normalizeStudentResultSummary(raw: any): StudentResultSummary {
  const released = isResultReleased(raw);
  const jambResult = raw?.jamb_result ?? raw?.std_result_json;
  const examBody = String(raw?.exam_body || jambResult?.exam_body || '').trim().toLowerCase();
  const isJamb = Boolean(raw?.is_jamb || examBody || jambResult?.subjects ||
    jambResult?.jamb_aggregate != null || jambResult?.total_score != null || jambResult?.utme_score != null);
  const subject = examBody && examBody !== 'jamb' ? examBody.toUpperCase() : 'JAMB UTME';
  const rawSubjects = Array.isArray(jambResult?.subjects) ? jambResult.subjects : raw?.subject_breakdown;
  // The dashboard has only score/total. The result slip also carries the
  // engine's scaled aggregate and raw counts. Never mix these two scales.
  const aggregate = released && isJamb ? resultNumber(
    jambResult?.jamb_aggregate ?? jambResult?.total_score ?? jambResult?.utme_score ??
      raw?.jamb_score ?? raw?.score
  ) : null;
  const maximum = resultNumber(jambResult?.jamb_max_score ?? jambResult?.max_score);

  return {
    attempt_id: String(raw?.attempt_id ?? raw?.id ?? ''),
    exam_id: Number(raw?.exam_local_id ?? raw?.exam_id ?? 0),
    exam_title: String(raw?.exam_title ?? raw?.exam_name ?? `Exam #${raw?.exam_local_id ?? raw?.exam_id ?? ''}`),
    subject: String(raw?.subject ?? (isJamb ? subject : raw?.exam_name ?? 'Exam')),
    score: released ? aggregate ?? resultNumber(raw?.score) : null,
    total_questions: maximum ?? resultNumber(raw?.total_questions ?? raw?.total) ?? 0,
    percentage: released ? resultNumber(raw?.percentage ?? jambResult?.percentage) : null,
    grade: released ? (raw?.grade ?? raw?.grade_label ?? null) : null,
    remark: released ? (raw?.remark ?? raw?.grade_remark ?? jambResult?.remark ?? null) : null,
    released,
    allow_review: released && !isJamb && raw?.allow_review === true,
    submitted_at: raw?.submitted_at ?? raw?.completed_at ?? undefined,
    is_jamb: isJamb,
    jamb_score: aggregate,
    subject_breakdown: released && Array.isArray(rawSubjects) ? rawSubjects.map(resultSubject) : undefined,
  };
}

export function normalizeSubmitReceipt(raw: any, fallbackAttemptId = ''): SubmitAttemptResponse {
  const r = raw?.result ?? raw ?? {};
  const released = isResultReleased(r);
  return {
    ok: Boolean(raw?.ok ?? true),
    attempt_id: String(r.attempt_id ?? r.id ?? fallbackAttemptId),
    status: String(r.status ?? (raw?.reason === 'force_submit' ? 'force_submitted' : 'submitted')),
    submitted_at: String(r.submitted_at ?? r.completed_at ?? new Date().toISOString()),
    released,
    score: released && r.score != null ? Number(r.score) : null,
    total_questions: r.total_questions != null ? Number(r.total_questions) : r.total != null ? Number(r.total) : undefined,
    percentage: released && r.percentage != null ? Number(r.percentage) : null,
    grade: released ? (r.grade ?? r.grade_label ?? null) : null,
    remark: released ? (r.remark ?? r.grade_remark ?? null) : null,
    timed_out: Boolean(raw?.timed_out ?? raw?.time_expired ?? (raw?.reason === 'time_up')),
    message: raw?.message,
  };
}

export async function fetchStudentDashboard(): Promise<StudentDashboardData> {
  const raw = await apiRequest<any>('/api/v1/portal/student/dashboard', { method: 'GET' });
  const school = normalizeSchool(raw.school);
  const student =
    normalizeUser(raw.student ?? raw.user, {
      topLevelRole: 'student',
      school,
    }) ?? {
      id: Number(raw.student?.local_id ?? raw.student?.id ?? 0),
      username: String(raw.student?.username ?? ''),
      full_name: String(raw.student?.full_name ?? 'Student'),
      role: 'student',
      school_code: school.school_code,
      school_name: school.school_name,
      class_name: raw.student?.student_class ?? raw.student?.class_name ?? null,
      student_class: raw.student?.student_class ?? raw.student?.class_name ?? null,
      specialisation: raw.student?.specialisation ?? null,
    };

  const hasSplitLists =
    Array.isArray(raw.active_exams) || Array.isArray(raw.completed_exams);

  let activeExams: ExamItem[];
  let availableExams: ExamItem[];
  let completedExams: ExamItem[];

  if (hasSplitLists) {
    activeExams = Array.isArray(raw.active_exams) ? raw.active_exams.map(normalizeStudentExam) : [];
    availableExams = Array.isArray(raw.available_exams) ? raw.available_exams.map(normalizeStudentExam) : [];
    completedExams = Array.isArray(raw.completed_exams) ? raw.completed_exams.map(normalizeStudentExam) : [];
  } else {
    const combinedRaw = Array.isArray(raw.available_exams)
      ? raw.available_exams
      : Array.isArray(raw.exams)
      ? raw.exams
      : [];
    const normalizedAll = combinedRaw.map(normalizeStudentExam);
    activeExams = normalizedAll.filter(
      (e: ExamItem) => e.attempt_status === 'in_progress' || e.attempt_status === 'paused'
    );
    availableExams = normalizedAll.filter(
      (e: ExamItem) => !e.attempt_status || e.attempt_status === 'not_started'
    );
    completedExams = normalizedAll.filter(
      (e: ExamItem) =>
        e.attempt_status === 'submitted' ||
        e.attempt_status === 'timed_out' ||
        e.attempt_status === 'force_submitted'
    );
  }

  const rawResults = Array.isArray(raw.completed_results)
    ? raw.completed_results
    : Array.isArray(raw.results)
    ? raw.results
    : [];
  const results: StudentResultSummary[] = rawResults.map(normalizeStudentResultSummary);

  const releasedScores = results
    .filter((r) => r.released && r.percentage !== null)
    .map((r) => Number(r.percentage));
  const computedAvg =
    releasedScores.length > 0
      ? Math.round((releasedScores.reduce((a, b) => a + b, 0) / releasedScores.length) * 10) / 10
      : null;
  const computedHighest = releasedScores.length > 0 ? Math.max(...releasedScores) : null;

  return {
    student,
    school,
    available_exams: availableExams,
    active_exams: activeExams,
    completed_exams: completedExams,
    results,
    stats: raw.stats ?? {
      term_average: computedAvg,
      released_count: releasedScores.length,
      completed_count: Math.max(completedExams.length, results.length),
      available_count: availableExams.length + activeExams.length,
      highest_score: computedHighest,
    },
  };
}

export function normalizeStartExamResponse(raw: any, requestedExamId: number): StartExamResponse {
  const att = raw?.attempt ?? {};
  const examBody = String(raw?.exam_body ?? att?.exam_body ?? '').trim().toLowerCase();
  const isJamb = Boolean(raw?.exam?.is_jamb || examBody);

  if (raw?.already_submitted) {
    const receipt = normalizeSubmitReceipt(raw, String(raw?.result?.attempt_id ?? ''));
    const fallbackExam: ExamItem = {
      id: requestedExamId,
      title: String(raw?.exam_name ?? raw?.exam?.title ?? 'Submitted exam'),
      subject: isJamb ? 'JAMB UTME' : String(raw?.exam_name ?? 'Exam'),
      target_class: String(raw?.student?.student_class ?? ''),
      duration_minutes: 0,
      question_count: receipt.total_questions ?? 0,
      is_active: true,
      is_jamb: isJamb,
      attempt_id: receipt.attempt_id,
      attempt_status: 'submitted',
    };
    return {
      ok: true,
      already_submitted: true,
      time_expired: Boolean(raw?.time_expired),
      result: receipt,
      attempt_id: receipt.attempt_id,
      exam: fallbackExam,
      questions: [],
      answers: {},
      flagged: [],
      remaining_seconds: 0,
      server_time: new Date().toISOString(),
      status: 'submitted',
    };
  }

  let questions: ExamQuestion[] = [];
  let subjects: string[] | undefined;

  if (isJamb && raw?.std_paper && Array.isArray(raw.std_paper.questions)) {
    const stdQuestions = raw.std_paper.questions as any[];
    subjects = Array.isArray(raw.std_paper.subjects)
      ? raw.std_paper.subjects.map((s: any) => String(s?.name || s?.subject_name || '')).filter(Boolean)
      : undefined;
    questions = stdQuestions.map((q, idx) => {
      const qId = String(q.question_id ?? q.id ?? idx + 1);
      const optsArr = Array.isArray(q.options) ? q.options : [];
      const byKey: Record<string, string> = {};
      for (const opt of optsArr) {
        const k = String(opt?.key || '').trim().toUpperCase();
        if (k) byKey[k] = String(opt?.text ?? '');
      }
      const option_a = byKey.A ?? String(q.option_a ?? '');
      const option_b = byKey.B ?? String(q.option_b ?? '');
      const option_c = byKey.C ?? String(q.option_c ?? '');
      const option_d = byKey.D ?? String(q.option_d ?? '');
      const option_e = byKey.E ?? (q.option_e ? String(q.option_e) : null);

      return {
        id: qId,
        question_key: qId,
        question_number: idx + 1,
        subject_name: String(q.subject_name || q.subject_code || 'JAMB'),
        section_title: q.section_name || q.subject_name || null,
        question_text: String(q.body ?? q.question_text ?? q.question ?? ''),
        option_a,
        option_b,
        option_c,
        option_d,
        option_e,
        // Standardized JAMB engine grades by option letter ('A'..'E')
        option_values: { A: 'A', B: 'B', C: 'C', D: 'D', ...(option_e ? { E: 'E' } : {}) },
        passage_text: q.passage?.body ?? q.passage?.content ?? q.passage_text ?? null,
        image_url: resolveMediaUrl(q.image_url ?? q.passage?.image_url ?? q.image_data),
        diagram_url: resolveMediaUrl(q.diagram_url ?? q.image_url),
        topic: q.topic ?? null,
      };
    });
  } else {
    const rawQuestions = Array.isArray(raw?.questions) ? raw.questions : [];
    questions = rawQuestions.map((q: any, idx: number) => {
      const qId = Number(q.local_id ?? q.id ?? idx + 1);
      const opts: string[] = Array.isArray(q.options)
        ? q.options.map((o: any) => String(o ?? ''))
        : [q.option_a, q.option_b, q.option_c, q.option_d].map((o: any) => String(o ?? ''));
      const option_a = opts[0] ?? '';
      const option_b = opts[1] ?? '';
      const option_c = opts[2] ?? '';
      const option_d = opts[3] ?? '';
      const option_e = opts[4] ? opts[4] : q.option_e ? String(q.option_e) : null;

      return {
        id: qId,
        question_key: String(qId),
        question_number: idx + 1,
        section_title: q.section_name || q.section_title || null,
        section_name: q.section_name || q.section_title || null,
        question_text: String(q.question ?? q.question_text ?? ''),
        option_a,
        option_b,
        option_c,
        option_d,
        option_e,
        // Regular portal-grading.ts grades by canonical option text!
        option_values: {
          A: option_a,
          B: option_b,
          C: option_c,
          D: option_d,
          ...(option_e ? { E: option_e } : {}),
        },
        passage_text: q.passage?.content ?? q.passage_text ?? null,
        image_url: resolveMediaUrl(q.image_data ?? q.image_url ?? q.passage?.image_data),
        diagram_url: resolveMediaUrl(q.diagram_url ?? q.image_data ?? q.image_url),
      };
    });
  }

  const calcType = String(
    att.calculator_type ?? raw?.exam?.calculator_type ?? (raw?.exam?.allow_calculator === false ? 'none' : 'basic')
  ).toLowerCase();
  const durationMinutes = Number(
    att.duration_minutes ?? raw?.exam?.duration_minutes ?? raw?.std_paper?.duration_minutes ?? 30
  );
  const exam: ExamItem = raw?.exam
    ? {
        ...normalizeStudentExam(raw.exam),
        is_jamb: isJamb,
        calculator_type: calcType,
        allow_calculator: calcType !== 'none',
        subjects: subjects ?? raw.exam.subjects,
      }
    : {
        id: Number(att.exam_local_id ?? requestedExamId),
        title: String(att.exam_name ?? raw?.exam_name ?? 'Examination'),
        subject: isJamb ? 'JAMB UTME' : String(att.exam_name ?? 'Examination'),
        target_class: String(att.exam_class ?? raw?.student?.student_class ?? ''),
        duration_minutes: durationMinutes,
        question_count: questions.length,
        is_active: true,
        is_standardized: isJamb,
        is_jamb: isJamb,
        exam_type: isJamb ? 'jamb' : 'regular',
        calculator_type: calcType,
        allow_calculator: calcType !== 'none',
        anti_cheat_enabled: !['none', 'off'].includes(String(att.anti_cheating_profile || 'medium').toLowerCase()),
        max_warnings: Number(att.max_warnings ?? 5),
        attempt_id: String(att.id ?? raw?.attempt_id ?? ''),
        attempt_status: att.is_paused ? 'paused' : 'in_progress',
        subjects,
      };

  const attemptId = String(att.id ?? raw?.attempt_id ?? '');
  const remaining = Number(att.remaining_seconds ?? raw?.remaining_seconds ?? durationMinutes * 60);
  const answersObj =
    att.answers && typeof att.answers === 'object'
      ? att.answers
      : raw?.answers && typeof raw.answers === 'object'
      ? raw.answers
      : {};

  return {
    ok: Boolean(raw?.ok ?? true),
    already_submitted: false,
    attempt_id: attemptId,
    exam,
    questions,
    answers: answersObj,
    flagged: Array.isArray(raw?.flagged) ? raw.flagged : [],
    remaining_seconds: Number.isFinite(remaining) ? remaining : durationMinutes * 60,
    server_time: String(raw?.server_time ?? new Date().toISOString()),
    deadline_iso: att.authoritative_deadline ?? raw?.deadline_iso ?? undefined,
    is_paused: Boolean(att.is_paused ?? raw?.is_paused),
    pause_reason: att.pause_reason ?? raw?.pause_reason ?? null,
    resume_requested: Boolean(att.resume_requested ?? raw?.resume_requested),
    warnings_count: Number(att.warnings_count ?? raw?.warnings_count ?? 0),
    max_warnings: Number(att.max_warnings ?? raw?.max_warnings ?? exam.max_warnings ?? 5),
    status: att.is_paused ? 'paused' : 'in_progress',
  };
}

export async function startStudentExam(examId: number): Promise<StartExamResponse> {
  const raw = await apiRequest<any>(`/api/v1/portal/student/exams/${examId}/start`, {
    method: 'POST',
    body: { platform: 'mobile' },
  });
  if (raw?.ok !== true) throw new Error('The school portal did not confirm this paper.');
  return normalizeStartExamResponse(raw, examId);
}

export async function syncStudentAttempt(
  attemptId: string,
  payload: {
    answers?: Record<string, string>;
    flagged?: Array<number | string>;
    current_question_index?: number;
    request_resume?: boolean;
    warning_event?: string;
    warnings_count?: number;
    heartbeat?: boolean;
  }
): Promise<SyncAttemptResponse> {
  const body: Record<string, unknown> = {
    answers: payload.answers,
    request_resume: payload.request_resume,
    warnings_count: payload.warnings_count,
  };
  if (payload.warning_event) {
    body.warning_event = {
      type: payload.warning_event,
      message:
        payload.warning_event === 'app_backgrounded'
          ? 'Student switched away from the exam app.'
          : payload.warning_event,
    };
  }
  const raw = await apiRequest<any>(`/api/v1/portal/student/attempts/${attemptId}/sync`, {
    method: 'POST',
    body,
    // The exam screen retries dirty batches. Do not block final submission
    // behind three long requests when a school connection is unavailable.
    timeoutMs: 8000,
  });

  const isSubmitted = Boolean(raw?.submitted || raw?.auto_submitted || raw?.force_submitted ||
    raw?.status === 'submitted' || raw?.status === 'force_submitted');
  const shortSave = raw?.saved_count !== undefined &&
    (!Number.isSafeInteger(raw.saved_count) || raw.saved_count < Object.keys(payload.answers ?? {}).length);
  if (raw?.ok !== true || (raw.attempt_id && raw.attempt_id !== attemptId) ||
      (isSubmitted ? raw.result?.attempt_id !== attemptId :
        shortSave || !Number.isFinite(raw.remaining_seconds) || raw.remaining_seconds < 0)) {
    throw new Error('The school portal did not confirm saving your answers.');
  }
  const receipt = isSubmitted && raw?.result ? normalizeSubmitReceipt(raw, attemptId) : null;
  const remRaw = raw?.remaining_seconds;
  const remainingSeconds =
    typeof remRaw === 'number' && Number.isFinite(remRaw) ? Math.max(0, remRaw) : isSubmitted ? 0 : -1;

  return {
    ok: Boolean(raw?.ok ?? true),
    attempt_id: attemptId,
    remaining_seconds: remainingSeconds,
    server_time: String(raw?.server_time ?? new Date().toISOString()),
    status: isSubmitted
      ? raw?.reason === 'force_submit'
        ? 'force_submitted'
        : 'submitted'
      : raw?.is_paused
      ? 'paused'
      : 'in_progress',
    is_paused: Boolean(raw?.is_paused),
    pause_reason: raw?.pause_reason ?? null,
    resume_requested: Boolean(raw?.resume_requested),
    warnings_count: Number(raw?.warnings_count ?? payload.warnings_count ?? 0),
    force_submitted: isSubmitted,
    saved_count: raw?.saved_count !== undefined ? Number(raw.saved_count) : undefined,
    result: receipt,
  };
}

export async function submitStudentAttempt(
  attemptId: string,
  payload: {
    answers: Record<string, string>;
    timed_out?: boolean;
    warnings_count?: number;
    idempotency_key: string;
  }
): Promise<SubmitAttemptResponse> {
  const raw = await apiRequest<any>(`/api/v1/portal/student/attempts/${attemptId}/submit`, {
    method: 'POST',
    body: {
      answers: payload.answers,
      auto_submitted: Boolean(payload.timed_out),
      warnings_count: payload.warnings_count,
      idempotency_key: payload.idempotency_key,
    },
    // A lost response may still have committed a submission. Let the
    // sitting store check /sync before retrying a terminal write.
    timeoutMs: 12000,
    retries: 0,
  });
  if (raw?.ok !== true || raw.result?.attempt_id !== attemptId) {
    throw new Error('Submission not confirmed. Please try again.');
  }
  return normalizeSubmitReceipt(raw, attemptId);
}

export async function fetchStudentResult(attemptId: string): Promise<StudentResultDetail> {
  const raw = await apiRequest<any>(`/api/v1/portal/student/results/${attemptId}`, {
    method: 'GET',
  });
  const r = raw?.result ?? raw;
  if (raw?.ok === false || (r?.attempt_id ?? r?.id) !== attemptId) {
    throw new Error('The portal did not confirm this result. Please refresh.');
  }
  const summary = normalizeStudentResultSummary(r);
  const allowReview = summary.allow_review === true;
  const result = r.jamb_result ?? r.std_result_json;
  const breakdown = summary.subject_breakdown ?? [];

  return {
    ...summary,
    allow_review: allowReview,
    // Keep only score fields in the student cache. The server's full grading
    // payload may include a staff review, explanations, and answer keys.
    jamb_result: summary.released && summary.is_jamb ? {
      exam_body: String(r.exam_body || result?.exam_body || '').trim().toLowerCase(),
      total_score: summary.jamb_score,
      max_score: summary.total_questions || undefined,
      raw_correct: resultNumber(result?.raw_correct),
      raw_total: resultNumber(result?.raw_total),
      subjects: breakdown.map(row => ({
        subject: row.subject,
        raw_correct: row.total > 0 ? row.score : null,
        raw_total: row.total > 0 ? row.total : null,
        scaled_score: row.jamb_scaled ?? (row.total > 0 ? Math.round((row.score / row.total) * 100) : undefined),
      })),
    } : null,
    subject_breakdown: breakdown,
    review_items: allowReview && Array.isArray(r.review_items) ? r.review_items : undefined,
  };
}
