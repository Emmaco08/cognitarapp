import type { CopilotShape } from '../art/particleMath';

export interface CopilotWorkStage {
  shape: CopilotShape;
  label: string;
}

const GREETING_RE =
  /^(hi+|hey+|hello+|yo+|good\s*(morning|afternoon|evening|day)|how\s*are\s*you|how\s*far|what'?s\s*up|thanks?|thank\s*you|ok+|okay|cool|nice|great|bye|goodbye)[!.,?\s]*$/i;

/**
 * Picks contextual initial work stages (particle shape + human label) based on the user's
 * actual prompt, selected tool, and attachment so simple greetings stay calm and never display
 * canned "Finding records / Reviewing results / Preparing summary" stages.
 */
export function resolveWorkPlan(
  prompt: string,
  toolId?: string | null,
  hasAttachment?: boolean,
  role?: 'teacher' | 'admin'
): CopilotWorkStage[] {
  const clean = (prompt || '').trim();
  const lower = clean.toLowerCase();
  const tool = (toolId || '').trim().toLowerCase();

  if (!hasAttachment && !tool && GREETING_RE.test(clean)) {
    return [{ shape: 'robot', label: 'Thinking...' }];
  }

  if (hasAttachment || /\b(upload|attach|pdf|docx|extract\s+from|parse\s+file)\b/i.test(lower)) {
    return [
      { shape: 'page', label: 'Reading your attachment...' },
      { shape: 'book', label: 'Extracting key details...' },
    ];
  }

  if (
    tool === 'web' ||
    /\b(search\s+the\s+web|web\s+search|google|latest|current|news|syllabus|nerdc|waec\s+20|jamb\s+20|online\s+source)\b/i.test(lower)
  ) {
    return [
      { shape: 'lens', label: 'Searching live sources...' },
      { shape: 'knot', label: 'Putting sources together...' },
    ];
  }

  if (
    /\b(matrix|matrices|integral|derivative|equation|formula|solve|calculate|simplify|quadratic|chemistry|physics|stoichiometry|balance\s+the\s+equation|triangle|diagram|graph)\b/i.test(
      lower
    ) ||
    clean.includes('$') ||
    clean.includes('\\frac') ||
    clean.includes('\\begin')
  ) {
    return [
      { shape: 'atom', label: 'Working through the math...' },
      { shape: 'tick', label: 'Checking the steps...' },
    ];
  }

  if (
    tool === 'generate' ||
    tool === 'blueprint' ||
    tool === 'forms' ||
    tool === 'ce-questions' ||
    /\b(generate|draft|write|create|build|make)\b.*\b(question|mcq|exam|paper|quiz|test|form\s*b|blueprint|passage)\b/i.test(lower)
  ) {
    return [
      { shape: 'book', label: 'Drafting exam questions...' },
      { shape: 'tick', label: 'Verifying answer keys...' },
    ];
  }

  if (
    tool === 'add-teacher' ||
    tool === 'teachers' ||
    tool === 'students' ||
    tool === 'approvals' ||
    tool === 'admins' ||
    tool === 'promote' ||
    /\b(add|create|register|enroll|enrol|edit|approve|promote|graduate|remove)\b.*\b(teacher|student|admin|candidate|applicant|class)\b/i.test(
      lower
    )
  ) {
    return [
      { shape: 'lens', label: 'Checking school roster...' },
      { shape: 'page', label: 'Preparing action form...' },
    ];
  }

  if (
    tool === 'compare' ||
    tool === 'at-risk' ||
    tool === 'cutoff' ||
    tool === 'broadsheet' ||
    tool === 'principal' ||
    tool === 'usage-insights' ||
    tool === 'remediate' ||
    tool === 'doctor' ||
    /\b(score|result|average|analytic|report|broadsheet|cutoff|merit|at[\s-]?risk|struggling|perform|compare|remediat|usage|adoption|pass\s*rate)\b/i.test(
      lower
    )
  ) {
    return [
      { shape: 'chart', label: 'Analyzing performance data...' },
      { shape: 'knot', label: 'Preparing your summary...' },
    ];
  }

  if (
    tool === 'invigilate' ||
    tool === 'forensics' ||
    tool === 'logs' ||
    tool === 'audit-school' ||
    tool === 'readiness' ||
    tool === 'brief' ||
    /\b(live|sitting|pause|resume|warning|integrity|forensic|audit|briefing|ready|readiness|log|status|overview)\b/i.test(
      lower
    )
  ) {
    return [
      { shape: 'lens', label: role === 'admin' ? 'Checking school status...' : 'Checking exam status...' },
      { shape: 'tick', label: 'Verifying details...' },
    ];
  }

  if (
    tool === 'ce' ||
    tool === 'ce-staff' ||
    tool === 'handover' ||
    tool === 'settings' ||
    tool === 'classes' ||
    tool === 'subjects' ||
    tool === 'new-term'
  ) {
    return [
      { shape: 'page', label: 'Checking school setup...' },
      { shape: 'knot', label: 'Preparing options...' },
    ];
  }

  // Short conversational messages stay concise
  if (clean.length <= 28 && !clean.includes('?')) {
    return [{ shape: 'robot', label: 'Thinking...' }];
  }

  return [
    { shape: 'robot', label: 'Thinking...' },
    { shape: 'knot', label: 'Putting an answer together...' },
  ];
}

/**
 * Maps a live NDJSON server status string (e.g. "Searching the web...",
 * "Generating original exam questions...", "Checking school data...") to the
 * most fitting V11 particle shape so particle geometry tracks real AI activity.
 */
export function shapeForServerStatus(label: string): CopilotShape {
  const s = (label || '').toLowerCase();
  if (/web|search|source|internet|lookup|find/.test(s)) return 'lens';
  if (/question|draft|form\s*b|parallel|blueprint|mcq|extract/.test(s)) return 'book';
  if (/score|result|analytic|chart|compare|report|cutoff|broadsheet|risk|usage|grade|stat/.test(s)) return 'chart';
  if (/math|calc|diagram|svg|formula|science|chem|phys/.test(s)) return 'atom';
  if (/verify|check|audit|review|ready|integrity|warning|confirm/.test(s)) return 'tick';
  if (/upload|file|pdf|doc|form|roster|teacher|student|class|setting|memory|save|prefer/.test(s)) return 'page';
  if (/summar|combin|synthes|plan|prepar/.test(s)) return 'knot';
  return 'robot';
}
