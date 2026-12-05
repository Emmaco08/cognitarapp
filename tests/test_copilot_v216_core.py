import pytest

from cognitara.services.copilot_schemas import (
    READ_TOOL_SCHEMAS,
    WRITE_ACTION_SCHEMAS,
    build_app_knowledge_block,
    build_openai_tools,
    normalize_followups_v2,
)
from cognitara.services.ai_agent_copilot import (
    _TOPIC_GEN_SYSTEM_PROMPT,
    _synthesize_fallback_reply,
    sanitize_copilot_markdown,
    should_include_explanations,
)
from cognitara.services.document_parser import AI_SYSTEM_PROMPT


def test_sanitizer_strips_metadata_leaks_emojis_and_repairs_links():
    raw = (
        "Action Staged\n"
        "🛠️ Ready to rename Section A.\n"
        "Thread title: Rename Section A\n"
        "Follow-up mode: cards\n"
        "Closing question: Want to proceed?\n"
        "Cautionary: No\n"
        "Title: Rename Section A\n"
        "Details: Rename in place\n"
        "[Confirm] [Cancel]\n"
        "[Completed action: create_exam -> Created 'Cognitara']\n"
        "[Applied questions: 11 questions added]\n"
        "[Exams Management] /teacher/exams\n"
        "Check [Results] /teacher/results/42 for ✅ details (score >= 50%, ₦1,500)."
    )
    cleaned = sanitize_copilot_markdown(
        raw,
        has_pending_actions=True,
        navigate_hrefs=["/teacher/exams"],
    )
    for leaked in (
        "Action Staged",
        "Thread title:",
        "Follow-up mode:",
        "Closing question:",
        "Cautionary:",
        "Title:",
        "Details:",
        "[Confirm]",
        "[Cancel]",
        "[Completed action:",
        "[Applied questions:",
        "🛠️",
        "✅",
        "/teacher/exams",
    ):
        assert leaked not in cleaned, f"Leaked token survived sanitizer: {leaked!r} in {cleaned!r}"
    assert "[Results](/teacher/results/42)" in cleaned
    assert "score >= 50%" in cleaned
    assert "₦1,500" in cleaned


def test_offline_admin_knowledge_routes_and_schemas():
    kb = build_app_knowledge_block("admin", platform="offline")
    assert "/admin/school-analytics" in kb and "/admin/school_analytics" not in kb
    assert "/admin/exam_technical_support" in kb and "/admin/technical_support" not in kb
    assert "/admin/logs" in kb and "/admin/audit_logs" not in kb
    assert "/admin/exam_attempts" in kb and "/admin/common-entrance" in kb

    for tool in (
        "get_exam_item_doctor",
        "export_exam_paper",
        "save_user_memory",
        "delete_user_memory",
        "list_ce_exams",
        "get_ce_exam_summary",
    ):
        assert tool in READ_TOOL_SCHEMAS, f"Missing read tool schema: {tool}"
    for act in (
        "rename_exam_section",
        "update_exam_section",
        "delete_exam_section",
        "bulk_edit_exam_questions",
        "delete_student",
        "delete_teacher",
        "create_ce_exam",
        "toggle_ce_exam_active",
        "rename_ce_section",
    ):
        assert act in WRITE_ACTION_SCHEMAS, f"Missing write action schema: {act}"

    teacher_tools = {t["function"]["name"] for t in build_openai_tools("teacher", platform="offline")}
    assert "list_ce_exams" not in teacher_tools
    assert "get_ce_exam_summary" not in teacher_tools
    assert "get_exam_item_doctor" in teacher_tools
    assert "export_exam_paper" in teacher_tools
    assert "save_user_memory" in teacher_tools

    admin_offline_tools = {t["function"]["name"] for t in build_openai_tools("admin", platform="offline")}
    assert "list_ce_exams" in admin_offline_tools
    assert "get_ce_exam_summary" in admin_offline_tools

    admin_online_tools = {t["function"]["name"] for t in build_openai_tools("admin", platform="online")}
    assert "list_ce_exams" in admin_online_tools
    assert "get_ce_exam_summary" in admin_online_tools
    teacher_online_tools = {t["function"]["name"] for t in build_openai_tools("teacher", platform="online")}
    assert "list_ce_exams" not in teacher_online_tools
    assert "get_ce_exam_summary" not in teacher_online_tools


def test_explanations_off_by_default_and_memory_override():
    assert should_include_explanations("Generate 5 Algebra questions", None, []) is False
    assert should_include_explanations("Generate 5 Algebra questions with explanations", None, []) is True
    assert should_include_explanations("Generate 5 Algebra questions", True, []) is True
    mem_on = [{"content": "Always include brief explanations on generated questions"}]
    assert should_include_explanations("Generate 5 Algebra questions", None, mem_on) is True
    assert should_include_explanations("Generate 5 Algebra questions without explanations", None, mem_on) is False
    mem_off = [{"content": "Never add explanations by default"}]
    assert should_include_explanations("Generate 5 Algebra questions", None, mem_off) is False
    assert should_include_explanations("Generate 5 Algebra questions with step-by-step explanations", None, mem_off) is True
    assert "empty string" in _TOPIC_GEN_SYSTEM_PROMPT.lower()
    assert 'leave "explanation" as ""' in AI_SYSTEM_PROMPT.lower()


def test_pending_cards_suppress_followups_and_fallback_formatters():
    from cognitara.services.copilot_tools import ActorContext

    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Makinde")
    res = normalize_followups_v2(
        role="teacher",
        followup_mode="yes_no",
        closing_question="Should I create it?",
        raw_followups=[{"label": "Yes, create it", "prompt": "Yes, create it"}],
        has_pending_cards=True,
    )
    assert res["followup_mode"] == "none" and res["followups"] == [] and res["closing_question"] == ""

    # Non-navigate staged action also suppresses follow-ups automatically; navigate-only keeps them
    res_staged = normalize_followups_v2(
        role="teacher",
        followup_mode="cards",
        raw_followups=[{"label": "Next", "prompt": "Next"}],
        staged_actions=[{"action_type": "create_exam", "title": "Create Exam"}],
    )
    assert res_staged["followup_mode"] == "none" and res_staged["followups"] == []

    res_nav = normalize_followups_v2(
        role="teacher",
        followup_mode="cards",
        raw_followups=[{"label": "Check active exams", "prompt": "Check active exams"}],
        staged_actions=[{"action_type": "navigate", "title": "Open Results"}],
    )
    assert res_nav["followup_mode"] == "cards" and 1 <= len(res_nav["followups"]) <= 2

    reply_q = _synthesize_fallback_reply(
        actor,
        [],
        [],
        [{"tool": "get_exam_questions", "result": {"exam_name": "Cognitara", "total_questions": 11, "questions": [{"question": "2+2?"}]}}],
    )
    assert "Cognitara" in reply_q and "11" in reply_q

    reply_doc = _synthesize_fallback_reply(
        actor,
        [],
        [],
        [{"tool": "get_exam_item_doctor", "result": {"exam_name": "Chemistry Midterm", "summary": {"items_analyzed": 10, "healthy_items": 7, "broken_items": 2, "dead_distractor_items": 1}}}],
    )
    assert "Chemistry Midterm" in reply_doc and "10" in reply_doc

    # Internal tool name edit_exam_questions is scrubbed from user-facing prose
    assert "edit_exam_questions" not in sanitize_copilot_markdown("Calling `edit_exam_questions` now.")
