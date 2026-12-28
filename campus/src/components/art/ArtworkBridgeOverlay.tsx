import React, { useLayoutEffect, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import {
  BridgeSnapshot,
  bridgeTarget,
  useMotionNavStore,
} from '../../motion/navigationIntent';
import {
  EASE_BRIDGE,
  sampleOffsets,
  V11_DURATIONS,
} from '../../motion/v11Motion';
import { Icon } from '../ui/Icon';
import { ParticleUniverse } from './ParticleUniverse';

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
 * One keyed flight owns one animation and one safety timer. A late
 * callback from a previous route cannot clear the next artwork bridge.
 */
export function ArtworkBridgeOverlay() {
  const { reduceMotion, isAppActive } = useTheme();
  const pending = useMotionNavStore((s) => s.pendingBridge);
  const clearBridge = useMotionNavStore((s) => s.clearBridge);
  const skip = reduceMotion || !isAppActive;

  useLayoutEffect(() => {
    if (pending && skip) clearBridge(pending.id);
  }, [pending, skip, clearBridge]);

  if (!pending || skip) return null;
  return <ArtworkFlight key={pending.id} activeSnap={pending} />;
}

function ArtworkFlight({ activeSnap }: { activeSnap: BridgeSnapshot }) {
  const target = useMotionNavStore((s) => s.anchors[bridgeTarget(activeSnap.to)]);
  const clearBridge = useMotionNavStore((s) => s.clearBridge);
  const progress = useSharedValue(0);
  const dxSV = useSharedValue(0);
  const dySV = useSharedValue(0);
  const ready = !!target;

  // Wait briefly for onLayout rather than animating to a guessed coordinate.
  // A newly measured target can refine the endpoint without restarting time.
  useLayoutEffect(() => {
    if (!target) return;
    const { rect, pivotY } = activeSnap;
    dxSV.value = target.x + target.width / 2 - (rect.x + rect.width / 2);
    dySV.value = target.y + target.height / 2 - (pivotY ?? rect.y + rect.height / 2);
  }, [activeSnap, target, dxSV, dySV]);

  useLayoutEffect(() => {
    const finish = () => clearBridge(activeSnap.id);
    if (!ready) {
      const deadline = setTimeout(finish, 200);
      return () => clearTimeout(deadline);
    }
    progress.value = 0;
    progress.value = withTiming(
      1,
      { duration: V11_DURATIONS.bridge, easing: EASE_BRIDGE },
      (done) => {
        if (done) runOnJS(finish)();
      }
    );
    const timer = setTimeout(finish, V11_DURATIONS.bridge + 180);
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [activeSnap.id, clearBridge, ready, progress]);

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

  const { rect } = activeSnap;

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
        {activeSnap.dataUrl ? (
          <Image
            source={{ uri: activeSnap.dataUrl }}
            style={{ width: rect.width, height: rect.height }}
            resizeMode="contain"
          />
        ) : activeSnap.from === 'intro' ? (
          <ParticleUniverse
            chapter={activeSnap.chapter ?? 5}
            width={rect.width}
            height={rect.height}
            paused
          />
        ) : (
          <StaticGateClone
            variant={activeSnap.from}
            isDark={activeSnap.isDark}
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
