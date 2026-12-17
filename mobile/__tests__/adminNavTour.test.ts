import { ADMIN_TABS_TOUR, adminTourIndex, coachmarkPosition, measuredSpot } from '../src/components/tour/adminTourGeometry';
import { adminTourScope, useAdminTourSession } from '../src/components/tour/adminTourSession';

const viewport = { x: 3, y: 21, width: 390, height: 844 };

test('covers the five committed Admin docks in order and no other routes', () => {
  expect(ADMIN_TABS_TOUR.map((step) => step.name)).toEqual(['home', 'papers', 'copilot', 'people', 'profile']);
  expect(adminTourIndex('copilot')).toBe(2);
  expect(adminTourIndex('results')).toBe(-1);
});

test('fits a true Copilot circle to its raised emblem and never accepts the rectangular tab', () => {
  const icon = { x: 171, y: 780, width: 54, height: 54 };
  expect(measuredSpot('copilot', icon, viewport)).toEqual({ x: 166, y: 757, width: 58, height: 58, radius: 29 });
  expect(measuredSpot('copilot', { x: 161, y: 801, width: 74, height: 48 }, viewport)).toBeNull();
});

test('fits compact Copilot and clamps coachmarks without covering the central or edge controls', () => {
  const frame = { x: 0, y: 24, width: 320, height: 650 };
  const icon = measuredSpot('copilot', { x: 136, y: 589, width: 48, height: 48 }, frame)!;
  expect(icon.width).toBe(52);
  const c = coachmarkPosition(frame, icon, 182, false);
  expect(c.x + c.tip).toBe(160);
  expect(c.y + 182).toBeLessThanOrEqual(icon.y - 14);
  const home = measuredSpot('home', { x: 10, y: 610, width: 60, height: 48 }, frame)!;
  expect(coachmarkPosition(frame, home, 182, false).x).toBe(12);
  expect(measuredSpot('home', { ...home, y: 690 }, frame)).toBeNull();
});

test('the replay request and first-show preference are scoped to this school and admin', () => {
  const a = adminTourScope('dem-1', 'ADMIN.ONE');
  const b = adminTourScope('dem-2', 'admin.one');
  expect(a).toEqual(adminTourScope('DEM-1', 'admin.one'));
  expect(a).not.toEqual(b);
  useAdminTourSession.getState().requestReplay(a);
  useAdminTourSession.getState().clearReplay(b);
  expect(useAdminTourSession.getState().replayScope).toBe(a);
  useAdminTourSession.getState().clearReplay(a);
  expect(useAdminTourSession.getState().replayScope).toBeNull();
});
