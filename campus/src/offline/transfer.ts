import { apiRequest, getApiBaseUrl } from '../api/client';
import { fetchMe } from '../api/auth';
import { bulkImportQuestions } from '../api/exams';
import { mutateCommonEntrance } from '../api/admin';
import { checkQuestions, fullStem, ownerOf, PaperDraft, StaffRole, stemKey, Transfer } from './draft';

type Row = Record<string, unknown>;
export type Choice = { id: number; title: string };
export type Destination = Choice & { className: string };
export type Target = Destination & { sections: Choice[]; existing: string[] };

function list(value: unknown): Row[] {
  if (!Array.isArray(value) || value.some(v => !v || typeof v !== 'object'))
    throw new Error('The portal returned an incomplete paper. Refresh and try again.');
  return value;
}

function destination(row: Row, role: StaffRole): Destination | null {
  const id = Number(row.local_id);
  if (!Number.isSafeInteger(id) || id < 1 || typeof row.name !== 'string' || !row.name.trim() ||
      row.active !== false || row.deactivated || row.is_active || row.is_jamb || row.exam_body ||
      row.is_standardized || (role === 'admin' && row.effective_permission !== 'admin')) return null;
  return { id, title: row.name.trim(), className: String(row.exam_class ?? row.target_class ?? '') };
}

const path = (role: StaffRole) => role === 'admin' ? '/api/v1/portal/common-entrance' : '/api/v1/portal/exams';

export async function destinations(role: StaffRole) {
  const data = await apiRequest<Row>(path(role));
  if (data?.ok !== true) throw new Error('Could not verify your school papers.');
  return list(data.exams).map(row => destination(row, role)).filter((v): v is Destination => v !== null);
}

// Do not let the Common Entrance API's default-paper fallback redirect a write.
export async function inspectTarget(role: StaffRole, expected: Destination): Promise<Target> {
  const ce = role === 'admin';
  const data = await apiRequest<Row>(ce ? path(role) : path(role) + '/' + expected.id,
    ce ? { query: { exam_local_id: expected.id } } : {});
  if (data?.ok !== true || (ce && data.selected_exam_id !== expected.id))
    throw new Error('This draft is unavailable. Check access and select it again.');
  const raw = ce ? list(data.exams).find(e => Number(e.local_id) === expected.id) : data.exam as Row;
  const exam = raw && destination(raw, role);
  if (!exam || exam.id !== expected.id || exam.title !== expected.title ||
      exam.className !== expected.className || Number(data.active_count || 0) > 0 ||
      (ce && list(data.attempts).some(a => Number(a.exam_local_id) === exam.id && !a.completed_at))) {
    throw new Error('The paper changed or has live attempts. Choose an inactive draft.');
  }
  const sections = list(data.sections).map(section => {
    const id = Number(section.local_id);
    if (!Number.isSafeInteger(id) || id < 1 || typeof section.section_name !== 'string' ||
        (ce && Number(section.exam_local_id) !== exam.id)) throw new Error('The portal could not confirm the sections.');
    return { id, title: section.section_name };
  });
  const existing = list(data.questions).map(q => {
    if (typeof q.question !== 'string') throw new Error('Cannot check for duplicate questions.');
    return stemKey(q.question);
  });
  return { ...exam, sections, existing };
}

export function checkConflicts(paper: PaperDraft, target: Target) {
  const existing = new Set(target.existing);
  return paper.questions.filter(q => existing.has(stemKey(fullStem(q)))).length;
}

// A transfer only appends questions. It never creates/publishes a live exam,
// overwrites a paper, or sets a destination from imported IDs. Mark the write
// as uncertain on disk BEFORE posting. Never schedule or replay a POST.
export async function transferDraft(params: {
  role: StaffRole;
  owner: string;
  currentOwner: () => string | null;
  paper: PaperDraft;
  target: Target;
  section: Choice | null;
  record: (transfer: Transfer) => Promise<void>;
}) {
  const { role, owner, currentOwner, paper, target, section, record } = params;
  const assertOwner = () => {
    if (!owner || owner !== currentOwner()) throw new Error('Your account changed. Open your drafts again.');
  };
  assertOwner();
  if (paper.transfer) throw new Error('This draft has already been sent or needs checking.');
  checkQuestions(paper.questions);
  const me = await fetchMe();
  if (role !== me.user.role || ownerOf(me.user, me.school?.school_code, getApiBaseUrl()) !== owner)
    throw new Error('Sign in to the original school account before sending.');
  assertOwner();
  const fresh = await inspectTarget(role, target);
  const sectionId = section?.id ?? null;
  if (section ? !fresh.sections.some(s => s.id === section.id && s.title === section.title) : fresh.sections.length !== 0)
    throw new Error('The destination section changed. Choose it again.');
  if (fresh.existing.length !== target.existing.length || checkConflicts(paper, fresh))
    throw new Error('This paper changed or contains matching questions. Check the destination first.');
  assertOwner();
  const pending: Transfer = { examId: target.id, title: target.title, sectionId, phase: 'check' };
  await record(pending);
  assertOwner();
  try {
    if (role === 'admin') {
      const result = await mutateCommonEntrance({
        action: 'add_questions', exam_id: target.id, section_local_id: sectionId,
        questions: paper.questions.map(q => ({
          question: fullStem(q), option1: q.option_a, option2: q.option_b, option3: q.option_c, option4: q.option_d,
          answer: q.correct_option, difficulty: q.difficulty, mandatory: q.mandatory, explanation: q.explanation,
        })),
      });
      if (result?.ok !== true || result.added !== paper.questions.length) throw new Error('Unconfirmed receipt.');
    } else {
      await bulkImportQuestions(target.id, {
        questions: paper.questions.map(q => ({ ...q, question_text: fullStem(q), passage_text: undefined,
          section_id: sectionId, group_id: null })),
      }, role);
    }
    assertOwner();
    await record({ ...pending, phase: 'confirmed' });
  } catch {
    throw new Error('Transfer not confirmed. Check the destination before trying again.');
  }
}
