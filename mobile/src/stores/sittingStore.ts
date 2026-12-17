import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from './authStore';
import {
  ExamItem,
  ExamQuestion,
  StartExamResponse,
  SubmitAttemptResponse,
  startStudentExam,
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
  localSaveError: boolean;
  syncError: boolean;
  idempotencyKey: string | null;
  receipt: SubmitAttemptResponse | null;

  hydrateSitting: (attemptId?: string) => Promise<boolean>;
  beginExam: (exam: ExamItem) => Promise<void>;
  initFromStart: (res: StartExamResponse) => Promise<void>;
  selectAnswer: (questionId: number | string, optionValue: string) => void;
  toggleFlag: (questionId: number | string) => void;
  setCurrentIndex: (index: number) => void;
  setSelectedSubject: (subject: string) => void;
  tickSecond: () => number;
  syncNow: (extra?: { request_resume?: boolean; warning_event?: string }) => Promise<SyncOutcome>;
  submitExam: (timedOut?: boolean) => Promise<SubmitAttemptResponse>;
  clearSitting: () => Promise<void>;
}

type SyncOutcome = { forceSubmitted: boolean; synced: boolean };
const notSynced: SyncOutcome = { forceSubmitted: false, synced: false };

// One school can share a device across students. A cached paper must never
// become another student's active attempt, even if their local IDs match.
function accountKey() {
  const { user } = useAuthStore.getState();
  if (user?.role !== 'student' || !user.school_code || !user.username) return null;
  return [SITTING_STORAGE_KEY, user.school_code.toUpperCase(), user.username.toLowerCase(), user.id]
    .map((part) => encodeURIComponent(part))
    .join(':');
}

let generation = 0;
let syncFlight: Promise<SyncOutcome> | null = null;
let submitFlight: Promise<SubmitAttemptResponse> | null = null;

function nextSession() {
  generation += 1;
  syncFlight = null;
  submitFlight = null;
  return generation;
}

// Serialise device writes, including removal, so an earlier answer write
// cannot finish after a later one or resurrect an already submitted paper.
let writes = Promise.resolve();
function enqueue(write: () => Promise<void>) {
  const task = writes.then(write);
  writes = task.catch(() => {});
  return task;
}

function persistSnapshot(state: SittingState, markActive = false) {
  const owner = accountKey();
  if (!owner || !state.attemptId || !state.exam || !state.deadlineMs || !state.idempotencyKey || state.receipt) return;
  const session = generation;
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
  const report = (localSaveError: boolean) => {
    if (session === generation && useSittingStore.getState().localSaveError !== localSaveError) {
      useSittingStore.setState({ localSaveError });
    }
  };
  return enqueue(async () => {
    await AsyncStorage.setItem(owner + ':' + snap.attemptId, JSON.stringify(snap));
    if (markActive || state.localSaveError) await AsyncStorage.setItem(owner, snap.attemptId);
  }).then(() => report(false), () => report(true));
}

async function readSnapshot(attemptId?: string) {
  const owner = accountKey();
  if (!owner) return null;
  try {
    await writes;
    const id = attemptId || await AsyncStorage.getItem(owner);
    if (!id) return null;
    const scoped = await AsyncStorage.getItem(owner + ':' + id);
    // Import an old, unscoped V11 snapshot only after the server has verified
    // that this exact attempt belongs to the signed-in student.
    const raw = scoped ?? (attemptId ? await AsyncStorage.getItem(SITTING_STORAGE_KEY) : null);
    if (!raw) return null;
    const snap = JSON.parse(raw) as PersistedSittingSnapshot;
    if (snap.attemptId !== id || !snap.exam || !Array.isArray(snap.questions) ||
        !Number.isFinite(snap.deadlineMs) || !snap.idempotencyKey) return null;
    return snap;
  } catch {
    return null;
  }
}

function forgetSnapshot(attemptId: string | null) {
  const owner = accountKey();
  if (!owner || !attemptId) return;
  return enqueue(async () => {
    await AsyncStorage.removeItem(owner + ':' + attemptId);
    if (await AsyncStorage.getItem(owner) === attemptId) await AsyncStorage.removeItem(owner);
    const old = await AsyncStorage.getItem(SITTING_STORAGE_KEY);
    if (old && JSON.parse(old)?.attemptId === attemptId) await AsyncStorage.removeItem(SITTING_STORAGE_KEY);
  }).catch(() => {});
}

const initial = {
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
  localSaveError: false,
  syncError: false,
  idempotencyKey: null,
  receipt: null,
};

export const useSittingStore = create<SittingState>((set, get) => ({
  ...initial,

  hydrateSitting: async (attemptId) => {
    if (get().attemptId && (!attemptId || get().attemptId === attemptId)) return !get().receipt;
    if (get().isSubmitting) return false;
    const session = generation;
    const snap = await readSnapshot(attemptId);
    if (!snap || generation !== session || !snap.questions.length) return false;
    nextSession();
    set({
      ...initial,
      attemptId: snap.attemptId,
      exam: snap.exam,
      questions: snap.questions,
      answers: { ...snap.answers, ...snap.pendingAnswers },
      pendingAnswers: snap.pendingAnswers ?? {},
      flagged: Array.isArray(snap.flagged) ? snap.flagged : [],
      currentIndex: Math.max(0, Math.min(snap.currentIndex || 0, snap.questions.length - 1)),
      selectedSubject: snap.selectedSubject ?? '',
      remainingSeconds: snap.isPaused ? snap.remainingSeconds : Math.max(0, Math.ceil((snap.deadlineMs - Date.now()) / 1000)),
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
  },

  beginExam: async (exam) => {
    const owner = accountKey();
    if (!owner) throw new Error('Sign in as a student to open this paper.');
    if (get().isSubmitting) throw new Error('Please wait for submission to finish.');
    if (exam.attempt_id && await get().hydrateSitting(exam.attempt_id)) {
      // On a late resume, /start can finalise an expired attempt immediately.
      // Let /sync merge the last local edits first, including at the deadline.
      if (get().syncPending || get().isSyncing) {
        const { forceSubmitted, synced } = await get().syncNow();
        if (forceSubmitted) return;
        if (!synced || get().syncPending) {
          throw new Error('Reconnect to send your saved answers, then resume this exam.');
        }
      }
    }
    if (owner !== accountKey()) throw new Error('The signed-in student changed.');
    const session = generation;
    const res = await startStudentExam(exam.id);
    if (session !== generation || res.exam.id !== exam.id) throw new Error('The exam session changed.');
    await get().initFromStart(res);
  },

  initFromStart: async (res: StartExamResponse) => {
    if (!res.ok || !res.attempt_id || (!res.already_submitted && !res.questions.length)) {
      throw new Error('The school portal did not return a valid paper. Please try again.');
    }
    if (get().isSubmitting) throw new Error('Please wait for submission to finish.');
    if (res.already_submitted) {
      if (!res.result?.ok || res.result.attempt_id !== res.attempt_id) {
        throw new Error('Submission could not be confirmed. Please check My results.');
      }
      nextSession();
      set({ ...initial, attemptId: res.attempt_id, exam: res.exam, receipt: res.result });
      await forgetSnapshot(res.attempt_id);
      return;
    }

    const session = generation;
    const saved = get().attemptId === res.attempt_id ? null : await readSnapshot(res.attempt_id);
    if (session !== generation || get().isSubmitting) throw new Error('The exam session changed.');
    const candidate = get().attemptId === res.attempt_id ? get() : saved;
    const previous = candidate?.exam?.id === res.exam.id ? candidate : null;
    const ids = new Set(res.questions.map((q) => String(q.id)));
    const pending = Object.fromEntries(Object.entries(previous?.pendingAnswers ?? {})
      .filter(([id]) => ids.has(id)));
    const currentId = previous?.questions[previous.currentIndex]?.id;
    const index = Math.max(0, res.questions.findIndex((q) => String(q.id) === String(currentId)));
    const question = res.questions[index];
    const remaining = Math.max(0, Math.round(Number.isFinite(res.remaining_seconds)
      ? res.remaining_seconds : (res.exam.duration_minutes || 30) * 60));

    // Only unsent answers take priority. The portal owns the clock, pause,
    // question set, and the answers it has already acknowledged.
    nextSession();
    set({
      ...initial,
      attemptId: res.attempt_id,
      exam: res.exam,
      questions: res.questions,
      answers: { ...res.answers, ...pending },
      pendingAnswers: pending,
      syncPending: Object.keys(pending).length > 0,
      flagged: (previous?.flagged ?? res.flagged ?? []).filter((id) => ids.has(String(id))),
      currentIndex: index,
      selectedSubject: question.subject_name || question.section_title || res.exam.subjects?.[0] || res.exam.subject || '',
      remainingSeconds: remaining,
      deadlineMs: Date.now() + remaining * 1000,
      isPaused: Boolean(res.is_paused),
      pauseReason: res.pause_reason ?? null,
      resumeRequested: Boolean(res.resume_requested),
      warningsCount: Math.max(res.warnings_count ?? 0, previous?.warningsCount ?? 0),
      maxWarnings: res.max_warnings ?? res.exam.max_warnings ?? 5,
      idempotencyKey: previous?.idempotencyKey || `ct-submit-${res.attempt_id}-${Date.now()}`,
    });
    await persistSnapshot(get(), true);
  },

  selectAnswer: (questionId, optionValue) => {
    const active = get();
    if (!active.attemptId || active.isPaused || active.isSubmitting || active.receipt ||
        !active.deadlineMs || Date.now() >= active.deadlineMs) return;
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
    const active = get();
    if (!active.attemptId || active.isPaused || active.isSubmitting || active.receipt ||
        !active.deadlineMs || Date.now() >= active.deadlineMs) return;
    set((s) => {
      const target = String(questionId);
      const exists = s.flagged.some((id) => String(id) === target);
      const nextFlagged = exists
        ? s.flagged.filter((id) => String(id) !== target)
        : [...s.flagged, questionId];
      return { flagged: nextFlagged };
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
    if (!s.attemptId || s.isPaused || s.receipt || !s.deadlineMs) return s.remainingSeconds;
    const next = Math.max(0, Math.ceil((s.deadlineMs - Date.now()) / 1000));
    if (next !== s.remainingSeconds) {
      set({ remainingSeconds: next });
    }
    return next;
  },

  syncNow: async (extra) => {
    const s = get();
    const attemptId = s.attemptId;
    const session = generation;
    if (!attemptId || s.isSubmitting || s.receipt) return notSynced;
    if (syncFlight) {
      const result = await syncFlight;
      if (!extra || result.forceSubmitted || session !== generation) return result;
      return get().syncNow(extra);
    }
    const pending = s.pendingAnswers;
    const warnings = s.warningsCount + (extra?.warning_event ? 1 : 0);
    set({ isSyncing: true, warningsCount: warnings });

    syncFlight = (async () => {
      try {
        const res = await syncStudentAttempt(attemptId, {
          answers: Object.keys(pending).length ? pending : undefined,
          request_resume: extra?.request_resume,
          warning_event: extra?.warning_event,
          warnings_count: warnings,
          heartbeat: true,
        });
        if (session !== generation) return notSynced;
        if (!res.ok || res.attempt_id !== attemptId) throw new Error('Sync not confirmed');
        if (res.force_submitted || res.status === 'submitted' || res.status === 'force_submitted') {
          if (!res.result?.ok || res.result.attempt_id !== attemptId) throw new Error('Receipt missing');
          set({ receipt: res.result, pendingAnswers: {}, syncPending: false, syncError: false });
          await forgetSnapshot(attemptId);
          return { forceSubmitted: true, synced: true };
        }

        // Keep any changes the student made while this request was in flight.
        const current = get();
        const pendingAnswers = { ...current.pendingAnswers };
        for (const [key, value] of Object.entries(pending)) {
          if (pendingAnswers[key] === value) delete pendingAnswers[key];
        }
        const hasTime = Number.isFinite(res.remaining_seconds) && res.remaining_seconds >= 0;
        const remaining = hasTime ? Math.round(res.remaining_seconds) : current.remainingSeconds;
        set({
          pendingAnswers,
          syncPending: Object.keys(pendingAnswers).length > 0,
          syncError: false,
          remainingSeconds: remaining,
          deadlineMs: hasTime ? Date.now() + remaining * 1000 : current.deadlineMs,
          isPaused: Boolean(res.is_paused),
          pauseReason: res.pause_reason ?? null,
          resumeRequested: Boolean(res.resume_requested),
          warningsCount: Math.max(current.warningsCount, res.warnings_count ?? warnings),
        });
        persistSnapshot(get());
        return { forceSubmitted: false, synced: true };
      } catch {
        if (session === generation) {
          set({ syncError: true });
          persistSnapshot(get());
        }
        return notSynced;
      } finally {
        if (session === generation) {
          syncFlight = null;
          set({ isSyncing: false });
        }
      }
    })();
    return syncFlight;
  },

  submitExam: (timedOut = false) => {
    const s = get();
    const attemptId = s.attemptId;
    if (s.receipt) return Promise.resolve(s.receipt);
    if (submitFlight) return submitFlight;
    if (!attemptId || s.isPaused) return Promise.reject(new Error('No active attempt to submit.'));
    const session = generation;
    set({ isSubmitting: true });

    // The portal can also finalise a paper during sync. Wait for that response
    // before posting a final answer set, and share this flight across triggers.
    submitFlight = (async () => {
      try {
        if (syncFlight) await syncFlight;
        if (session !== generation) throw new Error('The exam session changed.');
        const current = get();
        if (current.receipt) return current.receipt;
        if (current.isPaused || (timedOut && current.deadlineMs && current.deadlineMs > Date.now() &&
            current.deadlineMs !== s.deadlineMs)) {
          throw new Error('The invigilator updated your exam time.');
        }
        const receipt = await submitStudentAttempt(attemptId, {
          answers: current.answers,
          timed_out: timedOut,
          warnings_count: current.warningsCount,
          idempotency_key: current.idempotencyKey || `ct-submit-${attemptId}`,
        });
        if (session !== generation) throw new Error('The exam session changed.');
        if (!receipt.ok || receipt.attempt_id !== attemptId) {
          throw new Error('Submission not confirmed. Please try again.');
        }
        const confirmed = { ...receipt, timed_out: timedOut || receipt.timed_out };
        set({ receipt: confirmed, pendingAnswers: {}, syncPending: false, syncError: false });
        await forgetSnapshot(attemptId);
        return confirmed;
      } finally {
        if (session === generation) {
          submitFlight = null;
          set({ isSubmitting: false });
        }
      }
    })();
    return submitFlight;
  },

  clearSitting: async () => {
    const { attemptId } = get();
    nextSession();
    set(initial);
    await forgetSnapshot(attemptId);
  },
}));

let activeOwner = accountKey();
useAuthStore.subscribe(() => {
  const owner = accountKey();
  if (activeOwner === owner) return;
  activeOwner = owner;
  nextSession();
  // Keep unsynced work for the original account, never visible to the next login.
  useSittingStore.setState(initial);
});
