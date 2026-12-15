import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ExamItem,
  ExamQuestion,
  StartExamResponse,
  SubmitAttemptResponse,
  submitStudentAttempt,
  syncStudentAttempt,
} from '../api';

const SITTING_STORAGE_KEY = 'ct-mobile-v11-active-sitting';

export interface PersistedSittingSnapshot {
  attemptId: number;
  exam: ExamItem;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  pendingAnswers: Record<string, string>;
  flagged: number[];
  currentIndex: number;
  selectedSubject: string;
  remainingSeconds: number;
  deadlineMs: number;
  isPaused: boolean;
  pauseReason: string | null;
  resumeRequested: boolean;
  warningsCount: number;
  maxWarnings: number;
  idempotencyKey: string;
}

interface SittingState {
  attemptId: number | null;
  exam: ExamItem | null;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  pendingAnswers: Record<string, string>;
  flagged: number[];
  currentIndex: number;
  selectedSubject: string;
  remainingSeconds: number;
  deadlineMs: number | null;
  isPaused: boolean;
  pauseReason: string | null;
  resumeRequested: boolean;
  warningsCount: number;
  maxWarnings: number;
  isSyncing: boolean;
  syncPending: boolean;
  isSubmitting: boolean;
  idempotencyKey: string | null;
  receipt: SubmitAttemptResponse | null;

  hydrateSitting: () => Promise<boolean>;
  initFromStart: (res: StartExamResponse) => Promise<void>;
  selectAnswer: (questionId: number, optionKey: string) => void;
  toggleFlag: (questionId: number) => void;
  setCurrentIndex: (index: number) => void;
  setSelectedSubject: (subject: string) => void;
  tickSecond: () => number;
  syncNow: (extra?: { request_resume?: boolean; warning_event?: string }) => Promise<{ forceSubmitted: boolean }>;
  submitExam: (timedOut?: boolean) => Promise<SubmitAttemptResponse>;
  clearSitting: () => Promise<void>;
}

function persistSnapshot(state: SittingState) {
  if (!state.attemptId || !state.exam || !state.deadlineMs || !state.idempotencyKey) return;
  const snap: PersistedSittingSnapshot = {
    attemptId: state.attemptId,
    exam: state.exam,
    questions: state.questions,
    answers: state.answers,
    pendingAnswers: state.pendingAnswers,
    flagged: state.flagged,
    currentIndex: state.currentIndex,
    selectedSubject: state.selectedSubject,
    remainingSeconds: state.remainingSeconds,
    deadlineMs: state.deadlineMs,
    isPaused: state.isPaused,
    pauseReason: state.pauseReason,
    resumeRequested: state.resumeRequested,
    warningsCount: state.warningsCount,
    maxWarnings: state.maxWarnings,
    idempotencyKey: state.idempotencyKey,
  };
  AsyncStorage.setItem(SITTING_STORAGE_KEY, JSON.stringify(snap)).catch(() => {});
}

export const useSittingStore = create<SittingState>((set, get) => ({
  attemptId: null,
  exam: null,
  questions: [],
  answers: {},
  pendingAnswers: {},
  flagged: [],
  currentIndex: 0,
  selectedSubject: '',
  remainingSeconds: 0,
  deadlineMs: null,
  isPaused: false,
  pauseReason: null,
  resumeRequested: false,
  warningsCount: 0,
  maxWarnings: 3,
  isSyncing: false,
  syncPending: false,
  isSubmitting: false,
  idempotencyKey: null,
  receipt: null,

  hydrateSitting: async () => {
    try {
      const raw = await AsyncStorage.getItem(SITTING_STORAGE_KEY);
      if (!raw) return false;
      const snap = JSON.parse(raw) as PersistedSittingSnapshot;
      if (!snap.attemptId || !snap.exam) return false;
      const recomputedRemaining = snap.isPaused
        ? snap.remainingSeconds
        : Math.max(0, Math.round((snap.deadlineMs - Date.now()) / 1000));
      set({
        attemptId: snap.attemptId,
        exam: snap.exam,
        questions: snap.questions,
        answers: snap.answers ?? {},
        pendingAnswers: snap.pendingAnswers ?? {},
        flagged: Array.isArray(snap.flagged) ? snap.flagged : [],
        currentIndex: snap.currentIndex ?? 0,
        selectedSubject: snap.selectedSubject ?? '',
        remainingSeconds: recomputedRemaining,
        deadlineMs: snap.deadlineMs,
        isPaused: snap.isPaused,
        pauseReason: snap.pauseReason,
        resumeRequested: snap.resumeRequested,
        warningsCount: snap.warningsCount ?? 0,
        maxWarnings: snap.maxWarnings ?? 3,
        syncPending: Object.keys(snap.pendingAnswers ?? {}).length > 0,
        idempotencyKey: snap.idempotencyKey,
      });
      return true;
    } catch {
      return false;
    }
  },

  initFromStart: async (res: StartExamResponse) => {
    const firstSubject =
      res.questions[0]?.subject_name ||
      res.questions[0]?.section_title ||
      res.exam.subjects?.[0] ||
      res.exam.subject ||
      '';
    const remaining = Math.max(0, Math.round(res.remaining_seconds ?? res.exam.duration_minutes * 60));
    const deadlineMs = Date.now() + remaining * 1000;
    const idempotencyKey = `ct-submit-${res.attempt_id}-${Date.now()}`;

    set({
      attemptId: res.attempt_id,
      exam: res.exam,
      questions: res.questions,
      answers: res.answers ?? {},
      pendingAnswers: {},
      flagged: Array.isArray(res.flagged) ? res.flagged : [],
      currentIndex: 0,
      selectedSubject: firstSubject,
      remainingSeconds: remaining,
      deadlineMs,
      isPaused: Boolean(res.is_paused),
      pauseReason: res.pause_reason ?? null,
      resumeRequested: Boolean(res.resume_requested),
      warningsCount: res.warnings_count ?? 0,
      maxWarnings: res.max_warnings ?? res.exam.max_warnings ?? 3,
      isSyncing: false,
      syncPending: false,
      isSubmitting: false,
      idempotencyKey,
      receipt: null,
    });
    persistSnapshot(get());
  },

  selectAnswer: (questionId, optionKey) => {
    set((s) => {
      const qKey = String(questionId);
      const nextAnswers = { ...s.answers, [qKey]: optionKey };
      const nextPending = { ...s.pendingAnswers, [qKey]: optionKey };
      return {
        answers: nextAnswers,
        pendingAnswers: nextPending,
        syncPending: true,
      };
    });
    persistSnapshot(get());
  },

  toggleFlag: (questionId) => {
    set((s) => {
      const exists = s.flagged.includes(questionId);
      const nextFlagged = exists ? s.flagged.filter((id) => id !== questionId) : [...s.flagged, questionId];
      return { flagged: nextFlagged, syncPending: true };
    });
    persistSnapshot(get());
  },

  setCurrentIndex: (index) => {
    set((s) => {
      const clamped = Math.max(0, Math.min(s.questions.length - 1, index));
      const q = s.questions[clamped];
      const nextSubj = q?.subject_name || q?.section_title || s.selectedSubject;
      return { currentIndex: clamped, selectedSubject: nextSubj };
    });
    persistSnapshot(get());
  },

  setSelectedSubject: (subject) => {
    set((s) => {
      const idx = s.questions.findIndex(
        (q) => (q.subject_name || q.section_title || s.exam?.subject) === subject
      );
      return {
        selectedSubject: subject,
        currentIndex: idx >= 0 ? idx : s.currentIndex,
      };
    });
    persistSnapshot(get());
  },

  tickSecond: () => {
    const s = get();
    if (!s.attemptId || s.isPaused || !s.deadlineMs) return s.remainingSeconds;
    const next = Math.max(0, Math.round((s.deadlineMs - Date.now()) / 1000));
    if (next !== s.remainingSeconds) {
      set({ remainingSeconds: next });
    }
    return next;
  },

  syncNow: async (extra) => {
    const s = get();
    if (!s.attemptId || s.isSyncing || s.isSubmitting) {
      return { forceSubmitted: false };
    }
    set({ isSyncing: true });
    const snapshotPending = { ...s.pendingAnswers };
    try {
      const res = await syncStudentAttempt(s.attemptId, {
        answers: Object.keys(snapshotPending).length > 0 ? snapshotPending : undefined,
        flagged: s.flagged,
        current_question_index: s.currentIndex,
        request_resume: extra?.request_resume,
        warning_event: extra?.warning_event,
        heartbeat: true,
      });

      const currentPending = { ...get().pendingAnswers };
      for (const key of Object.keys(snapshotPending)) {
        if (currentPending[key] === snapshotPending[key]) {
          delete currentPending[key];
        }
      }

      const nextRemaining = Math.max(0, Math.round(res.remaining_seconds));
      set({
        pendingAnswers: currentPending,
        syncPending: Object.keys(currentPending).length > 0,
        remainingSeconds: nextRemaining,
        deadlineMs: Date.now() + nextRemaining * 1000,
        isPaused: Boolean(res.is_paused),
        pauseReason: res.pause_reason ?? null,
        resumeRequested: Boolean(res.resume_requested ?? extra?.request_resume),
        warningsCount: res.warnings_count ?? get().warningsCount,
        isSyncing: false,
      });
      persistSnapshot(get());

      if (res.force_submitted || res.status === 'submitted' || res.status === 'force_submitted') {
        await AsyncStorage.removeItem(SITTING_STORAGE_KEY).catch(() => {});
        return { forceSubmitted: true };
      }
      return { forceSubmitted: false };
    } catch {
      set({ isSyncing: false, syncPending: true });
      persistSnapshot(get());
      return { forceSubmitted: false };
    }
  },

  submitExam: async (timedOut = false) => {
    const s = get();
    if (!s.attemptId) {
      throw new Error('No active attempt to submit.');
    }
    if (s.isSubmitting && s.receipt) {
      return s.receipt;
    }
    set({ isSubmitting: true });
    try {
      const receipt = await submitStudentAttempt(s.attemptId, {
        answers: s.answers,
        timed_out: timedOut,
        idempotency_key: s.idempotencyKey || `ct-submit-${s.attemptId}`,
      });
      await AsyncStorage.removeItem(SITTING_STORAGE_KEY).catch(() => {});
      set({
        receipt: { ...receipt, timed_out: timedOut || receipt.timed_out },
        isSubmitting: false,
        pendingAnswers: {},
        syncPending: false,
      });
      return receipt;
    } catch (err) {
      set({ isSubmitting: false });
      throw err;
    }
  },

  clearSitting: async () => {
    await AsyncStorage.removeItem(SITTING_STORAGE_KEY).catch(() => {});
    set({
      attemptId: null,
      exam: null,
      questions: [],
      answers: {},
      pendingAnswers: {},
      flagged: [],
      currentIndex: 0,
      selectedSubject: '',
      remainingSeconds: 0,
      deadlineMs: null,
      isPaused: false,
      pauseReason: null,
      resumeRequested: false,
      warningsCount: 0,
      isSyncing: false,
      syncPending: false,
      isSubmitting: false,
      idempotencyKey: null,
    });
  },
}));
