import { create } from 'zustand';
import { useUiStore } from './uiStore';
import { ExamDraft, readDraft, removeDraft, storeDraft, studentScope } from './examJournal';
import { useAuthStore } from './authStore';
import { appQueryClient } from '../api/queryClient';
import {
  ApiError,
  getApiBaseUrl,
  ExamItem,
  ExamQuestion,
  StartExamResponse,
  SubmitAttemptResponse,
  startStudentExam,
  submitStudentAttempt,
  syncStudentAttempt,
} from '../api';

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
  // A journal contains no question text, answer keys, clock or authorization.
  // It must not be used as a substitute for a live school-approved paper.
  recovery: { examId: number; cursorId?: string | number } | null;
  accessBlocked: boolean;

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
function scope() {
  const { user, school } = useAuthStore.getState();
  return studentScope(user, school, getApiBaseUrl());
}

const accountKey = () => scope()?.owner ?? null;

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

function persistSnapshot(state: SittingState) {
  const owner = scope();
  const draft = asDraft(state);
  if (!owner || !draft || state.receipt) return;
  const session = generation;
  const report = (localSaveError: boolean) => {
    if (session === generation && useSittingStore.getState().localSaveError !== localSaveError) {
      useSittingStore.setState({ localSaveError });
    }
  };
  return enqueue(() => storeDraft(owner, draft)).then(() => report(false), () => report(true));
}

async function readSnapshot(attemptId?: string, serverConfirmed = false) {
  const owner = scope();
  if (!owner) return null;
  await writes;
  const saved = await readDraft(owner, attemptId, serverConfirmed).catch(() => {
    throw new Error('This phone couldn’t read your saved answers. Reopen the app or ask your invigilator for help.');
  });
  return owner.owner === accountKey() ? saved : null;
}

// Read only metadata for the home/reconnect prompt. Keep the paper locked
// until the authenticated portal returns this student's actual questions.
export async function savedExamHint() {
  const session = generation;
  const saved = await readSnapshot();
  if (!saved || session !== generation || useSittingStore.getState().receipt?.attempt_id === saved.attemptId) return null;
  return { attemptId: saved.attemptId, examId: saved.examId, pending: Object.keys(saved.pendingAnswers).length };
}

function forgetSnapshot(attemptId: string | null) {
  const owner = scope();
  if (!owner || !attemptId) return;
  return enqueue(() => removeDraft(owner, attemptId)).catch(() => {});
}

function asDraft(state: SittingState): ExamDraft | null {
  const examId = state.exam?.id ?? state.recovery?.examId;
  if (!examId || !state.attemptId || !state.idempotencyKey) return null;
  return {
    attemptId: state.attemptId,
    examId,
    pendingAnswers: state.pendingAnswers,
    flagged: state.flagged,
    cursorId: state.questions[state.currentIndex]?.id ?? state.recovery?.cursorId,
    warningsCount: state.warningsCount,
    idempotencyKey: state.idempotencyKey,
  };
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
  recovery: null,
  accessBlocked: false,
};

export const useSittingStore = create<SittingState>((set, get) => ({
  ...initial,

  hydrateSitting: async (attemptId) => {
    if (get().attemptId && (!attemptId || get().attemptId === attemptId)) return !get().receipt;
    if (get().isSubmitting) return false;
    const session = generation;
    const snap = await readSnapshot(attemptId);
    if (!snap || generation !== session) return false;
    nextSession();
    set({
      ...initial,
      attemptId: snap.attemptId,
      recovery: { examId: snap.examId, cursorId: snap.cursorId },
      pendingAnswers: snap.pendingAnswers,
      flagged: snap.flagged,
      warningsCount: snap.warningsCount,
      syncPending: Object.keys(snap.pendingAnswers).length > 0,
      idempotencyKey: snap.idempotencyKey,
    });
    return true;
  },

  beginExam: async (exam) => {
    const owner = accountKey();
    if (!owner) throw new Error('Sign in as a student to open this paper.');
    if (useUiStore.getState().isOffline) throw new Error('Reconnect to open your exam.');
    const auth = useAuthStore.getState();
    if (auth.needsSessionCheck) {
      const verified = await auth.refreshSession();
      if (!verified || owner !== accountKey()) throw new Error('Reconnect and verify your school account before resuming.');
    }
    const { school, accessPausedMessage } = useAuthStore.getState();
    if (accessPausedMessage || school?.portal_enabled === false || school?.allow_student_login === false) {
      throw new Error('Your school has paused access. Check with your invigilator.');
    }
    if (get().isSubmitting) throw new Error('Please wait for submission to finish.');
    if (exam.attempt_id && await get().hydrateSitting(exam.attempt_id)) {
      if (owner !== accountKey() || get().attemptId !== exam.attempt_id ||
          (get().exam?.id ?? get().recovery?.examId) !== exam.id) {
        throw new Error('The saved exam does not match this paper. Refresh My exams.');
      }
      // On a late resume, /start can finalise an expired attempt immediately.
      // Let /sync merge the last local edits first, including at the deadline.
      if (get().syncPending || get().isSyncing || get().warningsCount > 0) {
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
    if (session !== generation || owner !== accountKey() || res.exam.id !== exam.id ||
        (exam.attempt_id && res.attempt_id !== exam.attempt_id)) throw new Error('The exam session changed.');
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
      void appQueryClient.invalidateQueries({ queryKey: ['student-dashboard'] });
      await forgetSnapshot(res.attempt_id);
      return;
    }

    const session = generation;
    const saved = get().attemptId === res.attempt_id ? null : await readSnapshot(res.attempt_id, true);
    if (session !== generation || get().isSubmitting) throw new Error('The exam session changed.');
    const candidate = get().attemptId === res.attempt_id ? asDraft(get()) : saved;
    const previous = candidate?.examId === res.exam.id ? candidate : null;
    const ids = new Set(res.questions.map((q) => String(q.id)));
    const pending = Object.fromEntries(Object.entries(previous?.pendingAnswers ?? {})
      .filter(([id]) => ids.has(id)));
    const currentId = previous?.cursorId;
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
    await persistSnapshot(get());
  },

  selectAnswer: (questionId, optionValue) => {
    const active = get();
    if (!active.attemptId || !active.exam || active.accessBlocked || active.warningsCount >= active.maxWarnings ||
        active.isPaused || active.isSubmitting || active.receipt ||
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
    if (!active.attemptId || !active.exam || active.accessBlocked || active.warningsCount >= active.maxWarnings ||
        active.isPaused || active.isSubmitting || active.receipt ||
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
    if (useUiStore.getState().isOffline) {
      // Keep focus warnings while disconnected. The next heartbeat sends
      // the cumulative count even if the student has not changed an answer.
      if (extra?.warning_event) {
        set({ warningsCount: s.warningsCount + 1 });
        persistSnapshot(get());
      }
      return notSynced;
    }
    if (syncFlight) {
      const result = await syncFlight;
      if (!extra || result.forceSubmitted || session !== generation) return result;
      return get().syncNow(extra);
    }
    const pending = s.pendingAnswers;
    const warnings = s.warningsCount + (extra?.warning_event ? 1 : 0);
    set({ isSyncing: true, warningsCount: warnings });
    if (extra?.warning_event) persistSnapshot(get());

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
          void appQueryClient.invalidateQueries({ queryKey: ['student-dashboard'] });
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
          accessBlocked: false,
          remainingSeconds: remaining,
          deadlineMs: hasTime ? Date.now() + remaining * 1000 : current.deadlineMs,
          isPaused: Boolean(res.is_paused),
          pauseReason: res.pause_reason ?? null,
          resumeRequested: Boolean(res.resume_requested),
          warningsCount: Math.max(current.warningsCount, res.warnings_count ?? warnings),
        });
        if (Object.keys(pending).length || current.localSaveError || current.warningsCount !== get().warningsCount) {
          persistSnapshot(get());
        }
        return { forceSubmitted: false, synced: true };
      } catch (error) {
        if (session === generation) {
          const denied = error instanceof ApiError && (error.isPaused || [401, 403, 404].includes(error.status));
          set({ syncError: true, accessBlocked: get().accessBlocked || denied });
          if (get().localSaveError) persistSnapshot(get());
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
    if (!attemptId || !s.exam || s.isPaused || s.accessBlocked) return Promise.reject(new Error('No active attempt to submit.'));
    if (useUiStore.getState().isOffline) return Promise.reject(new Error('Reconnect to submit this paper.'));
    const session = generation;
    // After an outage, /sync must adjudicate pauses, extensions, focus
    // warnings and expired attempts before a terminal /submit is allowed.
    const check = syncFlight ?? (timedOut || s.syncError || s.warningsCount >= s.maxWarnings ? s.syncNow() : null);
    set({ isSubmitting: true });

    // The portal can also finalise a paper during sync. Wait for that response
    // before posting a final answer set, and share this flight across triggers.
    submitFlight = (async () => {
      try {
        if (check && !(await check).synced) throw new Error('Waiting for school confirmation.');
        if (session !== generation) throw new Error('The exam session changed.');
        const current = get();
        if (current.receipt) return current.receipt;
        if (current.isPaused || current.accessBlocked || useUiStore.getState().isOffline || (timedOut && current.deadlineMs && current.deadlineMs > Date.now() &&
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
        void appQueryClient.invalidateQueries({ queryKey: ['student-dashboard'] });
        await forgetSnapshot(attemptId);
        return confirmed;
      } catch (error) {
        if (session === generation) {
          const denied = error instanceof ApiError && (error.isPaused || [401, 403, 404].includes(error.status));
          set({ syncError: true, accessBlocked: get().accessBlocked || denied });
        }
        throw error;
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

// Never replay a submit against a stale local clock after connectivity loss.
// The first authenticated heartbeat reconciles the live invigilator state.
useUiStore.subscribe((state, before) => {
  if (state.isOffline && !before.isOffline) {
    const sitting = useSittingStore.getState();
    if (sitting.exam && !sitting.receipt) useSittingStore.setState({ syncError: true });
  }
});
