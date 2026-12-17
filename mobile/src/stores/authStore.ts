import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApiError,
  appQueryClient,
  fetchMe,
  getStoredToken,
  loginWithAutoRole,
  logoutSession,
  PortalUser,
  prefetchRoleWorkspace,
  resolveSchool,
  SCHOOL_KEY,
  SchoolSummary,
  setStoredToken,
  setUnauthorizedHandler,
} from '../api';
import { useMotionNavStore } from '../motion/navigationIntent';
import { useCopilotStore } from './copilotStore';
import { useTourStore } from './tourStore';

function clearAccountSessionState() {
  useMotionNavStore.getState().clearAnchors();
  useCopilotStore.getState().resetAccountSession();
  useTourStore.getState().endTour(false).catch(() => {});
  appQueryClient.cancelQueries().catch(() => {});
  appQueryClient.clear();
}

const INTRO_SEEN_KEY = 'ct-mobile-v11-intro-seen';
const USER_CACHE_KEY = 'ct-mobile-v11-user-cache';

interface AuthState {
  hydrated: boolean;
  needsSessionCheck: boolean;
  hasSeenIntro: boolean;
  school: SchoolSummary | null;
  user: PortalUser | null;
  isLoading: boolean;
  accessPausedMessage: string | null;

  hydrate: () => Promise<void>;
  markIntroSeen: () => Promise<void>;
  lookupAndBindSchool: (code: string) => Promise<SchoolSummary>;
  bindSchoolDirect: (school: SchoolSummary) => Promise<void>;
  clearSchool: () => Promise<void>;
  signIn: (username: string, password: string) => Promise<PortalUser>;
  refreshSession: () => Promise<PortalUser | null>;
  updateLocalUser: (patch: Partial<PortalUser>) => void;
  updateLocalSchool: (patch: Partial<SchoolSummary>) => void;
  setAccessPausedMessage: (msg: string | null) => void;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  hydrated: false,
  needsSessionCheck: false,
  hasSeenIntro: false,
  school: null,
  user: null,
  isLoading: false,
  accessPausedMessage: null,

  hydrate: async () => {
    setUnauthorizedHandler(() => {
      clearAccountSessionState();
      set({ user: null });
      AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
      setStoredToken(null).catch(() => {});
    });

    try {
      const [introFlag, rawSchool, rawUser, token] = await Promise.all([
        AsyncStorage.getItem(INTRO_SEEN_KEY),
        AsyncStorage.getItem(SCHOOL_KEY),
        AsyncStorage.getItem(USER_CACHE_KEY),
        getStoredToken(),
      ]);

      let school: SchoolSummary | null = null;
      if (rawSchool) {
        try {
          school = JSON.parse(rawSchool) as SchoolSummary;
        } catch {}
      }

      let cachedUser: PortalUser | null = null;
      if (rawUser && token) {
        try {
          const parsed = JSON.parse(rawUser) as Partial<PortalUser>;
          if (
            parsed &&
            (parsed.role === 'student' || parsed.role === 'teacher' || parsed.role === 'admin') &&
            typeof parsed.username === 'string' &&
            parsed.username.length > 0 &&
            typeof parsed.school_code === 'string' && !!parsed.school_code.trim() &&
            parsed.school_code === school?.school_code &&
            Number.isSafeInteger(parsed.id)
          ) {
            cachedUser = parsed as PortalUser;
          } else {
            await AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
          }
        } catch {
          await AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
        }
      } else if (rawUser && !token) {
        await AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
      }

      set({
        hasSeenIntro: introFlag === 'yes',
        school,
        user: cachedUser,
        needsSessionCheck: !!cachedUser,
        hydrated: true,
      });

      if (token) {
        try {
          // Bound splash time on a poor network. A local hint is never
          // enough to start an exam or confirm a submission.
          const me = await fetchMe(cachedUser ? 5000 : undefined);
          if (me.ok && me.user) {
            const mergedSchool = me.school
              ? { ...(school ?? {}), ...me.school }
              : school ?? {
                  school_code: me.user.school_code,
                  school_name: me.user.school_name,
                };
            await Promise.all([
              AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(me.user)),
              AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(mergedSchool)),
            ]);
            set({ user: me.user, school: mergedSchool, needsSessionCheck: false });
          }
        } catch (err) {
          if (err instanceof ApiError && err.isUnauthorized) {
            await setStoredToken(null);
            await AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
            set({ user: null });
          } else if (err instanceof ApiError && err.isPaused) {
            set({ accessPausedMessage: err.schoolNotice || err.message });
          }
        }
      }
    } catch {
      set({ hydrated: true });
    }
  },

  markIntroSeen: async () => {
    set({ hasSeenIntro: true });
    await AsyncStorage.setItem(INTRO_SEEN_KEY, 'yes').catch(() => {});
  },

  lookupAndBindSchool: async (code: string) => {
    set({ isLoading: true });
    try {
      const res = await resolveSchool(code);
      await AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(res.school));
      set({ school: res.school, isLoading: false });
      return res.school;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  bindSchoolDirect: async (school: SchoolSummary) => {
    await AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(school)).catch(() => {});
    set({ school });
  },

  clearSchool: async () => {
    await AsyncStorage.removeItem(SCHOOL_KEY).catch(() => {});
    set({ school: null });
  },

  signIn: async (username: string, password: string) => {
    const school = get().school;
    if (!school?.school_code) {
      throw new ApiError('Please select your school first.', { status: 400 });
    }
    set({ isLoading: true, accessPausedMessage: null });
    try {
      const res = await loginWithAutoRole({
        school_code: school.school_code,
        username,
        password,
      });
      if (!res.ok || !res.user) {
        throw new ApiError(res.error || 'Invalid username or password.', { status: 401 });
      }
      const prevUser = get().user;
      const switchingAccount =
        !prevUser ||
        prevUser.role !== res.user.role ||
        prevUser.username.toLowerCase() !== res.user.username.toLowerCase() ||
        prevUser.school_code.toUpperCase() !== res.user.school_code.toUpperCase();
      if (switchingAccount) {
        clearAccountSessionState();
      }
      const nextSchool = res.school ? { ...school, ...res.school } : school;
      await Promise.all([
        AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user)),
        AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(nextSchool)),
        AsyncStorage.setItem(INTRO_SEEN_KEY, 'yes'),
      ]);
      set({
        user: res.user,
        needsSessionCheck: false,
        school: nextSchool,
        hasSeenIntro: true,
        isLoading: false,
      });
      // Silently pre-warm the new user's workspace during the Login -> Home transition
      prefetchRoleWorkspace(res.user.role);
      return res.user;
    } catch (err) {
      set({ isLoading: false });
      if (err instanceof ApiError && err.isPaused) {
        set({ accessPausedMessage: err.schoolNotice || err.message });
      }
      throw err;
    }
  },

  refreshSession: async () => {
    const before = get().user;
    try {
      const res = await fetchMe();
      if (before !== get().user) return null;
      if (res.ok && res.user) {
        if (before && (before.id !== res.user.id || before.role !== res.user.role ||
            before.school_code !== res.user.school_code || before.username !== res.user.username)) {
          throw new ApiError('Sign in again to confirm this account.', { status: 401 });
        }
        const nextSchool = res.school ? { ...(get().school ?? {}), ...res.school } : get().school;
        await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user)).catch(() => {});
        if (nextSchool) {
          await AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(nextSchool)).catch(() => {});
        }
        if (before !== get().user) return null;
        set({ user: res.user, school: nextSchool, needsSessionCheck: false, accessPausedMessage: null });
        return res.user;
      }
      return null;
    } catch (err) {
      if (before !== get().user) return null;
      if (err instanceof ApiError && err.isUnauthorized) {
        // /me can report an ended session inside an HTTP 200 response.
        clearAccountSessionState();
        set({ user: null, needsSessionCheck: false });
        await Promise.all([setStoredToken(null), AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {})]);
      } else if (err instanceof ApiError && err.isPaused) {
        set({ accessPausedMessage: err.schoolNotice || err.message });
      }
      return null;
    }
  },

  updateLocalUser: (patch) => {
    const current = get().user;
    if (!current) return;
    const updated = { ...current, ...patch };
    const currentSchool = get().school;
    if (updated.role === 'admin' && updated.is_super_admin && patch.full_name && currentSchool) {
      const nextSchool = { ...currentSchool, school_name: patch.full_name };
      updated.school_name = patch.full_name;
      set({ user: updated, school: nextSchool });
      AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(nextSchool)).catch(() => {});
    } else {
      set({ user: updated });
    }
    AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(updated)).catch(() => {});
  },

  updateLocalSchool: (patch) => {
    const currentSchool = get().school;
    if (!currentSchool) return;
    const nextSchool = { ...currentSchool, ...patch };
    const currentUser = get().user;
    if (currentUser && patch.school_name) {
      const nextUser = {
        ...currentUser,
        school_name: patch.school_name,
        ...(currentUser.role === 'admin' && currentUser.is_super_admin ? { full_name: patch.school_name } : {}),
      };
      set({ school: nextSchool, user: nextUser });
      AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser)).catch(() => {});
    } else {
      set({ school: nextSchool });
    }
    AsyncStorage.setItem(SCHOOL_KEY, JSON.stringify(nextSchool)).catch(() => {});
  },

  setAccessPausedMessage: (msg) => set({ accessPausedMessage: msg }),

  signOut: async () => {
    clearAccountSessionState();
    await logoutSession();
    await AsyncStorage.removeItem(USER_CACHE_KEY).catch(() => {});
    set({ user: null, accessPausedMessage: null });
  },
}));
