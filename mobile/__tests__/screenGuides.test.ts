import fs from 'fs';
import path from 'path';
import { guideFor, tourOffset, visibleBox } from '../src/components/tour/guides';

const allowed: Record<string, string[]> = {
  admin: ['home', 'papers', 'people', 'cloud', 'live'],
  teacher: ['home', 'papers', 'classes', 'paper', 'live'],
  auth: [],
  student: [],
};
it.each(Object.keys(allowed))(
  'only guides important signed-in %s screens',
  (role) => {
    const directory = path.resolve(__dirname, '../app/(' + role + ')');
    const pages = (fs.readdirSync(directory, { recursive: true }) as string[])
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => path.basename(name, '.tsx'));
    expect(pages.filter((name) => guideFor(role, name)).sort()).toEqual(
      [...allowed[role]].sort(),
    );
    for (const page of allowed[role]) {
      const guide = guideFor(role, page)!;
      expect(guide.length).toBeGreaterThan(1);
      expect(new Set(guide.map((item) => item.id)).size).toBe(guide.length);
      for (const item of guide)
        expect(item.id.startsWith(role + '.' + page + '.')).toBe(true);
    }
  },
);
const host = { x: 15, y: 32, w: 360, h: 720 };
const viewport = { x: 15, y: 100, w: 360, h: 560 };
const button = { x: 310, y: 118, w: 44, h: 44 };
it('places a padded spotlight relative to its host even with window insets', () => {
  expect(visibleBox(button, viewport, host)).toEqual({
    x: 291,
    y: 82,
    w: 52,
    h: 52,
  });
});
it.each([
  { x: 345 },
  { y: 99 - 12 },
  { y: 650 },
  { w: 0 },
  { h: NaN },
  { x: -20 },
])('never guesses a spotlight for a hidden or clipped target %o', (patch) => {
  expect(visibleBox({ ...button, ...patch }, viewport, host)).toBeNull();
});

it.each([true, false])('pairs native tour animation endpoints (below=%s)', (below) => {
  const { inputRange, outputRange } = tourOffset(below);
  expect(inputRange).toEqual([0, 1]);
  expect(outputRange).toHaveLength(inputRange.length);
  expect(outputRange[0]).toBe(below ? 4 : -4);
  expect(outputRange[1]).toBe(0);
});
