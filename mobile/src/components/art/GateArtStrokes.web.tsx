import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import type { GateArtStrokesProps } from './GateArtStrokes';

const GATE_CSS_ID = 'ct-v11-gate-keyframes';

function ensureGateKeyframes() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(GATE_CSS_ID)) return;
  const style = document.createElement('style');
  style.id = GATE_CSS_ID;
  style.textContent = `
@keyframes ctGateEtch { 0% { stroke-dashoffset: 810; } 100% { stroke-dashoffset: 0; } }
@keyframes ctGateInkShift { 0% { opacity: 0.14; } 100% { opacity: 0.96; } }
@keyframes ctGateTurn { 100% { transform: rotate(360deg); } }
`;
  document.head.appendChild(style);
}

/**
 * Exact Web CSS-animated SVG implementation of V11 `.gateArt`:
 * - 29 strokes etched from `stroke-dashoffset: 810 -> 0` over `1.55s cubic-bezier(.2,.85,.23,1)` delayed `18i ms`
 * - `inkShift` opacity `0.14 <-> 0.96` over `4s ease-in-out` alternating with delay `-140i ms`
 * - `turnGate` 27s linear continuous rotation on Login variant
 */
export function GateArtStrokes({ variant, denied = false }: GateArtStrokesProps) {
  const { colors, reduceMotion } = useTheme();
  const isLogin = variant === 'login';

  const isQa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';
  const staticMode = reduceMotion || isQa;

  useEffect(() => {
    ensureGateKeyframes();
  }, []);

  const paths = useMemo(() => {
    if (isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => {
      const x = 8 + 4.8 * i;
      const y = 16 + 1.6 * i;
      const w = 170 - x;
      const cy = y + w * 0.46;
      const d = `M${x.toFixed(1)} 149 V${cy.toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(1)} 170 ${y.toFixed(1)} T${(340 - x).toFixed(1)} ${cy.toFixed(1)} V149`;
      const staticOp = 0.28 + 0.64 * (0.5 + 0.5 * Math.sin(i * 0.27));
      return { key: i, d, staticOp };
    });
  }, [isLogin]);

  const ellipses = useMemo(() => {
    if (!isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => ({
      key: i,
      rx: 56 + i * 0.6,
      ry: 23 + i * 0.92,
      angle: i * 6.3,
      staticOp: 0.24 + 0.62 * (0.5 + 0.5 * Math.cos(i * 0.28)),
    }));
  }, [isLogin]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: denied ? 0.65 : 1 }]}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 340 164"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
        stroke={colors.ink}
        strokeLinecap="round"
        style={{
          display: 'block',
          transformOrigin: '50% 50%',
          animation:
            isLogin && !staticMode ? 'ctGateTurn 27s linear infinite' : 'none',
        }}
      >
        {isLogin
          ? ellipses.map((e) => (
              <ellipse
                key={e.key}
                cx={170}
                cy={82}
                rx={e.rx}
                ry={e.ry}
                transform={`rotate(${e.angle} 170 82)`}
                strokeWidth={0.88}
                strokeDasharray={staticMode ? undefined : 810}
                style={
                  staticMode
                    ? { opacity: e.staticOp }
                    : {
                        animation: `ctGateEtch 1.55s ${e.key * 18}ms cubic-bezier(.2,.85,.23,1) backwards, ctGateInkShift 4s ease-in-out ${e.key * -140}ms infinite alternate`,
                      }
                }
              />
            ))
          : paths.map((p) => (
              <path
                key={p.key}
                d={p.d}
                strokeWidth={0.88}
                strokeDasharray={staticMode ? undefined : 810}
                style={
                  staticMode
                    ? { opacity: p.staticOp }
                    : {
                        animation: `ctGateEtch 1.55s ${p.key * 18}ms cubic-bezier(.2,.85,.23,1) backwards, ctGateInkShift 4s ease-in-out ${p.key * -140}ms infinite alternate`,
                      }
                }
              />
            ))}
      </svg>
    </View>
  );
}
