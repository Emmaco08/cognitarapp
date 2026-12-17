import type { Animated } from 'react-native';
import { dockTransition } from '../src/motion/dockTransition';
import { sampleOffsets } from '../src/motion/v11Motion';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Easing: { bezier: () => (t: number) => t },
}));

function frameAt(position: number, interrupted = false) {
  const progress = {
    interpolate: ({ inputRange, outputRange }: { inputRange: number[]; outputRange: number[] }) =>
      sampleOffsets(position, inputRange, outputRange),
  } as unknown as Animated.Value;
  const scene = dockTransition(false, interrupted).sceneStyleInterpolator!({ current: { progress } });
  return scene.sceneStyle as { opacity: number; transform: [{ scale: number }] };
}

describe('Dock handoff', () => {
  it('keeps the outgoing or incoming page opaque throughout a switch in either direction', () => {
    for (const direction of [-1, 1]) {
      for (let n = 0; n <= 100; n++) {
        const t = n / 100;
        const entering = frameAt(direction * (1 - t));
        const leaving = frameAt(-direction * t);
        expect(Math.max(entering.opacity, leaving.opacity)).toBe(1);
        expect(entering.transform[0].scale).toBeGreaterThanOrEqual(1);
        expect(entering.transform[0].scale).toBeLessThan(1.02);
      }
      expect(frameAt(direction).opacity).toBe(0);
    }
    expect(frameAt(0)).toEqual({ opacity: 1, transform: [{ scale: 1 }] });
  });

  it('can hand off a still-entering page to a third tab without a gap', () => {
    // Reverse direction after one third of eased progress. The outgoing
    // page has not reached its resting transform when this switch begins.
    for (let n = 0; n <= 100; n++) {
      const t = n / 100;
      const interrupted = frameAt((2 + t) / 3);
      const next = frameAt(t - 1);
      expect(Math.max(interrupted.opacity, next.opacity)).toBe(1);
    }
  });

  it('keeps the next tab fully painted even if both previous scenes are parked immediately', () => {
    for (const position of [-1, -0.97, -0.5, 0, 0.5, 0.97, 1]) {
      expect(frameAt(position, true).opacity).toBe(1);
    }
    expect(frameAt(0.5, true).transform[0].scale).toBeGreaterThan(1);
  });

  it('bypasses the whole track for reduced motion and guided tours', () => {
    expect(dockTransition(true)).toEqual({ animation: 'none' });
  });
});
