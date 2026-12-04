"""
CogniTara Copilot v2.17.0 - Exam Integrity Forensics, Class Remediation Engine,
Student Exam Script Inspection, Syllabus Coverage & Principal Executive Digest.

Mirrored 1-to-1 in TypeScript at `web/lib/copilot-forensics.ts`.
All analytics run strictly on verified database records with zero fabricated numbers.
"""

from __future__ import annotations

import sqlite3
from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional, Sequence, Tuple


def _table_exists(conn: sqlite3.Connection, name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
        (name,),
    ).fetchone()
    return row is not None


def _table_columns(conn: sqlite3.Connection, name: str) -> set:
    if not _table_exists(conn, name):
        return set()
    return {str(r["name"]) for r in conn.execute(f"PRAGMA table_info({name})").fetchall()}


def _norm_letter(raw: Any, q_row: Optional[Dict[str, Any]] = None) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if q_row is not None:
        s_low = " ".join(s.lower().split())
        for idx, key in enumerate(("option1", "option2", "option3", "option4")):
            opt = " ".join(str(q_row.get(key) or "").strip().lower().split())
            if opt and opt == s_low:
                return ("A", "B", "C", "D")[idx]
    su = s.upper()
    if su in ("A", "B", "C", "D"):
        return su
    if su in ("1", "2", "3", "4"):
        return ("A", "B", "C", "D")[int(su) - 1]
    if len(su) >= 2 and su[0] in ("A", "B", "C", "D") and su[1] in (".", ")", " ", ":"):
        return su[0]
    return ""


def _resolve_correct_letter(q_row: Dict[str, Any]) -> str:
    ans = str(q_row.get("answer") or "").strip()
    if not ans:
        return "A"
    ans_low = " ".join(ans.lower().split())
    for idx, key in enumerate(("option1", "option2", "option3", "option4")):
        opt = " ".join(str(q_row.get(key) or "").strip().lower().split())
        if opt and opt == ans_low:
            return ("A", "B", "C", "D")[idx]
    letter = _norm_letter(ans)
    return letter or "A"


def _option_text(q_row: Dict[str, Any], letter: str) -> str:
    idx_map = {"A": "option1", "B": "option2", "C": "option3", "D": "option4"}
    k = idx_map.get(letter.upper(), "")
    return str(q_row.get(k) or "").strip()[:140] if k else ""


def _compute_forensics_core(
    exam_name: str,
    exam_class: str,
    exam_duration_min: int,
    attempts: Sequence[Dict[str, Any]],
    prior_avgs: Dict[int, Tuple[float, int]],
) -> Dict[str, Any]:
    """Pure deterministic integrity forensics engine shared by SQLite and tests."""
    cohort_size = len(attempts)
    collusion_pairs: List[Dict[str, Any]] = []
    collusion_skipped_reason = ""

    # 1. Pairwise identical-wrong-answer collusion scan (requires cohort >= 3)
    if cohort_size < 3:
        collusion_skipped_reason = "Cohort has fewer than 3 submitted attempts; pairwise collusion scan skipped to avoid false positives."
    else:
        capped = list(attempts[:250])
        wrong_maps: List[Tuple[Dict[str, Any], Dict[int, str]]] = []
        for att in capped:
            wmap: Dict[int, str] = {}
            for resp in att.get("responses") or []:
                if not resp.get("is_correct"):
                    ua = _norm_letter(resp.get("user_answer"))
                    qid = int(resp.get("question_id") or 0)
                    if qid > 0 and ua:
                        wmap[qid] = ua
            wrong_maps.append((att, wmap))

        raw_pairs: List[Dict[str, Any]] = []
        n = len(wrong_maps)
        for i in range(n):
            att_a, map_a = wrong_maps[i]
            if len(map_a) < 3:
                continue
            for j in range(i + 1, n):
                att_b, map_b = wrong_maps[j]
                if len(map_b) < 3:
                    continue
                shared_wrong = sum(1 for qid, ans in map_a.items() if map_b.get(qid) == ans)
                if shared_wrong < 3:
                    continue
                denom = min(len(map_a), len(map_b))
                overlap_pct = round((shared_wrong / denom) * 100.0, 1) if denom > 0 else 0.0
                if overlap_pct >= 60.0:
                    raw_pairs.append({
                        "student_a_id": int(att_a["student_id"]),
                        "student_a": str(att_a["student_name"]),
                        "student_b_id": int(att_b["student_id"]),
                        "student_b": str(att_b["student_name"]),
                        "shared_wrong_count": shared_wrong,
                        "overlap_pct": overlap_pct,
                    })
        raw_pairs.sort(key=lambda p: (p["overlap_pct"], p["shared_wrong_count"]), reverse=True)
        collusion_pairs = raw_pairs[:10]

    collusion_by_sid: Dict[int, float] = defaultdict(float)
    for p in collusion_pairs:
        collusion_by_sid[p["student_a_id"]] = max(collusion_by_sid[p["student_a_id"]], p["overlap_pct"])
        collusion_by_sid[p["student_b_id"]] = max(collusion_by_sid[p["student_b_id"]], p["overlap_pct"])

    # 2. Per-student composite anomaly scoring (0..100)
    flagged_students: List[Dict[str, Any]] = []
    rapid_guess_count = 0
    speed_anomaly_count = 0
    spike_count = 0
    high_warning_count = 0

    for att in attempts:
        sid = int(att["student_id"])
        sname = str(att["student_name"])
        pct = round(float(att.get("percentage") or 0.0), 1)
        warnings = int(att.get("warnings_count") or 0)
        resps = att.get("responses") or []

        flags: List[str] = []
        risk = 0

        # Timing analysis: per-question time_spent if available, else attempt elapsed vs duration
        fast_item_ratio = 0.0
        avg_sec_per_q = None
        if resps and any(r.get("time_spent") is not None for r in resps):
            times = [max(0, int(r.get("time_spent") or 0)) for r in resps if r.get("time_spent") is not None]
            if times:
                fast_cnt = sum(1 for t in times if t <= 3)
                fast_item_ratio = fast_cnt / len(times)
                avg_sec_per_q = round(sum(times) / len(times), 1)
        elif att.get("elapsed_seconds") is not None and exam_duration_min > 0:
            elapsed = max(0, int(att.get("elapsed_seconds") or 0))
            dur_sec = max(60, exam_duration_min * 60)
            if elapsed > 0 and (elapsed / dur_sec) < 0.20:
                fast_item_ratio = 0.8
            if len(resps) > 0 and elapsed > 0:
                avg_sec_per_q = round(elapsed / len(resps), 1)

        if fast_item_ratio >= 0.50:
            if pct < 40.0:
                flags.append("Rapid guessing (fast responses with low accuracy)")
                risk += 35
                rapid_guess_count += 1
            elif pct >= 80.0:
                flags.append("Speed anomaly (unusually fast with high score)")
                risk += 45
                speed_anomaly_count += 1

        if collusion_by_sid.get(sid, 0.0) >= 60.0:
            flags.append(f"Wrong-answer collusion overlap ({collusion_by_sid[sid]}%)")
            risk += 40

        if sid in prior_avgs:
            prior_avg, prior_n = prior_avgs[sid]
            if prior_n >= 2 and (pct - prior_avg) >= 30.0:
                delta = round(pct - prior_avg, 1)
                flags.append(f"Score spike (+{delta}% above prior {prior_n}-exam avg of {prior_avg}%)")
                risk += 25
                spike_count += 1

        if warnings >= 3:
            flags.append(f"High integrity warnings ({warnings})")
            risk += min(30, warnings * 6)
            high_warning_count += 1

        risk = max(0, min(100, int(risk)))
        if flags:
            flagged_students.append({
                "student_id": sid,
                "student_name": sname,
                "percentage": pct,
                "warnings_count": warnings,
                "avg_seconds_per_question": avg_sec_per_q,
                "risk_score": risk,
                "flags": flags,
            })

    flagged_students.sort(key=lambda x: (x["risk_score"], x["warnings_count"]), reverse=True)

    visual_blocks: List[Dict[str, Any]] = [
        {
            "type": "kpi_strip",
            "title": f"{exam_name} Integrity Forensics",
            "items": [
                {"label": "Reviewed", "value": str(cohort_size)},
                {"label": "Flagged", "value": str(len(flagged_students))},
                {"label": "Collusion Pairs", "value": str(len(collusion_pairs))},
                {"label": "Timing Anomalies", "value": str(rapid_guess_count + speed_anomaly_count)},
            ],
        }
    ]
    if flagged_students:
        visual_blocks.append({
            "type": "bar_chart",
            "title": "Top Integrity Risk Scores",
            "unit": "/100",
            "rows": [
                {"label": f["student_name"][:24], "value": f["risk_score"], "max": 100}
                for f in flagged_students[:6]
            ],
        })

    return {
        "exam_name": exam_name,
        "class": exam_class,
        "cohort_size": cohort_size,
        "flagged_count": len(flagged_students),
        "collusion_pairs": collusion_pairs,
        "collusion_skipped_reason": collusion_skipped_reason,
        "flagged_students": flagged_students[:20],
        "summary_counts": {
            "rapid_guessing": rapid_guess_count,
            "speed_anomalies": speed_anomaly_count,
            "score_spikes": spike_count,
            "high_warnings": high_warning_count,
        },
        "visual_blocks": visual_blocks,
    }


def run_exam_integrity_forensics(
    conn: sqlite3.Connection,
    exam_row: Dict[str, Any],
) -> Dict[str, Any]:
    """Run non-invasive integrity forensics on an accessible SQLite exam."""
    eid = int(exam_row["id"])
    ename = str(exam_row.get("name") or f"Exam #{eid}")
    ecls = str(exam_row.get("class") or "")
    edur = int(exam_row.get("duration") or 45)

    if not _table_exists(conn, "scores"):
        return _compute_forensics_core(ename, ecls, edur, [], {})

    s_cols = _table_columns(conn, "scores")
    warn_expr = "COALESCE(sc.warnings_count, 0)" if "warnings_count" in s_cols else "0"
    time_expr = "sc.time_taken" if "time_taken" in s_cols else "NULL"
    sub_clause = "AND sc.submitted = 1" if "submitted" in s_cols else ""

    score_rows = conn.execute(
        f"""
        SELECT sc.id AS attempt_id, sc.student_id, sc.score, sc.total, sc.percentage,
               {warn_expr} AS warnings_count, {time_expr} AS time_taken,
               COALESCE(st.full_name, st.username, 'Student') AS student_name
        FROM scores sc
        LEFT JOIN students st ON st.id = sc.student_id
        WHERE sc.exam_id = ? {sub_clause}
        ORDER BY sc.id DESC
        LIMIT 250
        """,
        (eid,),
    ).fetchall()

    # Load per-question responses if available (resolve full-text user answers via question options)
    q_opt_map: Dict[int, Dict[str, Any]] = {}
    if _table_exists(conn, "questions"):
        for qr in conn.execute(
            "SELECT id, option1, option2, option3, option4, answer FROM questions WHERE exam_id = ?",
            (eid,),
        ).fetchall():
            q_opt_map[int(qr["id"])] = dict(qr)
    resp_by_attempt: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    if score_rows and _table_exists(conn, "exam_question_responses"):
        r_cols = _table_columns(conn, "exam_question_responses")
        t_col = "time_spent" if "time_spent" in r_cols else "NULL"
        att_ids = [int(r["attempt_id"]) for r in score_rows]
        ph = ",".join("?" for _ in att_ids)
        r_rows = conn.execute(
            f"""
            SELECT attempt_id, question_id, student_id, user_answer, is_correct, {t_col} AS time_spent
            FROM exam_question_responses
            WHERE exam_id = ? AND attempt_id IN ({ph})
            """,
            [eid] + att_ids,
        ).fetchall()
        for rr in r_rows:
            qid_val = int(rr["question_id"])
            ua_letter = _norm_letter(rr["user_answer"], q_opt_map.get(qid_val))
            resp_by_attempt[int(rr["attempt_id"])].append({
                "question_id": qid_val,
                "user_answer": ua_letter or str(rr["user_answer"] or ""),
                "is_correct": bool(int(rr["is_correct"] or 0)),
                "time_spent": rr["time_spent"],
            })

    # Load prior-exam averages for participating students
    prior_avgs: Dict[int, Tuple[float, int]] = {}
    student_ids = list({int(r["student_id"]) for r in score_rows if r["student_id"] is not None})
    if student_ids:
        ph = ",".join("?" for _ in student_ids)
        p_rows = conn.execute(
            f"""
            SELECT student_id, AVG(percentage) AS avg_pct, COUNT(*) AS cnt
            FROM scores
            WHERE exam_id != ? AND student_id IN ({ph}) {sub_clause.replace('sc.', '')}
            GROUP BY student_id
            """,
            [eid] + student_ids,
        ).fetchall()
        for pr in p_rows:
            prior_avgs[int(pr["student_id"])] = (round(float(pr["avg_pct"] or 0.0), 1), int(pr["cnt"] or 0))

    attempts = [
        {
            "attempt_id": int(r["attempt_id"]),
            "student_id": int(r["student_id"]),
            "student_name": str(r["student_name"] or f"Student #{r['student_id']}"),
            "percentage": float(r["percentage"] or 0.0),
            "warnings_count": int(r["warnings_count"] or 0),
            "elapsed_seconds": r["time_taken"],
            "responses": resp_by_attempt.get(int(r["attempt_id"]), []),
        }
        for r in score_rows
    ]
    out = _compute_forensics_core(ename, ecls, edur, attempts, prior_avgs)
    out["exam_id"] = eid
    return out


def run_class_remediation_plan(
    conn: sqlite3.Connection,
    exam_row: Dict[str, Any],
) -> Dict[str, Any]:
    """Segment students into mastery tiers, identify top misconceptions, and build a printable Reteach Sheet."""
    eid = int(exam_row["id"])
    ename = str(exam_row.get("name") or f"Exam #{eid}")
    ecls = str(exam_row.get("class") or "")

    needs_reteach: List[Dict[str, Any]] = []
    borderline: List[Dict[str, Any]] = []
    extension: List[Dict[str, Any]] = []

    if _table_exists(conn, "scores"):
        s_cols = _table_columns(conn, "scores")
        sub_clause = "AND sc.submitted = 1" if "submitted" in s_cols else ""
        s_rows = conn.execute(
            f"""
            SELECT sc.student_id, sc.score, sc.total, sc.percentage,
                   COALESCE(st.full_name, st.username, 'Student') AS student_name
            FROM scores sc
            LEFT JOIN students st ON st.id = sc.student_id
            WHERE sc.exam_id = ? {sub_clause}
            ORDER BY sc.percentage ASC
            LIMIT 250
            """,
            (eid,),
        ).fetchall()
        for r in s_rows:
            pct = round(float(r["percentage"] or 0.0), 1)
            entry = {
                "student_id": int(r["student_id"]),
                "student_name": str(r["student_name"] or ""),
                "score": int(r["score"] or 0),
                "total": int(r["total"] or 0),
                "percentage": pct,
            }
            if pct < 50.0:
                needs_reteach.append(entry)
            elif pct < 70.0:
                borderline.append(entry)
            else:
                extension.append(entry)

    # Top missed questions & dominant wrong option misconception analysis
    q_rows = conn.execute(
        "SELECT id, question, option1, option2, option3, option4, answer FROM questions WHERE exam_id = ? ORDER BY id ASC",
        (eid,),
    ).fetchall()
    q_map = {int(q["id"]): dict(q) for q in q_rows}

    top_missed: List[Dict[str, Any]] = []
    if q_map and _table_exists(conn, "exam_question_responses"):
        r_rows = conn.execute(
            "SELECT question_id, user_answer, is_correct FROM exam_question_responses WHERE exam_id = ?",
            (eid,),
        ).fetchall()
        by_q: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
        for rr in r_rows:
            qid = int(rr["question_id"] or 0)
            if qid in q_map:
                by_q[qid].append({"user_answer": _norm_letter(rr["user_answer"], q_map[qid]), "is_correct": bool(int(rr["is_correct"] or 0))})

        for qid, qd in q_map.items():
            resps = by_q.get(qid, [])
            if not resps:
                continue
            total_r = len(resps)
            wrong_list = [r["user_answer"] for r in resps if not r["is_correct"]]
            miss_rate = round((len(wrong_list) / total_r) * 100.0, 1) if total_r else 0.0
            if not wrong_list:
                continue
            cnt = Counter(a for a in wrong_list if a)
            dom_opt, dom_cnt = cnt.most_common(1)[0] if cnt else ("", 0)
            corr_opt = _resolve_correct_letter(qd)
            top_missed.append({
                "question_id": qid,
                "question": str(qd.get("question") or "").strip()[:180],
                "miss_rate_pct": miss_rate,
                "wrong_count": len(wrong_list),
                "attempts": total_r,
                "correct_option": corr_opt,
                "correct_text": _option_text(qd, corr_opt),
                "dominant_wrong_option": dom_opt,
                "dominant_wrong_text": _option_text(qd, dom_opt),
                "dominant_wrong_count": dom_cnt,
            })
        top_missed.sort(key=lambda x: (x["miss_rate_pct"], x["wrong_count"]), reverse=True)
        top_missed = top_missed[:8]

    total_students = len(needs_reteach) + len(borderline) + len(extension)
    visual_blocks: List[Dict[str, Any]] = [
        {
            "type": "kpi_strip",
            "title": f"{ename} Mastery Tiers",
            "items": [
                {"label": "Needs Reteach (<50%)", "value": str(len(needs_reteach))},
                {"label": "Borderline (50-69%)", "value": str(len(borderline))},
                {"label": "Extension (70%+)", "value": str(len(extension))},
                {"label": "Missed Items", "value": str(len(top_missed))},
            ],
        }
    ]
    if top_missed:
        visual_blocks.append({
            "type": "bar_chart",
            "title": "Most Missed Questions",
            "unit": "% missed",
            "rows": [
                {"label": f"Q{i + 1}: {m['question'][:20]}", "value": m["miss_rate_pct"], "max": 100}
                for i, m in enumerate(top_missed[:6])
            ],
        })

    # Printable Reteach Sheet card
    printable_sections: List[Dict[str, Any]] = [
        {
            "name": "1. Student Mastery Grouping",
            "items": [
                f"Needs Reteach (<50%, {len(needs_reteach)}): " + (", ".join(s["student_name"] for s in needs_reteach[:15]) or "None"),
                f"Borderline (50-69%, {len(borderline)}): " + (", ".join(s["student_name"] for s in borderline[:15]) or "None"),
                f"Extension (70%+, {len(extension)}): " + (", ".join(s["student_name"] for s in extension[:15]) or "None"),
            ],
        },
        {
            "name": "2. Priority Misconceptions to Reteach",
            "items": [
                f"{m['question']} | Missed by {m['miss_rate_pct']}% (Most chose {m['dominant_wrong_option']}: {m['dominant_wrong_text']}; Correct: {m['correct_option']}: {m['correct_text']})"
                for m in top_missed[:6]
            ] or ["No item-level response breakdown recorded for this exam yet."],
        },
    ]
    printable_card = {
        "kind": "reteach_sheet",
        "title": f"{ename} - Class Remediation & Reteach Sheet",
        "subtitle": f"{ecls} | {total_students} graded student(s)",
        "exam_id": eid,
        "exam_name": ename,
        "class_name": ecls,
        "sections": printable_sections,
        "tiers": {
            "needs_reteach": needs_reteach[:20],
            "borderline": borderline[:20],
            "extension": extension[:20],
        },
        "top_missed_items": top_missed[:6],
    }

    return {
        "exam_id": eid,
        "exam_name": ename,
        "class": ecls,
        "total_graded": total_students,
        "tiers": {
            "needs_reteach": needs_reteach[:30],
            "borderline": borderline[:30],
            "extension": extension[:30],
        },
        "top_missed_items": top_missed,
        "visual_blocks": visual_blocks,
        "printable_card": printable_card,
    }


def run_student_exam_script(
    conn: sqlite3.Connection,
    student_row: Dict[str, Any],
    exam_row: Dict[str, Any],
) -> Dict[str, Any]:
    """Load a student's exact question-by-question responses and missed questions on an accessible exam."""
    sid = int(student_row["id"])
    eid = int(exam_row["id"])
    ename = str(exam_row.get("name") or f"Exam #{eid}")

    score_row = None
    if _table_exists(conn, "scores"):
        score_row = conn.execute(
            "SELECT * FROM scores WHERE student_id = ? AND exam_id = ? ORDER BY id DESC LIMIT 1",
            (sid, eid),
        ).fetchone()

    items: List[Dict[str, Any]] = []
    missed: List[Dict[str, Any]] = []
    if _table_exists(conn, "exam_question_responses"):
        r_cols = _table_columns(conn, "exam_question_responses")
        t_col = "r.time_spent" if "time_spent" in r_cols else "NULL"
        att_filter = ""
        params: List[Any] = [sid, eid]
        if score_row is not None:
            att_filter = "AND r.attempt_id = ?"
            params.append(int(score_row["id"]))
        rows = conn.execute(
            f"""
            SELECT r.question_id, r.user_answer, r.is_correct, {t_col} AS time_spent,
                   q.question, q.option1, q.option2, q.option3, q.option4, q.answer
            FROM exam_question_responses r
            LEFT JOIN questions q ON q.id = r.question_id
            WHERE r.student_id = ? AND r.exam_id = ? {att_filter}
            ORDER BY r.id ASC
            LIMIT 40
            """,
            params,
        ).fetchall()
        for rr in rows:
            qd = dict(rr)
            corr = _resolve_correct_letter(qd)
            ua = _norm_letter(qd.get("user_answer"), qd)
            ok_flag = bool(int(qd.get("is_correct") or 0))
            rec = {
                "question_id": int(qd["question_id"]),
                "question": str(qd.get("question") or "").strip()[:180],
                "user_answer": ua or "Skipped",
                "user_answer_text": _option_text(qd, ua) if ua else "Skipped",
                "correct_answer": corr,
                "correct_answer_text": _option_text(qd, corr),
                "is_correct": ok_flag,
                "time_spent": qd.get("time_spent"),
            }
            items.append(rec)
            if not ok_flag:
                missed.append(rec)

    return {
        "student": {
            "id": sid,
            "full_name": str(student_row.get("full_name") or student_row.get("username") or ""),
            "username": str(student_row.get("username") or ""),
            "class": str(student_row.get("class") or ""),
        },
        "exam_id": eid,
        "exam_name": ename,
        "score": int(score_row["score"] or 0) if score_row else 0,
        "total": int(score_row["total"] or 0) if score_row else len(items),
        "percentage": round(float(score_row["percentage"] or 0.0), 1) if score_row else 0.0,
        "warnings_count": int(score_row["warnings_count"] or 0) if (score_row and "warnings_count" in score_row.keys()) else 0,
        "responses_recorded": len(items),
        "missed_count": len(missed),
        "missed_questions": missed[:20],
        "script_items": items[:40],
    }


def run_principal_executive_digest(conn: sqlite3.Connection) -> Dict[str, Any]:
    """Admin-only school-wide executive digest."""
    total_students = int(conn.execute("SELECT COUNT(*) FROM students WHERE status IS NULL OR status = 'approved'").fetchone()[0] or 0) if _table_exists(conn, "students") else 0
    pending_students = int(conn.execute("SELECT COUNT(*) FROM students WHERE status = 'pending'").fetchone()[0] or 0) if _table_exists(conn, "students") else 0
    total_exams = int(conn.execute("SELECT COUNT(*) FROM exams WHERE COALESCE(deactivated, 0) = 0").fetchone()[0] or 0) if _table_exists(conn, "exams") else 0
    active_exams = int(conn.execute("SELECT COUNT(*) FROM exams WHERE active = 1 AND COALESCE(deactivated, 0) = 0").fetchone()[0] or 0) if _table_exists(conn, "exams") else 0

    class_rankings: List[Dict[str, Any]] = []
    if _table_exists(conn, "scores") and _table_exists(conn, "exams"):
        s_cols = _table_columns(conn, "scores")
        sub_clause = "WHERE sc.submitted = 1" if "submitted" in s_cols else ""
        c_rows = conn.execute(
            f"""
            SELECT COALESCE(e.class, 'Unassigned') AS class_name,
                   COUNT(*) AS attempts,
                   ROUND(AVG(sc.percentage), 1) AS avg_pct,
                   SUM(CASE WHEN sc.percentage >= 50 THEN 1 ELSE 0 END) AS passed
            FROM scores sc
            JOIN exams e ON e.id = sc.exam_id
            {sub_clause}
            GROUP BY e.class
            ORDER BY avg_pct DESC
            LIMIT 15
            """
        ).fetchall()
        for r in c_rows:
            att = int(r["attempts"] or 0)
            pr = round((int(r["passed"] or 0) / att) * 100.0, 1) if att else 0.0
            class_rankings.append({
                "class": str(r["class_name"]),
                "attempts": att,
                "average_percentage": float(r["avg_pct"] or 0.0),
                "pass_rate_pct": pr,
            })

    total_warnings = int(conn.execute("SELECT COUNT(*) FROM warning_logs").fetchone()[0] or 0) if _table_exists(conn, "warning_logs") else 0
    visual_blocks: List[Dict[str, Any]] = [
        {
            "type": "kpi_strip",
            "title": "Principal Executive Digest",
            "items": [
                {"label": "Students", "value": str(total_students)},
                {"label": "Pending", "value": str(pending_students)},
                {"label": "Active Exams", "value": f"{active_exams}/{total_exams}"},
                {"label": "Warnings", "value": str(total_warnings)},
            ],
        }
    ]
    if class_rankings:
        visual_blocks.append({
            "type": "bar_chart",
            "title": "Class Average Rankings",
            "unit": "%",
            "rows": [
                {"label": c["class"][:24], "value": c["average_percentage"], "max": 100}
                for c in class_rankings[:6]
            ],
        })

    return {
        "total_students": total_students,
        "pending_approvals": pending_students,
        "total_exams": total_exams,
        "active_exams": active_exams,
        "total_warnings": total_warnings,
        "class_rankings": class_rankings,
        "visual_blocks": visual_blocks,
    }
