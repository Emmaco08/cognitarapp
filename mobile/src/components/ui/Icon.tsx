import React from 'react';
import Svg, { Circle, Ellipse, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg';
import { ICON_DEFS } from './iconPaths';

export interface IconProps {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  width?: number;
  height?: number;
}

function resolvePaint(value: string | undefined, fallback: string, activeColor: string): string {
  if (!value) return fallback;
  if (value === 'none') return 'none';
  if (value === 'currentColor' || value.startsWith('var(')) return activeColor;
  return value;
}

export const Icon: React.FC<IconProps> = React.memo(
  ({ name, size = 21, color = '#121212', strokeWidth = 1.75, width, height }) => {
    const def = ICON_DEFS[name] ?? ICON_DEFS.doc;
    if (!def) return null;
    const w = width ?? size;
    const h = height ?? size;

    return (
      <Svg
        width={w}
        height={h}
        viewBox={def.vb || '0 0 24 24'}
        fill="none"
        accessible={false}
      >
        {def.els.map((el, idx) => {
          const a = el.a || {};
          const stroke = resolvePaint(a.stroke, color, color);
          const fill = resolvePaint(a.fill, 'none', color);
          const sw = a['stroke-width'] ? Number(a['stroke-width']) : stroke === 'none' ? 0 : strokeWidth;
          const common = {
            stroke,
            fill,
            strokeWidth: sw,
            strokeLinecap: 'round' as const,
            strokeLinejoin: 'round' as const,
          };

          switch (el.t) {
            case 'path':
              return <Path key={idx} d={a.d} {...common} />;
            case 'circle':
              return (
                <Circle
                  key={idx}
                  cx={Number(a.cx || 0)}
                  cy={Number(a.cy || 0)}
                  r={Number(a.r || 0)}
                  {...common}
                />
              );
            case 'rect':
              return (
                <Rect
                  key={idx}
                  x={Number(a.x || 0)}
                  y={Number(a.y || 0)}
                  width={Number(a.width || 0)}
                  height={Number(a.height || 0)}
                  rx={a.rx ? Number(a.rx) : undefined}
                  ry={a.ry ? Number(a.ry) : undefined}
                  {...common}
                />
              );
            case 'line':
              return (
                <Line
                  key={idx}
                  x1={Number(a.x1 || 0)}
                  y1={Number(a.y1 || 0)}
                  x2={Number(a.x2 || 0)}
                  y2={Number(a.y2 || 0)}
                  {...common}
                />
              );
            case 'polyline':
              return <Polyline key={idx} points={a.points} {...common} />;
            case 'polygon':
              return <Polygon key={idx} points={a.points} {...common} />;
            case 'ellipse':
              return (
                <Ellipse
                  key={idx}
                  cx={Number(a.cx || 0)}
                  cy={Number(a.cy || 0)}
                  rx={Number(a.rx || 0)}
                  ry={Number(a.ry || 0)}
                  {...common}
                />
              );
            default:
              return null;
          }
        })}
      </Svg>
    );
  }
);

Icon.displayName = 'Icon';
