import type { ExamQuestion, PortalUser } from '../api/types';
import { questionIssue } from '../api/copilotReview';

export type StaffRole = 'admin' | 'teacher';
export type DraftQuestion = Pick<ExamQuestion,
  'question_text' | 'option_a' | 'option_b' | 'option_c' | 'option_d' |
  'explanation' | 'difficulty' | 'mandatory' | 'passage_text'
> & { correct_option: string; section_name: string };

export interface Transfer {
  examId: number;
  title: string;
  sectionId: number | null;
  phase: 'check' | 'confirmed';
}

export interface PaperDraft {
  id: string;
  title: string;
  subject: string;
  className: string;
  minutes: number;
  questions: DraftQuestion[];
  transfer?: Transfer;
}

export const MAX_QUESTIONS = 200;
export const MAX_DRAFTS = 10;
export const MAX_FILE_BYTES = 200_000;

export function ownerOf(user: PortalUser | null, schoolCode: string | undefined, portal: string) {
  if (!user || (user.role !== 'teacher' && user.role !== 'admin') || !portal ||
      !user.school_code || user.school_code !== schoolCode || !user.username?.trim() ||
      !Number.isSafeInteger(user.id) || user.id < 0) return null;
  return JSON.stringify([portal, schoolCode, user.role, user.id, user.username.trim()]);
}

export function paperDetails(title: string, className: string, subject: string, minutes: string) {
  if (![title, className, subject].every(v => !!v.trim() && v.trim().length <= 100))
    throw new Error('Use 1 to 100 characters for the title, class and subject.');
  if (!/^\d{1,3}$/.test(minutes.trim()) || +minutes < 1 || +minutes > 360)
    throw new Error('Choose 1 to 360 minutes.');
  return { title: title.trim(), className: className.trim(), subject: subject.trim(), minutes: +minutes };
}

// Both the Windows file importer and portal bulk writer read standalone stems,
// not a loose passage_text. Include the context rather than silently losing it.
export function fullStem(q: Pick<DraftQuestion, 'passage_text' | 'question_text'>) {
  return [q.passage_text?.trim(), q.question_text.trim()].filter(Boolean).join('\n\n');
}

const plain = (v: unknown) => typeof v === 'string' ? v.trim() : '';
export const stemKey = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();

export function prepareQuestion(q: Partial<ExamQuestion>): DraftQuestion {
  if (q.image_url || q.diagram_url || q.option_e) throw new Error('Only text and maths with up to four choices fit this draft.');
  const normalized: DraftQuestion = {
    question_text: plain(q.question_text), passage_text: plain(q.passage_text),
    option_a: plain(q.option_a), option_b: plain(q.option_b), option_c: plain(q.option_c), option_d: plain(q.option_d),
    correct_option: plain(q.correct_option).toUpperCase(), explanation: plain(q.explanation),
    mandatory: !!q.mandatory, difficulty: q.difficulty === 'easy' || q.difficulty === 'hard' ? q.difficulty : 'medium',
    section_name: plain(q.section_name) || 'Questions',
  };
  if (!normalized.question_text) throw new Error('Enter the question.');
  const error = questionIssue({
    question: fullStem(normalized), option1: normalized.option_a, option2: normalized.option_b,
    option3: normalized.option_c, option4: normalized.option_d, answer: normalized.correct_option,
  });
  if (error) throw new Error(error);
  if ((normalized.explanation?.length ?? 0) > 4000) throw new Error('Shorten the explanation to 4,000 characters.');
  if (normalized.section_name.length > 100) throw new Error('Shorten the section name to 100 characters.');
  return normalized;
}

export function checkQuestions(questions: DraftQuestion[]) {
  if (!questions.length || questions.length > MAX_QUESTIONS) throw new Error('Use 1 to 200 questions in a paper.');
  const stems = new Set<string>();
  questions.forEach((q, i) => {
    const key = stemKey(fullStem(prepareQuestion(q)));
    if (stems.has(key)) throw new Error('Question ' + (i + 1) + ' repeats an existing stem.');
    stems.add(key);
  });
}

export function asDesktopPaper(p: PaperDraft) {
  checkQuestions(p.questions);
  const sectionNames = Array.from(new Set(p.questions.map(q => q.section_name)));
  return {
    name: p.title, class: p.className, duration: p.minutes, subject: p.subject, calculator: 'none',
    specialisation: 'General', maxWarnings: 5,
    sections: sectionNames.map(name => ({
      name, questionsToShow: 0, randomize: 0, groups: [],
      questions: p.questions.filter(q => q.section_name === name).map(q => ({
        text: fullStem(q), opt1: q.option_a, opt2: q.option_b, opt3: q.option_c, opt4: q.option_d,
        answer: 'ABCD'.indexOf(q.correct_option) + 1, mandatory: !!q.mandatory, explanation: q.explanation || '',
      })),
    })),
  };
}

function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > MAX_QUESTIONS ||
      value.some(item => !item || typeof item !== 'object' || Array.isArray(item)))
    throw new Error('Check the sections and questions in the desktop file.');
  return value;
}

export function readDesktopPaper(text: string, id: string): PaperDraft {
  if (text.length > MAX_FILE_BYTES) throw new Error('Use a desktop JSON file under 200 KB.');
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Choose a valid CogniTara exam JSON file.'); }
  const details = paperDetails(plain(data?.name), plain(data?.class), plain(data?.subject), String(data?.duration));
  const questions: DraftQuestion[] = [];
  for (const section of rows(data.sections)) {
    function append(raw: Record<string, unknown>, passage?: string) {
      if (raw.img || raw.image_data || raw.opt5) throw new Error('This file contains a diagram or fifth option. Use it on the PC.');
      const key = String(raw.answer);
      if (!/^[1-4]$/.test(key)) throw new Error('Check the answer key for question ' + (questions.length + 1) + '.');
      questions.push(prepareQuestion({
        question_text: plain(raw.text), option_a: plain(raw.opt1), option_b: plain(raw.opt2),
        option_c: plain(raw.opt3), option_d: plain(raw.opt4), correct_option: 'ABCD'[+key - 1],
        mandatory: raw.mandatory === true || raw.mandatory === 1, explanation: plain(raw.explanation),
        passage_text: passage, section_name: plain(section.name),
      }));
    }
    for (const q of rows(section.questions ?? [])) append(q);
    for (const group of rows(section.groups ?? [])) {
      if (group.img) throw new Error('This passage uses a diagram. Use this paper on the PC.');
      const passage = [plain(group.instruction), plain(group.content)].filter(Boolean).join('\n');
      for (const q of rows(group.questions)) append(q, passage);
    }
  }
  checkQuestions(questions);
  return { id, ...details, questions };
}

export function scoreRun(questions: DraftQuestion[], answers: Record<number, string>) {
  return questions.reduce((score, q, i) => score + Number(answers[i] === q.correct_option), 0);
}
