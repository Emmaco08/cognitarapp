import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { UserRole } from '../api/types';
import { scopedPrefKey } from '../utils/rbac';
import { TOUR_STEPS_BY_ROLE } from './tourSteps';

export { TOUR_STEPS_BY_ROLE, type TourStep } from './tourSteps';

export type TourStatus = 'loading' | 'unseen' | 'started' | 'dismissed' | 'complete' | 'skipped';

interface TourState {
  active: boolean;
  role: UserRole | null;
  stepIndex: number;
  originRoute: string | null;
  tourStatus: TourStatus;
  accountScopeKey: string | null;
  hydrateForAccount: (schoolCode: string, role: UserRole, username: string) => Promise<void>;
  startTour: (role: UserRole, originRoute: string, restart?: boolean) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (index: number) => void;
  endTour: (completed: boolean) => Promise<string | null>;
  dismissInvite: () => Promise<void>;
}

// Store only a position, never a question, identity, result or practice answer.
// Older installs wrote just 'started'; respect all previous dismissals.
function readProgress(saved: string | null, role: UserRole): { tourStatus: TourStatus; stepIndex: number } {
  if (saved === 'complete' || saved === 'skipped' || saved === 'dismissed') {
    return { tourStatus: saved, stepIndex: 0 };
  }
  const resume = /^started(?::(\d+))?$/.exec(saved ?? '');
  if (resume) {
    const index = Number(resume[1] ?? 0);
    return { tourStatus: 'started', stepIndex: index < TOUR_STEPS_BY_ROLE[role].length ? index : 0 };
  }
  return { tourStatus: 'unseen', stepIndex: 0 };
}

// Keep completion after the last swipe even if a slow disk is still saving it.
let persistence = Promise.resolve();
function save(key: string | null, value: string) {
  if (key) persistence = persistence.then(() => AsyncStorage.setItem(key, value)).catch(() => {});
  return persistence;
}

let hydrationId = 0;
export const useTourStore = create<TourState>((set, get) => ({
  active: false,
  role: null,
  stepIndex: 0,
  originRoute: null,
  tourStatus: 'loading',
  accountScopeKey: null,

  hydrateForAccount: async (school, role, username) => {
    const key = scopedPrefKey('tour', school, role, username);
    if (get().accountScopeKey === key && get().tourStatus !== 'loading') return;
    const id = ++hydrationId;
    set({ active: false, role, originRoute: null, tourStatus: 'loading', stepIndex: 0, accountScopeKey: key });
    await persistence;
    const saved = await AsyncStorage.getItem(key).catch(() => null);
    if (id === hydrationId) set(readProgress(saved, role));
  },

  startTour: (role, originRoute, restart = false) => {
    const s = get();
    if (s.active || s.role !== role || s.tourStatus === 'loading') return;
    const stepIndex = !restart && s.tourStatus === 'started' ? s.stepIndex : 0;
    set({ active: true, stepIndex, originRoute, tourStatus: 'started' });
    void save(s.accountScopeKey, 'started:' + stepIndex);
  },

  goToStep: (index) => {
    const { active, role, accountScopeKey, stepIndex } = get();
    if (!active || !role || !Number.isInteger(index) || index === stepIndex ||
        index < 0 || index >= TOUR_STEPS_BY_ROLE[role].length) return;
    set({ stepIndex: index });
    void save(accountScopeKey, 'started:' + index);
  },
  nextStep: () => get().goToStep(get().stepIndex + 1),
  prevStep: () => get().goToStep(get().stepIndex - 1),

  endTour: async (completed) => {
    const { active, originRoute, accountScopeKey } = get();
    // Session cleanup also calls endTour. Never overwrite an inactive user's preference.
    if (!active) return null;
    const tourStatus = completed ? 'complete' : 'skipped';
    set({ active: false, stepIndex: 0, originRoute: null, tourStatus });
    await save(accountScopeKey, tourStatus);
    return originRoute;
  },

  dismissInvite: async () => {
    const { active, accountScopeKey, tourStatus } = get();
    if (active || (tourStatus !== 'started' && tourStatus !== 'unseen')) return;
    set({ tourStatus: 'dismissed', stepIndex: 0 });
    await save(accountScopeKey, 'dismissed');
  },
}));
