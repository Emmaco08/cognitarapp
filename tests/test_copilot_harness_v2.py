"""
Tests for CogniTara Copilot Harness v2 & Full-App Agentic Suite (v2.14.0).
Follows strict TDD across Tasks 1-7: schemas, offline SQLite tools, Harness v2 resilience,
RBAC refusal enforcement, anti-narration recovery, guaranteed follow-ups, CSS/JS/TSX parity.
"""

from __future__ import annotations

import pytest


# ---------------------------------------------------------------------------
# Task 1: Shared Schemas, App Knowledge Map, Narration Guard & Follow-Ups
# ---------------------------------------------------------------------------

def test_schema_catalog_counts_and_role_filtering():
    from cognitara.services.copilot_schemas import (
        ADMIN_ONLY_CAPABILITY_SUMMARY,
        READ_TOOL_SCHEMAS,
        WRITE_ACTION_SCHEMAS,
        build_app_knowledge_block,
        build_gemini_tool_declarations,
        build_openai_tools,
        ensure_followups,
        is_empty_lookup_narration,
    )

    assert len(READ_TOOL_SCHEMAS) == 21
    assert len(WRITE_ACTION_SCHEMAS) == 32
    assert "get_daily_briefing" in READ_TOOL_SCHEMAS
    assert "get_exam_readiness_audit" in READ_TOOL_SCHEMAS
    assert "get_at_risk_students" in READ_TOOL_SCHEMAS
    assert "get_student_progression" in READ_TOOL_SCHEMAS
    assert "get_exam_sections" in READ_TOOL_SCHEMAS
    assert "get_school_settings" in READ_TOOL_SCHEMAS
    assert "get_teacher_workload" in READ_TOOL_SCHEMAS

    assert "bulk_toggle_exams" in WRITE_ACTION_SCHEMAS
    assert "bulk_release_results" in WRITE_ACTION_SCHEMAS
    assert "duplicate_exam" in WRITE_ACTION_SCHEMAS
    assert "add_exam_section" in WRITE_ACTION_SCHEMAS
    assert "toggle_section_active" in WRITE_ACTION_SCHEMAS
    assert "delete_exam" in WRITE_ACTION_SCHEMAS
    assert "extend_attempt_time" in WRITE_ACTION_SCHEMAS
    assert "reset_attempt_warnings" in WRITE_ACTION_SCHEMAS
    assert "approve_resume_request" in WRITE_ACTION_SCHEMAS
    assert "force_submit_attempt" in WRITE_ACTION_SCHEMAS
    assert "promote_students" in WRITE_ACTION_SCHEMAS
    assert "update_student" in WRITE_ACTION_SCHEMAS
    assert "update_teacher" in WRITE_ACTION_SCHEMAS
    assert "update_school_settings" in WRITE_ACTION_SCHEMAS
    assert "delete_class" in WRITE_ACTION_SCHEMAS
    assert "clear_warning_logs" in WRITE_ACTION_SCHEMAS

    # Strict Admin-only role pins
    for admin_only_read in ("list_pending_students", "list_teachers", "get_teacher_workload", "get_audit_logs"):
        assert READ_TOOL_SCHEMAS[admin_only_read]["roles"] == ("admin",)
    for admin_only_write in (
        "deactivate_exam",
        "reactivate_exam",
        "approve_pending_students",
        "reject_pending_student",
        "reset_student_attempt",
        "add_class",
        "delete_class",
        "create_student",
        "update_student",
        "create_teacher",
        "update_teacher",
        "promote_students",
        "update_school_settings",
        "toggle_online_portal",
        "clear_warning_logs",
    ):
        assert WRITE_ACTION_SCHEMAS[admin_only_write]["roles"] == ("admin",)

    # Native declarations
    t_oai = build_openai_tools("teacher")
    a_oai = build_openai_tools("admin")
    t_names = {t["function"]["name"] for t in t_oai}
    a_names = {t["function"]["name"] for t in a_oai}
    assert "stage_action" in t_names and "edit_exam_questions" in t_names
    assert "generate_exam_questions" in t_names and "finish_response" in t_names
    assert "list_teachers" not in t_names and "list_teachers" in a_names
    assert "list_pending_students" not in t_names and "get_audit_logs" not in t_names
    assert "get_teacher_workload" not in t_names and "get_teacher_workload" in a_names

    # stage_action enum for teacher excludes admin-only write actions
    stage_t = next(t for t in t_oai if t["function"]["name"] == "stage_action")
    stage_t_enum = set(stage_t["function"]["parameters"]["properties"]["action_type"]["enum"])
    assert "bulk_toggle_exams" in stage_t_enum
    assert "promote_students" not in stage_t_enum
    assert "approve_pending_students" not in stage_t_enum

    t_gem = build_gemini_tool_declarations("teacher")
    assert any(d["name"] == "stage_action" for d in t_gem)
    assert all(d["name"] != "list_teachers" for d in t_gem)

    # App knowledge block role & platform filtering
    t_kb_on = build_app_knowledge_block("teacher", "online")
    t_kb_off = build_app_knowledge_block("teacher", "offline")
    a_kb_on = build_app_knowledge_block("admin", "online")
    assert "/teacher/exams-management" in t_kb_on
    assert "/admin/school-settings" not in t_kb_on
    assert "MUST REFUSE" in t_kb_on
    assert "/teacher/technical_support" in t_kb_off
    assert "/admin/school-settings" in a_kb_on
    assert len(ADMIN_ONLY_CAPABILITY_SUMMARY) >= 5

    # Anti-narration detection
    assert is_empty_lookup_narration("I need to check the school overview to get the student count. Let me fetch that data for you.")
    assert is_empty_lookup_narration("I need to check the live attempts data to see how many students are currently doing exams. Let me fetch that information.")
    assert is_empty_lookup_narration("Sure, I will look up your exams right now.")
    assert not is_empty_lookup_narration("There are currently **0** students taking exams across your classes.")
    assert not is_empty_lookup_narration("Sorry, viewing all teachers requires School Administrator access.")
    assert not is_empty_lookup_narration("Which exam would you like me to activate? You have 4 inactive exams.")

    # Guaranteed role-safe followups
    fups = ensure_followups(
        role="teacher",
        page_context={"route": "/teacher"},
        tool_trace=[{"tool": "get_live_attempts", "label": "Checked live attempts"}],
        staged_actions=[],
        denied_attempts=[],
        reply_markdown="There are currently 0 students taking exams.",
        model_followups=[],
    )
    assert 2 <= len(fups) <= 3
    for f in fups:
        assert "\u2014" not in f and "\u2013" not in f
        assert "audit log" not in f.lower() and "pending student" not in f.lower()

    # Teacher followups filter out admin-only model suggestions
    filtered = ensure_followups(
        role="teacher",
        page_context={"route": "/teacher"},
        tool_trace=[],
        staged_actions=[],
        denied_attempts=[{"name": "approve_pending_students", "reason": "Admin only"}],
        reply_markdown="Approving pending students requires School Administrator access.",
        model_followups=["Approve pending students", "View audit logs", "Show my active exams"],
    )
    assert 2 <= len(filtered) <= 3
    assert all("approve pending" not in f.lower() and "audit log" not in f.lower() for f in filtered)
    assert "Show my active exams" in filtered
