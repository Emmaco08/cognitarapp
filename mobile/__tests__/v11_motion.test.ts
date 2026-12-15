import {
  computeStaggerDelay,
  EASE_BRIDGE,
  EASE_BROWSER,
  EASE_CSS,
  EASE_IN,
  EASE_IN_OUT,
  EASE_JS,
  EASE_OUT,
  EASE_PLANE_LAUNCH,
  EASE_SHEET_EXIT,
  sampleOffsets,
  STAGGER_PRESETS,
  V11_DURATIONS,
} from '../src/motion/v11Motion';
import { setNextNavIntent, useMotionNavStore } from '../src/motion/navigationIntent';

describe('V11 Motion Engine (appmotion.md contract)', () => {
  test('all 9 V11 bezier curves match exact control points from appmotion.md', () => {
    expect(EASE_JS).toEqual({ x1: 0.18, y1: 0.84, x2: 0.22, y2: 1 });
    expect(EASE_CSS).toEqual({ x1: 0.2, y1: 0.85, x2: 0.23, y2: 1 });
    expect(EASE_BRIDGE).toEqual({ x1: 0.36, y1: 0.02, x2: 0.15, y2: 1 });
    expect(EASE_SHEET_EXIT).toEqual({ x1: 0.45, y1: 0, x2: 0.8, y2: 0.4 });
    expect(EASE_BROWSER).toEqual({ x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 });
    expect(EASE_IN_OUT).toEqual({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
    expect(EASE_OUT).toEqual({ x1: 0, y1: 0, x2: 0.58, y2: 1 });
    expect(EASE_IN).toEqual({ x1: 0.42, y1: 0, x2: 1, y2: 1 });
    expect(EASE_PLANE_LAUNCH).toEqual({ x1: 0.17, y1: 0.79, x2: 0.25, y2: 1 });
  });

  test('key V11 durations match appmotion.md & transitions.md', () => {
    expect(V11_DURATIONS.page).toBe(375);
    expect(V11_DURATIONS.topTitle).toBe(460);
    expect(V11_DURATIONS.navIndicator).toBe(420);
    expect(V11_DURATIONS.navIconPop).toBe(320);
    expect(V11_DURATIONS.press).toBe(210);
    expect(V11_DURATIONS.pressScale).toBe(0.954);
    expect(V11_DURATIONS.sheetPresent).toBe(550);
    expect(V11_DURATIONS.sheetDismiss).toBe(210);
    expect(V11_DURATIONS.sheetDragThreshold).toBe(75);
    expect(V11_DURATIONS.bridge).toBe(730);
    expect(V11_DURATIONS.toastDuration).toBe(2450);
    expect(V11_DURATIONS.examToastDuration).toBe(3400);
    expect(V11_DURATIONS.copilotWelcome).toBe(660);
    expect(V11_DURATIONS.copilotCloudIn).toBe(1000);
    expect(V11_DURATIONS.copilotBubbleFly).toBe(490);
    expect(V11_DURATIONS.copilotCanvasFly).toBe(590);
    expect(V11_DURATIONS.copilotHoldMs).toBe(450);
    expect(V11_DURATIONS.copilotContextMenu).toBe(310);
  });

  test('sampleOffsets accurately interpolates WAAPI single-clock offset tracks', () => {
    // M019/M020 avatar pop: 0 -> 0.56 -> 0.70: 1.07 -> 1: 1.0
    const offsets = [0, 0.7, 1];
    const scales = [0.56, 1.07, 1];

    expect(sampleOffsets(-0.2, offsets, scales)).toBe(0.56);
    expect(sampleOffsets(0, offsets, scales)).toBe(0.56);
    expect(sampleOffsets(0.35, offsets, scales)).toBeCloseTo(0.815, 5);
    expect(sampleOffsets(0.7, offsets, scales)).toBe(1.07);
    expect(sampleOffsets(0.85, offsets, scales)).toBeCloseTo(1.035, 5);
    expect(sampleOffsets(1, offsets, scales)).toBe(1);
    expect(sampleOffsets(1.5, offsets, scales)).toBe(1);
  });

  test('computeStaggerDelay honors V11 stagger presets and item caps', () => {
    // Scroll: 0 + 32i, cap 10
    expect(computeStaggerDelay('scroll', 0)).toBe(0);
    expect(computeStaggerDelay('scroll', 9)).toBe(288);
    expect(computeStaggerDelay('scroll', 10)).toBeNull();

    // Student: 65 + 55i, cap 12
    expect(computeStaggerDelay('student', 0)).toBe(65);
    expect(computeStaggerDelay('student', 11)).toBe(670);
    expect(computeStaggerDelay('student', 12)).toBeNull();

    // Teacher: 40 + 36i, cap 11
    expect(computeStaggerDelay('teacher', 0)).toBe(40);
    expect(computeStaggerDelay('teacher', 10)).toBe(400);
    expect(computeStaggerDelay('teacher', 11)).toBeNull();
    expect(STAGGER_PRESETS.teacher.scale).toBe(0.98);

    // Admin: 0 + 38i, cap 13
    expect(computeStaggerDelay('admin', 0)).toBe(0);
    expect(computeStaggerDelay('admin', 12)).toBe(456);
    expect(computeStaggerDelay('admin', 13)).toBeNull();
    expect(STAGGER_PRESETS.admin.scale).toBe(0.975);

    // Copilot row clamps at min(i, 10) * 38 instead of returning null
    expect(computeStaggerDelay('copilotRow', 0)).toBe(0);
    expect(computeStaggerDelay('copilotRow', 10)).toBe(380);
    expect(computeStaggerDelay('copilotRow', 25)).toBe(380);

    // Gate vs Gate Boot
    expect(computeStaggerDelay('gate', 0)).toBe(175);
    expect(computeStaggerDelay('gate', 2)).toBe(263);
    expect(computeStaggerDelay('gateBoot', 0)).toBe(1210);
    expect(computeStaggerDelay('gateBoot', 2)).toBe(1298);
  });

  test('navigationIntent store tracks intents, scroll offsets, anchors, and bridge snapshots', () => {
    const store = useMotionNavStore.getState();
    setNextNavIntent('push');
    expect(useMotionNavStore.getState().intent).toBe('push');
    const prevNonce = useMotionNavStore.getState().intentNonce;
    setNextNavIntent('push');
    expect(useMotionNavStore.getState().intentNonce).toBe(prevNonce + 1);

    // Scroll offsets persist per path
    store.saveScrollOffset('/(student)/(tabs)/home', 412);
    expect(store.getScrollOffset('/(student)/(tabs)/home')).toBe(412);
    expect(store.getScrollOffset('/(student)/(tabs)/exams')).toBe(0);

    // Anchor registry deduplicates sub-pixel jitter
    store.registerAnchor('dashAvatar', { x: 20, y: 64, width: 44, height: 44 });
    const firstAnchors = useMotionNavStore.getState().anchors;
    store.registerAnchor('dashAvatar', { x: 20.1, y: 64.2, width: 44, height: 44 });
    expect(useMotionNavStore.getState().anchors).toBe(firstAnchors);

    // Artwork bridge start & clear by id
    store.startBridge({
      from: 'intro',
      to: 'school',
      rect: { x: 0, y: 120, width: 390, height: 390 },
      chapter: 0,
      isDark: false,
    });
    const snap = useMotionNavStore.getState().pendingBridge;
    expect(snap).not.toBeNull();
    expect(snap?.from).toBe('intro');
    store.clearBridge((snap?.id ?? 0) + 99);
    expect(useMotionNavStore.getState().pendingBridge).not.toBeNull();
    store.clearBridge(snap?.id);
    expect(useMotionNavStore.getState().pendingBridge).toBeNull();
  });
});
