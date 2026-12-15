export type UserRole = 'student' | 'teacher' | 'admin';

export interface SchoolSummary {
  school_code: string;
  school_name: string;
  school_logo_url?: string | null;
  school_motto?: string | null;
  portal_enabled?: boolean;
  allow_student_login?: boolean;
  allow_teacher_login?: boolean;
  allow_student_self_registration?: boolean;
  teacher_student_registration_mode?: 'disabled' | 'approval' | 'direct';
  teachers_can_release_results?: boolean;
  academic_session?: string;
  current_term?: string;
  school_notice?: string;
  classes?: string[];
  specialisations?: string[];
}

export interface CeGrant {
  exam_id: number;
  exam_title?: string;
  access_level: 'viewer' | 'editor' | 'manager' | 'proctor';
  can_view_results?: boolean;
  can_manage_questions?: boolean;
  can_manage_applicants?: boolean;
  can_invigilate?: boolean;
}

export interface PortalUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  school_code: string;
  school_name: string;
  class_name?: string | null;
  student_class?: string | null;
  specialisation?: string | null;
  subject_specialty?: string | null;
  assigned_classes?: string[];
  assigned_subjects?: string[];
  form_class?: string | null;
  photo_url?: string | null;
  is_super_admin?: boolean;
  ce_grants?: CeGrant[];
  teachers_can_release_results?: boolean;
  teacher_student_registration_mode?: 'disabled' | 'approval' | 'direct';
  academic_session?: string;
  current_term?: string;
  school_motto?: string;
  school_logo_url?: string | null;
}

export interface AuthSessionResponse {
  ok: boolean;
  token?: string;
  user: PortalUser;
  school?: SchoolSummary;
  error?: string;
  school_notice?: string;
}

export interface ExamOption {
  label: string;
  text: string;
  image_url?: string | null;
}

export interface ExamQuestion {
  id: number | string;
  question_key?: string;
  exam_id?: number;
  section_id?: number | null;
  section_title?: string | null;
  section_name?: string | null;
  group_id?: number | null;
  group_title?: string | null;
  subject_name?: string | null;
  question_number?: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e?: string | null;
  option_values?: Record<string, string>;
  correct_option?: string;
  explanation?: string | null;
  passage_text?: string | null;
  image_url?: string | null;
  diagram_url?: string | null;
  difficulty?: string | null;
  topic?: string | null;
  marks?: number;
}

export interface ExamSection {
  id: number;
  title: string;
  instructions?: string;
  subject_name?: string;
  question_count?: number;
  duration_minutes?: number;
  order_index?: number;
}

export interface ExamItem {
  id: number;
  title: string;
  subject: string;
  target_class: string;
  duration_minutes: number;
  question_count: number;
  is_active: boolean;
  deactivated?: boolean;
  is_standardized?: boolean;
  is_jamb?: boolean;
  is_common_entrance?: boolean;
  exam_type?: 'regular' | 'jamb' | 'common_entrance';
  calculator_type?: string;
  allow_calculator?: boolean;
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  show_result_immediately?: boolean;
  results_released?: boolean;
  allow_review?: boolean;
  anti_cheat_enabled?: boolean;
  max_warnings?: number;
  instructions?: string;
  created_by_name?: string;
  created_by_id?: number;
  attempt_id?: string | null;
  attempt_status?: 'not_started' | 'in_progress' | 'paused' | 'submitted' | 'timed_out' | 'force_submitted';
  answered_count?: number;
  remaining_seconds?: number | null;
  score?: number | null;
  percentage?: number | null;
  grade?: string | null;
  subjects?: string[];
  sections?: ExamSection[];
  updated_at?: string;
}

export interface StudentDashboardData {
  student: PortalUser;
  school: SchoolSummary;
  available_exams: ExamItem[];
  active_exams: ExamItem[];
  completed_exams: ExamItem[];
  results: StudentResultSummary[];
  stats: {
    term_average: number | null;
    released_count: number;
    completed_count: number;
    available_count: number;
    highest_score: number | null;
    rank_label?: string | null;
  };
}

export interface StudentResultSummary {
  attempt_id: string;
  exam_id: number;
  exam_title: string;
  subject: string;
  score: number | null;
  total_questions: number;
  percentage: number | null;
  grade?: string | null;
  remark?: string | null;
  released: boolean;
  allow_review?: boolean;
  submitted_at?: string;
  is_jamb?: boolean;
  jamb_score?: number | null;
  subject_breakdown?: Array<{ subject: string; score: number; total: number; jamb_scaled?: number }>;
}

export interface StartExamResponse {
  ok: boolean;
  already_submitted?: boolean;
  time_expired?: boolean;
  result?: SubmitAttemptResponse | null;
  attempt_id: string;
  exam: ExamItem;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  flagged: Array<number | string>;
  remaining_seconds: number;
  server_time: string;
  deadline_iso?: string;
  is_paused?: boolean;
  pause_reason?: string | null;
  resume_requested?: boolean;
  warnings_count?: number;
  max_warnings?: number;
  status?: string;
}

export interface SyncAttemptResponse {
  ok: boolean;
  attempt_id: string;
  remaining_seconds: number;
  server_time: string;
  status: string;
  is_paused: boolean;
  pause_reason?: string | null;
  resume_requested?: boolean;
  warnings_count: number;
  force_submitted?: boolean;
  saved_count?: number;
  result?: SubmitAttemptResponse | null;
}

export interface SubmitAttemptResponse {
  ok: boolean;
  attempt_id: string;
  status: string;
  submitted_at: string;
  released: boolean;
  score?: number | null;
  total_questions?: number;
  percentage?: number | null;
  grade?: string | null;
  remark?: string | null;
  timed_out?: boolean;
  message?: string;
}

export interface StudentResultDetail {
  attempt_id: string;
  exam_id: number;
  exam_title: string;
  subject: string;
  submitted_at?: string;
  released: boolean;
  allow_review: boolean;
  score: number | null;
  total_questions: number;
  percentage: number | null;
  grade?: string | null;
  remark?: string | null;
  is_jamb?: boolean;
  jamb_score?: number | null;
  subject_breakdown?: Array<{ subject: string; score: number; total: number; percentage?: number }>;
  review_items?: Array<{
    question_id: number | string;
    question_text: string;
    selected_option: string | null;
    correct_option: string;
    is_correct: boolean;
    options: Record<string, string>;
    explanation?: string | null;
  }>;
}

export interface LiveSessionItem {
  attempt_id: string;
  student_id: number;
  student_name: string;
  username?: string;
  class_name: string;
  exam_id: number;
  exam_title: string;
  subject?: string;
  status: 'in_progress' | 'paused' | 'resume_requested';
  is_paused: boolean;
  resume_requested?: boolean;
  answered_count: number;
  total_questions: number;
  remaining_seconds: number;
  warnings_count: number;
  last_sync_at?: string;
}

export interface RosterMember {
  id: number;
  full_name: string;
  username: string;
  role: UserRole;
  class_name?: string | null;
  specialisation?: string | null;
  assigned_classes?: string[];
  assigned_subjects?: string[];
  form_class?: string | null;
  status?: 'active' | 'pending' | 'suspended';
  email?: string | null;
  exam_count?: number;
  attempts_count?: number;
  average_score?: number | null;
  created_at?: string;
}

export interface CommonEntranceExam {
  id: number;
  title: string;
  target_class?: string;
  duration_minutes: number;
  question_count: number;
  applicant_count?: number;
  is_active: boolean;
  cutoff_score?: number;
  results_released?: boolean;
  sections?: ExamSection[];
}

export interface CommonEntranceApplicant {
  id: string | number;
  application_number: string;
  full_name: string;
  target_class?: string;
  guardian_phone?: string;
  status: 'pending' | 'approved' | 'admitted' | 'waitlisted' | 'declined' | 'converted';
  score?: number | null;
  percentage?: number | null;
  rank?: number | null;
  exam_id?: number;
}

export interface PortalControlState {
  portal_enabled: boolean;
  allow_student_login: boolean;
  allow_teacher_login: boolean;
  school_notice: string;
  active_exams_count: number;
  live_sittings_count: number;
  pending_students_count: number;
  pending_desktop_imports?: number;
  last_sync_at?: string | null;
  sync_events?: Array<{ id?: string | number; label: string; created_at?: string; imported?: boolean }>;
  backups?: Array<{ id: string | number; label: string; created_at: string; size_label?: string }>;
}

export interface CopilotThread {
  id: string;
  title: string;
  updated_at?: string;
  message_count?: number;
  pinned?: boolean;
}

export interface CopilotProposal {
  id?: string;
  action_type: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  destructive?: boolean;
  executed?: boolean;
  result_summary?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
  tool_id?: string;
  attachment_name?: string;
  quoted_text?: string;
  proposal?: CopilotProposal | null;
  plan_steps?: Array<{ label: string; status: 'pending' | 'done' | 'active' }>;
  sources?: Array<{ title: string; url: string }>;
  feedback?: 'up' | 'down' | null;
  is_streaming?: boolean;
  phase?: 'robot' | 'knot' | 'atom' | 'book' | 'chart' | 'page' | 'tick' | 'lens';
}

export interface CopilotMemoryItem {
  id: string | number;
  content: string;
  category?: string;
  created_at?: string;
}

export interface CopilotSavedPrompt {
  id: string | number;
  title: string;
  prompt: string;
  tool_id?: string;
  favorite?: boolean;
}
