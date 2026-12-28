import { normalizeV12ParticleKey, type V12WorkGlyph } from '../art/particleMath';

export interface CopilotWorkStage {
  shape: V12WorkGlyph;
  label: string;
}

const GREETING_RE =
  /^(hi+|hey+|hello+|yo+|good\s*(morning|afternoon|evening|day)|how\s*are\s*you|how\s*far|what'?s\s*up|thanks?|thank\s*you|ok+|okay|cool|nice|great|bye|goodbye)[!.,?\s]*$/i;

/**
 * Picks an honest initial work state (one of the 15 V12 work glyphs + human label)
 * before the first live NDJSON server status arrives. Never invents fake progress steps.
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

  if (hasAttachment || tool === 'scan' || /\b(upload|attach|pdf|docx|scan|extract\s+from|parse\s+file)\b/i.test(lower)) {
    return [{ shape: 'scan', label: 'Scanning your attachment...' }];
  }

  if (
    tool === 'web' ||
    /\b(search\s+the\s+web|web\s+search|google|latest|current|news|syllabus|nerdc|waec\s+20|jamb\s+20|online\s+source)\b/i.test(lower)
  ) {
    return [{ shape: 'search', label: 'Searching live sources...' }];
  }

  if (
    tool === 'generate' ||
    tool === 'blueprint' ||
    tool === 'forms' ||
    tool === 'ce-questions' ||
    /\b(generate|draft|write|create|build|make)\b.*\b(question|mcq|exam|paper|quiz|test|form\s*b|blueprint|passage)\b/i.test(lower)
  ) {
    return [{ shape: 'draft', label: 'Drafting exam content...' }];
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
    return [{ shape: 'people', label: 'Checking school roster...' }];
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
    return [{ shape: 'analyse', label: 'Analysing school records...' }];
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
      {
        shape: role === 'admin' ? 'school' : 'verify',
        label: role === 'admin' ? 'Checking school status...' : 'Checking exam status...',
      },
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
    return [{ shape: 'plan', label: 'Checking school setup...' }];
  }

  return [{ shape: 'robot', label: 'Thinking...' }];
}

/**
 * Maps a live NDJSON server status event (using server-provided glyph allowlist first,
 * then semantic label matching) to one of the 15 V12 work glyphs.
 */
export function shapeForServerStatus(label: string, explicitGlyph?: string): V12WorkGlyph {
  if (explicitGlyph) {
    const normalized = normalizeV12ParticleKey(explicitGlyph);
    if (
      normalized === 'robot' ||
      normalized === 'read' ||
      normalized === 'draft' ||
      normalized === 'verify' ||
      normalized === 'search' ||
      normalized === 'analyse' ||
      normalized === 'learn' ||
      normalized === 'writing' ||
      normalized === 'people' ||
      normalized === 'saving' ||
      normalized === 'help' ||
      normalized === 'scan' ||
      normalized === 'time' ||
      normalized === 'plan' ||
      normalized === 'school'
    ) {
      return normalized;
    }
  }
  const s = (label || '').toLowerCase();
  if (/web|search|source|internet|brows|online/.test(s)) return 'search';
  if (/scan|ocr|photo|image|worksheet|extract/.test(s)) return 'scan';
  if (/sav|memory|prefer|stor/.test(s)) return 'saving';
  if (/write|writing|summar|remark|letter|parent/.test(s)) return 'writing';
  if (/question|draft|form\s*b|parallel|blueprint|mcq/.test(s)) return 'draft';
  if (/score|result|analytic|chart|compare|report|cutoff|broadsheet|risk|usage|grade|stat|doctor/.test(s)) return 'analyse';
  if (/verify|check|audit|review|ready|integrity|warning|confirm/.test(s)) return 'verify';
  if (/teacher|student|admin|people|roster|approval|account|applicant/.test(s)) return 'people';
  if (/school|overview|briefing|entrance|class/.test(s)) return 'school';
  if (/plan|stag|prepar|setup|rollover/.test(s)) return 'plan';
  if (/time|live|sitting|timer|pause|resume/.test(s)) return 'time';
  if (/learn|remediat|revision|tier|curriculum/.test(s)) return 'learn';
  if (/read|fetch|load|lookup|exam|section|paper/.test(s)) return 'read';
  if (/help|clarif|ask/.test(s)) return 'help';
  return 'robot';
}
