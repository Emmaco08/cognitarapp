import { create } from 'zustand';

interface UiState {
  toastMessage: string | null;
  toastNonce: number;
  isOffline: boolean;
  isRestored: boolean;
  unreadAlerts: boolean;
  notificationsOpen: boolean;

  showToast: (message: string) => void;
  clearToast: () => void;
  setOffline: (offline: boolean) => void;
  markConnectionRestored: () => void;
  finishConnectionRestore: () => void;
  setNotificationsOpen: (open: boolean) => void;
  markAlertsRead: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  toastMessage: null,
  toastNonce: 0,
  isOffline: false,
  isRestored: false,
  unreadAlerts: true,
  notificationsOpen: false,

  showToast: (message) =>
    set((s) => ({
      toastMessage: message,
      toastNonce: s.toastNonce + 1,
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

  markAlertsRead: () => set({ unreadAlerts: false }),
}));
