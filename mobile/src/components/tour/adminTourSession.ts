import { create } from 'zustand';
import { scopedPrefKey } from '../../utils/rbac';

export const adminTourScope = (school: string, username: string) =>
  scopedPrefKey('admin-nav-tour-v5', school, 'admin', username);

type Session = {
  replayScope: string | null;
  requestReplay: (scope: string) => void;
  clearReplay: (scope: string) => void;
};

export const useAdminTourSession = create<Session>((set) => ({
  replayScope: null,
  requestReplay: (replayScope) => set({ replayScope }),
  clearReplay: (scope) => set((s) => s.replayScope === scope ? { replayScope: null } : s),
}));
