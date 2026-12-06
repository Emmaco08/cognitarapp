"""
CogniTara Copilot v2.16.0 EdTech Superpowers (Offline Studio / SQLite).

Provides:
  - Psychometric Item & Distractor Doctor (`tool_exam_item_doctor`) with low-sample (<5 attempts) guard
  - 1-Click Printable Exam Paper & Marking Scheme (`tool_export_exam_paper`)
  - Offline Admin-Only Common Entrance Read Tools (`tool_list_ce_exams`, `tool_get_ce_exam_summary`)
  - Monochrome Generative UI `visual_blocks` Synthesizer (`build_visual_blocks_from_observations`)
"""

from __future__ import annotations

import sqlite3
from typing import Any, Dict, List, Optional, Sequence

from cognitara.services.copilot_tools import (
    ActorContext,
    _resolve_exam_for_actor,
    _table_columns,
    _table_exists,
    resolve_stored_answer_letter,
)


def _match_choice_letter(raw_answer: str, o1: str, o2: str, o3: str, o4: str) -> str:
    txt = str(raw_answer or "").strip()
    if not txt:
        return ""
    up = txt.upper()
    if up in ("A", "B", "C", "D"):
        return up
    low = txt.lower()
    for letter, opt in (("A", o1), ("B", o2), ("C", o3), ("D", o4)):
        if opt and opt.strip().lower() == low:
            return letter
    return ""


def tool_exam_item_doctor(
    conn: sqlite3.Connection,
    actor: ActorContext,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run psychometric item & distractor analysis with low-sample (<5 attempts) safety guard."""
    p = params or {}
    exam = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    exam_name = str(exam.get("name") or f"Exam #{eid}")

    q_cols = _table_columns(conn, "questions")
    order_clause = "ORDER BY COALESCE(section_id, 0) ASC, display_order ASC, id ASC" if "display_order" in q_cols else "ORDER BY COALESCE(section_id, 0) ASC, id ASC"
    q_rows = conn.execute(
        f"""
        SELECT id, section_id, question, option1, option2, option3, option4, answer
        FROM questions
        WHERE exam_id = ?
        {order_clause}
        """,
        (eid,),
    ).fetchall()

    score_rows = []
    if _table_exists(conn, "scores"):
        score_rows = conn.execute(
            """
            SELECT id, student_id, percentage
            FROM scores
            WHERE exam_id = ? AND submitted = 1
            ORDER BY percentage ASC, id ASC
            """,
            (eid,),
        ).fetchall()

    completed_attempts = len(score_rows)
    low_sample = completed_attempts < 5

    # Compute top/bottom 27% quartile attempt IDs for discrimination index D = P_top - P_bottom
    top_ids = set()
    bottom_ids = set()
    if completed_attempts >= 5:
        q_size = max(1, round(completed_attempts * 0.27))
        bottom_ids = {int(r["id"]) for r in score_rows[:q_size]}
        top_ids = {int(r["id"]) for r in score_rows[-q_size:]}

    resp_by_q: Dict[int, List[Dict[str, Any]]] = {}
    if _table_exists(conn, "exam_question_responses"):
        if _table_exists(conn, "scores"):
            resp_rows = conn.execute(
                """
                SELECT eqr.attempt_id, eqr.question_id, eqr.user_answer, eqr.is_correct
                FROM exam_question_responses eqr
                INNER JOIN scores s ON s.id = eqr.attempt_id
                WHERE eqr.exam_id = ? AND s.exam_id = ? AND s.submitted = 1
                """,
                (eid, eid),
            ).fetchall()
        else:
            resp_rows = conn.execute(
                """
                SELECT attempt_id, question_id, user_answer, is_correct
                FROM exam_question_responses
                WHERE exam_id = ?
                """,
                (eid,),
            ).fetchall()
        for rr in resp_rows:
            resp_by_q.setdefault(int(rr["question_id"]), []).append(dict(rr))

    items: List[Dict[str, Any]] = []
    broken_cnt = 0
    dead_cnt = 0
    giveaway_cnt = 0
    acc_values: List[float] = []

    for idx, q in enumerate(q_rows, start=1):
        qid = int(q["id"])
        o1 = str(q["option1"] or "")
        o2 = str(q["option2"] or "")
        o3 = str(q["option3"] or "")
        o4 = str(q["option4"] or "")
        ans_letter = resolve_stored_answer_letter(str(q["answer"] or ""), o1, o2, o3, o4)
        resps = resp_by_q.get(qid, [])
        att_cnt = len(resps)
        if att_cnt == 0:
            continue

        correct_cnt = sum(1 for r in resps if int(r.get("is_correct") or 0) == 1)
        acc_pct = round((correct_cnt / att_cnt) * 100.0, 1)
        acc_values.append(acc_pct)

        # Discrimination index D = P_top - P_bottom (only when >= 5 completed attempts)
        disc_index: Optional[float] = None
        if not low_sample and top_ids and bottom_ids:
            top_r = [r for r in resps if int(r.get("attempt_id") or 0) in top_ids]
            bot_r = [r for r in resps if int(r.get("attempt_id") or 0) in bottom_ids]
            if top_r and bot_r:
                p_top = sum(1 for r in top_r if int(r.get("is_correct") or 0) == 1) / len(top_r)
                p_bot = sum(1 for r in bot_r if int(r.get("is_correct") or 0) == 1) / len(bot_r)
                disc_index = round(p_top - p_bot, 2)

        # Distractor distribution A/B/C/D
        dist = {"A": 0, "B": 0, "C": 0, "D": 0}
        for r in resps:
            ch = _match_choice_letter(str(r.get("user_answer") or ""), o1, o2, o3, o4)
            if ch in dist:
                dist[ch] += 1

        # Psychometric flags only fire when sample >= 5 (prevents false positives on tiny quizzes)
        dead_distractors: List[str] = []
        flags: List[str] = []
        if not low_sample and att_cnt >= 5:
            for letter, opt in (("A", o1), ("B", o2), ("C", o3), ("D", o4)):
                if opt.strip() and letter != ans_letter and dist[letter] == 0:
                    dead_distractors.append(letter)
            if acc_pct < 25.0 or (disc_index is not None and disc_index < 0):
                flags.append("broken_or_miskeyed")
                broken_cnt += 1
            if acc_pct > 95.0:
                flags.append("giveaway")
                giveaway_cnt += 1
            if dead_distractors:
                flags.append("dead_distractor")
                dead_cnt += 1

        items.append(
            {
                "question_index": idx,
                "question_id": qid,
                "question_text": str(q["question"] or "")[:200],
                "correct_answer": ans_letter,
                "attempts": att_cnt,
                "accuracy_pct": acc_pct,
                "discrimination_index": disc_index,
                "option_distribution": dist,
                "dead_distractors": dead_distractors,
                "flags": flags,
            }
        )

    # Sort worst-performing & flagged items first
    items.sort(key=lambda it: (0 if "broken_or_miskeyed" in it["flags"] else 1, it["accuracy_pct"], it["question_index"]))
    avg_acc = round(sum(acc_values) / len(acc_values), 1) if acc_values else 0.0

    kpi_block = {
        "type": "kpi_strip",
        "title": f"{exam_name} Item Health",
        "items": [
            {"label": "Attempts", "value": str(completed_attempts)},
            {"label": "Avg Accuracy", "value": f"{avg_acc}%"},
            {"label": "Flagged", "value": str(broken_cnt)},
            {"label": "Dead Distractors", "value": str(dead_cnt)},
        ],
    }
    visual_blocks: List[Dict[str, Any]] = [kpi_block]
    if items:
        visual_blocks.append(
            {
                "type": "bar_chart",
                "title": "Lowest Accuracy Items",
                "unit": "%",
                "rows": [
                    {
                        "label": f"Q{it['question_index']}",
                        "value": it["accuracy_pct"],
                        "max": 100,
                        "hint": ", ".join(it["flags"]) if it["flags"] else "healthy",
                    }
                    for it in items[:6]
                ],
            }
        )

    out: Dict[str, Any] = {
        "ok": True,
        "exam_id": eid,
        "exam_name": exam_name,
        "class_name": str(exam.get("class") or ""),
        "completed_attempts": completed_attempts,
        "low_sample": low_sample,
        "summary": {
            "items_analyzed": len(items),
            "average_accuracy_pct": avg_acc,
            "broken_items": broken_cnt,
            "dead_distractor_items": dead_cnt,
            "giveaway_items": giveaway_cnt,
        },
        "items": items[:25],
        "visual_blocks": visual_blocks,
    }
    if low_sample:
        out["sample_note"] = (
            f"Only {completed_attempts} completed attempt(s) recorded. Dead-distractor warnings require at least 5 attempts."
        )
    if not items:
        out["item_data_unavailable_reason"] = (
            "No per-question response logs are recorded for this exam yet."
        )
    return out


def tool_export_exam_paper(
    conn: sqlite3.Connection,
    actor: ActorContext,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Assemble a clean printable exam paper + marking scheme payload respecting actor RBAC."""
    p = params or {}
    exam = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
    eid = int(exam["id"])
    exam_name = str(exam.get("name") or f"Exam #{eid}")
    include_answers = bool(p.get("include_answers"))

    sec_rows = conn.execute(
        "SELECT id, section_name, section_order FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
        (eid,),
    ).fetchall()
    q_cols = _table_columns(conn, "questions")
    order_clause = "ORDER BY display_order ASC, id ASC" if "display_order" in q_cols else "ORDER BY id ASC"
    exp_sel = ", explanation" if "explanation" in q_cols else ", '' AS explanation"

    sections_out: List[Dict[str, Any]] = []
    q_counter = 0
    if sec_rows:
        for s in sec_rows:
            sid = int(s["id"])
            q_rows = conn.execute(
                f"SELECT id, question, option1, option2, option3, option4, answer{exp_sel} FROM questions WHERE exam_id = ? AND section_id = ? {order_clause}",
                (eid, sid),
            ).fetchall()
            qs = []
            for r in q_rows:
                q_counter += 1
                o1, o2, o3, o4 = str(r["option1"] or ""), str(r["option2"] or ""), str(r["option3"] or ""), str(r["option4"] or "")
                ans_letter = resolve_stored_answer_letter(str(r["answer"] or ""), o1, o2, o3, o4)
                qs.append(
                    {
                        "index": q_counter,
                        "question": str(r["question"] or ""),
                        "option1": o1,
                        "option2": o2,
                        "option3": o3,
                        "option4": o4,
                        "answer_letter": ans_letter,
                        "answer_text": str(r["answer"] or ""),
                        "explanation": str(r["explanation"] or ""),
                    }
                )
            sections_out.append({"section_id": sid, "section_name": str(s["section_name"] or "Section A"), "questions": qs})
    else:
        q_rows = conn.execute(
            f"SELECT id, question, option1, option2, option3, option4, answer{exp_sel} FROM questions WHERE exam_id = ? {order_clause}",
            (eid,),
        ).fetchall()
        qs = []
        for r in q_rows:
            q_counter += 1
            o1, o2, o3, o4 = str(r["option1"] or ""), str(r["option2"] or ""), str(r["option3"] or ""), str(r["option4"] or "")
            ans_letter = resolve_stored_answer_letter(str(r["answer"] or ""), o1, o2, o3, o4)
            qs.append(
                {
                    "index": q_counter,
                    "question": str(r["question"] or ""),
                    "option1": o1,
                    "option2": o2,
                    "option3": o3,
                    "option4": o4,
                    "answer_letter": ans_letter,
                    "answer_text": str(r["answer"] or ""),
                    "explanation": str(r["explanation"] or ""),
                }
            )
        sections_out.append({"section_id": None, "section_name": "Section A", "questions": qs})

    printable_card = {
        "exam_id": eid,
        "exam_name": exam_name,
        "class_name": str(exam.get("class") or ""),
        "subject": str(exam.get("subject_tag") or ""),
        "duration": int(exam.get("duration") or 45),
        "passing_score": int(exam.get("passing_score") or 50),
        "total_questions": q_counter,
        "include_answers_default": include_answers,
        "sections": sections_out,
    }
    return {
        "ok": True,
        "exam_id": eid,
        "exam_name": exam_name,
        "total_questions": q_counter,
        "printable_card": printable_card,
    }


def tool_list_ce_exams(conn: sqlite3.Connection, actor: ActorContext) -> Dict[str, Any]:
    """Lists Common Entrance exams for Admins or delegated CE Teachers (strictly scoped to granted exams)."""
    allowed_cids: Optional[set] = None
    if actor.role != "admin":
        if actor.role != "teacher":
            raise PermissionError("Common Entrance management requires School Administrator access.")
        from cognitara.security.permissions import get_teacher_ce_grants

        grants = get_teacher_ce_grants(conn, int(actor.user_id))
        if not grants:
            raise PermissionError("Common Entrance management requires School Administrator access or a CE teacher delegation.")
        has_global = any(g.get("ce_exam_id") is None for g in grants)
        if not has_global:
            allowed_cids = {int(g["ce_exam_id"]) for g in grants if g.get("ce_exam_id") is not None}
    if not _table_exists(conn, "ce_exams"):
        return {"ok": True, "exams": [], "note": "Common Entrance module is not initialized."}
    rows = conn.execute(
        "SELECT id, name, target_class, duration, passing_score, active FROM ce_exams ORDER BY id DESC LIMIT 40"
    ).fetchall()
    has_q = _table_exists(conn, "ce_questions")
    has_att = _table_exists(conn, "ce_attempts")
    ca_cols = _table_columns(conn, "ce_attempts") if has_att else set()
    comp_clause = " AND completed_at IS NOT NULL" if "completed_at" in ca_cols else ""
    has_stu = _table_exists(conn, "ce_students")
    exams = []
    for r in rows:
        cid = int(r["id"])
        if allowed_cids is not None and cid not in allowed_cids:
            continue
        q_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if has_q else 0
        a_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if has_att else 0
        pend_cnt = (
            int(
                conn.execute(
                    f"SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ? AND COALESCE(status, 'pending') = 'pending'{comp_clause}",
                    (cid,),
                ).fetchone()[0]
                or 0
            )
            if has_att
            else 0
        )
        cand_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_students WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if has_stu else 0
        exams.append(
            {
                "id": cid,
                "name": str(r["name"] or ""),
                "target_class": str(r["target_class"] or ""),
                "duration": int(r["duration"] or 60),
                "passing_score": int(r["passing_score"] or 50),
                "active": bool(r["active"]),
                "question_count": q_cnt,
                "candidate_count": cand_cnt,
                "attempt_count": a_cnt,
                "pending_admissions_count": pend_cnt,
            }
        )
    return {"ok": True, "count": len(exams), "exams": exams}


def tool_get_ce_exam_summary(
    conn: sqlite3.Connection,
    actor: ActorContext,
    params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Summarizes a Common Entrance exam for Admins or delegated CE Teachers (strictly scoped to granted exams)."""
    if actor.role not in ("admin", "teacher"):
        raise PermissionError("Common Entrance management requires School Administrator access.")
    if not _table_exists(conn, "ce_exams"):
        raise ValueError("Common Entrance module is not initialized.")
    p = params or {}
    row = None
    if p.get("ce_exam_id"):
        row = conn.execute("SELECT * FROM ce_exams WHERE id = ?", (int(p["ce_exam_id"]),)).fetchone()
    elif p.get("ce_exam_name") or p.get("exam_name"):
        en = str(p.get("ce_exam_name") or p.get("exam_name") or "").strip()
        row = conn.execute(
            "SELECT * FROM ce_exams WHERE lower(name) = lower(?) OR lower(name) LIKE lower(?) LIMIT 1",
            (en, f"%{en}%"),
        ).fetchone()
    else:
        if actor.role == "teacher":
            from cognitara.security.permissions import get_teacher_ce_grants

            grants = get_teacher_ce_grants(conn, int(actor.user_id))
            if not grants:
                raise PermissionError("Common Entrance management requires School Administrator access.")
            first_cid = next((int(g["ce_exam_id"]) for g in grants if g.get("ce_exam_id") is not None), None)
            if first_cid is not None:
                row = conn.execute("SELECT * FROM ce_exams WHERE id = ?", (first_cid,)).fetchone()
            else:
                row = conn.execute("SELECT * FROM ce_exams ORDER BY active DESC, id DESC LIMIT 1").fetchone()
        else:
            row = conn.execute("SELECT * FROM ce_exams ORDER BY active DESC, id DESC LIMIT 1").fetchone()
    if not row:
        raise ValueError("Common Entrance exam not found.")
    ce = dict(row)
    cid = int(ce["id"])
    if actor.role == "teacher":
        from cognitara.security.permissions import get_teacher_ce_permission

        if not get_teacher_ce_permission(conn, int(actor.user_id), ce_exam_id=cid):
            raise PermissionError(f"You do not have Common Entrance permission for '{ce.get('name') or f'CE Exam #{cid}'}'.")
    secs = (
        [dict(s) for s in conn.execute("SELECT id, section_name, active FROM ce_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC", (cid,)).fetchall()]
        if _table_exists(conn, "ce_sections")
        else []
    )
    q_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if _table_exists(conn, "ce_questions") else 0
    cand_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_students WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if _table_exists(conn, "ce_students") else 0
    att_cnt = 0
    passed_cnt = 0
    pending_cnt = 0
    live_cnt = 0
    avg_pct = 0.0
    if _table_exists(conn, "ce_attempts"):
        ca_cols = _table_columns(conn, "ce_attempts")
        comp_cond = " AND completed_at IS NOT NULL" if "completed_at" in ca_cols else ""
        has_status = "status" in ca_cols
        pend_expr = f"SUM(CASE WHEN COALESCE(status, 'pending') = 'pending'{comp_cond} THEN 1 ELSE 0 END)" if has_status else "0"
        live_expr = "SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END)" if has_status else "0"
        avg_expr = "AVG(CASE WHEN COALESCE(status, 'pending') != 'in_progress' THEN percentage END)" if has_status else "AVG(percentage)"
        ar = conn.execute(
            f"""
            SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) AS pcnt,
                   {pend_expr} AS pend,
                   {live_expr} AS live,
                   {avg_expr} AS avgp
            FROM ce_attempts WHERE exam_id = ?
            """,
            (cid,),
        ).fetchone()
        if ar:
            att_cnt = int(ar["cnt"] or 0)
            passed_cnt = int(ar["pcnt"] or 0)
            pending_cnt = int(ar["pend"] or 0)
            live_cnt = int(ar["live"] or 0)
            avg_pct = round(float(ar["avgp"] or 0.0), 1)
    comp_cnt = max(0, att_cnt - live_cnt)
    pass_rate = round((passed_cnt / comp_cnt) * 100.0, 1) if comp_cnt > 0 else 0.0
    return {
        "ok": True,
        "ce_exam_id": cid,
        "exam_name": str(ce.get("name") or ""),
        "target_class": str(ce.get("target_class") or ""),
        "duration": int(ce.get("duration") or 60),
        "passing_score": int(ce.get("passing_score") or 50),
        "active": bool(ce.get("active")),
        "sections": secs,
        "question_count": q_cnt,
        "candidate_count": cand_cnt,
        "attempt_count": att_cnt,
        "pending_admissions_count": pending_cnt,
        "live_attempts_count": live_cnt,
        "pass_rate_pct": pass_rate,
        "average_percentage": avg_pct,
    }


def build_visual_blocks_from_observations(
    observations: Sequence[Dict[str, Any]],
    question_patch: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Build up to 2 deduplicated monochrome Generative UI visual blocks for a Copilot turn."""
    blocks: List[Dict[str, Any]] = []
    seen: set[str] = set()

    def _push(block: Dict[str, Any]) -> None:
        if len(blocks) >= 2:
            return
        btype = str(block.get("type") or "")
        btitle = str(block.get("title") or "").strip().lower()
        key = f"{btype}:{btitle}"
        if not btype or key in seen:
            return
        seen.add(key)
        blocks.append(block)

    obs_list = [
        o
        for o in list(observations or [])
        if isinstance(o, dict)
        and not o.get("error")
        and isinstance(o.get("result"), dict)
        and not o["result"].get("already_fetched")
    ]
    has_student_focus = any(
        str(o.get("tool") or "") in ("get_student_performance", "get_student_progression", "get_student_exam_script")
        for o in obs_list
    )

    # Merge web_search and read_webpage citations into one clean deduplicated Web Sources card
    merged_web_items: List[Dict[str, Any]] = []
    seen_web_urls: set = set()
    web_query = ""
    for obs in reversed(obs_list):
        tool = str(obs.get("tool") or "")
        if tool not in ("web_search", "read_webpage"):
            continue
        res = obs.get("result")
        if not isinstance(res, dict):
            continue
        if not web_query and res.get("query"):
            web_query = str(res.get("query") or "")
        for b in res.get("visual_blocks") or []:
            if isinstance(b, dict) and b.get("type") == "web_sources" and isinstance(b.get("items"), list):
                for it in b["items"]:
                    if not isinstance(it, dict):
                        continue
                    u = str(it.get("url") or "").strip()
                    key = u.rstrip("/").lower()
                    if not u or key in seen_web_urls:
                        continue
                    seen_web_urls.add(key)
                    merged_web_items.append(it)
                    if len(merged_web_items) >= 5:
                        break
    if merged_web_items:
        _push(
            {
                "type": "web_sources",
                "title": "Web Sources",
                "query": web_query,
                "items": merged_web_items[:5],
            }
        )

    for obs in reversed(obs_list):
        tool = str(obs.get("tool") or "")
        res = obs.get("result")
        if not isinstance(res, dict):
            continue
        if tool in ("web_search", "read_webpage"):
            continue

        if tool in (
            "get_exam_item_doctor",
            "get_exam_integrity_forensics",
            "get_class_remediation_plan",
            "get_principal_executive_digest",
            "analyze_syllabus_coverage",
            "generate_stem_diagram",
        ):
            for b in res.get("visual_blocks") or []:
                if isinstance(b, dict):
                    _push(b)
            continue

        if tool == "run_school_operations_audit":
            score = max(0, min(100, int(round(float(res.get("health_score") or 0)))))
            checks = [
                {"ok": bool(c.get("ok")), "label": str(c.get("label") or "")[:96]}
                for c in (res.get("checks") or [])[:5]
                if isinstance(c, dict)
            ]
            _push(
                {
                    "type": "readiness_ring",
                    "title": "School Operations Readiness",
                    "score": score,
                    "ready": bool(res.get("ready")),
                    "checks": checks,
                }
            )
            _push(
                {
                    "type": "kpi_strip",
                    "title": "Executive Action Items",
                    "items": [
                        {"label": "Empty Exams", "value": str(len(res.get("empty_exams") or []))},
                        {"label": "Unreleased", "value": str(len(res.get("unreleased_exams") or []))},
                        {"label": "Approvals", "value": str(int(res.get("pending_student_approvals") or 0))},
                        {"label": "CE Pending", "value": str(int(res.get("ce_pending_admissions") or 0))},
                    ],
                }
            )
            continue

        if tool == "simulate_ce_admissions":
            _push(
                {
                    "type": "kpi_strip",
                    "title": f"{res.get('ce_exam_name') or 'Common Entrance'} Cutoff Simulation",
                    "items": [
                        {"label": "Cutoff", "value": f"{res.get('cutoff_pct', 50)}%"},
                        {"label": "Qualified", "value": f"{res.get('qualified_count', 0)}/{res.get('total_completed', 0)}"},
                        {"label": "Pass Rate", "value": f"{res.get('pass_rate_pct', 0)}%"},
                        {"label": "Borderline", "value": str(res.get("borderline_count", 0))},
                    ],
                }
            )
            cmp_list = res.get("cutoff_comparison")
            if isinstance(cmp_list, list) and cmp_list:
                tot_c = max(1, int(res.get("total_completed") or 1))
                _push(
                    {
                        "type": "bar_chart",
                        "title": "Qualified Candidates by Cutoff",
                        "unit": " qualified",
                        "rows": [
                            {
                                "label": f"{c.get('cutoff_pct')}% Cutoff",
                                "value": int(c.get("qualified_count") or 0),
                                "max": tot_c,
                            }
                            for c in cmp_list[:6]
                            if isinstance(c, dict)
                        ],
                    }
                )
            continue

        if tool == "get_curriculum_coverage_matrix":
            _push(
                {
                    "type": "kpi_strip",
                    "title": "Curriculum & Staff Coverage",
                    "items": [
                        {"label": "Classes", "value": str(res.get("total_classes", 0))},
                        {"label": "Fully Covered", "value": str(res.get("covered_classes", 0))},
                        {"label": "No Form Teacher", "value": str(len(res.get("missing_form_teacher_classes") or []))},
                        {"label": "Unassigned Staff", "value": str(len(res.get("unassigned_teachers") or []))},
                    ],
                }
            )
            continue

        if tool == "get_exam_readiness_audit":
            score = max(0, min(100, int(round(float(res.get("score") or 0)))))
            checks = [
                {"ok": bool(c.get("ok")), "label": str(c.get("label") or "")[:90]}
                for c in (res.get("checks") or [])[:5]
                if isinstance(c, dict)
            ]
            _push(
                {
                    "type": "readiness_ring",
                    "title": f"{res.get('exam_name') or 'Exam'} Readiness",
                    "score": score,
                    "ready": bool(res.get("ready")),
                    "checks": checks,
                }
            )
            continue

        if tool == "get_exam_results_summary":
            if has_student_focus:
                continue
            att = int(res.get("completed_attempts") or res.get("total_attempts") or 0)
            avg = res.get("average_percentage") if res.get("average_percentage") is not None else res.get("avg_percentage", 0)
            pr = res.get("pass_rate_pct") if res.get("pass_rate_pct") is not None else res.get("pass_rate", 0)
            hi = res.get("highest_percentage") if res.get("highest_percentage") is not None else res.get("highest_score", 0)
            _push(
                {
                    "type": "kpi_strip",
                    "title": f"{res.get('exam_name') or 'Exam'} Results",
                    "items": [
                        {"label": "Attempts", "value": str(att)},
                        {"label": "Average", "value": f"{avg}%"},
                        {"label": "Pass Rate", "value": f"{pr}%"},
                        {"label": "Highest", "value": f"{hi}%"},
                    ],
                }
            )
            continue

        if tool in ("get_daily_briefing", "get_school_overview"):
            if has_student_focus:
                continue
            students = int(
                res.get("approved_students")
                or res.get("total_students")
                or res.get("students_in_scope")
                or 0
            )
            active_ex = int(res.get("active_exams") or res.get("active_exams_count") or 0)
            live_att = int(res.get("live_in_progress_attempts") or res.get("live_attempts_count") or 0)
            comp_att = int(
                res.get("completed_attempts")
                or res.get("unreleased_exams_count")
                or res.get("unreleased_graded_exams")
                or 0
            )
            _push(
                {
                    "type": "kpi_strip",
                    "title": "Workspace Snapshot",
                    "items": [
                        {"label": "Students", "value": str(students)},
                        {"label": "Active Exams", "value": str(active_ex)},
                        {"label": "Live Now", "value": str(live_att)},
                        {"label": "Completed" if "completed_attempts" in res else "Unreleased", "value": str(comp_att)},
                    ],
                }
            )
            continue

        if tool in ("compare_classes", "get_class_analytics"):
            rows_raw = res.get("classes") or res.get("exams") or []
            if isinstance(rows_raw, list) and rows_raw:
                bar_rows = []
                for r in rows_raw[:6]:
                    if not isinstance(r, dict):
                        continue
                    lbl = str(r.get("class") or r.get("class_name") or r.get("exam_name") or r.get("name") or "").strip()[:26]
                    val = round(float(r.get("average_percentage") or r.get("avg_percentage") or r.get("avg_score") or 0), 1)
                    if lbl:
                        bar_rows.append({"label": lbl, "value": val, "max": 100})
                if bar_rows:
                    _push({"type": "bar_chart", "title": "Performance Comparison", "unit": "%", "rows": bar_rows})

    # Bloom's Taxonomy balance bar chart when /blueprint generated bloom_level tags
    if isinstance(question_patch, dict) and isinstance(question_patch.get("ops"), list):
        bloom_counts = {"Remember": 0, "Understand": 0, "Apply": 0, "Analyze": 0}
        for op in question_patch["ops"]:
            if not isinstance(op, dict):
                continue
            q = op.get("question")
            if isinstance(q, dict):
                bl = str(q.get("bloom_level") or "").strip().title()
                if bl in bloom_counts:
                    bloom_counts[bl] += 1
        active_bloom = [(lvl, cnt) for lvl, cnt in bloom_counts.items() if cnt > 0]
        total_bloom = sum(cnt for _, cnt in active_bloom)
        max_bloom = max([cnt for _, cnt in active_bloom] + [1])
        if total_bloom > 0:
            _push(
                {
                    "type": "bar_chart",
                    "title": f"Bloom's Taxonomy Balance ({total_bloom} Qs)",
                    "unit": " Qs",
                    "rows": [
                        {"label": lvl, "value": cnt, "max": max_bloom}
                        for lvl, cnt in active_bloom
                    ],
                }
            )

    for obs in obs_list:
        if not isinstance(obs, dict) or obs.get("error"):
            continue
        if str(obs.get("tool") or "").strip() == "analyze_syllabus_coverage":
            res = obs.get("result")
            if isinstance(res, dict):
                t_rows = res.get("topics") if isinstance(res.get("topics"), list) else []
                max_cnt = max([int(r.get("count") or 0) for r in t_rows] + [1])
                bar_rows = [
                    {"label": str(r.get("topic") or "")[:28], "value": int(r.get("count") or 0), "max": max_cnt}
                    for r in t_rows[:12]
                    if str(r.get("topic") or "").strip()
                ]
                if bar_rows:
                    _push(
                        {
                            "type": "bar_chart",
                            "title": f"Syllabus Coverage ({res.get('coverage_pct', 0)}%)",
                            "unit": " Qs",
                            "rows": bar_rows,
                        }
                    )

    return blocks[:2]
