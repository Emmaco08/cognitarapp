"""UI contract & behavior tests for CogniTara Copilot v2.16.0 (Tasks 5, 6, 7)."""

from __future__ import annotations

import pathlib

REPO = pathlib.Path(__file__).resolve().parents[1]


def test_v216_css_classes_mirror_braces_and_cache_busters():
    css_offline = (REPO / "static/css/cognitara-teacher-studio.css").read_text(encoding="utf-8")
    css_online = (REPO / "web/public/static/css/cognitara-teacher-studio.css").read_text(encoding="utf-8")
    assert css_offline == css_online, "CSS mirror out of sync"
    assert css_offline.count("{") == css_offline.count("}"), "Unbalanced CSS braces"
    for cls in (
        ".ct-cop-md__hr",
        ".ct-cop-md__link",
        ".ct-cop-formcard",
        ".ct-cop-mem-pill",
        ".ct-cop-mem-drawer",
        ".ct-cop-vis-kpi",
        ".ct-cop-vis-bar",
        ".ct-cop-vis-ring",
        ".ct-cop-printcard",
        ".ct-cop-bloom-pill",
    ):
        assert cls in css_offline, f"Missing CSS class {cls}"
    layout_src = (REPO / "web/app/p-host/layout.tsx").read_text(encoding="utf-8")
    assert "cognitara-teacher-studio.css?v=2.16.0" in layout_src or "cognitara-teacher-studio.css?v=2.18.0" in layout_src
    for tpl in ("templates/_ct_shell.html", "templates/exam_questions.html", "templates/import_exam.html"):
        tpl_src = (REPO / tpl).read_text(encoding="utf-8")
        assert "cognitara-ai-copilot.js') }}?v=2.16.0" in tpl_src or "cognitara-ai-copilot.js') }}?v=2.18.0" in tpl_src


def _run_node_copilot_harness(script_body: str) -> dict:
    """Execute a Node.js vm sandbox running static/js/cognitara-ai-copilot.js and return JSON output."""
    import json
    import subprocess

    js_path = str(REPO / "static/js/cognitara-ai-copilot.js")
    runner = f"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync({json.dumps(js_path)}, 'utf8');

function makeClassList() {{
  const s = new Set();
  return {{
    add: (...a) => a.forEach(x => s.add(x)),
    remove: (...a) => a.forEach(x => s.delete(x)),
    contains: (x) => s.has(x),
    toggle: (x, f) => (f === undefined ? (s.has(x) ? s.delete(x) : s.add(x)) : (f ? s.add(x) : s.delete(x))),
  }};
}}
function makeEl(tag) {{
  const attrs = {{}};
  const el = {{
    tagName: (tag || 'DIV').toUpperCase(),
    id: '',
    className: '',
    innerHTML: '',
    textContent: '',
    value: '',
    style: {{}},
    children: [],
    classList: makeClassList(),
    setAttribute: (k, v) => {{ attrs[k] = String(v); }},
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k) => {{ delete attrs[k]; }},
    addEventListener: () => {{}},
    appendChild: (c) => {{ el.children.push(c); return c; }},
    removeChild: (c) => {{ el.children = el.children.filter(x => x !== c); return c; }},
    replaceChild: (n, o) => {{ el.children = el.children.map(x => x === o ? n : x); return o; }},
    contains: (c) => el.children.includes(c),
    querySelector: () => null,
    querySelectorAll: () => [],
    focus: () => {{}},
    closest: () => null,
    get firstElementChild() {{ return el.children[0] || null; }},
  }};
  return el;
}}

const storageMap = new Map();
const eventsLog = [];
const bodyEl = makeEl('BODY');
const docEl = makeEl('HTML');
const documentStub = {{
  readyState: 'complete',
  body: bodyEl,
  documentElement: docEl,
  createElement: (tag) => makeEl(tag),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {{}},
}};

const locationStub = {{
  pathname: '/teacher/dashboard',
  assign: (href) => {{
    eventsLog.push({{ kind: 'navigate', href, storageSnapshot: Object.fromEntries(storageMap.entries()) }});
  }},
  href: '/teacher/dashboard',
}};

const sessionStorageStub = {{
  get length() {{ return storageMap.size; }},
  key: (i) => Array.from(storageMap.keys())[i] || null,
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => {{
    storageMap.set(k, String(v));
    eventsLog.push({{ kind: 'storage_set', key: k, value: String(v) }});
  }},
  removeItem: (k) => {{ storageMap.delete(k); }},
}};

const windowStub = {{
  document: documentStub,
  location: locationStub,
  sessionStorage: sessionStorageStub,
  innerWidth: 390,
  matchMedia: () => ({{ matches: true }}),
  fetch: () => Promise.resolve({{ ok: true, headers: {{ get: () => 'application/json' }}, json: () => Promise.resolve({{ ok: true }}) }}),
  setTimeout: () => 0,
  clearTimeout: () => {{}},
  setInterval: () => 0,
  clearInterval: () => {{}},
  addEventListener: () => {{}},
}};
windowStub.window = windowStub;

const sandbox = {{
  window: windowStub,
  document: documentStub,
  sessionStorage: sessionStorageStub,
  console,
  setTimeout: windowStub.setTimeout,
  clearTimeout: windowStub.clearTimeout,
  setInterval: windowStub.setInterval,
  clearInterval: windowStub.clearInterval,
  Date,
  Math,
  JSON,
  Object,
  Array,
  String,
  Number,
  Boolean,
  RegExp,
  Error,
  encodeURIComponent,
  decodeURIComponent,
  Promise,
  __eventsLog: eventsLog,
  __storageMap: storageMap,
}};
const ctx = vm.createContext(sandbox);
vm.runInContext(code, ctx);
const result = vm.runInContext('(function() {{\\n' + {json.dumps(script_body)} + '\\n}})()', ctx);
process.stdout.write(JSON.stringify(result));
"""
    proc = subprocess.run(["node", "-e", runner], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, f"Node harness failed: {proc.stderr}\n{proc.stdout}"
    return json.loads(proc.stdout)


def test_offline_js_syntax_and_no_completed_action_leak():
    import subprocess

    js_file = REPO / "static/js/cognitara-ai-copilot.js"
    proc = subprocess.run(["node", "--check", str(js_file)], capture_output=True, text=True)
    assert proc.returncode == 0, f"JS syntax error: {proc.stderr}"
    src = js_file.read_text(encoding="utf-8")
    assert "[Completed action:" not in src, "Client history must not inject [Completed action:]"
    assert "[Applied questions:" not in src, "Client history must not inject [Applied questions:]"
    assert "\u2014" not in src and "\u2013" not in src, "Banned em/en dash found in offline JS"


def test_offline_js_markdown_h4_hr_links_and_xss():
    out = _run_node_copilot_harness(
        """
        const md = window.CTCopilot.renderMarkdownSafe;
        return {
          h4: md("#### Section Breakdown"),
          h6: md("###### Footnote"),
          hr: md("Intro\\n---\\nNext"),
          link: md("Open [Exam Control](/admin/exams-management) now."),
          underscoreLink: md("Edit [Section A](/teacher/exam_section/12_alpha) please."),
          repaired: md("Go to [Exams] /teacher/exams to continue."),
          xssJs: md("Bad [Click](javascript:alert(1)) link"),
          xssData: md("Bad [Data](data:text/html,<script>alert(1)</script>) link"),
          xssHttp: md("External [Site](https://evil.example/phish) link"),
        };
        """
    )
    assert "<h4>Section Breakdown</h4>" in out["h4"]
    assert "<h6>Footnote</h6>" in out["h6"]
    assert '<hr class="ct-cop-md__hr">' in out["hr"]
    assert '<a class="ct-cop-md__link" href="/admin/exams-management" data-cop-nav="/admin/exams-management">Exam Control</a>' in out["link"]
    assert 'href="/teacher/exam_section/12_alpha"' in out["underscoreLink"]
    assert "<strong>" not in out["underscoreLink"]
    assert '<a class="ct-cop-md__link" href="/teacher/exams" data-cop-nav="/teacher/exams">Exams</a>' in out["repaired"]
    assert "javascript:" not in out["xssJs"].lower() and "<a " not in out["xssJs"]
    assert "data:" not in out["xssData"].lower() and "<a " not in out["xssData"] and "<script>" not in out["xssData"].lower()
    assert "<a " not in out["xssHttp"]


def test_offline_js_mobile_navigate_closes_and_persists_closed_state():
    out = _run_node_copilot_harness(
        """
        const cop = window.CTCopilot;
        // 1. Mobile (<= 900px): open drawer, navigate -> closes & persists closed BEFORE navigating
        window.innerWidth = 390;
        cop.open();
        const openBefore = cop.isOpen();
        const okMobile = cop.navigateFromCopilot("/teacher/exams");
        const openAfterMobile = cop.isOpen();

        // 2. Desktop (> 900px): open drawer, navigate -> stays open
        window.innerWidth = 1440;
        cop.open();
        const okDesktop = cop.navigateFromCopilot("/teacher/results");
        const openAfterDesktop = cop.isOpen();

        // 3. Reject unsafe href
        const okBad = cop.navigateFromCopilot("javascript:alert(1)");

        return {
          openBefore,
          okMobile,
          openAfterMobile,
          okDesktop,
          openAfterDesktop,
          okBad,
          events: __eventsLog,
        };
        """
    )
    assert out["openBefore"] is True
    assert out["okMobile"] is True
    assert out["openAfterMobile"] is False
    nav_events = [e for e in out["events"] if e["kind"] == "navigate"]
    assert len(nav_events) == 2
    first_nav = nav_events[0]
    assert first_nav["href"] == "/teacher/exams"
    snap_vals = list(first_nav["storageSnapshot"].values())
    assert any('"open":false' in v for v in snap_vals), f"Closed state must be persisted before navigation: {snap_vals}"
    assert out["okDesktop"] is True
    assert out["openAfterDesktop"] is True
    assert out["okBad"] is False

    src = (REPO / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    assert 'data-cop-nav="' in src
    assert "navigateFromCopilot(" in src


def test_offline_js_quickform_followups_memory_visuals_print_and_slash():
    out = _run_node_copilot_harness(
        """
        const cop = window.CTCopilot;
        const card = {
          exam_name: 'Physics <script>alert(1)</script> Midterm',
          class_name: 'SS 2',
          subject: 'Physics',
          duration: 45,
          total_questions: 1,
          sections: [{
            section_name: 'Section A <img src=x onerror=alert(2)>',
            questions: [{
              index: 1,
              question: 'Solve $x^2 = 4$ and ignore <b>script</b>',
              option1: '2', option2: '-2', option3: '2 or -2', option4: '0',
              answer_letter: 'C',
              explanation: 'Both roots satisfy $x^2 = 4$.'
            }]
          }]
        };
        const paperHtml = cop.buildPrintableExamHtml(card, false);
        const keyHtml = cop.buildPrintableExamHtml(card, true);

        window.location.pathname = '/admin/common-entrance';
        const ctxCe = cop.inferRouteContext();
        window.location.pathname = '/teacher/exam/42/analytics';
        const ctxAn = cop.inferRouteContext();
        window.location.pathname = '/admin/technical_support';
        const ctxSup = cop.inferRouteContext();

        return {
          paperHtml,
          keyHtml,
          ctxCe,
          ctxAn,
          ctxSup,
          slashCmds: (cop.SLASH_COMMANDS || []).map(x => x.cmd),
        };
        """
    )
    assert "<script>alert(1)</script>" not in out["paperHtml"]
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in out["paperHtml"]
    assert "<img src=x" not in out["paperHtml"]
    assert "trust: false" in out["paperHtml"]
    assert "Marking Scheme" not in out["paperHtml"]
    assert "Marking Scheme" in out["keyHtml"]
    assert "Answer: C" in out["keyHtml"]
    assert "Both roots satisfy" in out["keyHtml"]
    assert out["ctxCe"]["page_type"] == "common_entrance"
    assert out["ctxAn"]["page_type"] == "exam_analytics" and out["ctxAn"]["exam_id"] == 42
    assert out["ctxSup"]["page_type"] == "live_support"
    for cmd in ("/blueprint", "/doctor", "/remarks"):
        assert cmd in out["slashCmds"], f"Missing slash command {cmd}"

    src = (REPO / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    for token in (
        "hasPendingInteractiveCard",
        "post_followups",
        "/api/copilot/memories",
        "ct-cop-formcard",
        "ct-cop-mem-drawer",
        "ct-cop-mem-pill",
        "ct-cop-vis-kpi",
        "ct-cop-vis-bar",
        "ct-cop-vis-ring",
        "ct-cop-printcard",
        "ct-cop-bloom-pill",
        'card_kind: "input_card"',
    ):
        assert token in src, f"Missing v2.16.0 token {token} in static/js/cognitara-ai-copilot.js"


def test_online_tsx_no_completed_action_leak_and_zero_banned_dashes():
    tsx = (REPO / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")
    assert "[Completed action:" not in tsx, "Online TSX client history must not inject [Completed action:]"
    assert "[Applied questions:" not in tsx, "Online TSX client history must not inject [Applied questions:]"
    assert "\u2014" not in tsx and "\u2013" not in tsx, "Banned em/en dash found in GlobalCopilotDrawer.tsx"


def test_online_tsx_markdown_mobile_nav_quickform_memory_visuals_print_and_slash():
    tsx = (REPO / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")
    for token in (
        "#{1,6}",
        "ct-cop-md__hr",
        "ct-cop-md__link",
        "navigateFromCopilot",
        "window.innerWidth <= 900",
        "router.push(",
        "hasPendingInteractiveCard",
        "post_followups",
        "/api/v1/ai/copilot-memories",
        "ct-cop-formcard",
        "ct-cop-mem-drawer",
        "ct-cop-mem-pill",
        "ct-cop-vis-kpi",
        "ct-cop-vis-bar",
        "ct-cop-vis-ring",
        "ct-cop-printcard",
        "ct-cop-bloom-pill",
        'card_kind: "input_card"',
        "buildPrintableExamHtml",
        "/katex/katex.min.css",
        "trust: false",
        '"/blueprint"',
        '"/doctor"',
        '"/remarks"',
        '"live_support"',
        '"exam_analytics"',
        '"school_settings"',
    ):
        assert token in tsx, f"Missing v2.16.0 parity token {token} in GlobalCopilotDrawer.tsx"


