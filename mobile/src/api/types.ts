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
  allow_student_review?: boolean;
  teacher_student_registration_mode?: 'disabled' | 'approval' | 'direct';
  teachers_can_release_results?: boolean;
  academic_session?: string;
  current_term?: string;
  school_notice?: string;
  online_portal_notice?: string;
  classes?: string[];
  specialisations?: string[];
  specialisations_by_class?: Record<string, string[]>;
}

export interface CeGrant {
  exam_id: number;
  exam_title?: string;
  access_level: 'viewer' | 'editor' | 'manager' | 'proctor';
  permission_level?: 'questions_only' | 'exam_manager' | 'full_access' | 'admin';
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

export interface ExamPassageGroup {
  id: number;
  exam_id?: number;
  section_id?: number | null;
  group_name: string;
  name?: string;
  group_type?: string;
  group_content: string;
  passage_text?: string;
  instructions?: string;
  group_image_data?: string | null;
  display_order?: number;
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
  group_name?: string | null;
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
  points?: number;
  mandatory?: boolean;
}

export interface ExamSection {
  id: number;
  title: string;
  instructions?: string;
  subject_name?: string;
  question_count?: number;
  questions_to_show?: number;
  randomize?: boolean;
  active?: boolean;
  duration_minutes?: number;
  order_index?: number;
}

export interface ExamItem {
  id: number;
  title: string;
  subject: string;
  target_class: string;
  specialisation?: string | null;
  duration_minutes: number;
  question_count: number;
  is_active: boolean;
  deactivated?: boolean;
  deactivation_note?: string | null;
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
  anti_cheating_profile?: string;
  max_warnings?: number;
  instructions?: string;
  created_by_name?: string;
  created_by_id?: number;
  attempt_id?: string | null;
  attempt_status?: 'not_started' | 'in_progress' | 'paused' | 'submitted' | 'timed_out' | 'force_submitted';
  attempt_count?: number;
  live_count?: number;
  average_score?: number | null;
  answered_count?: number;
  remaining_seconds?: number | null;
  score?: number | null;
  percentage?: number | null;
  grade?: string | null;
  subjects?: string[];
  sections?: ExamSection[];
  groups?: ExamPassageGroup[];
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

export interface ReviewScriptItem {
  question_id: number | string;
  number?: number;
  subject?: string;
  subject_name?: string;
  question_text: string;
  selected_option: string | null;
  correct_option: string;
  is_correct: boolean;
  options: Record<string, string>;
  explanation?: string | null;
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
  jamb_result?: Record<string, any> | null;
  subject_breakdown?: Array<{
    subject: string;
    score: number;
    total: number;
    percentage?: number;
    jamb_scaled?: number;
  }>;
  review_items?: ReviewScriptItem[];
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

export interface RosterStudentAttempt {
  attempt_id: string;
  exam_id: number;
  exam_title: string;
  score: number;
  total_questions: number;
  percentage: number;
  released: boolean;
  submitted_at?: string;
}

export interface RosterMember {
  id: number;
  full_name: string;
  username: string;
  role: UserRole;
  class_name?: string | null;
  primary_class?: string | null;
  specialisation?: string | null;
  specialisations?: string[];
  specialisations_by_class?: Record<string, string[]>;
  assigned_classes?: string[];
  assigned_subjects?: string[];
  form_class?: string | null;
  status?: 'active' | 'pending' | 'suspended';
  email?: string | null;
  photo_url?: string | null;
  is_super_admin?: boolean;
  exam_count?: number;
  attempts_count?: number;
  average_score?: number | null;
  attempts?: RosterStudentAttempt[];
  created_at?: string;
}

export interface CommonEntranceExam {
  id: number;
  title: string;
  description?: string;
  target_class?: string;
  duration_minutes: number;
  question_count: number;
  section_count?: number;
  applicant_count?: number;
  pending_review_count?: number;
  is_active: boolean;
  cutoff_score?: number;
  passing_score?: number;
  results_released?: boolean;
  effective_permission?: string;
  sections?: ExamSection[];
  groups?: ExamPassageGroup[];
}

export interface CommonEntranceApplicant {
  id: string | number;
  candidate_local_id?: number;
  application_number: string;
  full_name: string;
  username?: string;
  email?: string;
  target_class?: string;
  guardian_phone?: string;
  status: 'pending' | 'approved' | 'admitted' | 'waitlisted' | 'declined' | 'converted';
  score?: number | null;
  total?: number | null;
  percentage?: number | null;
  rank?: number | null;
  exam_id?: number;
  exam_name?: string;
  is_paused?: boolean;
  remaining_time?: number | null;
  warnings_count?: number;
  completed_at?: string | null;
  admin_notes?: string;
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
  desktop_changes?: {
    submissions?: number;
    exams?: number;
    questions?: number;
    teachers?: number;
    students?: number;
  };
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
  details?: string[];
  payload: Record<string, unknown>;
  destructive?: boolean;
  reversible?: boolean;
  executed?: boolean;
  state?: 'pending' | 'running' | 'applied' | 'undone' | 'cancelled' | 'readonly';
  result_summary?: string;
  error_message?: string;
  href?: string;
  undo_payload?: Record<string, unknown> | null;
  receipt?: CopilotV12Receipt | null;
  idempotency_key?: string;
}

export interface CopilotInputField {
  name: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'select'
    | 'multiselect'
    | 'multi_select'
    | 'checkbox_group'
    | 'textarea'
    | 'password'
    | 'boolean';
  required?: boolean;
  placeholder?: string;
  value?: string | number | boolean | string[];
  default?: string | number | boolean | string[];
  options?: Array<string | { value: string; label: string }>;
  min?: number;
  max?: number;
}

export interface CopilotInputCard {
  action_type: string;
  title: string;
  subtitle?: string;
  submit_label?: string;
  preset_params?: Record<string, unknown>;
  fields: CopilotInputField[];
  state?: 'pending' | 'running' | 'applied' | 'undone' | 'cancelled';
  result_message?: string;
  undo_payload?: Record<string, unknown> | null;
  receipt?: CopilotV12Receipt | null;
  idempotency_key?: string;
}

export interface CopilotPlanStep {
  action_type?: string;
  title?: string;
  label: string;
  summary?: string;
  details?: string[];
  params?: Record<string, unknown>;
  status?: 'pending' | 'done' | 'active' | 'failed';
}

export interface CopilotPlanCard {
  title: string;
  subtitle?: string;
  steps: CopilotPlanStep[];
  state?: 'pending' | 'running' | 'applied' | 'undone' | 'cancelled';
  result_message?: string;
  undo_payload?: Record<string, unknown> | null;
  receipt?: CopilotV12Receipt | null;
  idempotency_key?: string;
}

export interface CopilotQuestionPatchOp {
  op?: string;
  action?: string;
  section?: string;
  section_name?: string;
  question: string;
  option1: string;
  option2: string;
  option3?: string;
  option4?: string;
  answer: string;
  explanation?: string;
  difficulty?: string;
  mandatory?: boolean;
  points?: number;
  target_id?: number;
  flagged?: boolean;
  flag_reason?: string;
  confidence?: number;
  excluded?: boolean;
  source_page?: number | string;
  verification?: {
    ok?: boolean;
    status?: string;
    note?: string;
  };
}

export interface CopilotQuestionPatch {
  research?: boolean;
  pending_write?: { undo: boolean; count: number };
  summary?: string;
  target_mode?: 'staged' | 'live';
  target_exam_kind?: 'exam' | 'ce_exam';
  source_mode?: string;
  target_exam_id?: number | null;
  target_section_id?: number | null;
  exam_name?: string;
  section_name?: string;
  class_name?: string;
  default_target?: string;
  requested_new_name?: string;
  passage_group?: {
    group_name?: string;
    group_content?: string;
    title?: string;
    passage?: string;
    content?: string;
  } | null;
  ops: CopilotQuestionPatchOp[];
  state?: 'pending' | 'running' | 'applied' | 'undone' | 'cancelled';
  result_message?: string;
  undo_payload?: Record<string, unknown> | null;
  receipt?: CopilotV12Receipt | null;
  idempotency_key?: string;
}

export interface CopilotVisualBlock {
  type: 'kpi_strip' | 'bar_chart' | 'readiness_ring' | 'diagram_preview' | 'web_sources';
  title?: string;
  query?: string;
  items?: Array<{
    label?: string;
    value?: string | number;
    title?: string;
    url?: string;
    domain?: string;
    snippet?: string;
  }>;
  unit?: string;
  rows?: Array<{ label: string; value: number; max?: number }>;
  score?: number;
  ready?: boolean;
  checks?: Array<{ ok: boolean; label: string }>;
  svg?: string;
  caption?: string;
}

export interface CopilotPrintableCard {
  kind?: string;
  report_type?: string;
  school_name?: string;
  school_motto?: string;
  academic_session?: string;
  current_term?: string;
  generated_at?: string;
  title?: string;
  subtitle?: string;
  exam_id?: number;
  exam_name?: string;
  class_name?: string;
  subject?: string;
  duration?: number;
  passing_score?: number;
  total_questions?: number;
  include_answers_default?: boolean;
  kpis?: Array<{ label: string; value: string | number }>;
  columns?: string[];
  rows?: Array<string[] | { cells?: string[]; class_name?: string }>;
  notes?: string[];
  footer_note?: string;
  sections?: Array<{
    section_id?: number | null;
    section_name?: string;
    name?: string;
    questions?: Array<{
      index?: number;
      question: string;
      option1?: string;
      option2?: string;
      option3?: string;
      option4?: string;
      answer_letter?: string;
      answer_text?: string;
      explanation?: string;
    }>;
    items?: string[];
  }>;
  tiers?: any;
  html?: string;
}

export interface CopilotFollowupItem {
  label: string;
  prompt: string;
}

export interface CopilotMemoryEvent {
  action?: string;
  content?: string;
  label?: string;
}

export interface CopilotAccessibleExam {
  id: number;
  name: string;
  class_name?: string;
  target_class?: string;
  subject_tag?: string;
  passing_score?: number;
  active: boolean;
  sections: Array<{ id: number; name: string }>;
}

export interface CopilotActorProfile {
  display_name: string;
  username: string;
  role: 'admin' | 'teacher';
  school_name: string;
  current_term: string;
  academic_session: string;
  assigned_classes: string[];
  available_classes: string[];
  form_class: string;
  subjects: string[];
  registered_subjects?: string[];
  exam_count: number;
  ce_exam_count?: number;
  active_exam_count: number;
  pending_approvals_count: number;
  accessible_exams: CopilotAccessibleExam[];
  accessible_ce_exams: CopilotAccessibleExam[];
}

export type CopilotV12Status =
  | 'succeeded'
  | 'pending_approval'
  | 'partial'
  | 'failed'
  | 'denied'
  | 'conflict'
  | 'unknown';

export interface CopilotV12Receipt {
  operation_id: string;
  status: CopilotV12Status;
  counts?: {
    requested: number;
    applied: number;
    pending: number;
    failed: number;
  };
  resource_ref?: string;
  version?: string;
  public_summary: string;
  handover_available?: boolean;
  handover_id?: string;
  handover_policy?: 'auto' | 'custom';
  handover_expires_at?: string;
  handover_subject?: {
    account_kind: 'student' | 'teacher' | 'admin' | 'ce_candidate';
    username: string;
    full_name: string;
    class_name?: string;
  };
  undo_available?: boolean;
}

export interface CopilotV12LearningSuggestion {
  pattern_key: string;
  category: string;
  content: string;
  reason: string;
}

export interface CopilotV12MemorySettings {
  memory_enabled: boolean;
  allow_recall: boolean;
  allow_learning: boolean;
  allow_recent_context: boolean;
}

export interface CopilotUploadAttachment {
  local_id: string;
  upload_id?: string;
  name: string;
  kind: 'image' | 'pdf' | 'document';
  mime_type?: string;
  size_bytes?: number;
  state: 'preparing' | 'uploading' | 'checking' | 'ready' | 'failed' | 'unsupported';
  progress: number;
  error_message?: string;
  preview_uri?: string;
  local_uri?: string;
  data_url?: string;
  file_base64?: string;
  text?: string;
  expires_at?: string;
}

export interface CopilotSourceItem {
  title: string;
  url: string;
  domain?: string;
  excerpt?: string;
  published_at?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
  tool_id?: string;
  attachment_name?: string;
  attachments_meta?: Array<{
    name: string;
    kind: 'image' | 'pdf' | 'document';
    size_bytes?: number;
    preview_uri?: string;
    upload_id?: string;
  }>;
  focus_label?: string;
  quoted_text?: string;
  reply_to_id?: string;
  privacy?: 'standard' | 'private';
  proposal?: CopilotProposal | null;
  proposed_actions?: CopilotProposal[];
  input_card?: CopilotInputCard | null;
  plan_card?: CopilotPlanCard | null;
  plan_steps?: Array<{ label: string; status: 'pending' | 'done' | 'active' }>;
  question_patch?: CopilotQuestionPatch | null;
  visual_blocks?: CopilotVisualBlock[];
  printable_card?: CopilotPrintableCard | null;
  memory_events?: CopilotMemoryEvent[];
  followup_mode?: 'yes_no' | 'cards' | 'none';
  closing_question?: string;
  followups?: CopilotFollowupItem[];
  post_followups?: CopilotFollowupItem[];
  choice_resolved?: 'yes' | 'no' | null;
  learning_suggestion?: CopilotV12LearningSuggestion | null;
  learning_decision?: 'accepted' | 'declined' | null;
  receipt?: CopilotV12Receipt | null;
  error_code?: string;
  sources?: CopilotSourceItem[];
  tool_trace?: Array<{ tool: string; label?: string }>;
  work_steps?: Array<{ label: string; glyph?: string; status: 'done' | 'active' | 'pending' }>;
  waiting_long?: boolean;
  stopped?: boolean;
  feedback?: 'up' | 'down' | null;
  is_streaming?: boolean;
  phase?: string;
}

export interface CopilotMemoryItem {
  id: string | number;
  content: string;
  category?: string;
  source?: 'auto' | 'explicit' | 'manual';
  active?: boolean;
  evidence_count?: number;
  reason?: string;
  review_after?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CopilotSavedPrompt {
  id: string | number;
  title: string;
  prompt: string;
  tool_id?: string;
  favorite?: boolean;
}
