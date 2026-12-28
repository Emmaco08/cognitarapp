import type { MeasuredRect } from '../../motion/navigationIntent';

export const ADMIN_TABS_TOUR = [
  { name: 'home', title: 'Home', body: 'Your school’s dashboard for live exams, recent activity and pending approvals.' },
  { name: 'papers', title: 'Papers', body: 'The library for drafting exam papers, running exams and reviewing attempts.' },
  { name: 'copilot', title: 'Copilot', body: 'Your AI assistant for school questions and drafting exam materials.' },
  { name: 'people', title: 'People', body: 'The directory for managing students, teachers and admin accounts.' },
  { name: 'profile', title: 'Profile', body: 'Your account, school settings and who can access the portal.' },
] as const;
export type AdminTourTab = (typeof ADMIN_TABS_TOUR)[number]['name'];
export const adminTourIndex = (name?: string) => ADMIN_TABS_TOUR.findIndex((tab) => tab.name === name);
export const adminTourAnchor = (name: AdminTourTab) => 'admin-nav-tour:' + name;

export type Spot = MeasuredRect & { radius: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function measuredSpot(
  tab: AdminTourTab,
  anchor: MeasuredRect,
  frame: MeasuredRect
): Spot | null {
  if (![anchor.x, anchor.y, anchor.width, anchor.height, frame.x, frame.y, frame.width, frame.height].every(Number.isFinite)
    || Math.min(anchor.width, anchor.height, frame.width, frame.height) < 16) return null;
  const x = anchor.x - frame.x;
  const y = anchor.y - frame.y;
  if (x + anchor.width > frame.width + 3 || y + anchor.height > frame.height + 3 || x < -3 || y < 0) return null;
  if (tab === 'copilot') {
    // This anchor is the circular outer emblem, NOT the tab/label hit box.
    const d = Math.ceil(Math.max(anchor.width, anchor.height)) + 4;
    const cx = x + anchor.width / 2, cy = y + anchor.height / 2;
    if (Math.abs(anchor.width - anchor.height) > 3 || d < 34 || d > 70) return null;
    return { x: cx - d / 2, y: cy - d / 2, width: d, height: d, radius: d / 2 };
  }
  const left = Math.max(4, x - 2);
  const top = Math.max(4, y - 2);
  return {
    x: left, y: top,
    width: Math.min(frame.width - 4, x + anchor.width + 2) - left,
    height: Math.min(frame.height - 4, y + anchor.height + 2) - top,
    radius: 11,
  };
}

export function coachmarkPosition(frame: MeasuredRect, spot: Spot, height: number, welcome: boolean) {
  const width = Math.min(288, frame.width - 24);
  const center = spot.x + spot.width / 2;
  const x = clamp((welcome ? frame.width / 2 : center) - width / 2, 12, frame.width - width - 12);
  const y = clamp(Math.min(spot.y, frame.height - 86) - height - 14, 8, Math.max(8, frame.height - height - 9));
  return { x, y, width, tip: clamp(center - x, 19, width - 19) };
}
