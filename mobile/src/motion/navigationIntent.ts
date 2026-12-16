import { create } from 'zustand';

export type NavIntent =
  | 'push'
  | 'back'
  | 'tab'
  | 'boot'
  | 'login'
  | 'copilot-library'
  | 'copilot-toolbox'
  | 'still';

export interface MeasuredRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BridgeSnapshot {
  id: number;
  from: 'intro' | 'school' | 'login';
  to: 'school' | 'login' | 'home';
  rect: MeasuredRect;
  pivotY?: number;
  chapter?: number;
  dataUrl?: string;
  isDark: boolean;
  createdAt: number;
}

interface MotionNavState {
  intent: NavIntent;
  intentNonce: number;
  consumedNonce: number;
  tabDirection: -1 | 0 | 1;
  bootComplete: boolean;
  /** Latest measured screen-relative rects for ArtworkBridge & LaunchOverlay targets */
  anchors: Record<string, MeasuredRect>;
  /** Saved scroll offsets per pathname for Back restoration */
  scrollOffsets: Record<string, number>;
  /** Active departing artwork waiting for destination anchor to animate over 730ms Bridge */
  pendingBridge: BridgeSnapshot | null;

  setIntent: (intent: NavIntent, tabDirection?: -1 | 0 | 1) => void;
  consumeIntent: (nonce: number) => void;
  markBootComplete: () => void;
  registerAnchor: (key: string, rect: MeasuredRect) => void;
  clearAnchors: () => void;
  saveScrollOffset: (path: string, y: number) => void;
  getScrollOffset: (path: string) => number;
  startBridge: (snap: Omit<BridgeSnapshot, 'id' | 'createdAt'>) => void;
  clearBridge: (id?: number) => void;
}

let nextBridgeId = 1;

export const useMotionNavStore = create<MotionNavState>((set, get) => ({
  intent: 'still',
  intentNonce: 0,
  consumedNonce: 0,
  tabDirection: 0,
  bootComplete: false,
  anchors: {},
  scrollOffsets: {},
  pendingBridge: null,

  setIntent: (intent, tabDirection = 0) =>
    set((s) => ({
      intent,
      tabDirection,
      intentNonce: s.intentNonce + 1,
    })),

  consumeIntent: (nonce) => {
    // Mutate consumedNonce quietly so consuming an intent during focus never triggers redundant store re-renders
    if (nonce > get().consumedNonce) {
      (get() as { consumedNonce: number }).consumedNonce = nonce;
    }
  },

  markBootComplete: () => set({ bootComplete: true }),

  registerAnchor: (key, rect) =>
    set((s) => {
      const prev = s.anchors[key];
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
        anchors: {
          ...s.anchors,
          [key]: rect,
        },
      };
    }),

  clearAnchors: () => set({ anchors: {} }),

  saveScrollOffset: (path, y) => {
    // Mutate map directly without causing React re-renders on every scroll tick
    get().scrollOffsets[path] = y;
  },

  getScrollOffset: (path) => get().scrollOffsets[path] ?? 0,

  startBridge: (snap) =>
    set({
      pendingBridge: {
        ...snap,
        id: nextBridgeId++,
        createdAt: Date.now(),
      },
    }),

  clearBridge: (id) =>
    set((s) => {
      if (id !== undefined && s.pendingBridge && s.pendingBridge.id !== id) {
        return s;
      }
      return { pendingBridge: null };
    }),
}));

export function setNextNavIntent(intent: NavIntent, tabDirection: -1 | 0 | 1 = 0): void {
  useMotionNavStore.getState().setIntent(intent, tabDirection);
}
