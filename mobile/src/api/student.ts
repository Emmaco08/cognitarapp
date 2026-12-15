import { apiRequest } from './client';
import {
  StartExamResponse,
  StudentDashboardData,
  StudentResultDetail,
  SubmitAttemptResponse,
  SyncAttemptResponse,
} from './types';

export async function fetchStudentDashboard(): Promise<StudentDashboardData> {
  const raw = await apiRequest<any>('/api/v1/portal/student/dashboard', { method: 'GET' });
  return {
    student: raw.student ?? raw.user,
    school: raw.school ?? { school_code: '', school_name: '' },
    available_exams: Array.isArray(raw.available_exams) ? raw.available_exams : Array.isArray(raw.exams) ? raw.exams.filter((e: any) => !e.attempt_status || e.attempt_status === 'not_started') : [],
    active_exams: Array.isArray(raw.active_exams) ? raw.active_exams : Array.isArray(raw.exams) ? raw.exams.filter((e: any) => e.attempt_status === 'in_progress' || e.attempt_status === 'paused') : [],
    completed_exams: Array.isArray(raw.completed_exams) ? raw.completed_exams : Array.isArray(raw.exams) ? raw.exams.filter((e: any) => e.attempt_status === 'submitted' || e.attempt_status === 'timed_out') : [],
    results: Array.isArray(raw.results) ? raw.results : [],
    stats: raw.stats ?? {
      term_average: null,
      released_count: 0,
      completed_count: 0,
      available_count: 0,
      highest_score: null,
    },
  };
}

export async function startStudentExam(examId: number): Promise<StartExamResponse> {
  return apiRequest<StartExamResponse>(`/api/v1/portal/student/exams/${examId}/start`, {
    method: 'POST',
    body: { platform: 'mobile' },
  });
}

export async function syncStudentAttempt(
  attemptId: number,
  payload: {
    answers?: Record<string, string>;
    flagged?: number[];
    current_question_index?: number;
    request_resume?: boolean;
    warning_event?: string;
    heartbeat?: boolean;
  }
): Promise<SyncAttemptResponse> {
  return apiRequest<SyncAttemptResponse>(`/api/v1/portal/student/attempts/${attemptId}/sync`, {
    method: 'POST',
    body: payload,
    retries: 2,
  });
}

export async function submitStudentAttempt(
  attemptId: number,
  payload: {
    answers: Record<string, string>;
    timed_out?: boolean;
    idempotency_key: string;
  }
): Promise<SubmitAttemptResponse> {
  return apiRequest<SubmitAttemptResponse>(`/api/v1/portal/student/attempts/${attemptId}/submit`, {
    method: 'POST',
    body: payload,
    retries: 2,
  });
}

export async function fetchStudentResult(attemptId: number): Promise<StudentResultDetail> {
  const raw = await apiRequest<any>(`/api/v1/portal/student/results/${attemptId}`, {
    method: 'GET',
  });
  return raw.result ?? raw;
}
