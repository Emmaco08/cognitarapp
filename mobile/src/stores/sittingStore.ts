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
  attemptId: string;
  exam: ExamItem;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  pendingAnswers: Record<string, string>;
  flagged: Array<number | string>;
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
  attemptId: string | null;
  exam: ExamItem | null;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  pendingAnswers: Record<string, string>;
  flagged: Array<number | string>;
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
  selectAnswer: (questionId: number | string, optionValue: string) => void;
  toggleFlag: (questionId: number | string) => void;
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
  maxWarnings: 5,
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
        attemptId: String(snap.attemptId),
        exam: snap.exam,
        questions: Array.isArray(snap.questions) ? snap.questions : [],
        answers: snap.answers ?? {},
        pendingAnswers: snap.pendingAnswers ?? {},
        flagged: Array.isArray(snap.flagged) ? snap.flagged : [],
        currentIndex: snap.currentIndex ?? 0,
        selectedSubject: snap.selectedSubject ?? '',
        remainingSeconds: Number.isFinite(recomputedRemaining) ? recomputedRemaining : 0,
        deadlineMs: snap.deadlineMs,
        isPaused: Boolean(snap.isPaused),
        pauseReason: snap.pauseReason ?? null,
        resumeRequested: Boolean(snap.resumeRequested),
        warningsCount: snap.warningsCount ?? 0,
        maxWarnings: snap.maxWarnings ?? 5,
        syncPending: Object.keys(snap.pendingAnswers ?? {}).length > 0,
        idempotencyKey: snap.idempotencyKey,
      });
      return true;
    } catch {
      return false;
    }
  },

  initFromStart: async (res: StartExamResponse) => {
    if (res.already_submitted) {
      await AsyncStorage.removeItem(SITTING_STORAGE_KEY).catch(() => {});
      set({
        attemptId: res.attempt_id,
        exam: res.exam,
        questions: [],
        answers: {},
        pendingAnswers: {},
        flagged: [],
        currentIndex: 0,
        remainingSeconds: 0,
        deadlineMs: null,
        isPaused: false,
        receipt: res.result ?? null,
      });
      return;
    }

    const firstSubject =
      res.questions[0]?.subject_name ||
      res.questions[0]?.section_title ||
      res.exam.subjects?.[0] ||
      res.exam.subject ||
      '';
    const remaining = Math.max(
      0,
      Math.round(
        Number.isFinite(res.remaining_seconds)
          ? res.remaining_seconds
          : (res.exam.duration_minutes || 30) * 60
      )
    );
    const deadlineMs = Date.now() + remaining * 1000;
    const idempotencyKey = `ct-submit-${res.attempt_id}-${Date.now()}`;

    set({
      attemptId: String(res.attempt_id),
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
      maxWarnings: res.max_warnings ?? res.exam.max_warnings ?? 5,
      isSyncing: false,
      syncPending: false,
      isSubmitting: false,
      idempotencyKey,
      receipt: null,
    });
    persistSnapshot(get());
  },

  selectAnswer: (questionId, optionValue) => {
    set((s) => {
      const qKey = String(questionId);
      const nextAnswers = { ...s.answers, [qKey]: optionValue };
      const nextPending = { ...s.pendingAnswers, [qKey]: optionValue };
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
      const target = String(questionId);
      const exists = s.flagged.some((id) => String(id) === target);
      const nextFlagged = exists
        ? s.flagged.filter((id) => String(id) !== target)
        : [...s.flagged, questionId];
      return { flagged: nextFlagged, syncPending: true };
    });
    persistSnapshot(get());
  },

  setCurrentIndex: (index) => {
    set((s) => {
      if (s.questions.length === 0) return s;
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
    const nextWarningsToSend = extra?.warning_event ? s.warningsCount + 1 : s.warningsCount;
    try {
      const res = await syncStudentAttempt(s.attemptId, {
        answers: Object.keys(snapshotPending).length > 0 ? snapshotPending : undefined,
        flagged: s.flagged,
        current_question_index: s.currentIndex,
        request_resume: extra?.request_resume,
        warning_event: extra?.warning_event,
        warnings_count: nextWarningsToSend,
        heartbeat: true,
      });

      const currentPending = { ...get().pendingAnswers };
      for (const key of Object.keys(snapshotPending)) {
        if (currentPending[key] === snapshotPending[key]) {
          delete currentPending[key];
        }
      }

      const validRemaining =
        typeof res.remaining_seconds === 'number' &&
        Number.isFinite(res.remaining_seconds) &&
        res.remaining_seconds >= 0
          ? Math.round(res.remaining_seconds)
          : get().remainingSeconds;

      const isForced = Boolean(
        res.force_submitted || res.status === 'submitted' || res.status === 'force_submitted'
      );

      set({
        pendingAnswers: currentPending,
        syncPending: Object.keys(currentPending).length > 0,
        remainingSeconds: validRemaining,
        deadlineMs: Date.now() + validRemaining * 1000,
        isPaused: Boolean(res.is_paused),
        pauseReason: res.pause_reason ?? null,
        resumeRequested: Boolean(res.resume_requested ?? extra?.request_resume),
        warningsCount: Math.max(get().warningsCount, res.warnings_count ?? nextWarningsToSend),
        receipt: res.result ?? get().receipt,
        isSyncing: false,
      });

      if (isForced) {
        await AsyncStorage.removeItem(SITTING_STORAGE_KEY).catch(() => {});
        return { forceSubmitted: true };
      }
      persistSnapshot(get());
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
        warnings_count: s.warningsCount,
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
