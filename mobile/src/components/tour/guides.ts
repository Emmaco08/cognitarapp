export type GuideStep = [target: string, title: string, description: string];
type Guide = GuideStep[];
const control = (
  title: string,
  text: string,
  target = 'content',
): GuideStep => [target, title, text];
const pages: Record<string, Guide> = {
  school: [
    control(
      'Find your school',
      'Enter the school ID supplied by your administrator. Check the school name before continuing.',
    ),
    control(
      'Need the ID?',
      'Open Help for instructions. The theme button changes the appearance of this device.',
      'head',
    ),
  ],
  login: [
    control(
      'Sign in',
      'Use your personal username and password for the school shown. Check spelling and capitals if sign-in fails.',
    ),
    control(
      'Wrong school?',
      'Change school takes you back to the school ID. Signing in opens the workspace for your role.',
      'head',
    ),
  ],
  register: [
    control(
      'Your details',
      'Use your school records for your name and class. Choose a username no one else at school uses.',
    ),
    control(
      'Send your registration',
      'Keep your password private. If approval is required, wait for your school before trying to sign in.',
      'foot',
    ),
  ],
  pending: [
    control(
      'What happens next',
      'Your school reviews your registration. You only need to send it once.',
    ),
    control(
      'After approval',
      'Go back to sign in using the credentials you chose.',
      'foot',
    ),
  ],
  'student.home': [
    control(
      'Your next exam',
      'Look here for your next available paper. Open it to read the instructions before starting.',
      'student.home.hero',
    ),
    control(
      'Your school day',
      'Check your progress and recent results. An unreleased score stays hidden until your school shares it.',
    ),
    control(
      'Find your way',
      'Exams lists your papers. Results keeps your scores. Open Profile for your account and appearance.',
      'nav',
    ),
  ],
  'teacher.home': [
    control(
      'Your teaching day',
      'Check which papers are live and where students need attention. Open a paper to manage it.',
      'teacher.home.hero',
    ),
    control(
      'Pick up your work',
      'Use the shortcuts and recent work to return to a paper or check your classes.',
    ),
    control(
      'Your workspace',
      'Papers holds your exams. Classes contains your students. Copilot helps with drafts. Profile holds reports and preferences.',
      'nav',
    ),
  ],
  'admin.home': [
    control(
      'School overview',
      'Start here to see current activity and what needs your attention.',
      'admin.home.hero',
    ),
    control(
      'Check the details',
      'Open the relevant shortcut to review approvals, monitor exams or check results.',
    ),
    control(
      'Manage the school',
      'Use Papers for exams, People for accounts and Profile for school controls. Copilot can help with everyday tasks.',
      'nav',
    ),
  ],
  exams: [
    control(
      'Find a paper',
      'Switch lists to check which exams you can take and which you have already finished.',
      'student.exams.tabs',
    ),
    control(
      'Before you start',
      'Tap a paper to check its duration and rules. Resume returns to an existing attempt.',
    ),
  ],
  brief: [
    control(
      'Read the instructions',
      'Check the subject, time limit and question count. Make sure you are ready before you start.',
      'student.brief.hero',
    ),
    control(
      'During the exam',
      'Tap an answer to select it. Use Flag for questions to revisit and the question map to move directly to one.',
    ),
    control(
      'Watch the clock',
      'Starting opens your timed paper. Review your answers before submitting. Opening help does not stop the clock.',
      'foot',
    ),
  ],
  sit: [
    control(
      'Time remaining',
      'The timer keeps running while help is open. Submit opens the final check.',
      'student.sit.head',
    ),
    control(
      'Answer and flag',
      'Select your answer or type it in the space provided. Flag any question you want to check again.',
    ),
    control(
      'Move between questions',
      'Go back, open the question map or move forward. Review at the end to check for gaps.',
      'student.sit.dock',
    ),
  ],
  summary: [
    control(
      'Check for gaps',
      'Look for unanswered and flagged questions. Tap a number to return to that answer.',
    ),
    control(
      'Finish the attempt',
      'Submit when you are ready. Wait for confirmation before leaving.',
      'foot',
    ),
  ],
  finished: [
    control(
      'Submission status',
      'Your school has received this paper. Check the receipt below for the exam and number of questions answered.',
      'student.finished.status',
    ),
    control(
      'Find your grade',
      'Open Results after your school releases the score.',
      'foot',
    ),
  ],
  results: [
    control(
      'Your performance',
      'Your summary uses released results. Pending exams do not count towards your average.',
      'student.results.performance',
    ),
    control(
      'Open a result',
      'Choose a paper to see its score and any feedback your school has shared.',
    ),
  ],
  score: [
    control(
      'Read your score',
      'Check the marks earned against the total and your percentage.',
    ),
    control(
      'Review your work',
      'Scroll down for any breakdown or answers released by your school.',
    ),
  ],
  'teacher.papers': [
    control(
      'Your papers',
      'Use the controls here to narrow the list or begin a new paper.',
      'teacher.papers.bar',
    ),
    control(
      'Manage a draft',
      'Open a paper to organise sections, add questions and preview it. Check the settings before starting an exam.',
    ),
  ],
  'admin.papers': [
    control(
      'Find an exam',
      'Switch filters to separate active papers from other exams.',
      'admin.papers.pills',
    ),
    control(
      'Open a paper',
      'Check an exam and manage access or live activity. Teachers prepare classroom questions. Common Entrance has its own setup.',
    ),
  ],
  'teacher.paper': [
    control(
      'Build the paper',
      'Check the class, duration and exam rules. Organise sections before filling them.',
    ),
    control(
      'Prepare questions',
      'Use the question tools to add or import content. Check marks, options and answer keys.',
      'teacher.paper.tools',
    ),
    control(
      'Check before starting',
      'Preview the student view and check the intended audience before making the exam available.',
      'teacher.paper.foot',
    ),
  ],
  'admin.paper': [
    control(
      'Exam details',
      'Check the teacher, class and current status before changing availability.',
    ),
    control(
      'Manage access',
      'Check which students should take this exam and monitor active attempts. Review results after submission.',
      'foot',
    ),
  ],
  people: [
    control(
      'Choose a role',
      'Switch between students, teachers and administrators. Check pending accounts separately.',
      'admin.people.tabs',
    ),
    control(
      'Manage accounts',
      'Search for a name and open it to check details. When adding someone, choose a username unique across the school.',
    ),
  ],
  classes: [
    control(
      'Choose a class',
      'Select an assigned class to see the right students.',
      'teacher.classes.header',
    ),
    control(
      'Student records',
      'Find a student and tap their name to review their record. Registration options depend on your school policy.',
    ),
  ],
  profile: [
    control(
      'Your account',
      'Check your details and password. The bell opens notifications.',
      'head',
    ),
    control(
      'Your preferences',
      'Choose System to follow your phone, or use Light or Dark. Manage alerts and sign out here.',
    ),
  ],
  'admin.profile': [
    control(
      'School management',
      'Open Results & attempts for grades and submissions. Cloud & access groups online services and licence information.',
    ),
    control(
      'School settings',
      'Manage policies separately from your personal appearance, notifications and device security.',
      'admin.profile.settings',
    ),
  ],
  'teacher.profile': [
    control(
      'Teaching tools',
      'Open your reports and check class performance here.',
      'teacher.profile.reports',
    ),
    control(
      'Personal preferences',
      'Change your account, appearance and alerts. Enable biometric unlock only on a device with trusted fingerprints.',
    ),
  ],
  settings: [
    control(
      'Choose a category',
      'Switch between the school settings at the top. Check which classes and roles a change will affect.',
    ),
    control(
      'Review your changes',
      'Check policies before saving. Appearance and device unlock are in your personal profile.',
      'foot',
    ),
  ],
  create: [
    control(
      'Set up a paper',
      'Give the exam a clear title, choose the class and check the duration.',
    ),
    control(
      'Exam rules',
      'Review available options for student access and marking. Save the paper, then add its questions.',
      'foot',
    ),
  ],
  compose: [
    control(
      'Write the question',
      'Choose a section and question type. Enter the prompt and use the formula tools for mathematical expressions.',
    ),
    control(
      'Choose the answer',
      'For choices, tap the correct letter. Check marks, difficulty and explanation before saving.',
    ),
    control(
      'Preview and save',
      'Preview to check what students see. Save and next keeps you in the editor.',
      'foot',
    ),
  ],
  organise: [
    control(
      'Arrange sections',
      'Use sections to divide the paper into topics. Check question counts and order.',
    ),
    control(
      'Shared material',
      'Group related questions under one passage instead of repeating it in every prompt.',
    ),
  ],
  preview: [
    control(
      'Student view',
      'Read the questions and options as a student would see them.',
    ),
    control(
      'Make corrections',
      'Return to the paper to edit the wording or answer key.',
      'head',
    ),
  ],
  bank: [
    control(
      'Find questions',
      'Narrow your question bank to the content you need.',
    ),
    control(
      'Reuse questions',
      'Check the prompt and answer before selecting questions for your paper.',
      'foot',
    ),
  ],
  import: [
    control(
      'Choose a source',
      'Check the destination paper and the supported file or text format.',
    ),
    control(
      'Review the import',
      'Verify the question count, choices and answer keys before adding them.',
      'foot',
    ),
  ],
  jamb: [
    control(
      'Set up subjects',
      'Check the subjects required for this paper and how many questions each contains.',
    ),
    control(
      'Check the total',
      'Review the order, total question count and time before saving.',
      'foot',
    ),
  ],
  workspace: [
    control(
      'Exam workspace',
      'Check the selected paper before changing its content.',
    ),
    control(
      'Prepare for students',
      'Check questions and review settings before opening the exam.',
    ),
  ],
  live: [
    control(
      'Monitor an exam',
      'Check the exam and status first. A student in progress has not yet submitted.',
    ),
    control(
      'Find an attempt',
      'Open the relevant student before taking action. Check the name twice before confirming changes.',
    ),
  ],
  reports: [
    control(
      'Find results',
      'Narrow the results by exam or class to review the right attempts.',
    ),
    control(
      'Check visibility',
      'Review marks before release. Students can see only what your school makes available.',
      'admin.reports.releases',
    ),
  ],
  analytics: [
    control(
      'Choose the group',
      'Check which paper and class the figures cover.',
    ),
    control(
      'Interpret the scores',
      'Compare the number of attempts with the average. Missing attempts are different from a zero score.',
    ),
  ],
  'member-form': [
    control(
      'Account details',
      'Enter the correct name and a username unique across staff and students. Wait for the availability check.',
    ),
    control(
      'Check access',
      'Review the role and class assignments. Share credentials privately after saving.',
      'foot',
    ),
  ],
  'add-person': [
    control(
      'Student details',
      'Check spelling, class and username with the student.',
    ),
    control(
      'Register the student',
      'Confirm the details. Your school may require approval before the student can sign in.',
      'foot',
    ),
  ],
  member: [
    control(
      'Verify the account',
      'Check the name, role and username before editing access.',
    ),
    control(
      'Account actions',
      'Look through assignments and available actions. Confirm changes only for the person shown.',
    ),
  ],
  person: [
    control(
      'Student profile',
      'Verify the class and identity before reviewing the record.',
    ),
    control(
      'Student progress',
      'Review available exam records to decide where the student needs help.',
    ),
  ],
  progression: [
    control(
      'Choose a class',
      'Check the current class and destination for progression.',
    ),
    control(
      'Verify the list',
      'Review each selected student before confirming the move.',
      'foot',
    ),
  ],
  'pending-list': [
    control(
      'Waiting for approval',
      'Compare each registration with your school records.',
    ),
    control(
      'Decide on access',
      'Check the class and username before approving or rejecting a request.',
    ),
  ],
  decisions: [
    control(
      'Review requests',
      'Open a request to see who submitted it and what would change.',
    ),
    control(
      'Make a decision',
      'Check the details before accepting or declining. Review the updated status afterwards.',
    ),
  ],
  entrance: [
    control(
      'Common Entrance',
      'Find the relevant entrance paper and check its availability.',
    ),
    control(
      'Manage admissions',
      'Open an exam to review its setup and candidates.',
      'admin.entrance.new',
    ),
  ],
  'entry-desk': [
    control(
      'Find a candidate',
      'Match the applicant to their application details.',
    ),
    control(
      'Check eligibility',
      'Verify the selected exam and admission status before granting access.',
    ),
  ],
  'ce-compose': [
    control(
      'Entrance paper',
      'Enter the exam details and check the candidate requirements.',
    ),
    control(
      'Review setup',
      'Confirm the dates and exam rules before saving.',
      'foot',
    ),
  ],
  releases: [
    control(
      'Choose results',
      'Check the exam and class before changing what students see.',
    ),
    control(
      'Publish carefully',
      'Review marks and confirm release only when grading is complete.',
    ),
  ],
  cloud: [
    control(
      'School connection',
      'Check the school and licence details before making changes.',
    ),
    control(
      'Online access',
      'Check for live activity before changing access. Desktop backups and restores need the school computer.',
      'admin.cloud.power',
    ),
  ],
  usage: [
    control(
      'Check usage',
      'Check the period and school associated with these figures.',
    ),
    control(
      'Review limits',
      'Compare usage with your allowance to plan ahead.',
    ),
  ],
  logs: [
    control(
      'Activity history',
      'Use the recorded time and account to find the event you need.',
    ),
    control(
      'Check the details',
      'Review the affected record and action before following up.',
    ),
  ],
  warnings: [
    control(
      'Review warnings',
      'Match each warning to the student, exam and time.',
    ),
    control(
      'Check context',
      'A warning alone does not establish misconduct. Check the attempt before acting.',
    ),
  ],
  'edit-me': [
    control(
      'Personal details',
      'Check that you are editing the right school account.',
    ),
    control(
      'Save changes',
      'Review the fields you changed and save to update your profile.',
      'foot',
    ),
  ],
  password: [
    control('Verify your identity', 'Enter your current password privately.'),
    control(
      'Set a password',
      'Choose a unique password and repeat it exactly before saving.',
      'foot',
    ),
  ],
  system: [
    control(
      'Connection status',
      'Check your connection before retrying work that needs the server.',
    ),
    control(
      'Stay up to date',
      'Check the installed version and available update information.',
    ),
  ],
  'offline-drafts': [
    control(
      'Saved on this phone',
      'Check which drafts still need a connection.',
    ),
    control(
      'Sync safely',
      'Reconnect and verify a draft is on the server before clearing local work.',
    ),
  ],
  copilot: [
    control(
      'Conversations',
      'Open history on the left or start a new conversation on the right.',
      'head',
    ),
    control(
      'Ask a question',
      'Include the class, subject and task. Review any proposed changes carefully before confirming.',
      'copilot.welcome',
    ),
    control(
      'Attach and send',
      'Use + to attach material. Wait for uploads to finish. Tools offers more ways to work.',
      'foot',
    ),
  ],
  'copilot-favorites': [
    control('Saved items', 'Find work you marked for quick access.'),
    control(
      'Return to work',
      'Open a saved item to review the details in context.',
    ),
  ],
  'copilot-memory': [
    control(
      'What Copilot remembers',
      'Check remembered information for accuracy.',
    ),
    control(
      'Stay in control',
      'Remove details you no longer want used for personalisation.',
    ),
  ],
  'copilot-library': [
    control('Your library', 'Find saved material for your conversations.'),
    control(
      'Review items',
      'Open an item to check its contents before reusing it.',
    ),
  ],
  'copilot-toolbox': [
    control(
      'Pick a tool',
      'Choose the task that matches what you want to accomplish.',
    ),
    control(
      'Supply context',
      'Include the class or exam and check the result before applying changes.',
    ),
  ],
};
export function guideFor(role: string, page: string): Guide | undefined {
  return pages[role + '.' + page] ?? pages[page];
}
