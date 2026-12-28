import type { CopilotFocus } from '../api/copilotContext';
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CopilotActorProfile,
  CopilotMessage,
  CopilotThread,
  CopilotUploadAttachment,
  CopilotV12MemorySettings,
  UserRole,
} from '../api/types';
import { formatGreetingName, scopedPrefKey } from '../utils/rbac';
import { V12_ART_NAMES, type V12ArtName } from '../components/art/particleMath';

export interface CopilotAiWelcomeStarter {
  icon: string;
  label: string;
  prompt: string;
}

export interface CopilotAiWelcome {
  greeting_lead: string;
  greeting_name: string;
  headline_prefix: string;
  headline_accent: string;
  starters: CopilotAiWelcomeStarter[];
  source: 'ai' | 'local';
  fetched_at: number;
}

export interface CopilotAttachment {
  name: string;
  kind?: 'image' | 'document' | 'pdf';
  text?: string;
  file_base64?: string;
  images?: string[];
  size_bytes?: number;
}

export interface CopilotTopicMeta {
  key: string;
  label: string;
  prompt: string;
  icon: string;
  related: string[];
  keywords: string[];
  roles: Array<'teacher' | 'admin'>;
}

export type CopilotToolCategory = 'Exams' | 'Insights' | 'People' | 'Research';

export interface CopilotToolItem {
  id: string;
  label: string;
  description: string;
  category: CopilotToolCategory;
  roles: Array<'teacher' | 'admin'>;
  icon: string;
}

export const COPILOT_TOOLS: CopilotToolItem[] = [
  { id: 'web', label: 'Search the web', description: 'Find live sources, curricula, and policy references', category: 'Research', roles: ['admin', 'teacher'], icon: 'globe' },
  { id: 'brief', label: 'Daily briefing', description: 'Active exams, live attempts, alerts, and priorities', category: 'Insights', roles: ['admin', 'teacher'], icon: 'clock' },
  { id: 'audit-school', label: '360 school operations audit', description: 'Whole-school readiness score, coverage gaps, and pending queues', category: 'Insights', roles: ['admin'], icon: 'shield' },
  { id: 'principal', label: 'Principal board report', description: 'Export printable Principal and Board Executive Operations Report', category: 'Insights', roles: ['admin'], icon: 'chart' },
  { id: 'ce', label: 'Create Common Entrance', description: 'Create or review a Common Entrance admissions exam', category: 'Exams', roles: ['admin'], icon: 'grad' },
  { id: 'ce-questions', label: 'Generate Entrance questions', description: 'Draft Common Entrance multiple-choice questions', category: 'Exams', roles: ['admin'], icon: 'edit' },
  { id: 'cutoff', label: 'Admissions cutoff simulator', description: 'Simulate Common Entrance pass rates and merit cutoffs', category: 'Exams', roles: ['admin'], icon: 'target' },
  { id: 'new-term', label: 'New term rollover plan', description: 'Stage a safe end-of-term rollover plan with Undo support', category: 'People', roles: ['admin'], icon: 'calendar' },
  { id: 'coverage', label: 'Curriculum & teacher matrix', description: 'Audit class form teachers, subjects covered, and exam gaps', category: 'Insights', roles: ['admin'], icon: 'doc' },
  { id: 'broadsheet', label: 'Class master broadsheet', description: 'Export printable A4 Class Master Broadsheet for any class', category: 'Insights', roles: ['admin'], icon: 'doc' },
  { id: 'approvals', label: 'Pending student approvals', description: 'Review students waiting for registration approval', category: 'People', roles: ['admin'], icon: 'users' },
  { id: 'teachers', label: 'Teacher workload & staffing', description: 'Inspect teacher assignments, form classes, and exam counts', category: 'People', roles: ['admin'], icon: 'teacher' },
  { id: 'students', label: 'Register a student', description: 'Register students across classes with protected sign-in handover', category: 'People', roles: ['admin', 'teacher'], icon: 'user' },
  { id: 'classes', label: 'Academic class presets', description: 'Manage school classes or apply JSS, SS, and Primary presets', category: 'People', roles: ['admin'], icon: 'layers' },
  { id: 'admins', label: 'Co-administrator accounts', description: 'View or manage school administrator accounts', category: 'People', roles: ['admin'], icon: 'shield' },
  { id: 'usage-insights', label: 'Feature usage insights', description: 'Report on adoption score, most used, and unused features', category: 'Insights', roles: ['admin'], icon: 'trend' },
  { id: 'subjects', label: 'Subject catalog registry', description: 'Inspect, add, rename, merge, or seed official school subjects', category: 'Exams', roles: ['admin'], icon: 'book' },
  { id: 'ce-staff', label: 'Common Entrance delegation', description: 'Grant or revoke tiered Common Entrance access for teachers', category: 'People', roles: ['admin'], icon: 'key' },
  { id: 'handover', label: 'Exam handover & co-teachers', description: 'Transfer exam ownership or assign co-teachers and editors', category: 'People', roles: ['admin'], icon: 'arrow-right' },
  { id: 'settings', label: 'School & portal settings', description: 'Inspect or update school calendar, anti-cheating, and portal config', category: 'Insights', roles: ['admin'], icon: 'settings' },
  { id: 'logs', label: 'Security & audit logs', description: 'Review live proctoring warnings and administrative audit trail', category: 'Insights', roles: ['admin'], icon: 'clock' },
  { id: 'blueprint', label: 'Plan a paper', description: 'Choose a class and Bloom-balanced question mix', category: 'Exams', roles: ['teacher'], icon: 'file-plus' },
  { id: 'scan', label: 'Scan questions', description: 'Extract questions from a photo or PDF with item review', category: 'Exams', roles: ['teacher'], icon: 'scan' },
  { id: 'forms', label: 'Make a second version', description: 'Create an isomorphic Form B parallel version of a paper', category: 'Exams', roles: ['teacher'], icon: 'layers' },
  { id: 'remediate', label: 'Build a revision plan', description: 'Use recent assessment trends to build mastery tiers and reteach notes', category: 'Insights', roles: ['teacher'], icon: 'book' },
  { id: 'brief-parent', label: 'Parent progress summary', description: "Draft a clear, constructive update for a student's parents", category: 'People', roles: ['teacher'], icon: 'mail' },
  { id: 'remarks', label: 'Report card remarks', description: 'Draft concise report card remarks for a student or class', category: 'People', roles: ['teacher'], icon: 'edit' },
  { id: 'generate', label: 'Generate MCQ questions', description: 'Draft exam-ready multiple-choice questions on any topic', category: 'Exams', roles: ['teacher'], icon: 'edit' },
  { id: 'doctor', label: 'Item & distractor doctor', description: 'Analyze item accuracy, discrimination, and dead distractors', category: 'Exams', roles: ['admin', 'teacher'], icon: 'search' },
  { id: 'forensics', label: 'Exam integrity forensics', description: 'Detect rapid guessing, collusion pairs, and answer anomalies', category: 'Insights', roles: ['admin', 'teacher'], icon: 'shield' },
  { id: 'readiness', label: 'Check a paper', description: 'Find unclear choices, duplicates, pacing issues, and missing keys', category: 'Exams', roles: ['admin', 'teacher'], icon: 'check-circle' },
  { id: 'at-risk', label: 'At-risk students', description: 'Find struggling students below the pass threshold', category: 'Insights', roles: ['admin', 'teacher'], icon: 'target' },
  { id: 'invigilate', label: 'Live support', description: 'Review active sittings, resume requests, and warnings', category: 'Insights', roles: ['admin', 'teacher'], icon: 'activity' },
  { id: 'compare', label: 'Compare results', description: 'See how each class performed side by side', category: 'Insights', roles: ['admin', 'teacher'], icon: 'chart' },
  { id: 'promote', label: 'Promote class students', description: 'Stage a student or Form Class promotion with Undo support', category: 'People', roles: ['admin', 'teacher'], icon: 'trend' },
];

export const COPILOT_TOPICS: Record<string, CopilotTopicMeta> = {
  blueprint: { key: 'blueprint', label: 'Plan a paper', prompt: 'Help me plan a balanced multi-section exam blueprint for my class.', icon: 'file-plus', related: ['generate', 'readiness', 'forms'], keywords: ['plan', 'design', 'test', 'exam', 'assessment', 'create'], roles: ['teacher'] },
  scan: { key: 'scan', label: 'Turn a photo into questions', prompt: 'I want to scan a printed worksheet or photo and extract clean exam questions.', icon: 'scan', related: ['readiness', 'generate'], keywords: ['scan', 'photo', 'ocr', 'image', 'worksheet', 'pdf'], roles: ['teacher'] },
  generate: { key: 'generate', label: 'Draft questions', prompt: 'Generate 5 exam-ready multiple-choice questions for my class.', icon: 'edit', related: ['readiness', 'blueprint', 'doctor'], keywords: ['quiz', 'set', 'questions', 'draft', 'biology', 'chemistry', 'algebra', 'maths'], roles: ['teacher'] },
  readiness: { key: 'readiness', label: 'Review my latest draft', prompt: 'Run an exam readiness check on my latest paper for answer keys, pacing, and duplicates.', icon: 'check-circle', related: ['doctor', 'forms', 'generate'], keywords: ['check', 'key', 'verify', 'ready', 'audit', 'quality'], roles: ['teacher', 'admin'] },
  forms: { key: 'forms', label: 'Create a second paper', prompt: 'Generate an isomorphic Form B parallel version of one of my exams.', icon: 'layers', related: ['readiness', 'generate'], keywords: ['parallel', 'alternate', 'variant', 'copy', 'version'], roles: ['teacher'] },
  remediate: { key: 'remediate', label: 'Plan a revision session', prompt: 'Build a class remediation plan with mastery tiers and a reteach sheet from recent exam scores.', icon: 'book', related: ['at-risk', 'compare', 'brief-parent'], keywords: ['remedial', 'remediation', 'review', 'lesson', 'practice', 'teach'], roles: ['teacher'] },
  web: { key: 'web', label: 'Find sources for a lesson', prompt: 'Search the web for reliable curriculum sources and verify key claims for my next lesson.', icon: 'globe', related: ['generate', 'remediate'], keywords: ['web', 'search', 'sources', 'research', 'curriculum'], roles: ['teacher', 'admin'] },
  'brief-parent': { key: 'brief-parent', label: 'Parent update', prompt: 'Draft a constructive parent progress summary based on recent student results.', icon: 'mail', related: ['remarks', 'at-risk'], keywords: ['parent', 'home', 'letter', 'message', 'family'], roles: ['teacher'] },
  remarks: { key: 'remarks', label: 'Write remarks', prompt: 'Draft concise report card remarks for students in my assigned class.', icon: 'edit', related: ['brief-parent', 'compare'], keywords: ['comment', 'reports', 'remarks', 'feedback'], roles: ['teacher'] },
  brief: { key: 'brief', label: 'Show my daily briefing', prompt: 'Give me my daily briefing covering active exams, live sittings, alerts, and priorities.', icon: 'clock', related: ['invigilate', 'compare'], keywords: ['daily', 'today', 'briefing', 'morning'], roles: ['teacher', 'admin'] },
  invigilate: { key: 'invigilate', label: 'Check live exams', prompt: 'Check all live exam sittings, resume requests, and active proctoring warnings right now.', icon: 'activity', related: ['forensics', 'brief'], keywords: ['live', 'pause', 'resume', 'timer', 'sitting', 'support', 'monitoring', 'invigilate'], roles: ['teacher', 'admin'] },
  forensics: { key: 'forensics', label: 'Exam warnings', prompt: 'Run exam integrity forensics to check proctoring warnings, rapid guessing, and anomalies.', icon: 'shield', related: ['invigilate'], keywords: ['integrity', 'warnings', 'events', 'focus'], roles: ['teacher', 'admin'] },
  'at-risk': { key: 'at-risk', label: 'Find learning gaps', prompt: 'Identify at-risk students scoring below the pass threshold and highlight their weakest topics.', icon: 'target', related: ['remediate', 'compare', 'remarks'], keywords: ['struggling', 'weak', 'risk', 'improve', 'failing', 'pupils'], roles: ['teacher', 'admin'] },
  compare: { key: 'compare', label: 'Compare my class results', prompt: 'Compare class performance, average scores, and pass rates across recent exams.', icon: 'chart', related: ['at-risk', 'remediate', 'broadsheet'], keywords: ['result', 'results', 'scores', 'grades', 'comparison', 'analytics', 'performance', 'marks'], roles: ['teacher', 'admin'] },
  doctor: { key: 'doctor', label: 'Review options', prompt: 'Run the Item & Distractor Doctor on our latest exam to find weak distractors and hard items.', icon: 'search', related: ['readiness'], keywords: ['options', 'answers', 'distractors', 'questions'], roles: ['teacher', 'admin'] },
  'audit-school': { key: 'audit-school', label: 'Summarise school activity', prompt: 'Run a 360-degree school operations audit showing readiness, exam coverage, staffing, and pending queues.', icon: 'settings', related: ['approvals', 'principal'], keywords: ['school', 'overview', 'dashboard', 'status', 'access'], roles: ['admin'] },
  principal: { key: 'principal', label: 'Board report', prompt: 'Generate a printable Principal and Board Executive Operations Report for this term.', icon: 'chart', related: ['usage-insights', 'coverage'], keywords: ['board', 'summary', 'report', 'leadership'], roles: ['admin'] },
  approvals: { key: 'approvals', label: 'Check pending registrations', prompt: 'List all students waiting for registration approval and help me review them.', icon: 'users', related: ['students', 'classes'], keywords: ['approval', 'approve', 'pending', 'admission', 'registration', 'enroll', 'enrol'], roles: ['admin'] },
  students: { key: 'students', label: 'Register a new student', prompt: 'Register a new student and prepare sign-in details in the private handover sheet.', icon: 'user', related: ['approvals', 'promote'], keywords: ['pupil', 'students', 'roster', 'add', 'register'], roles: ['admin', 'teacher'] },
  teachers: { key: 'teachers', label: 'Teacher list', prompt: 'Show teacher workload, assigned classes, form teachers, and exam counts across the school.', icon: 'teacher', related: ['handover', 'classes'], keywords: ['teachers', 'teaching', 'staff'], roles: ['admin'] },
  handover: { key: 'handover', label: 'Hand over exams', prompt: 'Show exam ownership and help me transfer an exam or assign a co-teacher.', icon: 'arrow-right', related: ['teachers', 'coverage'], keywords: ['handover', 'reassign', 'transfer'], roles: ['admin'] },
  classes: { key: 'classes', label: 'Class structure', prompt: 'Show our current school classes, tracks, and student distribution.', icon: 'layers', related: ['students', 'subjects'], keywords: ['classes', 'classroom'], roles: ['admin'] },
  subjects: { key: 'subjects', label: 'Subjects', prompt: 'List all registered subjects in our official school Subject Catalog.', icon: 'book', related: ['classes', 'coverage'], keywords: ['curriculum', 'subjects'], roles: ['admin'] },
  coverage: { key: 'coverage', label: 'Exam coverage', prompt: 'Audit curriculum and exam coverage across every class and subject.', icon: 'doc', related: ['principal', 'teachers'], keywords: ['papers', 'coverage', 'exams', 'scheduled'], roles: ['admin'] },
  'usage-insights': { key: 'usage-insights', label: 'Usage insights', prompt: 'Generate our Feature Usage Insights report showing adoption score and top active tools.', icon: 'trend', related: ['principal', 'logs'], keywords: ['usage', 'activity', 'adoption'], roles: ['admin'] },
  logs: { key: 'logs', label: 'Activity log', prompt: 'Summarize recent administrative audit logs and proctoring warning events.', icon: 'clock', related: ['usage-insights'], keywords: ['logs', 'activity', 'audit'], roles: ['admin'] },
  ce: { key: 'ce', label: 'Review Common Entrance', prompt: 'Show our Common Entrance exams, applicant counts, and admission status.', icon: 'grad', related: ['cutoff', 'ce-staff', 'ce-questions'], keywords: ['entrance', 'admissions', 'applicants', 'common'], roles: ['admin'] },
  cutoff: { key: 'cutoff', label: 'Try a cutoff', prompt: 'Run the Common Entrance admissions cutoff simulator to check eligible applicants.', icon: 'target', related: ['ce', 'ce-staff'], keywords: ['cutoff', 'threshold', 'seats', 'merit', 'eligible'], roles: ['admin'] },
  'ce-staff': { key: 'ce-staff', label: 'Entrance access', prompt: 'List teachers with delegated Common Entrance access and their permission tiers.', icon: 'key', related: ['ce', 'cutoff'], keywords: ['delegation', 'permissions', 'entrance'], roles: ['admin'] },
  'ce-questions': { key: 'ce-questions', label: 'Entrance items', prompt: 'Generate Common Entrance multiple-choice questions for our admissions paper.', icon: 'edit', related: ['ce', 'cutoff'], keywords: ['entrance', 'questions'], roles: ['admin'] },
  'new-term': { key: 'new-term', label: 'New term', prompt: 'Stage a safe end-of-term rollover plan with Undo protection.', icon: 'calendar', related: ['promote', 'classes'], keywords: ['term', 'rollover', 'new', 'session'], roles: ['admin'] },
  promote: { key: 'promote', label: 'Progression', prompt: 'Review student promotion eligibility and stage class progression.', icon: 'trend', related: ['classes', 'students'], keywords: ['promote', 'promotion', 'graduate', 'progression'], roles: ['teacher', 'admin'] },
  admins: { key: 'admins', label: 'Administrators', prompt: 'List all school administrators or help me add a new co-administrator.', icon: 'shield', related: ['settings', 'teachers'], keywords: ['administrator', 'admins', 'principal'], roles: ['admin'] },
  broadsheet: { key: 'broadsheet', label: 'Broadsheet', prompt: 'Export a printable A4 Class Master Broadsheet for a class.', icon: 'doc', related: ['compare', 'principal'], keywords: ['broadsheet', 'grades', 'results'], roles: ['admin'] },
  settings: { key: 'settings', label: 'School policies', prompt: 'Inspect our current school settings, portal access controls, and exam policies.', icon: 'settings', related: ['classes', 'subjects'], keywords: ['settings', 'policies', 'grading'], roles: ['admin'] },
};

// Exact V12 8 two-line prompt pairs (copilot/app/ui.js line 76)
export const V12_HEADLINE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['What shall we', 'explore?'],
  ['Where do we', 'begin?'],
  ["What's on", 'your mind?'],
  ['Ready to', 'dive in?'],
  ["What's next", 'for class?'],
  ['How can I', 'help today?'],
  ['Shall we', 'get started?'],
  ['What can we', 'solve?'],
];

export function getCopilotGreeting(
  fullName: string,
  hour: number = new Date().getHours(),
  role?: UserRole | null,
  greetingIndex = 0
): string {
  const clean = formatGreetingName(fullName, role);
  const sal =
    hour < 5
      ? 'Still up'
      : hour < 7
      ? 'Early bird'
      : hour < 12
      ? 'Good morning'
      : hour < 17
      ? 'Good afternoon'
      : 'Good evening';
  const templates = [
    `${sal}, ${clean}${hour < 5 ? '?' : '.'}`,
    `Welcome back, ${clean}.`,
    `Hello, ${clean}.`,
    `Hi, ${clean}.`,
  ];
  return templates[Math.abs(greetingIndex) % templates.length];
}

export function getV12HeadlinePair(greetingIndex = 0): { line1: string; line2: string } {
  const pair = V12_HEADLINE_PAIRS[Math.abs(greetingIndex) % V12_HEADLINE_PAIRS.length];
  return { line1: pair[0], line2: pair[1] };
}

export interface HeadlineParts {
  prefix: string;
  accent: string;
}

export function getCopilotHeadlines(role: 'teacher' | 'admin', recentTopicKey?: string): HeadlineParts[] {
  let primary: HeadlineParts | null = null;
  if (recentTopicKey && ['generate', 'forms', 'blueprint', 'readiness', 'doctor'].includes(recentTopicKey)) {
    primary = { prefix: 'Another ', accent: 'paper?' };
  } else if (recentTopicKey && ['ce', 'cutoff', 'ce-questions', 'ce-staff'].includes(recentTopicKey)) {
    primary = { prefix: 'Review ', accent: 'admissions?' };
  } else if (recentTopicKey && ['compare', 'at-risk', 'remediate', 'broadsheet'].includes(recentTopicKey)) {
    primary = { prefix: 'Check ', accent: 'progress?' };
  }

  return [
    primary ?? { prefix: 'What shall we ', accent: 'explore?' },
    role === 'teacher' ? { prefix: "What's next ", accent: 'for class?' } : { prefix: 'Where do we ', accent: 'begin?' },
    { prefix: 'How can I ', accent: 'help today?' },
  ];
}

export function inferTaskTopic(text: string, role: 'teacher' | 'admin', explicitToolId?: string | null): string {
  const words = new Set((text || '').toLowerCase().match(/[a-z]+/g) || []);
  let best = '';
  let bestScore = 0;

  for (const [key, meta] of Object.entries(COPILOT_TOPICS)) {
    if (!meta.roles.includes(role)) continue;
    const keywordHits = meta.keywords.filter((kw) => words.has(kw)).length;
    const score = keywordHits + (explicitToolId === key ? 1.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}

export function rankCopilotTopics(role: 'teacher' | 'admin', recentTopicKeys: string[]): CopilotTopicMeta[] {
  const allowed = new Set(
    COPILOT_TOOLS.filter((t) => t.roles.includes(role)).map((t) => t.id)
  );
  const weights = new Map<string, number>();
  const add = (key: string, value: number) => {
    if (allowed.has(key) && COPILOT_TOPICS[key]) {
      weights.set(key, (weights.get(key) ?? 0) + value);
    }
  };

  // Exact V12 default ordering from copilot/app/ui.js line 72
  const defaults =
    role === 'teacher'
      ? ['blueprint', 'compare', 'scan', 'readiness', 'web', 'students', 'brief', 'remediate', 'forms']
      : ['approvals', 'compare', 'ce', 'audit-school', 'students', 'web', 'invigilate', 'brief'];

  defaults.forEach((k, i) => add(k, 0.35 - 0.03 * i));

  recentTopicKeys.slice(0, 18).forEach((key, i) => {
    const meta = COPILOT_TOPICS[key];
    if (!meta) return;
    const decay = Math.pow(0.73, i);
    add(key, decay * 1.5);
    meta.related.forEach((relKey, j) => {
      add(relKey, decay * (1.19 - j * 0.23));
    });
  });

  return [...weights.keys()]
    .sort((a, b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0))
    .map((k) => COPILOT_TOPICS[k]);
}

/**
 * V12 strict send guard:
 * Disables send whenever ANY attachment is outside 'ready' (including uploading, checking,
 * failed, unsupported) or when there is neither text nor a ready attachment.
 */
export function isCopilotSendBlocked(
  draftText: string,
  attachments: CopilotUploadAttachment[],
  legacyAttachment?: CopilotAttachment | null
): { blocked: boolean; reason?: string } {
  const hasNonReady = attachments.some((a) => a.state !== 'ready');
  if (hasNonReady) {
    const failed = attachments.some((a) => a.state === 'failed' || a.state === 'unsupported');
    return {
      blocked: true,
      reason: failed
        ? 'Retry or remove failed attachments before sending.'
        : 'Wait until all attachments finish checking before sending.',
    };
  }
  const hasAnyReady = attachments.length > 0 || Boolean(legacyAttachment);
  if (!hasAnyReady && !draftText.trim()) {
    return { blocked: true, reason: 'Enter a message or attach a ready file.' };
  }
  return { blocked: false };
}

interface TopicEntry {
  key: string;
  threadId?: string;
}

interface CopilotState {
  rememberTopics: boolean;
  topicLog: TopicEntry[];
  suggestionOffset: number;
  welcomeGreetingIndex: number;
  welcomeShapeIndex: number; // Always 0 ('robot') on fresh mount / account switch (V12.1)
  centerRetapNonce: number;
  chatEpoch: number;
  focus: CopilotFocus | null;
  setFocus: (focus: CopilotFocus | null) => void;
  activeThreadId: string | null;
  messages: CopilotMessage[];
  threads: CopilotThread[];
  actorProfile: CopilotActorProfile | null;
  aiWelcome: CopilotAiWelcome | null;
  aiWelcomeLoading: boolean;
  aiWelcomeNeedsRefresh: boolean;
  draftText: string;
  selectedToolId: string | null;
  attachment: CopilotAttachment | null;
  attachments: CopilotUploadAttachment[];
  quotedText: string | null;
  replyToId: string | null;
  privateMode: boolean;
  webSearchEnabled: boolean;
  memorySettings: CopilotV12MemorySettings;
  resumePromptDismissed: boolean;
  isBusy: boolean;
  accountScopeKey: string | null;

  hydrateForAccount: (schoolCode: string, role: UserRole, username: string) => Promise<void>;
  setRememberTopics: (enabled: boolean) => Promise<void>;
  recordTopicFromMessage: (text: string, role: 'teacher' | 'admin', toolId?: string | null, threadId?: string) => Promise<void>;
  forgetThreadTopics: (threadId: string) => Promise<void>;
  clearRecentTopics: () => Promise<void>;
  rotateSuggestions: (total: number) => void;
  setActiveThread: (threadId: string | null, messages?: CopilotMessage[]) => void;
  setThreads: (threads: CopilotThread[]) => void;
  setActorProfile: (profile: CopilotActorProfile | null) => void;
  setAiWelcome: (welcome: CopilotAiWelcome | null) => void;
  setAiWelcomeLoading: (loading: boolean) => void;
  markAiWelcomeNeedsRefresh: (needs: boolean) => void;
  appendMessage: (msg: CopilotMessage) => void;
  updateMessage: (id: string, patch: Partial<CopilotMessage>) => void;
  setDraftText: (text: string) => void;
  setSelectedToolId: (toolId: string | null) => void;
  setAttachment: (att: CopilotAttachment | null) => void;
  addUploadAttachment: (att: CopilotUploadAttachment) => void;
  updateUploadAttachment: (localId: string, patch: Partial<CopilotUploadAttachment>) => void;
  removeUploadAttachment: (localId: string) => void;
  clearUploadAttachments: () => void;
  setQuotedText: (quote: string | null, replyToId?: string | null) => void;
  setPrivateMode: (enabled: boolean) => void;
  setWebSearchEnabled: (enabled: boolean) => void;
  setMemorySettings: (settings: CopilotV12MemorySettings) => void;
  dismissResumePrompt: () => void;
  triggerCenterRetap: () => void;
  getWelcomeShapeName: () => V12ArtName;
  setIsBusy: (busy: boolean) => void;
  startNewChat: (opts?: { keepPrivate?: boolean }) => void;
  resetAccountSession: () => void;
}

const DEFAULT_MEMORY_SETTINGS: CopilotV12MemorySettings = {
  // Do not offer account history before the owner's choices have loaded.
  memory_enabled: false,
  allow_recall: false,
  allow_learning: false,
  allow_recent_context: false,
};

export const useCopilotStore = create<CopilotState>((set, get) => ({
  rememberTopics: true,
  topicLog: [],
  suggestionOffset: 0,
  welcomeGreetingIndex: 0,
  welcomeShapeIndex: 0,
  centerRetapNonce: 0,
  chatEpoch: 0,
  focus: null,
  setFocus: (focus) => set({ focus }),
  activeThreadId: null,
  messages: [],
  threads: [],
  actorProfile: null,
  aiWelcome: null,
  aiWelcomeLoading: false,
  aiWelcomeNeedsRefresh: false,
  draftText: '',
  selectedToolId: null,
  attachment: null,
  attachments: [],
  quotedText: null,
  replyToId: null,
  privateMode: false,
  webSearchEnabled: false,
  memorySettings: DEFAULT_MEMORY_SETTINGS,
  resumePromptDismissed: false,
  isBusy: false,
  accountScopeKey: null,

  hydrateForAccount: async (schoolCode, role, username) => {
    if (role === 'student') {
      get().resetAccountSession();
      return;
    }
    const nextScope = `${String(schoolCode || '').toUpperCase()}|${role}|${String(username || '').toLowerCase()}`;
    const prevScope = get().accountScopeKey;
    if (prevScope !== nextScope) {
      set({
        chatEpoch: get().chatEpoch + 1,
        focus: null,
        activeThreadId: null,
        messages: [],
        threads: [],
        actorProfile: null,
        aiWelcome: null,
        aiWelcomeLoading: false,
        aiWelcomeNeedsRefresh: false,
        draftText: '',
        selectedToolId: null,
        attachment: null,
        attachments: [],
        quotedText: null,
        replyToId: null,
        privateMode: false,
        webSearchEnabled: false,
        memorySettings: DEFAULT_MEMORY_SETTINGS,
        resumePromptDismissed: false,
        isBusy: false,
        topicLog: [],
        suggestionOffset: 0,
        welcomeGreetingIndex: 0,
        welcomeShapeIndex: 0, // V12.1 robot-first on fresh staff login
        accountScopeKey: nextScope,
      });
    }
    const memKey = scopedPrefKey('copilot-memory', schoolCode, role, username);
    const recKey = scopedPrefKey('copilot-recent', schoolCode, role, username);
    try {
      const [memVal, recVal] = await Promise.all([
        AsyncStorage.getItem(memKey),
        AsyncStorage.getItem(recKey),
      ]);
      if (get().accountScopeKey !== nextScope) return;
      const rememberTopics = memVal !== 'off';
      let topicLog: TopicEntry[] = [];
      if (rememberTopics && recVal) {
        const parsed = JSON.parse(recVal);
        if (Array.isArray(parsed)) {
          topicLog = parsed
            .filter((item) => item && typeof item.key === 'string' && Object.prototype.hasOwnProperty.call(COPILOT_TOPICS, item.key))
            .slice(0, 18);
        }
      }
      set({
        rememberTopics,
        topicLog,
        suggestionOffset: 0,
        accountScopeKey: nextScope,
      });
    } catch {
      if (get().accountScopeKey !== nextScope) return;
      set({ rememberTopics: true, topicLog: [], accountScopeKey: nextScope });
    }
  },

  setRememberTopics: async (enabled) => {
    const scope = get().accountScopeKey;
    set({ rememberTopics: enabled, topicLog: enabled ? get().topicLog : [] });
    if (!scope) return;
    const [schoolCode, role, username] = scope.split('|') as [string, UserRole, string];
    const memKey = scopedPrefKey('copilot-memory', schoolCode, role, username);
    const recKey = scopedPrefKey('copilot-recent', schoolCode, role, username);
    await AsyncStorage.setItem(memKey, enabled ? 'on' : 'off').catch(() => {});
    if (!enabled) {
      await AsyncStorage.removeItem(recKey).catch(() => {});
    }
  },

  recordTopicFromMessage: async (text, role, toolId, threadId) => {
    if (!get().rememberTopics || get().privateMode) return;
    const key = inferTaskTopic(text, role, toolId);
    if (!key) return;
    const nextLog = [{ key, threadId }, ...get().topicLog].slice(0, 18);
    set({ topicLog: nextLog });
    const scope = get().accountScopeKey;
    if (!scope) return;
    const [schoolCode, r, username] = scope.split('|') as [string, UserRole, string];
    const recKey = scopedPrefKey('copilot-recent', schoolCode, r, username);
    await AsyncStorage.setItem(recKey, JSON.stringify(nextLog)).catch(() => {});
  },

  forgetThreadTopics: async (threadId) => {
    const nextLog = get().topicLog.filter((item) => item.threadId !== threadId);
    set({ topicLog: nextLog });
    const scope = get().accountScopeKey;
    if (!scope) return;
    const [schoolCode, r, username] = scope.split('|') as [string, UserRole, string];
    const recKey = scopedPrefKey('copilot-recent', schoolCode, r, username);
    await AsyncStorage.setItem(recKey, JSON.stringify(nextLog)).catch(() => {});
  },

  clearRecentTopics: async () => {
    set({ topicLog: [], suggestionOffset: 0 });
    const scope = get().accountScopeKey;
    if (!scope) return;
    const [schoolCode, r, username] = scope.split('|') as [string, UserRole, string];
    const recKey = scopedPrefKey('copilot-recent', schoolCode, r, username);
    await AsyncStorage.removeItem(recKey).catch(() => {});
  },

  rotateSuggestions: (total) => {
    if (total <= 0) return;
    set((s) => ({ suggestionOffset: (s.suggestionOffset + 1) % Math.max(1, Math.ceil(total / 3)) }));
  },

  setActiveThread: (threadId, messages) =>
    set((s) => ({
      // Loading another conversation resets private inputs. Assigning the
      // server ID to a just-created thread must preserve the current focus.
      ...(messages !== undefined || (s.activeThreadId && threadId !== s.activeThreadId) ? {
        chatEpoch: s.chatEpoch + 1, focus: null, draftText: '', attachment: null, attachments: [],
        quotedText: null, replyToId: null, selectedToolId: null, webSearchEnabled: false, isBusy: false,
      } : {}),
      activeThreadId: threadId,
      messages: messages ?? (s.activeThreadId && threadId !== s.activeThreadId ? [] : s.messages),
      privateMode: threadId ? false : s.privateMode,
    })),

  setThreads: (threads) => set({ threads }),
  setActorProfile: (actorProfile) => set({ actorProfile }),
  setAiWelcome: (aiWelcome) => set({ aiWelcome, aiWelcomeNeedsRefresh: false }),
  setAiWelcomeLoading: (aiWelcomeLoading) => set({ aiWelcomeLoading }),
  markAiWelcomeNeedsRefresh: (aiWelcomeNeedsRefresh) => set({ aiWelcomeNeedsRefresh }),

  appendMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),

  updateMessage: (id, patch) =>
    set((s) => ({
      messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    })),

  setDraftText: (draftText) => set({ draftText }),
  setSelectedToolId: (selectedToolId) => set({ selectedToolId }),
  setAttachment: (attachment) => set({ attachment }),

  addUploadAttachment: (att) =>
    set((s) => ({
      attachments: s.attachments.length >= 5 || s.attachments.some(a => a.local_id === att.local_id) ? s.attachments : [...s.attachments, att],
    })),

  updateUploadAttachment: (localId, patch) =>
    set((s) => ({
      attachments: s.attachments.map((a) => (a.local_id === localId ? { ...a, ...patch } : a)),
    })),

  removeUploadAttachment: (localId) =>
    set((s) => ({
      attachments: s.attachments.filter((a) => a.local_id !== localId),
    })),

  clearUploadAttachments: () => set({ attachments: [], attachment: null }),

  setQuotedText: (quotedText, replyToId = null) =>
    set({ quotedText, replyToId: quotedText ? replyToId ?? null : null }),

  setPrivateMode: (enabled) =>
    set((s) => ({
      privateMode: enabled,
      isBusy: false,
      chatEpoch: s.chatEpoch + 1,
      selectedToolId: null,
      focus: null,
      // Switching into or out of private mode clears ephemeral session cleanly
      activeThreadId: null,
      messages: [],
      attachments: [],
      attachment: null,
      quotedText: null,
      replyToId: null,
      draftText: '',
      webSearchEnabled: false,
      welcomeGreetingIndex: s.welcomeGreetingIndex + 1,
    })),

  setWebSearchEnabled: (webSearchEnabled) => set({ webSearchEnabled }),
  setMemorySettings: (memorySettings) => set({ memorySettings }),
  dismissResumePrompt: () => set({ resumePromptDismissed: true }),
  triggerCenterRetap: () => set((s) => ({ centerRetapNonce: s.centerRetapNonce + 1 })),

  getWelcomeShapeName: () => {
    const idx = Math.abs(get().welcomeShapeIndex) % V12_ART_NAMES.length;
    return V12_ART_NAMES[idx];
  },

  setIsBusy: (isBusy) => set({ isBusy }),

  startNewChat: (opts) =>
    set((s) => ({
      chatEpoch: s.chatEpoch + 1,
      focus: null,
      activeThreadId: null,
      messages: [],
      draftText: '',
      selectedToolId: null,
      attachment: null,
      attachments: [],
      quotedText: null,
      replyToId: null,
      webSearchEnabled: false,
      privateMode: opts?.keepPrivate ? s.privateMode : false,
      isBusy: false,
      welcomeGreetingIndex: s.welcomeGreetingIndex + 1,
      // Exact V12 rule (ui.js line 99): new chat advances 5 positions modulo 13
      welcomeShapeIndex: (s.welcomeShapeIndex + 5) % V12_ART_NAMES.length,
      suggestionOffset: s.suggestionOffset + 1,
    })),

  resetAccountSession: () =>
    set({
      chatEpoch: get().chatEpoch + 1,
      focus: null,
      rememberTopics: true,
      topicLog: [],
      suggestionOffset: 0,
      welcomeGreetingIndex: 0,
      welcomeShapeIndex: 0,
      centerRetapNonce: 0,
      activeThreadId: null,
      messages: [],
      threads: [],
      actorProfile: null,
      aiWelcome: null,
      aiWelcomeLoading: false,
      aiWelcomeNeedsRefresh: false,
      draftText: '',
      selectedToolId: null,
      attachment: null,
      attachments: [],
      quotedText: null,
      replyToId: null,
      privateMode: false,
      webSearchEnabled: false,
      memorySettings: DEFAULT_MEMORY_SETTINGS,
      resumePromptDismissed: false,
      isBusy: false,
      accountScopeKey: null,
    }),
}));
