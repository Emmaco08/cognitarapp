import { suggestedTurns } from './copilotConversation';
import type { CopilotActorProfile, CopilotMessage } from '../../api/types';
import type { CopilotFocus, StaffRole } from '../../api/copilotContext';

export type Idea = { key: string; label: string; prompt: string; icon: string };

const starters: Record<string, Idea> = {
  brief: {
    key: 'brief', label: 'What needs my attention?', icon: 'clock',
    prompt: 'Check current exam activity and any waiting requests. Rank the three most urgent things I can act on. Separate confirmed counts from unavailable data. Tell me what I should do first and why. Do not change any records.',
  },
  approvals: {
    key: 'approvals', label: 'Review pending registrations', icon: 'users',
    prompt: 'Check pending registrations by class. Show the counts, blockers and a review checklist. Flag possible duplicates for human review without rejecting or approving anyone.',
  },
  coverage: {
    key: 'coverage', label: 'Find gaps in exam coverage', icon: 'layers',
    prompt: 'Check class and subject coverage against the current school programme. Show missing combinations, owner if known and the next step. Distinguish a missing record from a confirmed gap.',
  },
  compare: {
    key: 'compare', label: 'Explain the results', icon: 'chart',
    prompt: 'Review recent completed assessments for this class. Compare only comparable papers. Show how many attempts are included, what changed and a practical next step. Do not list student names or infer causes from averages alone.',
  },
  remediate: {
    key: 'remediate', label: 'Plan a revision lesson', icon: 'book',
    prompt: 'Use the most recent completed results available for this class to pick one learning gap. If the evidence is missing, ask me for the topic. Plan a 20-minute revision lesson with an example, guided practice and an exit ticket with answers.',
  },
  blueprint: {
    key: 'blueprint', label: 'Plan a new paper', icon: 'file-plus',
    prompt: 'Help me plan an assessment. Ask for missing class, topic and duration first. Then draft a table of skills, question types, marks and minutes. Check that the totals add up. Keep it as a draft.',
  },
  readiness: {
    key: 'readiness', label: 'Review question quality', icon: 'check-circle',
    prompt: 'Check this paper for unclear wording, weak distractors, repeated stems and incorrect keys. Show the question number, evidence and a proposed fix for each issue. Tell me if the questions are not accessible. Review only.',
  },
  cutoff: {
    key: 'cutoff', label: 'Compare admission cutoffs', icon: 'chart',
    prompt: 'Simulate three cutoff scenarios for this Common Entrance paper using completed attempts only. Show eligible counts, ties at each boundary, and missing data. Ask for the seat limit if needed. Do not change admission decisions.',
  },
  entrance: {
    key: 'ce', label: 'Check admissions readiness', icon: 'grad',
    prompt: 'Review this Common Entrance paper, section coverage, candidate readiness and pending reviews. Separate verified facts from what still needs checking. Give me a short priority list. Do not change anything.',
  },
  principal: {
    key: 'principal', label: 'Draft a board briefing', icon: 'doc',
    prompt: 'Prepare a concise board update on assessment coverage, participation and results. For each figure state the period and denominator. Include one decision for leadership, note missing data and omit all student identifiers.',
  },
};

export function workflowIdeas(role: StaffRole, focus: CopilotFocus | null, profile: CopilotActorProfile | null): Idea[] {
  if (focus?.kind === 'exam') return [starters.readiness, starters.compare, starters.remediate];
  if (focus?.kind === 'ce_exam') return [starters.entrance, starters.cutoff, starters.readiness];
  if (focus?.kind === 'class') return role === 'teacher'
    ? [starters.compare, starters.remediate, starters.blueprint]
    : [starters.compare, starters.coverage, starters.principal];
  if (role === 'admin') return [
    profile?.pending_approvals_count ? starters.approvals : starters.brief,
    starters.coverage, starters.principal,
  ];
  return [
    profile?.active_exam_count ? starters.brief : starters.blueprint,
    starters.compare, starters.remediate,
  ];
}

export const toolDraft = (id: string): string | undefined =>
  Object.values(starters).find(item => item.key === id)?.prompt;

// Supplement, never replace, the server's reply choices. No approval prompts
// or silent mutations. A next step always refers to the preceding turn.
export function nextSteps(role: StaffRole, question: CopilotMessage | undefined, answer: CopilotMessage) {
  return answer.followups?.length || answer.post_followups?.length ? [] : suggestedTurns(role, question, answer);
}
