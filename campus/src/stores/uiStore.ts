import { create } from 'zustand';

interface UiState {
  toastMessage: string | null;
  toastNonce: number;
  toastDurationMs: number;
  isOffline: boolean;
  isRestored: boolean;
  unreadAlerts: boolean;
  notificationsOpen: boolean;

  showToast: (message: string, durationMs?: number) => void;
  clearToast: () => void;
  setOffline: (offline: boolean) => void;
  markConnectionRestored: () => void;
  finishConnectionRestore: () => void;
  setNotificationsOpen: (open: boolean) => void;
  setUnreadAlerts: (active: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  toastMessage: null,
  toastNonce: 0,
  toastDurationMs: 2450,
  isOffline: false,
  isRestored: false,
  unreadAlerts: false,
  notificationsOpen: false,

  showToast: (message, durationMs = 2450) =>
    set((s) => ({
      toastMessage: message,
      toastNonce: s.toastNonce + 1,
      toastDurationMs: durationMs,
    })),

  clearToast: () => set({ toastMessage: null }),

  setOffline: (offline) =>
    set((s) => {
      if (offline) {
        return { isOffline: true, isRestored: false };
      }
      if (s.isOffline) {
        return { isOffline: false, isRestored: true };
      }
      return { isOffline: false };
    }),

  markConnectionRestored: () => set({ isOffline: false, isRestored: true }),

  finishConnectionRestore: () => set({ isOffline: false, isRestored: false }),

  setNotificationsOpen: (open) =>
    set((s) => ({
      notificationsOpen: open,
      unreadAlerts: open ? false : s.unreadAlerts,
    })),

  setUnreadAlerts: (active) => set((s) => ({ unreadAlerts: active && !s.notificationsOpen })),
}));
