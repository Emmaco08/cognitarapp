import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../../stores/authStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { setNextNavIntent, useMotionNavStore, type MeasuredRect } from '../../motion/navigationIntent';
import { CompassIcon } from '../art/SignatureMotif';
import { Icon } from '../ui/Icon';
import { adminTourScope, useAdminTourSession } from './adminTourSession';
import { ADMIN_TABS_TOUR, adminTourAnchor, adminTourIndex, coachmarkPosition, measuredSpot } from './adminTourGeometry';

const APath = Animated.createAnimatedComponent(Path);
const ARect = Animated.createAnimatedComponent(Rect);
const EASE = Easing.bezier(0.21, 0.78, 0.24, 1);
const TIMING = { duration: 315, easing: EASE };
const HOME = '/(admin)/(tabs)/home' as const;
const seenScopes = new Set<string>();
type Panel = 'off' | 'welcome' | 'guide' | 'closing';

export function AdminNavTourReplay() {
  const user = useAuthStore((s) => s.user);
  const { colors } = useTheme();
  const router = useRouter();
  const request = useAdminTourSession((s) => s.requestReplay);
  if (user?.role !== 'admin') return null;
  return (
    <Pressable
      testID="tour-replay"
      accessibilityRole="button"
      accessibilityLabel="App tour, overview of five admin tabs"
      onPress={() => {
        request(adminTourScope(user.school_code, user.username));
        setNextNavIntent('tab', -1);
        router.navigate(HOME);
      }}
      style={({ pressed }) => [styles.replay, { borderColor: colors.rule, backgroundColor: colors.paper, opacity: pressed ? 0.68 : 1 }]}
    >
      <CompassIcon />
      <View style={styles.replayCopy}>
        <Text style={[styles.replayTitle, { color: colors.ink }]}>App tour</Text>
        <Text style={[styles.replayNote, { color: colors.muted }]}>Overview of your five tabs</Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.ink} />
    </Pressable>
  );
}

export function AdminNavTour({ school, username, ready }: { school: string; username: string; ready: boolean }) {
  const scope = adminTourScope(school, username);
  return <TourForAccount key={scope} scope={scope} ready={ready} />;
}

function TourForAccount({ scope, ready }: { scope: string; ready: boolean }) {
  const { isDark, width, height, reduceMotion } = useTheme();
  const router = useRouter();
  const segments: readonly string[] = useSegments();
  const inTabs = segments[0] === '(admin)' && segments[1] === '(tabs)' && segments.length === 3;
  const index = inTabs ? adminTourIndex(segments[2]) : -1;
  const tab = ADMIN_TABS_TOUR[index];
  const anchor = useMotionNavStore((s) => tab ? s.anchors[adminTourAnchor(tab.name)] : undefined);
  const replay = useAdminTourSession((s) => s.replayScope === scope);
  const [canAutoOpen, setCanAutoOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>('off');
  const [keyboard, setKeyboard] = useState(false);
  const [frame, setFrame] = useState<MeasuredRect | null>(null);
  const [cardHeight, setCardHeight] = useState(182);
  const [completed, setCompleted] = useState(false);
  const root = useRef<View>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const initialGeometry = useRef(false);
  const prior = useRef(-1);
  const closingFromWelcome = useRef(false);
  const prevVisible = useRef(false);
  const insets = useSafeAreaInsets();

  const measureFrame = useCallback(() => {
    root.current?.measureInWindow((x, y, w, h) => {
      if (w < 40 || h < 100) return;
      setFrame((p) => p && [x-p.x, y-p.y, w-p.width, h-p.height].every((d) => Math.abs(d) < 0.6)
        ? p : { x, y, width: w, height: h });
    });
  }, []);
  useEffect(() => {
    const id = requestAnimationFrame(measureFrame);
    return () => cancelAnimationFrame(id);
  }, [measureFrame, width, height, ready, inTabs]);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(scope)
      .then((saved) => {
        if (!cancelled) setCanAutoOpen(saved === null && !seenScopes.has(scope));
      })
      .catch(() => {
        // An unreadable preference never repeatedly interrupts someone’s work.
      });
    return () => { cancelled = true; };
  }, [scope]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove(); hide.remove(); clearTimeout(closeTimer.current); clearTimeout(toastTimer.current);
    };
  }, []);

  const spot = frame && anchor && tab ? measuredSpot(tab.name, anchor, frame) : null;
  const valid = Boolean(spot);
  useEffect(() => {
    if (!ready || index !== 0 || keyboard || !valid || panel !== 'off') return;
    if (!replay && (!canAutoOpen || seenScopes.has(scope))) return;
    // Claim immediately, even if they sign out or kill the app while the welcome is open.
    // A deliberate replay remains available. The preference is scoped per admin and school.
    seenScopes.add(scope);
    if (replay) useAdminTourSession.getState().clearReplay(scope);
    void AsyncStorage.setItem(scope, 'seen').catch(() => {});
    setCanAutoOpen(false);
    setPanel('welcome');
  }, [ready, index, keyboard, valid, panel, replay, canAutoOpen, scope]);

  const welcome = panel === 'welcome' || (panel === 'closing' && closingFromWelcome.current);
  const heading = welcome ? 'A quick look around' : tab?.title ?? '';
  const description = welcome ? 'Five tabs, one workspace. See what each one is for.' : tab?.body ?? '';
  const shown = ready && panel !== 'off' && !keyboard && index >= 0 && valid && !!frame;
  const place = shown && frame && spot ? coachmarkPosition(frame, spot, cardHeight, welcome) : null;
  const focusKind = !welcome && panel !== 'off';

  const overlay = useSharedValue(0);
  const panelIn = useSharedValue(0);
  const contentPos = useSharedValue(1);
  const contentDirection = useSharedValue(1);
  const x = useSharedValue(0), y = useSharedValue(0), w = useSharedValue(0), h = useSharedValue(0), radius = useSharedValue(0);
  const cardX = useSharedValue(0), cardY = useSharedValue(0);
  const halo = useSharedValue(0);
  const drawer = useSharedValue(0);
  const visibleX = spot?.x, visibleY = spot?.y, visibleW = spot?.width, visibleH = spot?.height, visibleR = spot?.radius;
  const coachX = place?.x, coachY = place?.y;
  useEffect(() => {
    if (!shown || coachX === undefined || coachY === undefined || visibleX === undefined || visibleY === undefined ||
        visibleW === undefined || visibleH === undefined || visibleR === undefined) {
      if (!shown) {
        prevVisible.current = false;
        initialGeometry.current = false;
      }
      return;
    }
    const first = !prevVisible.current;
    prevVisible.current = true;
    const tween = (n: number) => reduceMotion ? n : withTiming(n, TIMING);
    if (!initialGeometry.current || reduceMotion) {
      cardX.value = coachX;
      cardY.value = coachY;
      initialGeometry.current = true;
    } else {
      cardX.value = tween(coachX); cardY.value = tween(coachY);
    }

    const closing = panel === 'closing';
    overlay.value = reduceMotion ? (closing ? 0 : 1) : withTiming(closing ? 0 : 1, { duration: closing ? 190 : 270, easing: EASE });
    if (first || closing) {
      panelIn.value = reduceMotion ? 1 : withTiming(closing ? 0 : 1, { duration: closing ? 190 : 330, easing: EASE });
    }
    if (!focusKind) {
      x.value = visibleX + visibleW / 2; y.value = visibleY + visibleH / 2; w.value = 0; h.value = 0; radius.value = 0;
      return;
    }
    x.value = tween(visibleX); y.value = tween(visibleY); w.value = tween(visibleW); h.value = tween(visibleH); radius.value = tween(visibleR);
  }, [shown, coachX, coachY, visibleX, visibleY, visibleW, visibleH, visibleR, reduceMotion, focusKind, panel,
    cardX, cardY, overlay, panelIn, x, y, w, h, radius]);

  useEffect(() => {
    cancelAnimation(halo);
    halo.value = 0;
    if (!shown || panel !== 'guide') return;
    if (!reduceMotion) {
      contentDirection.value = prior.current > index ? -1 : 1;
      contentPos.value = 0;
      contentPos.value = withDelay(20, withTiming(1, { duration: 265, easing: EASE }));
      if (index === 2) halo.value = withDelay(310, withSequence(withTiming(1, { duration: 70 }), withTiming(0, { duration: 330, easing: EASE })));
    } else contentPos.value = 1;
    prior.current = index;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(`Step ${index + 1} of five. ${heading}. ${description}`, { queue: true });
    return () => cancelAnimation(halo);
  }, [shown, panel, index, reduceMotion, heading, description, contentDirection, contentPos, halo]);

  const go = (next: number) => {
    const destination = ADMIN_TABS_TOUR[next];
    if (!destination || next === index) return;
    setNextNavIntent('tab', next < index ? -1 : 1);
    router.navigate(`/(admin)/(tabs)/${destination.name}`);
  };
  const close = useCallback((done: boolean) => {
    clearTimeout(closeTimer.current);
    clearTimeout(toastTimer.current);
    const finish = () => {
      setPanel('off');
      if (!done) return;
      drawer.value = 0;
      setCompleted(true);
      drawer.value = reduceMotion ? 1 : withTiming(1, { duration: 220, easing: EASE });
      toastTimer.current = setTimeout(() => {
        if (!reduceMotion) drawer.value = withTiming(0, { duration: 160, easing: EASE });
        closeTimer.current = setTimeout(() => setCompleted(false), reduceMotion ? 0 : 170);
      }, 1950);
    };
    if (reduceMotion) finish();
    else {
      closingFromWelcome.current = panel === 'welcome';
      setPanel('closing');
      closeTimer.current = setTimeout(finish, 200);
    }
  }, [drawer, reduceMotion, panel]);

  useEffect(() => {
    if (!shown || panel === 'closing') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(false); return true; });
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close(false); } };
    if (Platform.OS === 'web') document.addEventListener('keydown', escape);
    return () => {
      back.remove();
      if (Platform.OS === 'web') document.removeEventListener('keydown', escape);
    };
  }, [shown, panel, close]);
  const shadeStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: panelIn.value,
    transform: [{ translateX: cardX.value }, { translateY: cardY.value + (1 - panelIn.value) * 16 }],
  }));
  const copyStyle = useAnimatedStyle(() => ({
    opacity: .2 + .8 * contentPos.value,
    transform: [{ translateX: (1 - contentPos.value) * contentDirection.value * 10 }, { translateY: (1 - contentPos.value) * 5 }],
  }));
  const tipStyle = useAnimatedStyle(() => {
    const distance = x.value + w.value / 2 - cardX.value;
    const size = Math.min(288, (frame?.width ?? 320) - 24);
    return { left: Math.max(19, Math.min(size - 19, distance)) - 5 };
  }, [frame?.width]);
  const toastStyle = useAnimatedStyle(() => ({ opacity: drawer.value, transform: [{ translateY: (1 - drawer.value) * 7 }] }));
  const outline = useAnimatedProps(() => ({
    x: x.value, y: y.value, width: w.value, height: h.value, rx: radius.value, opacity: w.value > 0 ? 1 : 0,
  }));
  const haloShape = useAnimatedProps(() => {
    const grow = 5 + 4 * (1 - halo.value);
    return { x: x.value-grow, y: y.value-grow, width: w.value+2*grow, height: h.value+2*grow, rx: radius.value+grow, opacity: halo.value*.34 };
  });
  const canvasWidth = frame?.width ?? 0;
  const canvasHeight = frame?.height ?? 0;
  const mask = useAnimatedProps(() => ({
    d: `M0 0H${canvasWidth}V${canvasHeight}H0Z` + hole(x.value, y.value, w.value, h.value, radius.value),
  }), [canvasWidth, canvasHeight]);

  const paper = isDark ? '#202020' : '#fdfdfd';
  const ink = isDark ? '#f8f8f8' : '#151515';
  const muted = isDark ? '#cfcfcf' : '#555555';
  const edge = isDark ? '#555555' : '#d6d6d6';
  const line = isDark ? '#484848' : '#e8e8e8';
  const cta = isDark ? '#f8f8f8' : '#191919';
  const ctaInk = isDark ? '#151515' : '#ffffff';
  const ending = panel === 'closing';
  const last = index === ADMIN_TABS_TOUR.length - 1;
  return (
    <View pointerEvents="box-none" collapsable={false} ref={root} onLayout={measureFrame} style={styles.overlay}>
      {shown && frame && place && (
        <>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shadeStyle]}>
            <Svg width={frame.width} height={frame.height} accessible={false} importantForAccessibility="no-hide-descendants">
              <Defs>
                <LinearGradient id="tour-scrim" x1="0%" x2="0%" y1="0%" y2="100%">
                  <Stop offset="0" stopColor="#000000" stopOpacity={.22} />
                  <Stop offset="1" stopColor="#000000" stopOpacity={.49} />
                </LinearGradient>
              </Defs>
              <APath animatedProps={mask} fill="url(#tour-scrim)" fillRule="evenodd" />
              {focusKind && (
                <>
                  <ARect animatedProps={outline} testID={index === 2 ? 'admin-tour-copilot-ring' : undefined} fill="none" stroke="#111111" strokeWidth={5} />
                  <ARect animatedProps={outline} fill="none" stroke="#ffffff" strokeWidth={2.8} />
                  <ARect animatedProps={haloShape} fill="none" stroke="#ffffff" strokeWidth={2} />
                </>
              )}
            </Svg>
          </Animated.View>
          <Animated.View
            testID="admin-tour-card"
            pointerEvents={ending ? 'none' : 'auto'}
            onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
            style={[styles.card, { width: place.width, backgroundColor: paper, borderColor: edge }, cardStyle]}
          >
            <View style={styles.header}>
              <Text testID="admin-tour-kicker" style={[styles.kicker, { color: muted }]}>ADMIN TOUR</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Skip tour" onPress={() => close(false)} style={styles.button}>
                <Text style={[styles.subButton, { color: muted }]}>Skip</Text>
              </Pressable>
            </View>
            <View style={styles.progress} accessible={false} importantForAccessibility="no-hide-descendants">
              {ADMIN_TABS_TOUR.map((step, i) => (
                <View key={step.name} style={[styles.segment, { backgroundColor: welcome || i > index ? line : i === index ? ink : '#adadad' }]} />
              ))}
            </View>
            <Animated.View style={[styles.copy, copyStyle]}>
              <Text
                accessibilityRole="header"
                accessibilityLiveRegion={Platform.OS === 'ios' ? 'none' : 'polite'}
                accessibilityLabel={welcome ? heading : `Step ${index + 1} of five. ${heading}`}
                testID="admin-tour-heading"
                style={[styles.heading, { color: ink }]}
              >{heading}</Text>
              <Text style={[styles.description, { color: muted }]}>{description}</Text>
            </Animated.View>
            <View style={styles.footer}>
              {!welcome && index > 0 && (
                <Pressable accessibilityRole="button" onPress={() => go(index - 1)} style={styles.back}>
                  <Text style={[styles.subButton, { color: muted }]}>Back</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => welcome ? setPanel('guide') : last ? close(true) : go(index + 1)}
                style={styles.advance}
              >
                {({ pressed }) => (
                  <View style={[styles.advancePill, { backgroundColor: cta, opacity: pressed ? .82 : 1 }]}>
                    <Text style={[styles.advanceText, { color: ctaInk }]}>{welcome ? 'Start tour' : last ? 'Done' : 'Next'}</Text>
                    <Icon name={last ? 'check' : 'arrow'} size={14} color={ctaInk} />
                  </View>
                )}
              </Pressable>
            </View>
            {focusKind && <Animated.View accessible={false} pointerEvents="none" style={[styles.tip, { backgroundColor: paper, borderColor: edge }, tipStyle]} />}
          </Animated.View>
        </>
      )}
      {completed && inTabs && (
        <Animated.View pointerEvents="none" style={[styles.toastWrap, { bottom: Math.max(83, insets.bottom + 74) }, toastStyle]}>
          <View testID="admin-tour-finished" accessibilityLiveRegion="polite" style={styles.toast}>
            <Icon name="check" size={17} color="#ffffff" />
            <View>
              <Text style={styles.toastTitle}>Tour complete</Text>
              <Text style={styles.toastNote}>Replay anytime from Profile.</Text>
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function hole(x: number, y: number, w: number, h: number, radius: number) {
  'worklet';
  if (w < .5 || h < .5) return '';
  const r = Math.max(0, Math.min(w / 2, h / 2, radius));
  const right = x + w, bottom = y + h;
  return `M${x+r} ${y}H${right-r}A${r} ${r} 0 0 1 ${right} ${y+r}V${bottom-r}A${r} ${r} 0 0 1 ${right-r} ${bottom}H${x+r}A${r} ${r} 0 0 1 ${x} ${bottom-r}V${y+r}A${r} ${r} 0 0 1 ${x+r} ${y}Z`;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 85 },
  card: { position: 'absolute', top: 0, left: 0, borderRadius: 20, borderWidth: 1, paddingHorizontal: 13,
    paddingTop: 4, paddingBottom: 5, shadowColor: '#000000', shadowOpacity: .22, shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 }, elevation: 9 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { fontFamily: fonts.monoSemiBold, letterSpacing: .76, fontSize: 10 },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', height: 3, gap: 3, marginBottom: 10 },
  segment: { flex: 1, borderRadius: 2 },
  copy: { minHeight: 69 },
  heading: { fontFamily: fonts.extrabold, letterSpacing: -.85, fontSize: 23, lineHeight: 27, marginBottom: 4 },
  description: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18.2 },
  footer: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginTop: 1 },
  back: { minHeight: 44, minWidth: 44, alignItems: 'flex-start', justifyContent: 'center', paddingLeft: 3 },
  subButton: { fontFamily: fonts.bold, fontSize: 12 },
  advance: { minHeight: 44, marginLeft: 'auto', justifyContent: 'center', minWidth: 67 },
  advancePill: { minHeight: 36, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6, borderRadius: 50, paddingHorizontal: 12 },
  advanceText: { fontFamily: fonts.bold, fontSize: 12 },
  tip: { width: 10, height: 10, position: 'absolute', bottom: -6, borderBottomWidth: 1, borderRightWidth: 1, borderBottomRightRadius: 1, transform: [{ rotate: '45deg' }] },
  replay: { minHeight: 60, borderWidth: 1, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  replayCopy: { flex: 1 },
  replayTitle: { fontFamily: fonts.extrabold, fontSize: 13 },
  replayNote: { fontFamily: fonts.medium, fontSize: 12, marginTop: 3 },
  toastWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  toast: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 15, borderWidth: 1, borderColor: '#5a5a5a',
    backgroundColor: '#181818', flexDirection: 'row', gap: 10, alignItems: 'center', elevation: 7 },
  toastTitle: { fontSize: 13, fontFamily: fonts.bold, color: '#ffffff' },
  toastNote: { fontSize: 11, fontFamily: fonts.medium, color: '#dddddd', marginTop: 2 },
});
