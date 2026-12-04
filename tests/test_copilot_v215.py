"""
TDD tests for CogniTara Copilot v2.15.0:
- Task 1: Gemini 2-mode follow-ups, smart thread titles, upload target exam resolver, feedback sanitizer
- Task 2: Multi-turn action memory, revision bump on regenerate, title_locked protection, create_exam metadata
- Task 3: Cached page-aware /api/copilot/welcome AI personalizer & RBAC
- Task 4: HQ-only feedback persistence, reason filtering, SQLite outbox enqueue & non-blocking sync
"""

from __future__ import annotations

import pytest


# ---------------------------------------------------------------------------
# Task 1: Shared Schemas, Follow-ups v2, Smart Titles, Target Resolver, Sanitizer
# ---------------------------------------------------------------------------


def test_normalize_followups_v2_cards_mode_caps_at_two_and_never_pads_daily_briefing():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="cards",
        closing_question="Should not stay in cards mode?",
        raw_followups=[
            "Explore Cristiano Ronaldo's career trophies",
            "Compare Ronaldo and Messi international goals",
            "Third extra suggestion that must be dropped",
        ],
        context_hint="general",
    )
    assert res["followup_mode"] == "cards"
    assert res["closing_question"] == ""
    assert len(res["followups"]) == 2
    assert res["followups"][0] == {
        "label": "Explore Cristiano Ronaldo's career trophies",
        "prompt": "Explore Cristiano Ronaldo's career trophies",
    }
    assert res["followups"][1]["label"] == "Compare Ronaldo and Messi international goals"
    assert all("daily briefing" not in f["label"].lower() for f in res["followups"])


def test_normalize_followups_v2_yes_no_mode():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="yes_no",
        closing_question="Want to compare how general surgeons differ from surgical specialists?",
        raw_followups=[
            {"label": "Yes", "prompt": "Compare how general surgeons differ from surgical specialists"}
        ],
    )
    assert res["followup_mode"] == "yes_no"
    assert "compare how general surgeons" in res["closing_question"].lower()
    assert len(res["followups"]) == 1
    assert res["followups"][0]["label"] == "Yes"
    assert "general surgeons" in res["followups"][0]["prompt"].lower()


def test_normalize_followups_v2_legacy_string_list_and_teacher_rbac_filter():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        closing_question="",
        raw_followups=[
            "Approve all pending students",
            "Check answers for accuracy",
            "Add explanations to these questions",
            "Give me my daily briefing",
        ],
    )
    assert res["followup_mode"] == "cards"
    assert len(res["followups"]) == 2
    labels = [f["label"] for f in res["followups"]]
    assert all("pending" not in l.lower() for l in labels)
    assert labels == ["Check answers for accuracy", "Add explanations to these questions"]


def test_normalize_followups_v2_upload_fallback_never_injects_daily_briefing():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        closing_question="",
        raw_followups=[],
        context_hint="upload",
    )
    assert res["followup_mode"] in ("cards", "yes_no")
    assert 1 <= len(res["followups"]) <= 2
    assert all("daily briefing" not in f["label"].lower() for f in res["followups"])


def test_thread_title_normalization_and_generic_greeting_detection():
    from cognitara.services.copilot_schemas import (
        is_generic_thread_title,
        normalize_thread_title,
    )

    assert is_generic_thread_title("hi") is True
    assert is_generic_thread_title("Hello!") is True
    assert is_generic_thread_title("good morning") is True
    assert is_generic_thread_title("New conversation") is True
    assert is_generic_thread_title("Cristiano Ronaldo Career Overview") is False

    assert normalize_thread_title("Cristiano Ronaldo Career Overview.") == "Cristiano Ronaldo Career Overview"
    assert "gemini" not in normalize_thread_title("Gemini Physics Quiz Help").lower()
    assert "\u2014" not in normalize_thread_title("Physics — Wave Optics")
    assert normalize_thread_title("", fallback_prompt="hi") == "General conversation"
    assert normalize_thread_title("", fallback_prompt="please create an exam called CogniTara") == "Create an exam called CogniTara"


def test_resolve_target_exam_from_context_anaphoric_after_create_exam():
    from cognitara.services.copilot_schemas import resolve_target_exam_from_context

    history = [
        {"role": "user", "content": "Create an exam called CogniTara for Grade 11"},
        {
            "role": "assistant",
            "content": "I staged an exam creation card.\n[Completed action: create_exam -> Created exam 'CogniTara' (ID 42, Section A)]",
        },
    ]
    accessible_exams = [
        {"id": 10, "name": "SS 2 Physics Term 1", "class_name": "SS 2", "sections": [{"id": 101, "name": "Section A"}]},
        {"id": 42, "name": "CogniTara", "class_name": "Grade 11", "sections": [{"id": 420, "name": "Section A"}]},
    ]
    resolved = resolve_target_exam_from_context(
        prompt="Add these questions to the exam i just told you to create",
        history=history,
        accessible_exams=accessible_exams,
        page_context={"page_type": "dashboard"},
    )
    assert resolved["mode"] == "existing"
    assert resolved["exam_id"] == 42
    assert resolved["exam_name"] == "CogniTara"
    assert resolved["section_id"] == 420
    assert resolved["section_name"] == "Section A"


def test_resolve_target_exam_explicit_name_and_explicit_new():
    from cognitara.services.copilot_schemas import resolve_target_exam_from_context

    accessible_exams = [
        {"id": 10, "name": "SS 2 Physics Term 1", "class_name": "SS 2", "sections": [{"id": 101, "name": "Section A"}]},
        {"id": 42, "name": "CogniTara", "class_name": "Grade 11", "sections": [{"id": 420, "name": "Section A"}]},
    ]
    r_existing = resolve_target_exam_from_context(
        prompt="Put these into SS 2 Physics Term 1 please",
        history=[],
        accessible_exams=accessible_exams,
    )
    assert r_existing["mode"] == "existing"
    assert r_existing["exam_id"] == 10

    r_new = resolve_target_exam_from_context(
        prompt="Create a new exam called Organic Chemistry Quiz and add these questions",
        history=[],
        accessible_exams=accessible_exams,
    )
    assert r_new["mode"] == "new"
    assert "Organic Chemistry Quiz" in r_new["requested_new_name"]


def test_sanitize_feedback_text_strips_base64_and_secrets():
    from cognitara.services.copilot_schemas import (
        ALLOWED_FEEDBACK_REASONS,
        sanitize_feedback_text,
    )

    assert set(ALLOWED_FEEDBACK_REASONS) == {
        "wrong_answer",
        "ignored_instructions",
        "forgot_context",
        "tool_action_issue",
        "incomplete",
        "formatting_math",
    }
    raw = (
        "Attached data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA "
        "token Bearer eyJhbGciOiJIUzI1NiJ9.abc.def key sk-1234567890abcdef "
        "and gsk_abcdef1234567890 password=SuperSecret123!"
    )
    cleaned = sanitize_feedback_text(raw, max_len=240)
    assert "iVBORw0KGgo" not in cleaned
    assert "eyJhbGciOi" not in cleaned
    assert "sk-1234567890" not in cleaned
    assert "gsk_abcdef" not in cleaned
    assert "SuperSecret123" not in cleaned
    assert len(cleaned) <= 240
