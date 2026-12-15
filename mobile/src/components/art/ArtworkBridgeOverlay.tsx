import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import {
  BridgeSnapshot,
  MeasuredRect,
  useMotionNavStore,
} from '../../motion/navigationIntent';
import {
  EASE_BRIDGE,
  sampleOffsets,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { Icon } from '../ui/Icon';
import { ParticleUniverse } from './ParticleUniverse';

function targetAnchorKey(to: BridgeSnapshot['to']): string {
  if (to === 'home') return 'dashAvatar';
  return `gateSeal:${to}`;
}

/**
 * Static clone of the departing GateArt SVG + medallion badge for school <-> login <-> home bridge.
 */
function StaticGateClone({
  variant,
  isDark,
  width,
  height,
}: {
  variant: 'school' | 'login';
  isDark: boolean;
  width: number;
  height: number;
}) {
  const isLogin = variant === 'login';
  const ink = isDark ? '#f8f8f8' : '#121212';
  const paper = isDark ? '#141414' : '#ffffff';

  const paths = useMemo(() => {
    if (isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => {
      const x = 8 + 4.8 * i;
      const y = 16 + 1.6 * i;
      const w = 170 - x;
      const cy = y + w * 0.46;
      const d = `M${x.toFixed(1)} 149 V${cy.toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(1)} 170 ${y.toFixed(1)} T${(340 - x).toFixed(1)} ${cy.toFixed(1)} V149`;
      const opacity = 0.28 + 0.64 * (0.5 + 0.5 * Math.sin(i * 0.27));
      return { key: i, d, opacity };
    });
  }, [isLogin]);

  const ellipses = useMemo(() => {
    if (!isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => ({
      key: i,
      rx: 56 + i * 0.6,
      ry: 23 + i * 0.92,
      angle: i * 6.3,
      opacity: 0.24 + 0.62 * (0.5 + 0.5 * Math.cos(i * 0.28)),
    }));
  }, [isLogin]);

  const badgeSize = height < 120 ? 44 : 57;

  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 340 164"
        preserveAspectRatio="xMidYMid meet"
      >
        {isLogin
          ? ellipses.map((e) => (
              <Ellipse
                key={e.key}
                cx={170}
                cy={82}
                rx={e.rx}
                ry={e.ry}
                rotation={e.angle}
                origin="170, 82"
                fill="none"
                stroke={ink}
                strokeWidth={0.88}
                strokeOpacity={e.opacity}
                strokeLinecap="round"
              />
            ))
          : paths.map((p) => (
              <Path
                key={p.key}
                d={p.d}
                fill="none"
                stroke={ink}
                strokeWidth={0.88}
                strokeOpacity={p.opacity}
                strokeLinecap="round"
              />
            ))}
      </Svg>
      <View
        style={{
          position: 'absolute',
          width: badgeSize + 10,
          height: badgeSize + 10,
          borderRadius: (badgeSize + 10) / 2,
          backgroundColor: paper,
          alignItems: 'center',
          justifyContent: 'center',
          top: isLogin ? undefined : '63%',
        }}
      >
        <View
          style={{
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: ink,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={isLogin ? 'user' : 'grad'} size={27} color={paper} />
        </View>
      </View>
    </View>
  );
}

/**
 * Exact V11 `artworkExit` (experience.js lines 104-135, appmotion.md lines 107-109):
 * Carries the departing Intro particle field or GateArt smoothly to the measured
 * destination Gate seal or Home avatar over 730ms Bridge curve:
 *   translate(dx, dy) rotate(-28deg) scale(0.14), opacity 1 -> 0.62 @ 0.53 -> 0.
 */
export function ArtworkBridgeOverlay() {
  const { reduceMotion } = useTheme();
  const pendingBridge = useMotionNavStore((s) => s.pendingBridge);
  const anchors = useMotionNavStore((s) => s.anchors);
  const clearBridge = useMotionNavStore((s) => s.clearBridge);

  const [active, setActive] = useState<{
    snap: BridgeSnapshot;
    dx: number;
    dy: number;
  } | null>(null);

  const startedIdRef = useRef<number>(0);
  const progress = useSharedValue(0);
  const dxSV = useSharedValue(0);
  const dySV = useSharedValue(0);

  useEffect(() => {
    if (!pendingBridge) return;
    if (reduceMotion) {
      clearBridge(pendingBridge.id);
      return;
    }
    if (startedIdRef.current === pendingBridge.id) return;

    const anchorKey = targetAnchorKey(pendingBridge.to);
    const dest: MeasuredRect | undefined = anchors[anchorKey];

    // Wait briefly for destination layout to measure its seal/avatar before launching
    if (!dest) {
      const timeout = setTimeout(() => {
        if (startedIdRef.current !== pendingBridge.id) {
          clearBridge(pendingBridge.id);
        }
      }, 420);
      return () => clearTimeout(timeout);
    }

    startedIdRef.current = pendingBridge.id;
    const startCx = pendingBridge.rect.x + pendingBridge.rect.width * 0.5;
    const startCy =
      pendingBridge.pivotY ?? pendingBridge.rect.y + pendingBridge.rect.height * 0.5;
    const destCx = dest.x + dest.width * 0.5;
    const destCy = dest.y + dest.height * 0.5;

    const dx = destCx - startCx;
    const dy = destCy - startCy;

    dxSV.value = dx;
    dySV.value = dy;
    progress.value = 0;
    setActive({ snap: pendingBridge, dx, dy });

    const bridgeId = pendingBridge.id;
    const finish = () => {
      setActive((cur) => (cur?.snap.id === bridgeId ? null : cur));
      clearBridge(bridgeId);
    };

    progress.value = withTiming(
      1,
      { duration: V11_DURATIONS.bridge, easing: EASE_BRIDGE },
      (done) => {
        if (done) runOnJS(finish)();
      }
    );

    const safety = setTimeout(finish, V11_DURATIONS.bridge + 180);
    return () => clearTimeout(safety);
  }, [pendingBridge, anchors, reduceMotion, clearBridge, progress, dxSV, dySV]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const op = sampleOffsets(p, [0, 0.53, 1], [1, 0.62, 0]);
    const sc = 1 + (0.14 - 1) * p;
    const rot = -28 * p;
    return {
      opacity: op,
      transform: [
        { translateX: dxSV.value * p },
        { translateY: dySV.value * p },
        { rotate: `${rot}deg` },
        { scale: sc },
      ],
    };
  });

  if (!active || reduceMotion) return null;

  const { snap } = active;
  const { rect } = snap;

  return (
    <View style={styles.layer} pointerEvents="none">
      <Animated.View
        style={[
          styles.visual,
          {
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
          },
          animStyle,
        ]}
      >
        {snap.dataUrl ? (
          <Image
            source={{ uri: snap.dataUrl }}
            style={{ width: rect.width, height: rect.height }}
            resizeMode="contain"
          />
        ) : snap.from === 'intro' ? (
          <ParticleUniverse
            chapter={snap.chapter ?? 5}
            width={rect.width}
            height={rect.height}
            paused
          />
        ) : (
          <StaticGateClone
            variant={snap.from}
            isDark={snap.isDark}
            width={rect.width}
            height={rect.height}
          />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 115,
    overflow: 'hidden',
  },
  visual: {
    position: 'absolute',
  },
});
