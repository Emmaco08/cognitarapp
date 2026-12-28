export interface GuideStep {
  id: string;
  title: string;
  text: string;
  pinned?: boolean;
}
const step = (
  id: string,
  title: string,
  text: string,
  pinned = false,
): GuideStep => ({ id, title, text, pinned });
const live = (role: string) => [
  step(
    role === 'admin' ? 'admin.live.banner' : 'teacher.live.hero',
    'Live sessions',
    'Check how many students are writing or waiting to resume. Pause all affects the whole group shown here.',
  ),
  step(
    role + '.live.filters',
    'Find a student',
    'Choose Requests to help a student resume, or Warnings to review a flagged session. Open a student to manage their time.',
  ),
];
const guides: Record<string, GuideStep[]> = {
  'teacher.home': [
    step(
      'teacher.home.hero',
      'Prepare an exam',
      'Choose Create exam to start a paper. You can add questions and review the paper before students see it.',
    ),
    step(
      'teacher.home.totals',
      'Your classes at a glance',
      'Tap a total to open your papers, class list or results.',
    ),
  ],
  'teacher.papers': [
    step(
      'teacher.papers.add',
      'Start a paper',
      'Use the plus button to choose how to create your exam.',
      true,
    ),
    step(
      'teacher.papers.tabs',
      'Find the right paper',
      'Switch between all papers, live exams and inactive papers. Open a paper to work on it.',
    ),
    step(
      'teacher.papers.bar',
      'Narrow the list',
      'Filter by class, change the layout or search by paper name.',
    ),
  ],
  'teacher.paper': [
    step(
      'teacher.paper.actions',
      'Paper options',
      'Open this menu for actions on the selected paper.',
      true,
    ),
    step(
      'teacher.paper.tools',
      'Prepare questions',
      'Open the question bank or choose a tool to bring questions into your draft.',
    ),
    step(
      'teacher.paper.foot',
      'Run the exam',
      'For a draft, add a question or start the exam. When it is live, you can stop it here.',
      true,
    ),
  ],
  'teacher.classes': [
    step(
      'teacher.classes.tabs',
      'Choose your class',
      'Swipe along the class names and select the group you teach.',
    ),
    step(
      'teacher.classes.header',
      'Check the roster',
      'Check the class and student count here. Open a student below to review their record.',
    ),
  ],
  'teacher.live': live('teacher'),
  'admin.home': [
    step(
      'admin.home.hero',
      'School access',
      'Check whether your server is online. Choose Manage access to control who can sign in.',
    ),
    step(
      'admin.home.quick',
      'School shortcuts',
      'Open live support, entrance exams, results or school analytics from this row.',
    ),
  ],
  'admin.papers': [
    step(
      'admin.papers.pills',
      'Filter exams',
      'Swipe through the filters to see papers by status. Open a paper to check its details.',
    ),
    step(
      'admin.papers.select',
      'Manage several papers',
      'Choose Select to pick papers together. Review the selection before applying an action.',
      true,
    ),
  ],
  'admin.people': [
    step(
      'admin.people.tabs',
      'Choose a role',
      'Switch between students, teachers and administrators to view their accounts.',
    ),
    step(
      'admin.people.add',
      'Add an account',
      'The plus button adds someone to the selected role. Their username must be unique across the school.',
      true,
    ),
  ],
  'admin.cloud': [
    step(
      'admin.cloud.power',
      'School access',
      'This switch controls access for the whole school. When paused, only administrators can sign in.',
    ),
    step(
      'admin.cloud.roles',
      'Access by role',
      'With the server online, you can pause student or teacher access separately.',
    ),
  ],
  'admin.live': live('admin'),
};
export function guideFor(role: string, page: string): GuideStep[] | undefined {
  if (role !== 'admin' && role !== 'teacher') return;
  return guides[role + '.' + page];
}

export type Rect = { x: number; y: number; w: number; h: number };
export function visibleBox(target: Rect, bounds: Rect, host: Rect) {
  const { x, y, w, h } = target;
  if (
    ![x, y, w, h].every(Number.isFinite) ||
    w < 12 ||
    h < 12 ||
    x < bounds.x - 1 ||
    y < bounds.y - 1 ||
    x + w > bounds.x + bounds.w + 1 ||
    y + h > bounds.y + bounds.h + 1
  )
    return null;
  const left = Math.max(4, x - host.x - 4),
    top = Math.max(4, y - host.y - 4);
  const right = Math.min(host.w - 4, x - host.x + w + 4),
    bottom = Math.min(host.h - 4, y - host.y + h + 4);
  if (
    right - left < 12 ||
    bottom - top < 12 ||
    x < host.x - 1 ||
    y < host.y - 1 ||
    x + w > host.x + host.w + 1 ||
    y + h > host.y + host.h + 1
  )
    return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

// Android's native animation driver reads both endpoints, even on the
// first frame. Keep the ranges paired and settle at the measured position.
export function tourOffset(below: boolean): {
  inputRange: [0, 1];
  outputRange: [number, 0];
} {
  return {
    inputRange: [0, 1],
    outputRange: [below ? 4 : -4, 0],
  };
}
