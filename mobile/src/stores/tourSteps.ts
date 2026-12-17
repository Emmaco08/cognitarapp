import type { UserRole } from '../api/types';

/** Practice content only. No URLs, live object IDs, subscriptions or executable actions. */
export interface PracticeAction {
  label: string;
  icon: string;
  result: string;
  note: string;
}

export interface TourStep {
  location: string;
  icon: string;
  title: string;
  accent: string;
  body: string;
  sample: string;
  detail: string;
  actions: PracticeAction[];
  art?: 'paper' | 'folio' | 'school' | 'appearance';
}

const liveSupport: TourStep = {
  location: 'Home / Live support',
  icon: 'activity',
  title: 'Help one',
  accent: 'student.',
  body: 'Open a paused sitting to review a request. Check the name and paper before you resume it or change the time.',
  sample: 'Biology',
  detail: '1 paused sitting · 19 still writing',
  actions: [
    { label: 'View request', icon: 'eye', result: 'One sitting paused', note: 'Check with the invigilator first. A group action could interrupt the other 19 students.' },
  ],
};

export const TOUR_STEPS_BY_ROLE: Record<UserRole, TourStep[]> = {
  student: [
    {
      location: 'Home', icon: 'home', art: 'paper',
      title: 'Find your', accent: 'next exam.',
      body: 'Home shows your next paper. Try View exam below to read the instructions without starting the clock.',
      sample: 'Biology', detail: '20 questions · 30 min',
      actions: [
        { label: 'View exam', icon: 'arrow', result: 'Exam briefing', note: 'No timer yet. The briefing shows the time limit, question count and calculator rules.' },
      ],
    },
    {
      location: 'Exams', icon: 'doc',
      title: 'Pick up where', accent: 'you left off.',
      body: 'Use In progress for an unfinished sitting. If your paper is paused, ask your invigilator for help.',
      sample: 'My exams', detail: 'Where would you find an exam you started?',
      actions: [
        { label: 'Available', icon: 'doc', result: 'Chemistry', note: 'This paper is new. Try In progress to find the exam you started.' },
        { label: 'In progress', icon: 'clock', result: 'Biology', note: '8 of 20 answered. Choose Resume exam to go back to your paper.' },
      ],
    },
    {
      location: 'Exams / Exam briefing', icon: 'book',
      title: 'Read the', accent: 'rules first.',
      body: 'Check how much time you have and which tools you can use. Tick the box only after reading the instructions.',
      sample: '30 minutes', detail: '20 questions · No calculator',
      actions: [
        { label: 'I’ve read the instructions', icon: 'check', result: 'Ready to begin', note: 'On a real paper, choosing Start exam starts the timer. This example never starts one.' },
      ],
    },
    {
      location: 'Exam / Timer', icon: 'clock',
      title: 'Watch the', accent: 'clock.',
      body: 'Choose an answer to save it. If you need more time to think, flag the question and keep going. The app submits at zero.',
      sample: '14:32', detail: 'Question 8 of 20 · Time remaining',
      actions: [
        { label: 'Flag', icon: 'flag', result: 'Question 8 flagged', note: 'The question map now marks it for review. Flagging a question does not pause the clock.' },
      ],
    },
    {
      location: 'Exam / Question map', icon: 'grid',
      title: 'Check before', accent: 'you submit.',
      body: 'Open the grid to jump to a question. Use Blank and Flagged to find anything you want to revisit before submitting.',
      sample: 'Question map', detail: '19 of 20 answered · 1 flagged',
      actions: [
        { label: 'Blank 1', icon: 'grid', result: 'Question 12', note: 'No answer yet. Select question 12 to go back and answer it.' },
        { label: 'Flagged 1', icon: 'flag', result: 'Question 8', note: 'This one already has an answer. Double-check it, then choose Review submission.' },
      ],
    },
    {
      location: 'Results', icon: 'chart',
      title: 'Understand', accent: 'your marks.',
      body: 'Your average uses released scores only. If your school allows it, open a released paper to review individual answers.',
      sample: 'Term results', detail: 'Two papers submitted · One released',
      actions: [
        { label: 'Released', icon: 'eye', result: 'Biology · 85%', note: '17 out of 20. With just one released paper, your average is 85%.' },
        { label: 'Pending', icon: 'clock', result: 'Chemistry', note: 'The score is still private. Pending does not mean zero.' },
      ],
    },
    {
      location: 'Profile', icon: 'user', art: 'appearance',
      title: 'Make it', accent: 'yours.',
      body: 'Profile is where you edit your details, change your password and choose dark appearance. Tap App tour to practise again.',
      sample: 'Your profile', detail: 'Try a preview without changing your settings.',
      actions: [
        { label: 'Dark appearance', icon: 'moon', result: 'Dark appearance', note: 'Only the example changed. Use the switch in Profile to change the whole app.' },
      ],
    },
  ],
  teacher: [
    {
      location: 'Home', icon: 'home', art: 'folio',
      title: 'Build your', accent: 'first paper.',
      body: 'Choose Create exam to write a paper, import questions, plan with Copilot or set a JAMB mock.',
      sample: 'Set an exam', detail: 'SS 3 · Biology',
      actions: [
        { label: 'Create exam', icon: 'plus', result: 'Choose a starting point', note: 'Blank paper lets you set the class and timing. Use Import for an existing file. A draft is not live.' },
      ],
    },
    {
      location: 'Papers', icon: 'doc',
      title: 'Find the', accent: 'right draft.',
      body: 'Search by title or filter by class. Check the status first: editing a live paper requires stopping the exam.',
      sample: 'All classes', detail: 'Two Biology papers. Find the draft for SS 3.',
      actions: [
        { label: 'SS 2', icon: 'users', result: 'SS 2 · Live', note: 'Students are writing this paper. Leave it running and check SS 3 instead.' },
        { label: 'SS 3', icon: 'users', result: 'SS 3 · Draft', note: 'This is the paper to open. You can still edit its questions and settings.' },
      ],
    },
    {
      location: 'Papers / Paper details', icon: 'layers',
      title: 'Shape the', accent: 'question set.',
      body: 'Use Bank for existing questions or Import for a file. Open Structure to group questions under a shared passage.',
      sample: 'Cell biology', detail: '12 questions · One shared diagram',
      actions: [
        { label: 'Bank', icon: 'book', result: 'Question bank', note: 'Choose a relevant question and check its options before adding it to the paper.' },
        { label: 'Structure', icon: 'layers', result: 'Section A', note: 'Keep the diagram and its three questions together. Check their order in Preview.' },
      ],
    },
    {
      location: 'Papers / Preview', icon: 'eye',
      title: 'Check the', accent: 'answer key.',
      body: 'Preview the paper and check each answer before choosing Start exam. Try identifying the correct option in this example.',
      sample: 'Which organ pumps blood?', detail: 'Question 1 · Check the correct answer',
      actions: [
        { label: 'A. Heart', icon: 'check', result: 'A. Heart', note: 'Correct. Check the rest of the key, the class and the time limit before starting.' },
        { label: 'B. Lung', icon: 'help', result: 'Review the key', note: 'The heart pumps blood. Correct the answer in the editor before launching.' },
      ],
    },
    {
      location: 'Copilot', icon: 'sparkle',
      title: 'Get a', accent: 'second look.',
      body: 'Give Copilot the paper and a specific task. Check its suggestions against the questions yourself before making changes.',
      sample: '“Check this paper for missing keys and repeated questions.”', detail: 'Example prompt · Cell biology',
      actions: [
        { label: 'Preview reply', icon: 'arrow', result: 'Check question 6', note: '“Question 6 has no answer key. Questions 3 and 9 also seem to test the same fact.”' },
      ],
    },
    {
      location: 'Classes', icon: 'users',
      title: 'Know your', accent: 'class.',
      body: 'Choose a class to see its roster and progress. Check the selected class before adding students or looking up a result.',
      sample: 'Biology', detail: 'Choose a class to compare its progress.',
      actions: [
        { label: 'SS 2', icon: 'users', result: 'SS 2 · 24 students', note: '18 submitted. Check the roster and follow up with the six who have not submitted.' },
        { label: 'SS 3', icon: 'users', result: 'SS 3 · 20 students', note: 'All 20 submitted. You can now review the results for this group.' },
      ],
    },
    liveSupport,
    {
      location: 'Profile / Results & grades', icon: 'chart',
      title: 'Review the', accent: 'results.',
      body: 'Inspect individual scripts in Results & grades. Your school controls who can release scores. Replay this guide from Profile.',
      sample: 'Cell biology', detail: 'SS 3 · 20 submissions',
      actions: [
        { label: 'View script', icon: 'doc', result: '17 / 20 · 85%', note: 'Review the three missed questions. Opening a script does not release any scores.' },
      ],
    },
  ],
  admin: [
    {
      location: 'Home', icon: 'home', art: 'school',
      title: 'Read the', accent: 'live desk.',
      body: 'Home shows which exams are live and how many students are writing. Open Manage access to check sign-in status.',
      sample: '2 live exams', detail: '34 active sittings',
      actions: [
        { label: 'Manage access', icon: 'arrow', result: 'Server online', note: 'Teachers and students can sign in. Opening this panel does not pause the school.' },
      ],
    },
    {
      location: 'Profile / Manage access', icon: 'server',
      title: 'Check who', accent: 'can sign in.',
      body: 'Teachers and students have separate access switches. The main control affects both groups, so check the scope first.',
      sample: 'School access', detail: 'Check a group before changing access.',
      actions: [
        { label: 'Teachers', icon: 'teacher', result: 'Teachers · Enabled', note: 'Teachers can sign in. A change here affects the whole teaching team.' },
        { label: 'Students', icon: 'grad', result: 'Students · Paused', note: 'Check the sign-in notice and any live sittings before changing student access.' },
      ],
    },
    {
      location: 'Papers', icon: 'doc',
      title: 'Check what’s', accent: 'ready.',
      body: 'Teachers write regular and JAMB papers. Filter by status to preview drafts and check eligibility before starting an exam.',
      sample: 'School papers', detail: 'Which papers are students taking now?',
      actions: [
        { label: 'Live', icon: 'activity', result: '2 live exams', note: 'Biology and English are open. Use Live support for students already writing.' },
        { label: 'Inactive', icon: 'edit', result: 'Mathematics', note: 'This draft is not open. Check the questions, class and time limit before starting it.' },
      ],
    },
    {
      location: 'Home / Entrance', icon: 'grad',
      title: 'Plan your', accent: 'admissions.',
      body: 'Use Common Entrance for admissions papers. Set a pass mark and test a cutoff in Merit list & decisions before deciding.',
      sample: 'Entrance exam', detail: 'Sample marks: 58%, 63%, 72%, 81%',
      actions: [
        { label: '60%', icon: 'sliders', result: '3 meet the cutoff', note: '63%, 72% and 81% qualify. A simulation does not admit anyone.' },
        { label: '70%', icon: 'sliders', result: '2 meet the cutoff', note: '72% and 81% qualify. Review the candidates before making a decision.' },
      ],
    },
    {
      location: 'People', icon: 'users',
      title: 'Find the', accent: 'right account.',
      body: 'Select the right group before using the plus button. Open a teacher’s profile to check assignments or hand over papers.',
      sample: 'School directory', detail: 'Where would you check a class assignment?',
      actions: [
        { label: 'Students', icon: 'grad', result: 'Student roster', note: 'Use this group to check a student’s class. For teaching assignments, choose Teachers.' },
        { label: 'Teachers', icon: 'teacher', result: 'Biology · SS 3', note: 'Check that the teacher has the correct class and subject before handing over a paper.' },
      ],
    },
    liveSupport,
    {
      location: 'Profile / Results & grades', icon: 'trophy',
      title: 'Share only', accent: 'what’s ready.',
      body: 'Bulk release shows scores to everyone who sat the selected papers. Check each title and class before confirming.',
      sample: 'Bulk release', detail: 'Biology · SS 3 · 20 submissions',
      actions: [
        { label: 'Select Biology', icon: 'check', result: '1 paper selected', note: 'Releasing this paper would show 20 students their scores. This preview shares nothing.' },
      ],
    },
    {
      location: 'Copilot', icon: 'sparkle',
      title: 'Ask for a', accent: 'briefing.',
      body: 'Be specific about what needs checking. Follow up with “Which should I tackle first, and why?” Verify the details before acting.',
      sample: '“What needs attention? Start with registrations and live exams.”', detail: 'Example prompt · School review',
      actions: [
        { label: 'Preview reply', icon: 'arrow', result: 'One paused exam', note: '“Check the paused sitting first. Then review the three pending registrations.”' },
      ],
    },
    {
      location: 'Profile / School settings', icon: 'settings',
      title: 'Set your', accent: 'school rules.',
      body: 'School settings controls registration and the release of results. Review each permission before saving. Replay this guide from Profile.',
      sample: 'Student registration', detail: 'How should teachers add students?',
      actions: [
        { label: 'Approval', icon: 'shield', result: 'Admin review', note: 'A teacher’s registration goes to an admin for approval before the student gets access.' },
        { label: 'Direct', icon: 'plus', result: 'Direct registration', note: 'Teachers can register students without approval. No school setting changed here.' },
      ],
    },
  ],
};
