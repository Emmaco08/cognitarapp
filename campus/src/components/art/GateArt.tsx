import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useMotionNavStore } from '../../motion/navigationIntent';
import { EASE_CSS, SealView, V11_DURATIONS } from '../../motion/v11Motion';
import { Icon } from '../ui/Icon';
import { GateArtStrokes } from './GateArtStrokes';

export interface GateArtProps {
  variant: 'school' | 'login';
  denied?: boolean;
  height?: number;
  containerRef?: React.RefObject<View>;
}

/**
 * Exact 1-to-1 port of experience.js `gateArt()`, v5.css lines 15-24, and welcome.css lines 16-19:
 * - 29 etched + breathing strokes (`GateArtStrokes` GPU Skia on Native / CSS keyframes SVG on Web)
 * - Login rotates its 29 ellipses over 27s linearly.
 * - Central seal enters via exact `seal` (`900ms CSS`, `220ms` delay) and compresses height/margins over `470ms CSS`
 *   with `420ms CSS` lock seal on `denied`.
 * - Registers measured `gateArt` and `gateSeal:<variant>` anchors for LaunchOverlay & ArtworkBridge!
 */
export function GateArt({ variant, denied = false, height, containerRef }: GateArtProps) {
  const { colors, reduceMotion, isShortHeight } = useTheme();
  const registerAnchor = useMotionNavStore((s) => s.registerAnchor);
  const isLogin = variant === 'login';

  const internalRef = useRef<View>(null);
  const boxRef = containerRef ?? internalRef;
  const sealRef = useRef<View>(null);

  const targetHeight = useMemo(() => {
    if (height != null) return height;
    if (isLogin) {
      if (denied) return isShortHeight ? 72 : 108;
      return isShortHeight ? 96 : 154;
    }
    return isShortHeight ? 136 : 202;
  }, [height, isLogin, denied, isShortHeight]);

  const targetMarginTop = isLogin ? (denied ? 4 : 12) : isShortHeight ? 12 : 34;
  const targetMarginBottom = isLogin ? (denied ? 10 : 18) : 24;
  const badgeSize = isShortHeight ? 44 : 57;

  const animHeight = useSharedValue(targetHeight);
  const animMarginTop = useSharedValue(targetMarginTop);
  const animMarginBottom = useSharedValue(targetMarginBottom);

  useEffect(() => {
    if (reduceMotion) {
      animHeight.value = targetHeight;
      animMarginTop.value = targetMarginTop;
      animMarginBottom.value = targetMarginBottom;
    } else {
      animHeight.value = withTiming(targetHeight, {
        duration: V11_DURATIONS.gateCompress,
        easing: EASE_CSS,
      });
      animMarginTop.value = withTiming(targetMarginTop, {
        duration: V11_DURATIONS.gateCompress,
        easing: EASE_CSS,
      });
      animMarginBottom.value = withTiming(targetMarginBottom, {
        duration: V11_DURATIONS.gateCompress,
        easing: EASE_CSS,
      });
    }
  }, [
    targetHeight,
    targetMarginTop,
    targetMarginBottom,
    reduceMotion,
    animHeight,
    animMarginTop,
    animMarginBottom,
  ]);

  const measureAnchors = useCallback(() => {
    boxRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        registerAnchor('gateArt', { x, y, width: w, height: h });
      }
    });
    sealRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        registerAnchor(`gateSeal:${variant}`, { x, y, width: w, height: h });
      }
    });
  }, [boxRef, registerAnchor, variant]);

  useEffect(() => {
    const t = setTimeout(measureAnchors, 48);
    return () => clearTimeout(t);
  }, [measureAnchors, denied, targetHeight]);

  const wrapperStyle = useAnimatedStyle(() => ({
    height: animHeight.value,
    marginTop: animMarginTop.value,
    marginBottom: animMarginBottom.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.container, wrapperStyle]}
    >
      <View
        ref={boxRef}
        collapsable={false}
        onLayout={measureAnchors}
        style={styles.svgWrap}
      >
        <GateArtStrokes variant={variant} denied={denied} />
      </View>

      <View
        ref={sealRef}
        collapsable={false}
        onLayout={measureAnchors}
        style={[
          styles.badgePos,
          { top: isLogin ? undefined : '63%' },
        ]}
      >
        <SealView
          variant="seal"
          duration={denied ? V11_DURATIONS.gateSealDenied : V11_DURATIONS.gateSeal}
          delay={denied ? 0 : V11_DURATIONS.gateSealDelay}
          triggerKey={`${variant}:${denied ? 'denied' : 'ok'}`}
        >
          <View
            style={[
              styles.badge,
              {
                width: badgeSize + 10,
                height: badgeSize + 10,
                borderRadius: (badgeSize + 10) / 2,
                backgroundColor: colors.paper,
              },
            ]}
          >
            <View
              style={{
                width: badgeSize,
                height: badgeSize,
                borderRadius: badgeSize / 2,
                backgroundColor: colors.ink,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon
                name={isLogin ? (denied ? 'lock' : 'user') : 'grad'}
                size={isShortHeight ? 22 : denied ? 24 : 27}
                color={colors.paper}
              />
            </View>
          </View>
        </SealView>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgWrap: {
    width: '100%',
    height: '100%',
    maxHeight: 208,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePos: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
