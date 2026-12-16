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
} from '../src/components/copilot/CopilotMarkdown';
import { useAuthStore } from '../src/stores/authStore';
import { normalizeInputCard } from '../src/api/copilot';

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

