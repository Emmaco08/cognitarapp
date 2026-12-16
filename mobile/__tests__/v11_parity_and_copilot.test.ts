import fs from 'fs';
import path from 'path';
import {
  containsMathMarkup,
  formatFormulaInline,
  parseLatexToAst,
  parseMathSegments,
} from '../src/components/exam/InlineMathText';
import {
  resolveWorkPlan,
  shapeForServerStatus,
} from '../src/components/copilot/CopilotWorkPlanner';
import {
  normalizeCopilotMarkdown,
  parseInlineTokens,
  parseMarkdownBlocks,
  tokenizeMarkdownForReveal,
} from '../src/components/copilot/CopilotMarkdown';
import { useAuthStore } from '../src/stores/authStore';
import { useCopilotStore } from '../src/stores/copilotStore';
import { appQueryClient } from '../src/api/queryClient';
import {
  buildCopilotPromptText,
  isWebOnlyNavigationText,
  normalizeAgentTurnPayload,
  normalizeInputCard,
  normalizeQuestionPatch,
} from '../src/api/copilot';
import { formatGreetingName } from '../src/utils/rbac';
import { paginateSlice } from '../src/components/ui/PaginationBar';

describe('2D LaTeX & KaTeX Math Engine', () => {
  it('parses inline, display, and raw LaTeX formulas into structured math segments', () => {
    const segs = parseMathSegments('Solve $\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ for $x$.');
    expect(segs.some((s) => s.type === 'math' && s.content.length > 0)).toBe(true);
    expect(containsMathMarkup('Evaluate \\sqrt[3]{27} + \\frac{1}{2}')).toBe(true);
    expect(containsMathMarkup('Plain English comprehension question.')).toBe(false);
  });

  it('parses 2D matrices, fractions, roots, and chemistry into AST nodes', () => {
    const matrixAst = parseLatexToAst('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}');
    expect(JSON.stringify(matrixAst)).toContain('"kind":"matrix"');

    const fracAst = parseLatexToAst('\\frac{x^2 + 1}{y - 1}');
    expect(JSON.stringify(fracAst)).toContain('"kind":"frac"');

    const rootAst = parseLatexToAst('\\sqrt[3]{27}');
    expect(JSON.stringify(rootAst)).toContain('"kind":"sqrt"');

    const chem = formatFormulaInline('\\ce{H2SO4 + 2NaOH -> Na2SO4 + 2H2O}');
    expect(chem).not.toContain('\\ce');
    expect(chem).toContain('H₂SO₄');
  });
});

describe('Copilot Dynamic Work Planner', () => {
  it('uses a single calm Thinking stage for casual greetings like "hi"', () => {
    const plan = resolveWorkPlan('hi', 'admin');
    expect(plan).toHaveLength(1);
    expect(plan[0].shape).toBe('robot');
    expect(plan[0].label.toLowerCase()).toContain('thinking');
  });

  it('plans contextual multi-stage particle shapes for domain requests', () => {
    const rosterPlan = resolveWorkPlan('Add a new mathematics teacher to SS 2', 'admin');
    expect(rosterPlan.length).toBeGreaterThanOrEqual(2);
    expect(rosterPlan.some((s) => s.shape === 'page' || s.shape === 'tick' || s.shape === 'book')).toBe(true);

    const webPlan = resolveWorkPlan('Search the web for the latest 2026 WAEC timetable', 'teacher');
    expect(webPlan.some((s) => s.shape === 'lens')).toBe(true);
  });

  it('maps real-time NDJSON server status updates to contextual V11 particle shapes', () => {
    expect(shapeForServerStatus('Searching live web sources...')).toBe('lens');
    expect(shapeForServerStatus('Drafting original MCQ questions...')).toBe('book');
    expect(shapeForServerStatus('Analyzing class performance charts...')).toBe('chart');
    expect(shapeForServerStatus('Generating chemistry formula diagram...')).toBe('atom');
    expect(shapeForServerStatus('Running audit verification checks...')).toBe('tick');
    expect(shapeForServerStatus('Preparing teacher roster form...')).toBe('page');
    expect(shapeForServerStatus('Synthesizing summary plan...')).toBe('knot');
  });
});

describe('Copilot Native Markdown + Math Renderer', () => {
  it('parses headings, lists, tables, blockquotes, and fenced code blocks cleanly', () => {
    const md = [
      '## Exam Summary',
      '',
      'Here is **important** data with `code` and $\\frac{x_1 + x_2}{2}$.',
      '',
      '- First item',
      '- Second item',
      '',
      '| Class | Average |',
      '| --- | --- |',
      '| SS 3 | 78% |',
      '| SS 2 | 71% |',
      '',
      '> Note: All results are verified.',
      '',
      '```json',
      '{"ok": true}',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(normalizeCopilotMarkdown(md));
    const types = blocks.map((b) => b.type);
    expect(types).toContain('heading');
    expect(types).toContain('paragraph');
    expect(types).toContain('bullet_list');
    expect(types).toContain('table');
    expect(types).toContain('blockquote');
    expect(types).toContain('code');
  });

  it('protects LaTeX underscores and asterisks inside inline Markdown tokens', () => {
    const tokens = parseInlineTokens('Mean is **exact**: $x_1 + x_2 * x_3$ in class.');
    expect(tokens.some((t) => t.kind === 'bold' && t.text === 'exact')).toBe(true);
    expect(tokens.some((t) => t.kind === 'math' && t.raw.includes('x_1 + x_2 * x_3'))).toBe(true);
  });
});

describe('Admin Personal Identity vs Superadmin School Identity', () => {
  afterEach(() => {
    useAuthStore.setState({ user: null, school: null });
  });

  it('keeps non-superadmin personal name independent of school name', () => {
    useAuthStore.setState({
      user: {
        id: 2,
        role: 'admin',
        full_name: 'Ada Obi',
        username: 'ada.admin',
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
        is_super_admin: false,
      },
      school: {
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
      },
    });

    useAuthStore.getState().updateLocalUser({ full_name: 'Dr. Ada Obi' });
    expect(useAuthStore.getState().user?.full_name).toBe('Dr. Ada Obi');
    expect(useAuthStore.getState().school?.school_name).toBe('The Maitrebuilder School');
  });

  it('updates school_name cleanly via updateLocalSchool for superadmin edits', () => {
    useAuthStore.setState({
      user: {
        id: 1,
        role: 'admin',
        full_name: 'The Maitrebuilder School',
        username: 'admin',
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
        is_super_admin: true,
      },
      school: {
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
      },
    });

    useAuthStore.getState().updateLocalUser({ full_name: 'Maitrebuilder Academy', school_name: 'Maitrebuilder Academy' });
    useAuthStore.getState().updateLocalSchool({ school_name: 'Maitrebuilder Academy' });
    expect(useAuthStore.getState().school?.school_name).toBe('Maitrebuilder Academy');
    expect(useAuthStore.getState().user?.full_name).toBe('Maitrebuilder Academy');
  });

  it('preserves multiselect, textarea, boolean, and default values in Copilot input cards', () => {
    const card = normalizeInputCard({
      action_type: 'create_teacher',
      title: 'Add teacher',
      fields: [
        { name: 'full_name', label: 'Full name', type: 'text', required: true },
        {
          name: 'assigned_classes',
          label: 'Assigned classes',
          type: 'multiselect',
          options: ['SS 3', 'SS 2', 'SS 1'],
          default: ['SS 3'],
        },
        { name: 'bio', label: 'Notes', type: 'textarea' },
        { name: 'active', label: 'Active', type: 'boolean', default: true },
      ],
    });
    expect(card).not.toBeNull();
    expect(card?.fields[1].type).toBe('multiselect');
    expect(card?.fields[1].options).toEqual(['SS 3', 'SS 2', 'SS 1']);
    expect(card?.fields[1].value).toEqual(['SS 3']);
    expect(card?.fields[2].type).toBe('textarea');
    expect(card?.fields[3].type).toBe('boolean');
  });
});

describe('Strict Multi-Account Copilot & Cache Isolation', () => {
  afterEach(() => {
    useCopilotStore.getState().resetAccountSession();
    appQueryClient.clear();
  });

  it('wipes Admin Copilot messages, active thread, and QueryClient cache when switching to a Teacher account', async () => {
    // 1. Seed active Admin Copilot session and QueryClient cache
    await useCopilotStore.getState().hydrateForAccount('CT-PEBR6', 'admin', 'superadmin');
    useCopilotStore.getState().setActiveThread('admin-thread-99', [
      { id: 'u1', role: 'user', content: 'Audit school finances and teachers' },
      { id: 'a1', role: 'assistant', content: 'Admin-only audit report.' },
    ]);
    useCopilotStore.getState().setDraftText('Private admin draft');
    appQueryClient.setQueryData(['admin-roster'], { teachers: [{ id: 1 }] });

    expect(useCopilotStore.getState().messages).toHaveLength(2);
    expect(useCopilotStore.getState().activeThreadId).toBe('admin-thread-99');

    // 2. Simulate sign-out clearing session + cache, followed by Teacher sign-in hydration
    useCopilotStore.getState().resetAccountSession();
    appQueryClient.clear();

    expect(useCopilotStore.getState().messages).toHaveLength(0);
    expect(useCopilotStore.getState().activeThreadId).toBeNull();
    expect(useCopilotStore.getState().draftText).toBe('');
    expect(appQueryClient.getQueryData(['admin-roster'])).toBeUndefined();

    // Even if hydrateForAccount is called directly without prior reset, scope switch wipes synchronously
    useCopilotStore.getState().setActiveThread('stale-admin-thread', [
      { id: 'u2', role: 'user', content: 'Another admin chat' },
    ]);
    await useCopilotStore.getState().hydrateForAccount('CT-PEBR6', 'teacher', 'ada.teacher');
    expect(useCopilotStore.getState().messages).toHaveLength(0);
    expect(useCopilotStore.getState().activeThreadId).toBeNull();
    expect(useCopilotStore.getState().accountScopeKey).toBe('CT-PEBR6|teacher|ada.teacher');
  });
});

describe('Mobile-Native Copilot Intelligence & Portal Follow-up Rules', () => {
  it('prepends /<tool_id> slash commands when a tool is selected without duplicating existing slash prefixes', () => {
    expect(buildCopilotPromptText('2026 WAEC mathematics syllabus', 'web')).toBe(
      '/web 2026 WAEC mathematics syllabus'
    );
    expect(buildCopilotPromptText('/web already slashed', 'web')).toBe('/web already slashed');
    expect(buildCopilotPromptText('Run check', null)).toBe('Run check');
    expect(buildCopilotPromptText('Explain this', 'brief', 'SS 3 Physics average dropped')).toContain(
      '/brief Explain this'
    );
  });

  it('filters out web-only page navigation followups and navigate cards while keeping analytical followups', () => {
    expect(isWebOnlyNavigationText('Would you like me to open the Results page for you?')).toBe(true);
    expect(isWebOnlyNavigationText('Open /admin/results in the left sidebar')).toBe(true);
    expect(isWebOnlyNavigationText('Compare SS 3 Mathematics pass rate with last term')).toBe(false);

    const normalized = normalizeAgentTurnPayload({
      reply_markdown: 'You can inspect scores inside the Papers tab or ask me to summarize them here.',
      followup_mode: 'yes_no',
      closing_question: 'Would you like me to open the Results page for you?',
      followups: [{ label: 'Yes', prompt: 'Open the Results page' }],
      proposed_actions: [
        { action_type: 'navigate', title: 'Open Results', params: { href: '/admin/results' } },
      ],
    });
    expect(normalized.closing_question).toBeUndefined();
    expect(normalized.followups).toBeUndefined();
    expect(normalized.followup_mode).toBe('none');
    expect(normalized.proposed_actions).toBeUndefined();

    const analytical = normalizeAgentTurnPayload({
      reply_markdown: 'SS 3 Mathematics averaged 74% across 42 submissions.',
      followup_mode: 'cards',
      followups: [
        { label: 'Inspect hardest questions', prompt: 'Show hardest questions in SS 3 Mathematics' },
        { label: 'Find at-risk students', prompt: 'List at-risk students in SS 3 Mathematics' },
      ],
    });
    expect(analytical.followup_mode).toBe('cards');
    expect(analytical.followups).toHaveLength(2);
  });

  it('unwraps nested { op: "add", question: {...} } image-extracted patches cleanly with zero [object Object]', () => {
    const patch = normalizeQuestionPatch({
      summary: 'Extracted 2 Physics questions from uploaded sheet',
      target_exam_kind: 'exam',
      ops: [
        {
          op: 'add',
          question: {
            section: 'Mechanics',
            question: 'What is the SI unit of force?',
            option1: 'Joule',
            option2: 'Newton',
            option3: 'Watt',
            option4: 'Pascal',
            answer: 'B',
            explanation: 'Force is measured in Newtons (N).',
          },
        },
        {
          op: 'add',
          question: {
            question_text: 'Evaluate $2^3 + 4$.',
            options: ['10', '12', '14', '16'],
            correct_option: 'B',
          },
        },
      ],
    });

    expect(patch).not.toBeNull();
    expect(patch?.ops).toHaveLength(2);
    expect(patch?.ops[0].question).toBe('What is the SI unit of force?');
    expect(patch?.ops[0].option1).toBe('Joule');
    expect(patch?.ops[0].option2).toBe('Newton');
    expect(patch?.ops[0].answer).toBe('B');
    expect(patch?.ops[0].section).toBe('Mechanics');
    expect(patch?.ops[1].question).toBe('Evaluate $2^3 + 4$.');
    expect(patch?.ops[1].option1).toBe('10');
    expect(patch?.ops[1].option2).toBe('12');
    expect(patch?.ops[1].option3).toBe('14');
    expect(patch?.ops[1].option4).toBe('16');
    expect(JSON.stringify(patch)).not.toContain('[object Object]');
  });

  it('formats greeting names with honorifics cleanly without truncating to just the title', () => {
    expect(formatGreetingName('Mrs. Ada Obi', 'teacher')).toBe('Mrs. Ada');
    expect(formatGreetingName('Mrs Ada Obi', 'teacher')).toBe('Mrs. Ada');
    expect(formatGreetingName('Dr. Chidi Eze', 'admin')).toBe('Dr. Chidi');
    expect(formatGreetingName('Emma Okafor', 'teacher')).toBe('Emma');
    expect(formatGreetingName('Mrs', 'teacher')).toBe('there');
    expect(formatGreetingName('Super Admin', 'admin')).toBe('Super Admin');
  });

  it('paginates lists accurately, clamps out-of-range pages, and handles empty arrays', () => {
    const items = Array.from({ length: 25 }, (_, i) => `item-${i + 1}`);
    const p1 = paginateSlice(items, 1, 10);
    expect(p1.items).toHaveLength(10);
    expect(p1.startIndex).toBe(1);
    expect(p1.endIndex).toBe(10);
    expect(p1.totalPages).toBe(3);
    expect(p1.hasPrev).toBe(false);
    expect(p1.hasNext).toBe(true);

    const p2 = paginateSlice(items, 2, 10);
    expect(p2.items[0]).toBe('item-11');
    expect(p2.startIndex).toBe(11);
    expect(p2.endIndex).toBe(20);
    expect(p2.hasPrev).toBe(true);
    expect(p2.hasNext).toBe(true);

    const pLast = paginateSlice(items, 99, 10);
    expect(pLast.page).toBe(3);
    expect(pLast.items).toHaveLength(5);
    expect(pLast.startIndex).toBe(21);
    expect(pLast.endIndex).toBe(25);
    expect(pLast.hasNext).toBe(false);

    const empty = paginateSlice([], 1, 10);
    expect(empty.items).toEqual([]);
    expect(empty.totalPages).toBe(1);
    expect(empty.startIndex).toBe(0);
    expect(empty.endIndex).toBe(0);
  });

  it('tokenizes markdown for progressive writing without splitting KaTeX, bold, or links', () => {
    const sample =
      'Solve $x^2 + 1$ with **exact** precision and check [Source](https://example.com) now.';
    const tokens = tokenizeMarkdownForReveal(sample);
    expect(tokens.join('')).toBe(sample);
    expect(tokens).toContain('$x^2 + 1$');
    expect(tokens).toContain('**exact**');
    expect(tokens).toContain('[Source](https://example.com)');
  });

  it('contains zero Haptics, Vibration, or expo-haptics usage across mobile/app and mobile/src', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const dirs = [path.join(mobileRoot, 'app'), path.join(mobileRoot, 'src')];
    const offending: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/\b(?:Haptics|Vibration)\b|expo-haptics/.test(text)) {
            offending.push(path.relative(mobileRoot, full));
          }
        }
      }
    };

    dirs.forEach(walk);
    expect(offending).toEqual([]);
  });
});


