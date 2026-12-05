"""Strict TDD UI contract tests for CogniTara Copilot v2.17.0 (Task 7):
- Removal of per-message Copilot header (.ct-cop-ai__head) and 'Checked N live sources' pill (.ct-cop-trace)
- Teacher Topbar single-row fix (no simultaneous hamburger + sidebar-collapse icons, no 2-line username, no truncated Dashboard)
- Byte-identical CSS mirrors (?v=2.18.0)
- Redesigned Add-Question card (compact dest bar, 4 options A-D, 1-tap answer switch, inline edit, passage banner, sticky footer)
- Multi-step Plan Cards, inline STEM Diagrams + 720x440 PNG rasterizer, Reteach Sheet print, 2-tab Memory/Playbook,
  Saved Prompts, Copy Plain Text, 5-file drag-and-drop, 5 new slash commands, Ctrl/Cmd+K, and immediate accessible_exams prepend.
"""

from __future__ import annotations

import json
import pathlib
import re
import subprocess

REPO = pathlib.Path(__file__).resolve().parents[1]

_VENDOR_UI_RE = re.compile(
    r"\b(?:NVIDIA\s*NIM|Google\s+Gemini|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b",
    re.IGNORECASE,
)


def test_v217_css_mirrors_topbar_fix_and_new_classes():
    studio_off = (REPO / "static/css/cognitara-teacher-studio.css").read_text(encoding="utf-8")
    studio_on = (REPO / "web/public/static/css/cognitara-teacher-studio.css").read_text(encoding="utf-8")
    assert studio_off == studio_on, "cognitara-teacher-studio.css mirror out of sync"
    assert studio_off.count("{") == studio_off.count("}"), "Unbalanced braces in cognitara-teacher-studio.css"

    web_off = (REPO / "static/css/cognitara-web.css").read_text(encoding="utf-8")
    web_on = (REPO / "web/public/static/css/cognitara-web.css").read_text(encoding="utf-8")
    assert web_off == web_on, "cognitara-web.css mirror out of sync"
    assert web_off.count("{") == web_off.count("}"), "Unbalanced braces in cognitara-web.css"

    # Teacher topbar regression fixes
    assert ".ct-topbar .ct-topbar__menu" in web_off, "High-specificity .ct-topbar .ct-topbar__menu rule missing"
    assert ".ct-userpill__name" in web_off and "white-space: nowrap" in web_off
    assert "body.ct-cop-docked .ct-userpill__name" in studio_off or "body.ct-cop-docked .ct-userpill .ct-userpill__name" in studio_off
    assert "body.ct-cop-docked .ct-crumbs" in studio_off

    # Required v2.17 Copilot UI classes
    for cls in (
        ".ct-cop-qrev__dest",
        ".ct-cop-qopts",
        '.ct-cop-qopt[data-correct="true"]',
        ".ct-cop-qedit",
        ".ct-cop-qrev__foot",
        ".ct-cop-plancard",
        ".ct-cop-diagram",
        ".ct-cop-mem-tabs",
        ".ct-cop-dropzone",
        ".ct-cop-sp-list",
    ):
        assert cls in studio_off, f"Missing v2.17 CSS class {cls}"

    # Sticky bottom apply bar on Add-Question card
    foot_match = re.search(r"\.ct-cop-qrev__foot\s*\{[^}]*position:\s*sticky", studio_off, re.DOTALL)
    assert foot_match is not None, ".ct-cop-qrev__foot must use position: sticky"

    # Cache busters bumped to v2.17.0
    layout_tsx = (REPO / "web/app/p-host/layout.tsx").read_text(encoding="utf-8")
    assert "cognitara-teacher-studio.css?v=2.18.0" in layout_tsx
    assert "cognitara-web.css?v=2.18.0" in layout_tsx
    for tpl in ("templates/_ct_shell.html", "templates/exam_questions.html", "templates/import_exam.html"):
        assert "cognitara-ai-copilot.js') }}?v=2.18.0" in (REPO / tpl).read_text(encoding="utf-8")


def test_circled_copilot_header_and_live_sources_pill_removed_everywhere():
    js_src = (REPO / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    tsx_src = (REPO / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")

    # User explicitly circled & asked to remove BOTH the per-reply [✦] Copilot badge and 'Checked N live sources' pill
    assert "ct-cop-ai__head" not in js_src, "Per-message .ct-cop-ai__head must be removed from Offline JS"
    assert "ct-cop-trace" not in js_src, "'Checked N live sources' .ct-cop-trace must be removed from Offline JS"
    assert "live source" not in js_src, "'live source' pill copy must be removed from Offline JS"

    assert "ct-cop-ai__head" not in tsx_src, "Per-message .ct-cop-ai__head must be removed from Online TSX"
    assert "ct-cop-trace" not in tsx_src, "'Checked N live sources' .ct-cop-trace must be removed from Online TSX"
    assert "live source" not in tsx_src, "'live source' pill copy must be removed from Online TSX"


def test_offline_js_v217_features_syntax_and_zero_banned_copy():
    js_path = REPO / "static/js/cognitara-ai-copilot.js"
    proc = subprocess.run(["node", "--check", str(js_path)], capture_output=True, text=True)
    assert proc.returncode == 0, f"Offline JS syntax error: {proc.stderr}"

    src = js_path.read_text(encoding="utf-8")
    assert "\u2014" not in src and "\u2013" not in src, "Banned em/en dash in Offline JS"
    assert not _VENDOR_UI_RE.search(src), "Third-party AI vendor name found in Offline JS"

    for token in (
        "ct-cop-qrev__dest",
        "ct-cop-qopts",
        "ct-cop-qopt",
        "ct-cop-qedit",
        "ct-cop-qrev__foot",
        "stopPropagation",
        "preventDefault",
        "ct-cop-plancard",
        "execute_plan",
        "ct-cop-diagram",
        "diagram_preview",
        "rasterizeSvgToPngDataUri",
        "reteach_sheet",
        "ct-cop-mem-tabs",
        "/api/copilot/playbooks",
        "/api/copilot/saved-prompts",
        "copy-plain",
        "ct-cop-dropzone",
        '"/forensics"',
        '"/forms"',
        '"/remediate"',
        '"/brief-parent"',
        '"/principal"',
        "accessible_exams",
    ):
        assert token in src, f"Missing v2.17 token {token} in Offline JS"

    # Ctrl/Cmd+K shortcut present
    assert re.search(r'toLowerCase\(\)\s*===\s*["\']k["\']', src), "Ctrl/Cmd+K shortcut missing in Offline JS"


def test_online_tsx_v217_features_and_zero_banned_copy():
    tsx_path = REPO / "web/components/portal/GlobalCopilotDrawer.tsx"
    src = tsx_path.read_text(encoding="utf-8")
    assert "\u2014" not in src and "\u2013" not in src, "Banned em/en dash in Online TSX"
    assert not _VENDOR_UI_RE.search(src), "Third-party AI vendor name found in Online TSX"

    for token in (
        "ct-cop-qrev__dest",
        "ct-cop-qopts",
        "ct-cop-qopt",
        "ct-cop-qedit",
        "ct-cop-qrev__foot",
        "stopPropagation",
        "preventDefault",
        "ct-cop-plancard",
        "execute_plan",
        "ct-cop-diagram",
        "diagram_preview",
        "rasterizeSvgToPngDataUri",
        "reteach_sheet",
        "ct-cop-mem-tabs",
        "/api/v1/ai/copilot-playbooks",
        "/api/v1/ai/copilot-saved-prompts",
        "copyPlain",
        "ct-cop-dropzone",
        '"/forensics"',
        '"/forms"',
        '"/remediate"',
        '"/brief-parent"',
        '"/principal"',
        "accessible_exams",
    ):
        assert token in src, f"Missing v2.17 token {token} in Online TSX"

    assert re.search(r'toLowerCase\(\)\s*===\s*["\']k["\']', src), "Ctrl/Cmd+K shortcut missing in Online TSX"


def test_offline_js_runtime_v217_slash_reteach_and_plain_copy():
    from tests.test_copilot_v216_ui_contracts import _run_node_copilot_harness

    out = _run_node_copilot_harness(
        """
        const cop = window.CTCopilot;
        const reteachCard = {
          kind: 'reteach_sheet',
          title: 'Grade 11 Physics Reteach <script>alert(1)</script>',
          exam_name: 'Physics Midterm',
          class_name: 'Grade 11',
          tiers: [
            { label: 'Intensive (< 50%)', students: ['Emmanuel Akinbola (22%)'] },
            { label: 'On-Track (50-74%)', students: ['Ada Obi (65%)'] }
          ],
          focus_items: [
            { index: 3, question: 'Compute $F = ma$ for $m=2, a=5$', accuracy_pct: 24, answer_letter: 'B', answer_text: '10 N' }
          ],
          worked_plan: ['Review Newton Second Law with 3 worked examples']
        };
        const reteachHtml = cop.buildPrintableExamHtml(reteachCard, false);
        const plain = cop.markdownToPlainText('## Score Summary\\n- **Emmanuel**: `2/100` [View](/teacher/student/1)\\n---\\nNext line');
        return {
          slashCmds: (cop.SLASH_COMMANDS || []).map(x => x.cmd),
          reteachHtml,
          plain,
        };
        """
    )
    for cmd in ("/forensics", "/forms", "/remediate", "/brief-parent", "/principal"):
        assert cmd in out["slashCmds"], f"Missing slash command {cmd}"
    assert "<script>alert(1)</script>" not in out["reteachHtml"]
    assert "Intensive" in out["reteachHtml"]
    assert "Emmanuel Akinbola" in out["reteachHtml"]
    assert "trust: false" in out["reteachHtml"]
    assert "##" not in out["plain"] and "**" not in out["plain"] and "Emmanuel: 2/100 View" in out["plain"]
