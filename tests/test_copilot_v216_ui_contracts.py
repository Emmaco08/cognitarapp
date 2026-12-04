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
    assert "cognitara-teacher-studio.css?v=2.16.0" in (REPO / "web/app/p-host/layout.tsx").read_text(encoding="utf-8")
    for tpl in ("templates/_ct_shell.html", "templates/exam_questions.html", "templates/import_exam.html"):
        assert "cognitara-ai-copilot.js') }}?v=2.16.0" in (REPO / tpl).read_text(encoding="utf-8")
