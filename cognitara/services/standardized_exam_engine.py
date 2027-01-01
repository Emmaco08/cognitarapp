"""
Authentic Standardized Exam Assembly & Scoring Engine (JAMB UTME + extensible to WAEC/NECO/BECE/JUPEB).

Features:
- Full JAMB UTME Mock (Use of English 60 + 3 subjects x 40 = 180 Qs, 120 mins, 400-point scale)
- Subject-by-Subject Practice (Use of English 60 Qs / 60 mins; other subjects 40 Qs / 40 mins)
- Topic-by-Topic Focus Tests (syllabus topics with live bank counts)
- Custom Builder (1-4 subjects, custom counts, duration, year filter, novel, difficulty mix)
- Exact official Use of English 8-section blueprint (Comprehension 5, Cloze 10, Novel 10,
  Sentence Interpretation 5, Antonyms 5, Synonyms 5, Basic Grammar 10, Oral English 10)
  with atomic passage preservation and proportional Hamilton scaling when count != 60
- Secret random-year backfill whenever a specific year/section/topic has fewer questions
  than requested, with ZERO year or difficulty leakage to students
- Official 400-point UTME scoring (100 per subject x 4) and full KaTeX explanation review.
"""
from __future__ import annotations

import json
import random
from typing import Any, Dict, List, Optional, Sequence, Tuple

from cognitara.database.bank_db import get_bank_connection

DEFAULT_ENGLISH_BLUEPRINT: List[Dict[str, Any]] = [
    {
        "key": "comprehension",
        "count": 5,
        "label": "Comprehension passage",
        "passage": True,
        "instruction": "Read the passage carefully and answer the questions that follow.",
    },
    {
        "key": "cloze",
        "count": 10,
        "label": "Cloze passage",
        "passage": True,
        "instruction": "In the passage below, the numbered gaps indicate missing words. Choose the option that best fills each gap.",
    },
    {
        "key": "novel",
        "count": 10,
        "label": "JAMB novel: The Lekki Headmaster",
        "match": "lekki",
        "novels": [
            {"match": "lekki", "title": "The Lekki Headmaster"},
            {"match": "life changer", "title": "The Life Changer"},
            {"match": "sweet sixteen", "title": "Sweet Sixteen"},
            {"match": "in dependence", "title": "In Dependence"},
            {"match": "forcados", "title": "The Last Days at Forcados High School"},
        ],
        "instruction": "These questions are based on the JAMB recommended text, The Lekki Headmaster by Kabir Alabi Garba.",
    },
    {
        "key": "interpretation",
        "count": 5,
        "label": "Sentence interpretation",
        "instruction": "Choose the option that best explains the information conveyed in each sentence.",
    },
    {
        "key": "antonyms",
        "count": 5,
        "label": "Antonyms",
        "instruction": "Choose the option opposite in meaning to the word or phrase in italics (or the underlined word).",
    },
    {
        "key": "synonyms",
        "count": 5,
        "label": "Synonyms",
        "instruction": "Choose the option nearest in meaning to the word or phrase in italics (or the underlined word).",
    },
    {
        "key": "grammar",
        "count": 10,
        "label": "Basic grammar",
        "instruction": "Choose the option that best completes each gap.",
    },
    {
        "key": "oral",
        "count": 10,
        "label": "Oral English",
        "instruction": "Oral forms: choose the option that answers each question on vowels, consonants, stress, intonation or rhymes.",
    },
]

NOVEL_TITLES: Dict[str, str] = {
    "lekki": "The Lekki Headmaster",
    "life changer": "The Life Changer",
    "sweet sixteen": "Sweet Sixteen",
    "in dependence": "In Dependence",
    "forcados": "The Last Days at Forcados High School",
}


def _safe_json_loads(raw: Any, default: Any) -> Any:
    if isinstance(raw, (dict, list)):
        return raw
    if not raw:
        return default
    try:
        return json.loads(str(raw))
    except Exception:
        return default


def _hamilton_scale(weights: List[int], target_total: int) -> List[int]:
    """Proportional largest-remainder (Hamilton) integer apportionment."""
    if not weights or target_total <= 0:
        return [0] * len(weights)
    w_sum = sum(max(0, int(w)) for w in weights)
    if w_sum <= 0:
        base = target_total // len(weights)
        rem = target_total % len(weights)
        return [base + (1 if i < rem else 0) for i in range(len(weights))]
    exact = [(max(0, int(w)) * target_total) / w_sum for w in weights]
    floors = [int(x) for x in exact]
    deficit = target_total - sum(floors)
    order = sorted(range(len(weights)), key=lambda i: (exact[i] - floors[i], weights[i]), reverse=True)
    for i in range(deficit):
        floors[order[i % len(order)]] += 1
    return floors


def get_bank_catalog(db_path: Optional[str] = None, exam_body_code: str = "JAMB") -> Dict[str, Any]:
    """Return available exam bodies, subjects with active question counts, years, blueprints, and sync status."""
    conn = get_bank_connection(db_path)
    try:
        cur = conn.cursor()
        bodies = [
            dict(r)
            for r in cur.execute(
                """
                SELECT eb.id, eb.code, eb.name, eb.subtitle, eb.logo_url,
                       eb.subjects_per_candidate, eb.total_minutes, eb.score_scale,
                       eb.per_subject_scale, eb.max_options, eb.rules_json, eb.is_active,
                       (
                           SELECT COUNT(*) FROM std_questions q
                           WHERE q.exam_body_id = eb.id AND q.status = 'published' AND q.deleted_at IS NULL
                       ) AS question_count
                FROM std_exam_bodies eb
                WHERE eb.is_active = 1
                ORDER BY eb.sort_order, eb.id
                """
            ).fetchall()
        ]
        for b in bodies:
            b["rules"] = _safe_json_loads(b.pop("rules_json", "{}"), {})
            if b["code"].upper() == "JAMB" and not b.get("logo_url"):
                b["logo_url"] = "/static/img/exam-bodies/jamb-logo.png"

        code_up = (exam_body_code or "JAMB").strip().upper()
        selected_body = next((b for b in bodies if b["code"].upper() == code_up), bodies[0] if bodies else None)
        body_id = int(selected_body["id"]) if selected_body else 1

        subj_rows = cur.execute(
            """
            SELECT s.id, s.code, s.name, s.sort_order,
                   COALESCE(es.compulsory, CASE WHEN s.code = 'eng' THEN 1 ELSE 0 END) AS compulsory,
                   COALESCE(es.question_count, CASE WHEN s.code = 'eng' THEN 60 ELSE 40 END) AS default_questions,
                   es.default_minutes,
                   COUNT(q.id) AS available_questions,
                   MIN(q.year) AS min_year,
                   MAX(q.year) AS max_year,
                   COUNT(DISTINCT q.year) AS years_count
            FROM std_subjects s
            LEFT JOIN std_exam_subjects es
                ON es.subject_id = s.id AND es.exam_body_id = ?
            JOIN std_questions q
                ON q.subject_id = s.id AND q.exam_body_id = ?
               AND q.status = 'published' AND q.deleted_at IS NULL
            GROUP BY s.id, s.code, s.name, s.sort_order, es.compulsory, es.question_count, es.default_minutes
            HAVING COUNT(q.id) > 0
            ORDER BY s.sort_order, s.id
            """,
            (body_id, body_id),
        ).fetchall()

        subjects = []
        for r in subj_rows:
            d = dict(r)
            is_eng = str(d["code"]).lower() == "eng"
            d["compulsory"] = bool(d["compulsory"])
            d["default_questions"] = int(d["default_questions"] or (60 if is_eng else 40))
            d["default_single_minutes"] = int(d["default_minutes"] or (60 if is_eng else 40))
            subjects.append(d)

        years = [
            int(r[0])
            for r in cur.execute(
                """
                SELECT DISTINCT year FROM std_questions
                WHERE exam_body_id = ? AND status = 'published' AND deleted_at IS NULL
                ORDER BY year DESC
                """,
                (body_id,),
            ).fetchall()
        ]

        bp_row = cur.execute(
            """
            SELECT total, sections_json FROM std_blueprints
            WHERE exam_body_id = ? AND subject_id = 1
            LIMIT 1
            """,
            (body_id,),
        ).fetchone()
        english_blueprint = _safe_json_loads(bp_row["sections_json"], DEFAULT_ENGLISH_BLUEPRINT) if bp_row else DEFAULT_ENGLISH_BLUEPRINT

        sync_row = cur.execute(
            "SELECT last_synced_at, last_checked_at, total_questions, last_delta_count FROM std_bank_sync_state WHERE source_key = 'cloud_primary'"
        ).fetchone()
        sync_state = dict(sync_row) if sync_row else None

        total_questions = (
            int(selected_body.get("question_count") or 0)
            if selected_body and int(selected_body.get("question_count") or 0) > 0
            else sum(int(s.get("available_questions") or 0) for s in subjects)
        )

        return {
            "exam_bodies": bodies,
            "selected_body": selected_body,
            "total_questions": total_questions,
            "subjects": subjects,
            "years": years,
            "english_blueprint": english_blueprint,
            "novels": [{"match": k, "title": v} for k, v in NOVEL_TITLES.items()],
            "sync_state": sync_state,
        }
    finally:
        conn.close()


def get_standardized_bank_catalog(exam_body_code: str = "JAMB", db_path: Optional[str] = None) -> Dict[str, Any]:
    return get_bank_catalog(db_path=db_path, exam_body_code=exam_body_code)


def get_bank_topics_for_subject(
    subject_id: int,
    exam_body_id: int = 1,
    db_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Return syllabus topics with live active question counts for a given subject."""
    conn = get_bank_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT t.id, t.name, t.subject_id, COUNT(q.id) AS question_count
            FROM std_topics t
            JOIN std_questions q
                ON q.topic_id = t.id
               AND q.exam_body_id = ?
               AND q.subject_id = ?
               AND q.status = 'published'
               AND q.deleted_at IS NULL
            GROUP BY t.id, t.name, t.subject_id
            HAVING COUNT(q.id) > 0
            ORDER BY COUNT(q.id) DESC, t.name ASC
            """,
            (int(exam_body_id), int(subject_id)),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def normalize_std_config(raw: Dict[str, Any], db_path: Optional[str] = None) -> Dict[str, Any]:
    """Validate and normalize a teacher's JAMB / standardized exam configuration."""
    catalog = get_bank_catalog(db_path, exam_body_code=str(raw.get("exam_body") or "JAMB"))
    subj_by_id = {int(s["id"]): s for s in catalog["subjects"]}
    subj_by_code = {str(s["code"]).lower(): s for s in catalog["subjects"]}
    subj_by_name = {str(s["name"]).lower(): s for s in catalog["subjects"]}

    exam_body = str(raw.get("exam_body") or "jamb").strip().lower()
    if exam_body not in ("jamb", "waec", "neco", "jupeb", "bece"):
        exam_body = "jamb"
    selected_body = catalog.get("selected_body") or {}
    exam_body_id = int(raw.get("exam_body_id") or selected_body.get("id") or 1)

    mode = str(raw.get("mode") or "full_mock").strip().lower()
    if mode not in ("full_mock", "subject", "topic", "custom"):
        mode = "full_mock"

    def _resolve_subject(entry: Any) -> Optional[Dict[str, Any]]:
        if isinstance(entry, dict):
            sid = entry.get("subject_id") or entry.get("id")
            if sid is not None and str(sid).isdigit() and int(sid) in subj_by_id:
                return subj_by_id[int(sid)]
            code = str(entry.get("code") or "").strip().lower()
            if code in subj_by_code:
                return subj_by_code[code]
            name = str(entry.get("name") or "").strip().lower()
            if name in subj_by_name:
                return subj_by_name[name]
        elif isinstance(entry, int) and entry in subj_by_id:
            return subj_by_id[entry]
        elif isinstance(entry, str):
            k = entry.strip().lower()
            if k.isdigit() and int(k) in subj_by_id:
                return subj_by_id[int(k)]
            if k in subj_by_code:
                return subj_by_code[k]
            if k in subj_by_name:
                return subj_by_name[k]
        return None

    raw_subjects = raw.get("subjects") or raw.get("subject_ids") or []
    if not isinstance(raw_subjects, list):
        raw_subjects = [raw_subjects]

    subjects_spec: List[Dict[str, Any]] = []
    seen_ids: set[int] = set()
    for entry in raw_subjects:
        meta = _resolve_subject(entry)
        if not meta or int(meta["id"]) in seen_ids:
            continue
        seen_ids.add(int(meta["id"]))
        is_eng = str(meta["code"]).lower() == "eng"
        default_cnt = 60 if is_eng else 40
        req_cnt = entry.get("count") if isinstance(entry, dict) else None
        if mode == "full_mock":
            cnt = 60 if is_eng else 40
        elif req_cnt is not None and str(req_cnt).isdigit():
            cnt = max(5, min(100, int(req_cnt)))
        elif mode == "topic" and raw.get("question_count"):
            cnt = max(5, min(80, int(raw["question_count"])))
        elif raw.get("question_count") and len(raw_subjects) == 1:
            cnt = max(5, min(100, int(raw["question_count"])))
        else:
            cnt = default_cnt
        subjects_spec.append(
            {
                "subject_id": int(meta["id"]),
                "code": str(meta["code"]).lower(),
                "name": str(meta["name"]),
                "count": cnt,
            }
        )

    # Full JAMB Mock guarantees Use of English first + 3 other subjects (total 4)
    if mode == "full_mock":
        eng_meta = subj_by_code.get("eng")
        if eng_meta and int(eng_meta["id"]) not in seen_ids:
            subjects_spec.insert(
                0,
                {
                    "subject_id": int(eng_meta["id"]),
                    "code": "eng",
                    "name": str(eng_meta["name"]),
                    "count": 60,
                },
            )
            seen_ids.add(int(eng_meta["id"]))
        else:
            # Move English to index 0 and ensure count=60
            subjects_spec.sort(key=lambda x: (0 if x["code"] == "eng" else 1))
            if subjects_spec and subjects_spec[0]["code"] == "eng":
                subjects_spec[0]["count"] = 60
        subjects_spec = subjects_spec[:4]
    elif mode in ("subject", "topic"):
        subjects_spec = subjects_spec[:1]
    else:
        subjects_spec = subjects_spec[:4]

    if not subjects_spec:
        raise ValueError("Please select at least one JAMB subject.")
    if mode == "full_mock" and len(subjects_spec) != 4:
        raise ValueError("Full JAMB UTME Mock requires Use of English plus 3 additional subjects (4 subjects total).")

    # Default authentic duration
    if mode == "full_mock":
        default_mins = 120
    elif mode == "subject":
        default_mins = 60 if subjects_spec[0]["code"] == "eng" else 40
    elif mode == "topic":
        q0 = subjects_spec[0]["count"]
        default_mins = max(10, min(90, int(round(q0 * 1.1))))
    else:
        total_q = sum(s["count"] for s in subjects_spec)
        default_mins = max(15, min(180, int(round(total_q * 0.75))))

    raw_dur = raw.get("duration_minutes") or raw.get("duration")
    duration_minutes = max(5, min(240, int(raw_dur))) if raw_dur and str(raw_dur).isdigit() else default_mins

    year_mode = str(raw.get("year_mode") or "random").strip().lower()
    if year_mode not in ("random", "recent", "specific"):
        year_mode = "random"
    raw_yr = raw.get("target_year") or raw.get("year")
    target_year: Optional[int] = None
    if year_mode == "specific" and raw_yr is not None and str(raw_yr).strip().isdigit():
        target_year = int(str(raw_yr).strip())
    elif year_mode == "specific":
        year_mode = "random"

    raw_topics = raw.get("topic_ids") or []
    if isinstance(raw_topics, str):
        raw_topics = [x.strip() for x in raw_topics.split(",") if x.strip()]
    topic_ids = [int(t) for t in raw_topics if str(t).strip().isdigit()]

    english_novel = str(raw.get("english_novel") or "lekki").strip().lower()
    if english_novel not in ("lekki", "life changer", "sweet sixteen", "in dependence", "forcados", "any"):
        english_novel = "lekki"

    paper_mode = str(raw.get("paper_mode") or "per_student").strip().lower()
    if paper_mode not in ("per_student", "shared"):
        paper_mode = "per_student"

    diff_mode = str(raw.get("difficulty_balance_mode") or "balanced_auto").strip().lower()
    if diff_mode not in ("off", "balanced_auto", "custom_mix"):
        diff_mode = "balanced_auto"
    raw_mix = raw.get("difficulty_mix") if isinstance(raw.get("difficulty_mix"), dict) else {}

    def _mix_val(key: str, fallback_key: str, default: int) -> int:
        val = raw_mix.get(key)
        if val is None:
            val = raw.get(fallback_key)
        if val is None or val == "":
            return default
        try:
            return max(0, int(val))
        except (TypeError, ValueError):
            return default

    mix_e = _mix_val("easy", "difficulty_mix_easy", 30)
    mix_m = _mix_val("medium", "difficulty_mix_medium", 50)
    mix_h = _mix_val("hard", "difficulty_mix_hard", 20)
    if mix_e + mix_m + mix_h <= 0:
        mix_e, mix_m, mix_h = 30, 50, 20

    per_subject_scale = 100
    score_scale = per_subject_scale * len(subjects_spec)

    return {
        "exam_body": exam_body,
        "exam_body_id": exam_body_id,
        "mode": mode,
        "subjects": subjects_spec,
        "year_mode": year_mode,
        "target_year": target_year,
        "topic_ids": topic_ids,
        "english_novel": english_novel,
        "paper_mode": paper_mode,
        "duration_minutes": duration_minutes,
        "score_scale": score_scale,
        "per_subject_scale": per_subject_scale,
        "difficulty_balance_mode": diff_mode,
        "difficulty_mix": {"easy": mix_e, "medium": mix_m, "hard": mix_h},
        "allow_calculator": bool(raw.get("allow_calculator", True)),
        "show_explanations": bool(raw.get("show_explanations", True)),
    }


def _pick_balanced_pool(
    pool: List[Dict[str, Any]],
    count: int,
    rng: random.Random,
    diff_mode: str,
    diff_mix: Dict[str, int],
) -> List[Dict[str, Any]]:
    """Pick `count` items from `pool` with optional Easy/Medium/Hard stratification."""
    if count <= 0 or not pool:
        return []
    items = list(pool)
    rng.shuffle(items)
    if len(items) <= count:
        return items
    if diff_mode == "off":
        return items[:count]

    buckets: Dict[str, List[Dict[str, Any]]] = {"easy": [], "medium": [], "hard": []}
    for it in items:
        d = str(it.get("difficulty") or "medium").lower()
        if d not in buckets:
            d = "medium"
        buckets[d].append(it)

    weights = [
        int(diff_mix.get("easy", 30)),
        int(diff_mix.get("medium", 50)),
        int(diff_mix.get("hard", 20)),
    ]
    quotas = _hamilton_scale(weights, count)
    picked: List[Dict[str, Any]] = []
    picked_ids: set[str] = set()
    for tier, q in zip(("easy", "medium", "hard"), quotas):
        take = buckets[tier][:q]
        for row in take:
            picked.append(row)
            picked_ids.add(str(row["id"]))

    if len(picked) < count:
        leftover = [it for it in items if str(it["id"]) not in picked_ids]
        picked.extend(leftover[: count - len(picked)])
    rng.shuffle(picked)
    return picked[:count]


def _load_subject_questions(
    conn,
    exam_body_id: int,
    subject_id: int,
) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    rows = conn.execute(
        """
        SELECT q.id, q.exam_body_id, q.subject_id, q.year, q.number, q.topic_id,
               q.passage_id, q.section, q.body, q.options_json, q.answer,
               q.explanation, q.difficulty, q.image_path,
               COALESCE(t.name, '') AS topic_name
        FROM std_questions q
        LEFT JOIN std_topics t ON t.id = q.topic_id
        WHERE q.exam_body_id = ? AND q.subject_id = ?
          AND q.status = 'published' AND q.deleted_at IS NULL
        """,
        (int(exam_body_id), int(subject_id)),
    ).fetchall()

    questions: List[Dict[str, Any]] = []
    passage_ids: set[str] = set()
    for r in rows:
        d = dict(r)
        opts_obj = _safe_json_loads(d.pop("options_json", "{}"), {})
        if not isinstance(opts_obj, dict):
            opts_obj = {}
        d["options"] = {
            k: str(opts_obj.get(k) or "")
            for k in ("A", "B", "C", "D", "E")
            if opts_obj.get(k) is not None and str(opts_obj.get(k)).strip() != ""
        }
        if len(d["options"]) < 2:
            continue
        if d.get("passage_id"):
            passage_ids.add(str(d["passage_id"]))
        questions.append(d)

    passages_map: Dict[str, Dict[str, Any]] = {}
    if passage_ids:
        placeholders = ",".join("?" for _ in passage_ids)
        p_rows = conn.execute(
            f"SELECT id, title, body, year FROM std_passages WHERE id IN ({placeholders})",
            list(passage_ids),
        ).fetchall()
        for p in p_rows:
            passages_map[str(p["id"])] = dict(p)

    return questions, passages_map


def _select_passage_section(
    candidates: List[Dict[str, Any]],
    passages_map: Dict[str, Dict[str, Any]],
    quota: int,
    year_mode: str,
    target_year: Optional[int],
    used_ids: set[str],
    rng: random.Random,
) -> Tuple[List[Dict[str, Any]], int]:
    """
    Pick atomic passage question blocks for Comprehension (5 Qs) or Cloze (10 Qs).
    Prefers intact passages from the target year; secretly draws an intact passage
    from a random other year when the chosen year lacks one.
    Returns (selected_questions, backfilled_count).
    """
    if quota <= 0:
        return [], 0

    by_passage: Dict[str, List[Dict[str, Any]]] = {}
    for q in candidates:
        pid = str(q.get("passage_id") or "")
        if not pid or pid not in passages_map or str(q["id"]) in used_ids:
            continue
        by_passage.setdefault(pid, []).append(q)

    # Sort each passage's questions in exact numbered order
    for pid, qlist in by_passage.items():
        qlist.sort(key=lambda x: (x.get("number") if x.get("number") is not None else 9999, str(x["id"])))

    def _score_groups(groups: List[Tuple[str, List[Dict[str, Any]]]]) -> List[Tuple[str, List[Dict[str, Any]]]]:
        # Prefer passages that have >= quota questions (closest fit), then randomized among peers
        rng.shuffle(groups)
        exact_or_larger = [g for g in groups if len(g[1]) >= quota]
        smaller = [g for g in groups if len(g[1]) < quota]
        exact_or_larger.sort(key=lambda g: abs(len(g[1]) - quota))
        smaller.sort(key=lambda g: -len(g[1]))
        return exact_or_larger + smaller

    all_groups = list(by_passage.items())
    if year_mode == "specific" and target_year is not None:
        preferred = [g for g in all_groups if any(int(q["year"]) == target_year for q in g[1])]
        fallback = [g for g in all_groups if g not in preferred]
    elif year_mode == "recent":
        preferred = [g for g in all_groups if any(int(q["year"]) >= 2015 for q in g[1])]
        fallback = [g for g in all_groups if g not in preferred]
    else:
        preferred = all_groups
        fallback = []

    ordered_groups = _score_groups(preferred) + _score_groups(fallback)
    picked: List[Dict[str, Any]] = []
    backfilled = 0
    for pid, qlist in ordered_groups:
        if len(picked) >= quota:
            break
        remaining = quota - len(picked)
        take = qlist[:remaining]
        for q in take:
            if str(q["id"]) in used_ids:
                continue
            used_ids.add(str(q["id"]))
            picked.append(q)
            if year_mode == "specific" and target_year is not None and int(q["year"]) != target_year:
                backfilled += 1
        if len(picked) >= quota:
            break

    # If still short (e.g. non-passage cloze questions exist in DB), top up cleanly
    if len(picked) < quota:
        rem_pool = [q for q in candidates if str(q["id"]) not in used_ids]
        if year_mode == "specific" and target_year is not None:
            pref_q = [q for q in rem_pool if int(q["year"]) == target_year]
            other_q = [q for q in rem_pool if int(q["year"]) != target_year]
            rng.shuffle(pref_q)
            rng.shuffle(other_q)
            ordered_rem = pref_q + other_q
        else:
            rng.shuffle(rem_pool)
            ordered_rem = rem_pool
        for q in ordered_rem[: quota - len(picked)]:
            used_ids.add(str(q["id"]))
            picked.append(q)
            if year_mode == "specific" and target_year is not None and int(q["year"]) != target_year:
                backfilled += 1

    return picked, backfilled


def _select_standard_pool(
    candidates: List[Dict[str, Any]],
    quota: int,
    year_mode: str,
    target_year: Optional[int],
    used_ids: set[str],
    rng: random.Random,
    diff_mode: str,
    diff_mix: Dict[str, int],
) -> Tuple[List[Dict[str, Any]], int]:
    """
    Pick `quota` non-passage questions honoring preferred year first, then secretly
    backfilling any shortfall from random other years.
    """
    if quota <= 0:
        return [], 0
    avail = [q for q in candidates if str(q["id"]) not in used_ids]
    if not avail:
        return [], 0

    picked: List[Dict[str, Any]] = []
    backfilled = 0

    if year_mode == "specific" and target_year is not None:
        pref = [q for q in avail if int(q["year"]) == target_year]
        other = [q for q in avail if int(q["year"]) != target_year]
        take_pref = _pick_balanced_pool(pref, quota, rng, diff_mode, diff_mix)
        for q in take_pref:
            used_ids.add(str(q["id"]))
            picked.append(q)
        deficit = quota - len(picked)
        if deficit > 0 and other:
            # Secret random-year fill
            take_other = _pick_balanced_pool(other, deficit, rng, diff_mode, diff_mix)
            for q in take_other:
                used_ids.add(str(q["id"]))
                picked.append(q)
                backfilled += 1
    elif year_mode == "recent":
        pref = [q for q in avail if int(q["year"]) >= 2015]
        other = [q for q in avail if int(q["year"]) < 2015]
        take_pref = _pick_balanced_pool(pref, quota, rng, diff_mode, diff_mix)
        for q in take_pref:
            used_ids.add(str(q["id"]))
            picked.append(q)
        deficit = quota - len(picked)
        if deficit > 0 and other:
            take_other = _pick_balanced_pool(other, deficit, rng, diff_mode, diff_mix)
            for q in take_other:
                used_ids.add(str(q["id"]))
                picked.append(q)
    else:
        take = _pick_balanced_pool(avail, quota, rng, diff_mode, diff_mix)
        for q in take:
            used_ids.add(str(q["id"]))
            picked.append(q)

    return picked, backfilled


def assemble_standardized_paper(
    config: Dict[str, Any],
    seed: Optional[Any] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Assemble a complete, authentic JAMB UTME (or future WAEC/NECO) examination paper
    from our local `cognitara_bank.db` mirror.

    Returns the authoritative server-side paper snapshot (containing answers & explanations
    for grading/review). Always call `strip_paper_for_student(paper)` before returning to students!
    """
    cfg = normalize_std_config(config, db_path=db_path)
    rng = random.Random(seed) if seed is not None else random.SystemRandom()

    conn = get_bank_connection(db_path)
    try:
        bp_row = conn.execute(
            "SELECT sections_json FROM std_blueprints WHERE exam_body_id = ? AND subject_id = 1 LIMIT 1",
            (cfg["exam_body_id"],),
        ).fetchone()
        eng_blueprint = _safe_json_loads(bp_row["sections_json"], DEFAULT_ENGLISH_BLUEPRINT) if bp_row else DEFAULT_ENGLISH_BLUEPRINT

        subject_papers: List[Dict[str, Any]] = []
        all_questions: List[Dict[str, Any]] = []
        total_backfilled = 0
        global_index = 0

        for subj in cfg["subjects"]:
            sid = int(subj["subject_id"])
            scode = str(subj["code"]).lower()
            sname = str(subj["name"])
            target_count = int(subj["count"])
            pool, passages_map = _load_subject_questions(conn, cfg["exam_body_id"], sid)

            used_ids: set[str] = set()
            selected_entries: List[Tuple[Dict[str, Any], str, str]] = []  # (q, section_label, section_instruction)
            subj_backfilled = 0

            # Topic mode or custom topic filter on a single subject
            topic_ids = set(cfg["topic_ids"]) if cfg["topic_ids"] and len(cfg["subjects"]) == 1 else set()
            if topic_ids:
                topic_pool = [q for q in pool if q.get("topic_id") in topic_ids]
                picked, bf = _select_standard_pool(
                    topic_pool,
                    target_count,
                    cfg["year_mode"],
                    cfg["target_year"],
                    used_ids,
                    rng,
                    cfg["difficulty_balance_mode"],
                    cfg["difficulty_mix"],
                )
                subj_backfilled += bf
                for q in picked:
                    selected_entries.append((q, q.get("topic_name") or sname, ""))
                # Safety fill from subject-wide pool only if selected topics collectively had fewer rows than requested
                if len(selected_entries) < target_count:
                    extra, bf2 = _select_standard_pool(
                        pool,
                        target_count - len(selected_entries),
                        cfg["year_mode"],
                        cfg["target_year"],
                        used_ids,
                        rng,
                        cfg["difficulty_balance_mode"],
                        cfg["difficulty_mix"],
                    )
                    subj_backfilled += bf2
                    for q in extra:
                        selected_entries.append((q, q.get("topic_name") or sname, ""))
            elif scode == "eng" and eng_blueprint:
                # Authentic JAMB Use of English 8-section blueprint!
                base_weights = [int(sec.get("count") or 5) for sec in eng_blueprint]
                quotas = (
                    base_weights
                    if target_count == sum(base_weights)
                    else _hamilton_scale(base_weights, target_count)
                )
                novel_key = cfg["english_novel"]

                for sec_def, sec_quota in zip(eng_blueprint, quotas):
                    if sec_quota <= 0:
                        continue
                    sec_key = str(sec_def.get("key") or "").lower()
                    sec_label = str(sec_def.get("label") or sec_key.title())
                    sec_instr = str(sec_def.get("instruction") or "")
                    sec_pool = [q for q in pool if str(q.get("section") or "").lower() == sec_key]

                    if sec_key == "novel":
                        if novel_key != "any":
                            novel_title = NOVEL_TITLES.get(novel_key, "The Lekki Headmaster")
                            sec_label = f"JAMB Novel: {novel_title}"
                            sec_instr = f"These questions are based on the JAMB recommended text, {novel_title}."
                            matched = [q for q in sec_pool if novel_key in str(q.get("body") or "").lower()]
                            picked, bf = _select_standard_pool(
                                matched,
                                sec_quota,
                                cfg["year_mode"],
                                cfg["target_year"],
                                used_ids,
                                rng,
                                cfg["difficulty_balance_mode"],
                                cfg["difficulty_mix"],
                            )
                            subj_backfilled += bf
                            if len(picked) < sec_quota:
                                extra, bf2 = _select_standard_pool(
                                    sec_pool,
                                    sec_quota - len(picked),
                                    cfg["year_mode"],
                                    cfg["target_year"],
                                    used_ids,
                                    rng,
                                    cfg["difficulty_balance_mode"],
                                    cfg["difficulty_mix"],
                                )
                                picked.extend(extra)
                                subj_backfilled += bf2
                        else:
                            picked, bf = _select_standard_pool(
                                sec_pool,
                                sec_quota,
                                cfg["year_mode"],
                                cfg["target_year"],
                                used_ids,
                                rng,
                                cfg["difficulty_balance_mode"],
                                cfg["difficulty_mix"],
                            )
                            subj_backfilled += bf
                    elif sec_def.get("passage"):
                        picked, bf = _select_passage_section(
                            sec_pool,
                            passages_map,
                            sec_quota,
                            cfg["year_mode"],
                            cfg["target_year"],
                            used_ids,
                            rng,
                        )
                        subj_backfilled += bf
                    else:
                        picked, bf = _select_standard_pool(
                            sec_pool,
                            sec_quota,
                            cfg["year_mode"],
                            cfg["target_year"],
                            used_ids,
                            rng,
                            cfg["difficulty_balance_mode"],
                            cfg["difficulty_mix"],
                        )
                        subj_backfilled += bf

                    for q in picked:
                        selected_entries.append((q, sec_label, sec_instr))

                # Final silent subject-wide top-up if any blueprint section had an unexpected deficit
                if len(selected_entries) < target_count:
                    extra, bf3 = _select_standard_pool(
                        pool,
                        target_count - len(selected_entries),
                        cfg["year_mode"],
                        cfg["target_year"],
                        used_ids,
                        rng,
                        cfg["difficulty_balance_mode"],
                        cfg["difficulty_mix"],
                    )
                    subj_backfilled += bf3
                    for q in extra:
                        selected_entries.append((q, "Lexis & Structure", "Choose the option that best answers the question."))
            else:
                # Standard JAMB subject (Mathematics, Physics, Chemistry, Biology, etc.)
                picked, bf = _select_standard_pool(
                    pool,
                    target_count,
                    cfg["year_mode"],
                    cfg["target_year"],
                    used_ids,
                    rng,
                    cfg["difficulty_balance_mode"],
                    cfg["difficulty_mix"],
                )
                subj_backfilled += bf
                for q in picked:
                    selected_entries.append((q, sname, "Choose the option that best answers the question."))

            total_backfilled += subj_backfilled
            subj_q_ids: List[str] = []
            for local_num, (q, sec_label, sec_instr) in enumerate(selected_entries, start=1):
                global_index += 1
                qid = str(q["id"])
                subj_q_ids.append(qid)
                pid = str(q.get("passage_id") or "")
                passage_obj = None
                if pid and pid in passages_map:
                    p = passages_map[pid]
                    passage_obj = {
                        "id": pid,
                        "title": str(p.get("title") or sec_label),
                        "body": str(p.get("body") or ""),
                    }
                opts = q["options"]
                q_item = {
                    "index": global_index,
                    "subject_number": local_num,
                    "question_id": qid,
                    "subject_id": sid,
                    "subject_code": scode,
                    "subject_name": sname,
                    "section_key": str(q.get("section") or ""),
                    "section_label": sec_label,
                    "section_instruction": sec_instr,
                    "topic_name": str(q.get("topic_name") or ""),
                    "passage": passage_obj,
                    "body": str(q["body"]),
                    "options": [
                        {"key": k, "text": str(opts[k])}
                        for k in ("A", "B", "C", "D", "E")
                        if k in opts
                    ],
                    "image_path": str(q.get("image_path") or ""),
                    # Server-only fields (stripped before sending to student exam UI!)
                    "answer": str(q["answer"]).upper()[:1],
                    "explanation": str(q.get("explanation") or ""),
                    "source_year": int(q.get("year") or 2024),
                    "difficulty": str(q.get("difficulty") or "medium"),
                }
                all_questions.append(q_item)

            subject_papers.append(
                {
                    "subject_id": sid,
                    "code": scode,
                    "name": sname,
                    "question_count": len(subj_q_ids),
                    "target_count": target_count,
                }
            )

        return {
            "exam_body": cfg["exam_body"],
            "mode": cfg["mode"],
            "duration_minutes": cfg["duration_minutes"],
            "score_scale": cfg["score_scale"],
            "per_subject_scale": cfg["per_subject_scale"],
            "allow_calculator": cfg["allow_calculator"],
            "show_explanations": cfg["show_explanations"],
            "subjects": subject_papers,
            "questions": all_questions,
            "total_questions": len(all_questions),
            "meta": {
                "secret_backfilled_count": total_backfilled,
                "year_mode": cfg["year_mode"],
                "target_year": cfg["target_year"],
            },
        }
    finally:
        conn.close()


def strip_paper_for_student(paper: Dict[str, Any], media_url_prefix: str = "/api/bank/media/") -> Dict[str, Any]:
    """
    Produce the student-safe JAMB CBT exam payload.
    Strictly removes `answer`, `explanation`, `difficulty`, `source_year`, and backfill metadata.
    """
    safe_questions: List[Dict[str, Any]] = []
    for q in paper.get("questions") or []:
        img_path = str(q.get("image_path") or "").strip().lstrip("/")
        image_url = f"{media_url_prefix}{img_path}" if img_path else ""
        safe_questions.append(
            {
                "index": int(q["index"]),
                "subject_number": int(q["subject_number"]),
                "question_id": str(q["question_id"]),
                "subject_id": int(q["subject_id"]),
                "subject_code": str(q["subject_code"]),
                "subject_name": str(q["subject_name"]),
                "section_label": str(q.get("section_label") or ""),
                "section_instruction": str(q.get("section_instruction") or ""),
                "passage": q.get("passage"),
                "body": str(q["body"]),
                "options": q.get("options") or [],
                "image_url": image_url,
            }
        )
    return {
        "exam_body": str(paper.get("exam_body") or "jamb"),
        "mode": str(paper.get("mode") or "full_mock"),
        "duration_minutes": int(paper.get("duration_minutes") or 120),
        "score_scale": int(paper.get("score_scale") or 400),
        "per_subject_scale": int(paper.get("per_subject_scale") or 100),
        "allow_calculator": bool(paper.get("allow_calculator", True)),
        "subjects": paper.get("subjects") or [],
        "total_questions": len(safe_questions),
        "questions": safe_questions,
    }


def grade_standardized_paper(
    paper: Dict[str, Any],
    answers_by_qid: Dict[str, str],
    include_review: bool = True,
    media_url_prefix: str = "/api/bank/media/",
) -> Dict[str, Any]:
    """
    Grade a student's JAMB CBT answers on the official 400-point UTME scale (100 per subject).
    """
    per_subject_scale = int(paper.get("per_subject_scale") or 100)
    questions = paper.get("questions") or []
    subj_stats: Dict[int, Dict[str, Any]] = {}
    for s in paper.get("subjects") or []:
        sid = int(s["subject_id"])
        subj_stats[sid] = {
            "subject_id": sid,
            "code": str(s["code"]),
            "name": str(s["name"]),
            "total_questions": 0,
            "answered_count": 0,
            "correct_count": 0,
            "jamb_score": 0,
            "percentage": 0.0,
        }

    raw_correct = 0
    raw_answered = 0
    review_items: List[Dict[str, Any]] = []

    for q in questions:
        qid = str(q["question_id"])
        sid = int(q["subject_id"])
        st = subj_stats.setdefault(
            sid,
            {
                "subject_id": sid,
                "code": str(q.get("subject_code") or ""),
                "name": str(q.get("subject_name") or ""),
                "total_questions": 0,
                "answered_count": 0,
                "correct_count": 0,
                "jamb_score": 0,
                "percentage": 0.0,
            },
        )
        st["total_questions"] += 1
        correct_ans = str(q.get("answer") or "").strip().upper()[:1]
        user_ans = str(answers_by_qid.get(qid) or answers_by_qid.get(str(q["index"])) or "").strip().upper()[:1]
        is_answered = user_ans in ("A", "B", "C", "D", "E")
        is_correct = is_answered and user_ans == correct_ans
        if is_answered:
            st["answered_count"] += 1
            raw_answered += 1
        if is_correct:
            st["correct_count"] += 1
            raw_correct += 1

        if include_review:
            img_path = str(q.get("image_path") or "").strip().lstrip("/")
            review_items.append(
                {
                    "index": int(q["index"]),
                    "subject_number": int(q["subject_number"]),
                    "question_id": qid,
                    "subject_id": sid,
                    "subject_name": str(q.get("subject_name") or ""),
                    "section_label": str(q.get("section_label") or ""),
                    "passage": q.get("passage"),
                    "body": str(q["body"]),
                    "options": q.get("options") or [],
                    "image_url": f"{media_url_prefix}{img_path}" if img_path else "",
                    "user_answer": user_ans,
                    "correct_answer": correct_ans,
                    "is_correct": is_correct,
                    "explanation": str(q.get("explanation") or ""),
                }
            )

    subject_breakdown: List[Dict[str, Any]] = []
    jamb_aggregate = 0
    for s in paper.get("subjects") or []:
        st = subj_stats[int(s["subject_id"])]
        tot = max(1, st["total_questions"])
        pct = round((st["correct_count"] / tot) * 100.0, 1)
        j_score = int(round((st["correct_count"] / tot) * per_subject_scale))
        st["percentage"] = pct
        st["jamb_score"] = j_score
        jamb_aggregate += j_score
        subject_breakdown.append(st)

    jamb_max_score = per_subject_scale * max(1, len(subject_breakdown))
    overall_pct = round((jamb_aggregate / max(1, jamb_max_score)) * 100.0, 1)

    if jamb_max_score == 400:
        if jamb_aggregate >= 300:
            remark = "Distinction (Competitive Merit)"
        elif jamb_aggregate >= 250:
            remark = "Very Good (Strong Admission Standing)"
        elif jamb_aggregate >= 200:
            remark = "Good (Above University Cut-Off)"
        elif jamb_aggregate >= 160:
            remark = "Pass (Needs Targeted Practice)"
        else:
            remark = "Below Cut-Off (Intensive Revision Recommended)"
    else:
        if overall_pct >= 75:
            remark = "Excellent Mastery"
        elif overall_pct >= 60:
            remark = "Good Performance"
        elif overall_pct >= 50:
            remark = "Pass"
        else:
            remark = "Needs Revision"

    result: Dict[str, Any] = {
        "exam_body": str(paper.get("exam_body") or "jamb"),
        "mode": str(paper.get("mode") or "full_mock"),
        "jamb_aggregate": jamb_aggregate,
        "jamb_max_score": jamb_max_score,
        "raw_correct": raw_correct,
        "raw_total": len(questions),
        "raw_answered": raw_answered,
        "percentage": overall_pct,
        "remark": remark,
        "subjects": subject_breakdown,
    }
    if include_review:
        result["review"] = review_items
    return result


def get_standardized_topics(
    subject_id: int,
    exam_body_id: int = 1,
    db_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    return get_bank_topics_for_subject(subject_id=subject_id, exam_body_id=exam_body_id, db_path=db_path)


def normalize_standardized_config(raw: Dict[str, Any], db_path: Optional[str] = None) -> Dict[str, Any]:
    return normalize_std_config(raw, db_path=db_path)

