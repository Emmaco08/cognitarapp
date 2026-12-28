import type { CopilotFollowupItem, CopilotMessage } from '../../api/types';
import type { StaffRole } from '../../api/copilotContext';

// Keyboard, quote, attachment and follow-up layout changes need not emit a scroll event.
export function isAtLatest(content: number, viewport: number, offset: number, pinned: boolean) {
  if (viewport <= 0 || content <= viewport) return true;
  return content - viewport - Math.max(0, offset) <= (pinned ? 60 : 28);
}

const restricted = /\b(?:approve|decline|reject|reset|register|enrol|delete|remove|erase|publish|apply|upload|save|send|contact|email|notify|sign in|log in|download|export|activate|deactivate|refund|share|unlock|confirm|change|assign|insert|update|import|extract|pin|token|password|passcode|secret|credentials?|api key|open|go to|navigate|browse|click|tap|sign up|schedule|permanently|remember|forget)\b|https?:|[@<>{}]|(?:\d{7})/i;
const noise = /(?:\b(?:three|3)\s*(?:to|[-\u2013\u2014])\s*(?:six|6)\s*words?\b|(?:your|insert|enter|sample)\s+(?:name|topic|class|prompt)\s+here|(?:follow_?ups?|closing_question|thread_title|prompt|example)\s*[:=]|\[.*?\]|\.{3}|…)/i;
const dependant = /^(?:and\b|actually\b|instead\b|sorry\b|no[,\s]|what about|how about|why\b|yes\b|the (?:first|second|last)|those\b|same\b|again\b|this\b|that\b|i meant\b|now\b)|\b(?:it|that|this|these|those|them|above|earlier|previous|last one)\b/i;
const classPattern = /\b(?:JSS?|SSS?|JS|primary|basic|grade)\s*[1-9]\d?[a-f]?\b/ig;
const topicPattern = /\b(?:equivalent fractions?|fractions?|quadratic equations?|linear equations?|algebra|geometry|trigonometry|probability|photosynthesis|respiration|evaporation|cells?|food chains?|water cycle|electricity|gravity|punctuation|reading comprehension|phonics|biology|mathematics|maths|physics|chemistry|economics|agricultural science|english|literature|geography|government)\b/ig;
const samePrivacy = (a: CopilotMessage, b: CopilotMessage) =>
  (a.privacy === 'private') === (b.privacy === 'private');
const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const useful = (text: string) => words(text).filter(w => w.length >= 4 &&
  !/^(which|would|does|show|their|about|with|have|what|from|this|that|these|those|more|using|into|them|could|your|please|explain|make|some|give|help|only|above|should|just|want|already|there|next|answer|tell|list|need|include|were|here|previous|without|step|steps|based|compare|students|school|class|latest|review|check|draft|each|first|last|write|read|data)$/.test(w)
).map(w => w.replace(/s$/, ''));
const nearMatch = (one: string, two: string) => {
  const a = new Set(useful(one)), b = new Set(useful(two));
  return a.size && b.size && [...a].filter(w => b.has(w)).length / Math.max(a.size, b.size) > .72;
};

export function canSuggest(prompt: string, role: StaffRole) {
  return prompt.trim().length > 0 && prompt.length <= 200 && !restricted.test(prompt) && !noise.test(prompt) &&
    !/^(yes|proceed|do it|ok|sure|no|continue)[.!]?$/i.test(prompt) &&
    !(role === 'admin' && /\b(?:parent briefs?|report[ -]card remarks?|regular class (?:tests?|exams?|quizzes)|lesson plans?|classroom)\b/i.test(prompt)) &&
    !(role === 'teacher' && /\b(?:admissions?|cutoffs?|common entrance|registrations?|approvals?|staff accounts?)\b/i.test(prompt));
}

// Favour the latest correction ("SS 2, not SS 1"), and only carry context
// through an explicit continuation within this conversation.
function specific(text: string, pattern: RegExp) {
  const positive = text.split(/\b(?:not|rather than|instead of|except)\b/i)[0];
  const matches = positive.match(pattern);
  if (!matches?.length) return '';
  return matches.length > 1 && /\b(?:vs|versus|and|between)\b/i.test(positive) ? '' : matches[matches.length - 1];
}
export function matchingChoice(question: CopilotMessage | undefined, answer: CopilotMessage, role: StaffRole) {
  const prompt = answer.followups?.[0]?.prompt;
  const closing = answer.closing_question;
  if (!question || question.role !== 'user' || !samePrivacy(question, answer) || !prompt || !closing ||
      answer.followup_mode !== 'yes_no' || !canSuggest(prompt, role) || !canSuggest(closing, role) ||
      !closing.endsWith('?') || /\bor\b/i.test(closing)) return false;
  // A generic "Yes" must never dispatch an unrelated command hidden behind it.
  const visible = new Set(useful(closing));
  const context = new Set(useful([question.content, question.focus_label, answer.content].join(' ')));
  return useful(prompt).some(word => visible.has(word)) && useful(prompt).some(word => context.has(word));
}

function priorTask(history: CopilotMessage[], ask: CopilotMessage) {
  if (!dependant.test(ask.content) || ask.attachments_meta?.length) return '';
  for (let i = history.length - 1; i > 0; i -= 2) {
    const previous = history[i - 1], reply = history[i];
    if (previous.role !== 'user' || reply.role !== 'assistant' || reply.error_code || reply.stopped ||
        reply.is_streaming || !samePrivacy(reply, ask) || !samePrivacy(previous, ask) ||
        previous.focus_label !== ask.focus_label) break;
    if (!dependant.test(previous.content) || useful(previous.content).length >= 2) return previous.content;
  }
  return '';
}

export function suggestedTurns(
  role: StaffRole, question: CopilotMessage | undefined, answer: CopilotMessage, history: CopilotMessage[] = [],
): CopilotFollowupItem[] {
  if (question?.role !== 'user' || answer.role !== 'assistant' || !samePrivacy(question, answer) ||
      answer.error_code || answer.is_streaming || answer.stopped || answer.closing_question ||
      answer.choice_resolved || answer.followup_mode === 'yes_no' || !answer.content.trim() ||
      /^(?:done|ok|thanks|hello|hi|sure|welcome)[.! ]*$/i.test(answer.content.trim()) ||
      /\?\s*[*_]*$/.test(answer.content) ||
      /\b(?:couldn.t|can.t|cannot|unable to|could not|not available|no access|no (?:data|results|records)|permission denied|not enough|not found|please (?:provide|specify|select))\b/i.test(answer.content)) return [];
  const post = !!answer.post_followups?.length;
  if (!post && (answer.proposal || answer.proposed_actions?.length || answer.plan_card || answer.input_card ||
      answer.question_patch || answer.receipt)) return [];
  const text = question.content.trim();
  if (!text || /^(?:hello|hi|thanks|hey|thank you|ok|bye|good (?:morning|evening|afternoon))\b[^a-z]*$/i.test(text)) return [];
  const prior = priorTask(history, question);
  const context = [text, question.focus_label, question.quoted_text, answer.content, prior].filter(Boolean).join(' ');
  const level = specific(text, classPattern) || specific(question.focus_label || '', classPattern) ||
    specific(prior, classPattern) || specific(answer.content, classPattern);
  const topic = specific(text, topicPattern) || specific(question.focus_label || '', topicPattern) ||
    specific(answer.content, topicPattern) || specific(prior, topicPattern);
  const subject = topic ? ' on ' + topic : '';
  const group = level ? ' for ' + level : '';
  const results = /\b(results?|scores?|compare|performance|marks?|learning gaps?|average|pass rate|attempts?|grades?|percent)\b/i;
  const plan = /\b(lesson|revision|explain|example|reteach|practice|activities|teach|remediation|remediate|exit ticket)\b/i;
  const paper = /\b(questions?|quiz|paper|blueprint|readiness|exam|distractors?|mcqs?)\b/i;
  const candidates: string[] = [];
  const alreadyAsked = new Set(history.filter(m => m.role === 'user' && samePrivacy(m, question)).map(m => m.content.toLowerCase()));
  const push = (value: string) => {
    const prompt = value.replace(/\s+/g, ' ').trim();
    if (prompt && !alreadyAsked.has(prompt.toLowerCase()) && !nearMatch(prompt, text) && !candidates.some(p => nearMatch(prompt, p) || p === prompt)) candidates.push(prompt);
  };

  // Server labels are often only 3-6 words. Require the *actual request*
  // to be specific, readable and corroborated by the visible conversation.
  const anchors = new Set(useful(context));
  for (const item of (post ? answer.post_followups : answer.followups) ?? []) {
    const prompt = item.prompt.trim();
    const target = specific(prompt, classPattern);
    const topicReference = specific(prompt, topicPattern);
    if (!canSuggest(prompt, role) || words(prompt).length < 7 ||
        !/^(?:can |how |what |which |why |when |show |compare |summari[sz]e |draft |write |explain |break |check |identify |outline |plan |list |give |suggest |design |review |rewrite |group |turn |calculate |find |rank |analyse |analyze |help )/i.test(prompt) ||
        (topicReference && !context.toLowerCase().includes(topicReference.toLowerCase())) ||
        (target && target.toUpperCase().replace(/\s/g, '') !== level.toUpperCase().replace(/\s/g, '')) ||
        !useful(prompt).some(w => anchors.has(w))) continue;
    push(prompt);
  }
  if (!post) {
    const intent = text + ' ' + (question.tool_id || '');
    const task = [results, paper, plan].some(r => r.test(intent)) && !/^(?:why|what about|how about|actually|i meant|no[,\s])/i.test(text)
      ? intent : intent + ' ' + prior;
    const figures = /\b\d+(?:\.\d+)?%|\b\d+\s*(?:of|\/|out of)\s*\d+\b/.test(answer.content);
    if (/\b(cutoff|cut-off|admissions?|merit list)\b/i.test(task) && role === 'admin') {
      push('How would ties at the proposed cutoff affect the number of eligible candidates' + group + '?');
      push('Which assumptions in this admissions analysis should the review panel verify first?');
    } else if (/\b(registrations?|approvals?|applicants?)\b/i.test(task) && role === 'admin') {
      push('Group these registration issues' + group + ' by what needs a person to review, without naming students.');
      push('Draft a checklist for checking possible duplicate registrations' + group + ' before a decision.');
    } else if (/\b(coverage|staffing|workload|timetables?)\b/i.test(task) && role === 'admin') {
      push('Which gaps' + group + ' are confirmed, and which ones could be missing records?');
      push('Rank these staffing and coverage concerns by the impact on upcoming assessments.');
    } else if (results.test(task) && (results.test(answer.content) || figures || /\bcomparison\b/i.test(answer.content))) {
      push(role === 'teacher'
        ? 'Plan a 20-minute revision lesson' + subject + group + ' based on these results, with an exit ticket.'
        : 'Draft a short briefing for the principal about these results' + group + ', with one decision and no student names.');
      const average = /\b(?:average|mean)(?: score)?\s*(?:was|is|:|of)?\s*(\d+(?:\.\d+)?%)/i.exec(answer.content);
      if (average) push('How did you calculate the ' + average[1] + ' average' + group + ', and which attempts did you count?');
      else if (figures) push('Which attempts' + group + ' were counted, and how did you calculate the figures?');
    } else if (paper.test(task) && (paper.test(answer.content) || /\b(?:answer key|options?|stem)\b/i.test(answer.content))) {
      push('Which wording in these questions' + subject + ' could confuse a student' + (level ? ' in ' + level : '') + ', and how would you clarify it?');
      push('Check the answers' + group + ' against the questions and explain any mismatch without editing the paper.');
    } else if (role === 'teacher' && topic && (plan.test(task) || plan.test(answer.content))) {
      push('What common mistake' + (topic ? ' with ' + topic : '') + ' should I look for' + (level ? ' in ' + level : '') + ', and how can I spot it?');
      push('Give me one worked example' + subject + group + ' and a short practice task with an answer.');
    } else if (question.attachments_meta?.some(a => a.kind === 'image') && /\b(?:photo|image|diagram|chart|picture)\b/i.test(context)) {
      push('From your description, which details are directly visible and which are interpretations?');
    }
    if (answer.sources?.length) push('Which claims in this answer are supported by the sources, and which need more evidence?');
  }
  return candidates.slice(0, 2).map(prompt => ({label: prompt, prompt}));
}
