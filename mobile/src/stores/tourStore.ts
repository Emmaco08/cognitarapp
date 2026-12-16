import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserRole } from '../api/types';
import { scopedPrefKey } from '../utils/rbac';

export interface TourStep {
  screen: string;
  route: string;
  targetId: string;
  title: string;
  body: string;
}

export const TOUR_STEPS_BY_ROLE: Record<UserRole, TourStep[]> = {
  student: [
    {
      screen: 'home',
      route: '/(student)/(tabs)/home',
      targetId: 'student.home.hero',
      title: 'Your exam desk',
      body: "Home shows the next paper you can take. If you've finished everything, you'll see your latest results instead.",
    },
    {
      screen: 'exams',
      route: '/(student)/(tabs)/exams',
      targetId: 'student.exams.tabs',
      title: 'Find your papers',
      body: 'Switch between available, in progress and completed exams. Open an unfinished paper to continue where you left off.',
    },
    {
      screen: 'brief',
      route: '/(student)/brief?tourSample=1',
      targetId: 'student.brief.hero',
      title: 'Before you start',
      body: 'Check the time limit, question count and calculator rules. The timer starts when you accept the instructions and start the exam.',
    },
    {
      screen: 'sit',
      route: '/(student)/sit?tourSample=1',
      targetId: 'student.sit.head',
      title: 'Watch the clock',
      body: 'This is a practice view. During a real exam the timer counts down, and the paper submits automatically at zero.',
    },
    {
      screen: 'sit',
      route: '/(student)/sit?tourSample=1',
      targetId: 'student.sit.dock',
      title: 'Move between questions',
      body: 'Use the grid to jump to a question. The calculator appears here when allowed. Flag tricky questions and review them before submitting.',
    },
    {
      screen: 'results',
      route: '/(student)/(tabs)/results',
      targetId: 'student.results.performance',
      title: 'See your progress',
      body: 'Results shows your term average. Only released scores count. Open a paper to review answers when your school allows it.',
    },
    {
      screen: 'profile',
      route: '/(student)/(tabs)/profile',
      targetId: 'student.profile.top',
      title: 'Make it yours',
      body: 'Edit your name and photo here. Scroll down to change your password, choose dark mode or take this tour again.',
    },
  ],
  teacher: [
    {
      screen: 'home',
      route: '/(teacher)/(tabs)/home',
      targetId: 'teacher.home.hero',
      title: 'Create your first paper',
      body: 'Start with a blank paper, import questions, build a JAMB mock or work with Copilot. New papers stay in drafts until you start them.',
    },
    {
      screen: 'papers',
      route: '/(teacher)/(tabs)/papers',
      targetId: 'teacher.papers.bar',
      title: 'Find a draft',
      body: 'Filter by class or search for the paper. Open an inactive paper to edit it. Stop a live exam before changing its content.',
    },
    {
      screen: 'paper',
      route: '/(teacher)/paper?tourSample=1',
      targetId: 'teacher.paper.tools',
      title: 'Build the question set',
      body: 'Use the question bank or import a file. In Structure, group questions around a shared passage and set the order for each section.',
    },
    {
      screen: 'paper',
      route: '/(teacher)/paper?tourSample=1',
      targetId: 'teacher.paper.foot',
      title: 'Check before launch',
      body: 'Add a question, mark the correct choice and preview the answer key. Start exam makes the paper available to eligible students.',
    },
    {
      screen: 'copilot',
      route: '/(teacher)/(tabs)/copilot',
      targetId: 'copilot.askBox',
      title: 'Plan with Copilot',
      body: 'Describe the subject, class and number of questions. Use Tools for a guided request. Review the draft and answers before approving.',
    },
    {
      screen: 'classes',
      route: '/(teacher)/(tabs)/classes',
      targetId: 'teacher.classes.header',
      title: 'Know your class',
      body: 'Switch classes along the top. Check the roster, track progress and add students when your school allows it.',
    },
    {
      screen: 'live',
      route: '/(teacher)/live?tourSample=1',
      targetId: 'teacher.live.hero',
      title: 'Support live exams',
      body: 'Open Live support from Home. Select a student to adjust time or resume a paused attempt. Pause all affects every active sitting.',
    },
    {
      screen: 'profile',
      route: '/(teacher)/(tabs)/profile',
      targetId: 'teacher.profile.reports',
      title: 'Review results',
      body: 'Open Results & grades to inspect submissions. Your school decides who can release scores. Replay the tour from Profile.',
    },
  ],
  admin: [
    {
      screen: 'home',
      route: '/(admin)/(tabs)/home',
      targetId: 'admin.home.hero',
      title: 'Your school at a glance',
      body: 'See how many exams are live and how many students are writing. Manage access controls who can sign in.',
    },
    {
      screen: 'cloud',
      route: '/(admin)/cloud?tourSample=1',
      targetId: 'admin.cloud.power',
      title: 'Control access',
      body: 'The power button pauses or restores school access. Use the separate switches below for teachers and students. Admins retain access.',
    },
    {
      screen: 'papers',
      route: '/(admin)/(tabs)/papers',
      targetId: 'admin.papers.pills',
      title: 'Manage papers',
      body: 'Teachers write regular and JAMB papers. Filter by status, open an inactive paper to preview and start it, or use Select for bulk actions.',
    },
    {
      screen: 'entrance',
      route: '/(admin)/entrance?tourSample=1',
      targetId: 'admin.entrance.new',
      title: 'Common Entrance',
      body: 'This is where admins can create exams and add questions. Set the cutoff, manage applicants and grant teachers access.',
    },
    {
      screen: 'people',
      route: '/(admin)/(tabs)/people',
      targetId: 'admin.people.tabs',
      title: 'Manage your directory',
      body: 'Choose Students, Teachers or Admins before tapping +. Open a teacher to manage assignments and hand over papers.',
    },
    {
      screen: 'live',
      route: '/(admin)/live?tourSample=1',
      targetId: 'admin.live.banner',
      title: 'Support active sittings',
      body: 'Open Live support from Home to review requests, pause a sitting or adjust time. Check the scope before using a school-wide control.',
    },
    {
      screen: 'reports',
      route: '/(admin)/reports?tourSample=1',
      targetId: 'admin.reports.releases',
      title: 'Release results',
      body: 'Check individual scripts and choose which scores to share. Bulk release changes visibility for everyone on the selected papers.',
    },
    {
      screen: 'copilot',
      route: '/(admin)/(tabs)/copilot',
      targetId: 'copilot.askBox',
      title: 'Ask about your school',
      body: 'Try a daily briefing, review admissions or check pending approvals. Tools and recommendations follow your admin permissions.',
    },
    {
      screen: 'profile',
      route: '/(admin)/(tabs)/profile',
      targetId: 'admin.profile.settings',
      title: 'Set school policies',
      body: 'Manage classes, subjects, grading and registration in School settings. Return to Profile for backups, audit logs or another tour.',
    },
  ],
};

import type { ScrollView } from 'react-native';

export interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TourStatus =
  | 'loading'
  | 'unseen'
  | 'started'
  | 'dismissed'
  | 'complete'
  | 'skipped';

interface TourState {
  active: boolean;
  role: UserRole | null;
  stepIndex: number;
  activeStepIndex: number;
  originRoute: string | null;
  tourStatus: TourStatus;
  targets: Record<string, TargetRect>;
  accountScopeKey: string | null;
  activeScrollRef: React.RefObject<ScrollView> | null;
  activeScrollOffset: number;

  hydrateForAccount: (schoolCode: string, role: UserRole, username: string) => Promise<void>;
  startTour: (role: UserRole, originRoute: string) => void;
  nextStep: () => void;
  prevStep: () => void;
  endTour: (completed: boolean) => Promise<string | null>;
  dismissInvite: () => Promise<void>;
  registerTarget: (id: string, rect: TargetRect) => void;
  unregisterTarget: (id: string) => void;
  registerScrollRef: (ref: React.RefObject<ScrollView> | null, initialOffset?: number) => void;
  updateScrollOffset: (y: number) => void;
}

export const useTourStore = create<TourState>((set, get) => ({
  active: false,
  role: null,
  stepIndex: 0,
  activeStepIndex: 0,
  originRoute: null,
  tourStatus: 'loading',
  targets: {},
  accountScopeKey: null,
  activeScrollRef: null,
  activeScrollOffset: 0,

  hydrateForAccount: async (schoolCode, role, username) => {
    const scopeKey = `${schoolCode}|${role}|${username}`;
    if (get().accountScopeKey !== scopeKey) {
      set({ tourStatus: 'loading', accountScopeKey: scopeKey });
    }
    const key = scopedPrefKey('tour', schoolCode, role, username);
    try {
      const saved = await AsyncStorage.getItem(key);
      const status: TourStatus =
        saved === 'started' || saved === 'dismissed' || saved === 'complete' || saved === 'skipped'
          ? saved
          : 'unseen';
      if (get().accountScopeKey === scopeKey) {
        set({ tourStatus: status, accountScopeKey: scopeKey });
      }
    } catch {
      if (get().accountScopeKey === scopeKey) {
        set({ tourStatus: 'unseen', accountScopeKey: scopeKey });
      }
    }
  },

  startTour: (role, originRoute) => {
    set({
      active: true,
      role,
      stepIndex: 0,
      activeStepIndex: 0,
      originRoute,
      tourStatus: 'started',
    });
    const scope = get().accountScopeKey;
    if (scope) {
      const [s, r, u] = scope.split('|') as [string, UserRole, string];
      AsyncStorage.setItem(scopedPrefKey('tour', s, r, u), 'started').catch(() => {});
    }
  },

  nextStep: () => {
    const { role, stepIndex } = get();
    if (!role) return;
    const total = TOUR_STEPS_BY_ROLE[role].length;
    if (stepIndex + 1 < total) {
      const next = stepIndex + 1;
      set({ stepIndex: next, activeStepIndex: next });
    }
  },

  prevStep: () => {
    const { stepIndex } = get();
    if (stepIndex > 0) {
      const prev = stepIndex - 1;
      set({ stepIndex: prev, activeStepIndex: prev });
    }
  },

  endTour: async (completed) => {
    const origin = get().originRoute;
    const nextStatus: TourStatus = completed ? 'complete' : 'skipped';
    set({
      active: false,
      stepIndex: 0,
      activeStepIndex: 0,
      originRoute: null,
      tourStatus: nextStatus,
    });
    const scope = get().accountScopeKey;
    if (scope) {
      const [s, r, u] = scope.split('|') as [string, UserRole, string];
      await AsyncStorage.setItem(scopedPrefKey('tour', s, r, u), nextStatus).catch(() => {});
    }
    return origin;
  },

  dismissInvite: async () => {
    set({ tourStatus: 'dismissed' });
    const scope = get().accountScopeKey;
    if (scope) {
      const [s, r, u] = scope.split('|') as [string, UserRole, string];
      await AsyncStorage.setItem(scopedPrefKey('tour', s, r, u), 'dismissed').catch(() => {});
    }
  },

  registerTarget: (id, rect) =>
    set((s) => {
      const prev = s.targets[id];
      if (
        prev &&
        Math.abs(prev.x - rect.x) < 0.5 &&
        Math.abs(prev.y - rect.y) < 0.5 &&
        Math.abs(prev.width - rect.width) < 0.5 &&
        Math.abs(prev.height - rect.height) < 0.5
      ) {
        return s;
      }
      return {
        targets: { ...s.targets, [id]: rect },
      };
    }),

  unregisterTarget: (id) =>
    set((s) => {
      if (!(id in s.targets)) return s;
      const next = { ...s.targets };
      delete next[id];
      return { targets: next };
    }),

  registerScrollRef: (ref, initialOffset = 0) =>
    set({
      activeScrollRef: ref,
      activeScrollOffset: initialOffset,
    }),

  updateScrollOffset: (y) => {
    // Mutate state field in-place when tour is inactive so normal 60fps scrolling triggers zero Zustand notifications
    if (get().active) {
      set({ activeScrollOffset: y });
    } else {
      (get() as { activeScrollOffset: number }).activeScrollOffset = y;
    }
  },
}));
