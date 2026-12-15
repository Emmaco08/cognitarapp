import { CT_MARK_COUNT, CT_MARK_POINTS } from '../src/components/art/logoPoints';
import {
  buildCopilotPointField,
  buildSceneTables,
  buildWeaveMesh,
  COPILOT_SERIES,
  ONBOARDING_CHAPTERS,
  signatureSeed,
  WEAVE_LOOPS,
  WEAVE_STRIDE,
} from '../src/components/art/particleMath';

describe('V11 particle & 3D sculpture math engine', () => {
  test('logoPoints contains dense normalized #ct-mark coordinates', () => {
    expect(CT_MARK_COUNT).toBe(2119);
    expect(CT_MARK_POINTS.length).toBe(CT_MARK_COUNT * 2);
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < CT_MARK_POINTS.length; i += 2) {
      const x = CT_MARK_POINTS[i];
      const y = CT_MARK_POINTS[i + 1];
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    expect(minX).toBeGreaterThan(-1);
    expect(maxX).toBeLessThan(1);
  });

  test('buildSceneTables produces finite 3D coordinates for globe, book, and lock', () => {
    expect(ONBOARDING_CHAPTERS).toHaveLength(6);
    const count = 400;
    const tables = buildSceneTables(count);
    expect(tables.N).toBe(count);
    expect(tables.noise.length).toBe(count * 4);
    expect(tables.globe.length).toBe(count * 3);
    expect(tables.book.length).toBe(count * 3);
    expect(tables.lock.length).toBe(count * 3);

    for (const arr of [tables.noise, tables.globe, tables.book, tables.lock]) {
      let nonZero = 0;
      for (let i = 0; i < arr.length; i++) {
        expect(Number.isFinite(arr[i])).toBe(true);
        if (Math.abs(arr[i]) > 0.001) nonZero++;
      }
      expect(nonZero).toBeGreaterThan(count);
    }
  });

  test('buildCopilotPointField builds finite 4-float records for all 8 Copilot shapes', () => {
    expect(COPILOT_SERIES).toEqual(['robot', 'knot', 'atom', 'book', 'robot', 'chart', 'knot']);
    const n = 300;
    const allShapes = ['robot', 'knot', 'atom', 'book', 'chart', 'page', 'tick', 'lens'] as const;
    for (const shape of allShapes) {
      const field = buildCopilotPointField(shape, n);
      expect(field.length).toBe(n * 4);
      for (let i = 0; i < field.length; i++) {
        expect(Number.isFinite(field[i])).toBe(true);
      }
    }
  });

  test('buildWeaveMesh and signatureSeed are deterministic and finite for all 5 weave topologies', () => {
    const seedA = signatureSeed('Biology');
    const seedB = signatureSeed('Biology');
    expect(seedA).toBe(seedB);
    expect(seedA).toBeGreaterThanOrEqual(0);
    expect(seedA).toBeLessThan(5);

    for (let shape = 0; shape < 5; shape++) {
      const mesh = buildWeaveMesh(shape);
      expect(mesh.length).toBe(WEAVE_LOOPS * WEAVE_STRIDE);
      for (let i = 0; i < mesh.length; i++) {
        expect(Number.isFinite(mesh[i])).toBe(true);
      }
    }
  });
});
