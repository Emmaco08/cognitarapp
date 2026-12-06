import json
import random
import sqlite3
import subprocess
from pathlib import Path

from cognitara import create_app
from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.services.question_balancer import (
    normalize_difficulty,
    preview_section_difficulty_balance,
    select_balanced_section_items,
)

ROOT = Path(__file__).resolve().parent.parent


def _mk_item(qid: int, diff: str, weight: int = 1, kind: str = "ungrouped_normal"):
    if weight == 1:
        return {"type": kind, "question": {"id": qid, "difficulty": diff, "display_order": qid}}
    return {
        "type": "comprehension_group",
        "group_id": qid * 100,
        "questions": [
            {"id": qid * 100 + i, "difficulty": diff, "display_order": i}
            for i in range(weight)
        ],
    }


def _count_tiers(selected_items):
    counts = {"easy": 0, "medium": 0, "hard": 0}
    for it in selected_items:
        qs = it.get("questions") if "questions" in it else [it["question"]]
        for q in qs:
            counts[normalize_difficulty(q.get("difficulty"))] += 1
    return counts


def test_balanced_auto_gives_every_student_exact_equitable_mix_and_smooth_pacing():
    # 30-question pool: 9 Easy, 15 Medium, 6 Hard -> for 10 questions: 3 Easy, 5 Medium, 2 Hard
    pool = (
        [_mk_item(i, "easy") for i in range(1, 10)]
        + [_mk_item(i, "medium") for i in range(10, 25)]
        + [_mk_item(i, "hard") for i in range(25, 31)]
    )

    seen_sets = set()
    for seed in range(1, 51):
        rng = random.Random(seed)
        chosen, meta = select_balanced_section_items(
            normal_items=pool,
            mandatory_items=[],
            target_count=10,
            balance_mode="balanced_auto",
            randomize=True,
            rng=rng,
        )
        assert len(chosen) == 10
        counts = _count_tiers(chosen)
        assert counts == {"easy": 3, "medium": 5, "hard": 2}, f"Unbalanced on seed {seed}: {counts}"
        # Warm-up anti-clustering: first question is never hard when easy/medium are present
        first_diff = normalize_difficulty(chosen[0]["question"]["difficulty"])
        assert first_diff in ("easy", "medium")
        # Never 2 hard questions back-to-back when only 2 hard out of 10
        hard_positions = [
            idx for idx, it in enumerate(chosen)
            if normalize_difficulty(it["question"]["difficulty"]) == "hard"
        ]
        assert hard_positions[1] - hard_positions[0] >= 2
        seen_sets.add(tuple(it["question"]["id"] for it in chosen))
        assert meta["achieved"] == {"easy": 3, "medium": 5, "hard": 2}

    # Ensure different students still get varied questions (not identical copies!)
    assert len(seen_sets) > 30


def test_custom_mix_and_nearest_tier_deficit_redistribution():
    # Pool only has 1 hard question, 10 medium, 10 easy. Custom mix asks for 20E / 40M / 40H out of 10 (= 2E, 4M, 4H)
    # Deficit of 3 hard must spill to medium first -> expected 2E, 7M, 1H
    pool = (
        [_mk_item(i, "easy") for i in range(1, 11)]
        + [_mk_item(i, "medium") for i in range(11, 21)]
        + [_mk_item(21, "hard")]
    )
    chosen, meta = select_balanced_section_items(
        normal_items=pool,
        mandatory_items=[],
        target_count=10,
        balance_mode="custom_mix",
        mix=(20, 40, 40),
        randomize=True,
        rng=random.Random(7),
    )
    assert len(chosen) == 10
    assert _count_tiers(chosen) == {"easy": 2, "medium": 7, "hard": 1}
    assert meta["deficit_redistributed"] is True


def test_randomize_zero_preserves_exact_display_order():
    pool = [
        _mk_item(1, "hard"),
        _mk_item(2, "hard"),
        _mk_item(3, "easy"),
        _mk_item(4, "medium"),
        _mk_item(5, "easy"),
    ]
    chosen, _ = select_balanced_section_items(
        normal_items=pool,
        mandatory_items=[],
        target_count=4,
        balance_mode="balanced_auto",
        randomize=False,
        rng=random.Random(99),
    )
    assert [it["question"]["id"] for it in chosen] == [1, 2, 3, 4]


def test_atomic_passage_groups_and_mandatory_groups_never_split():
    # Passage group of 3 medium questions + standalone easy/hard
    passage = _mk_item(5, "medium", weight=3)
    pool = [
        passage,
        _mk_item(1, "easy"),
        _mk_item(2, "easy"),
        _mk_item(3, "hard"),
        _mk_item(4, "hard"),
        _mk_item(6, "medium"),
    ]
    mandatory = [_mk_item(99, "easy", kind="ungrouped_mandatory")]
    chosen, _ = select_balanced_section_items(
        normal_items=pool,
        mandatory_items=mandatory,
        target_count=6,
        balance_mode="balanced_auto",
        randomize=True,
        rng=random.Random(42),
    )
    # Count total questions across atomic units
    total_q = sum(len(it["questions"]) if "questions" in it else 1 for it in chosen)
    assert total_q == 6
    # If passage was picked, all 3 of its questions are intact together
    for it in chosen:
        if it.get("type") == "comprehension_group":
            assert len(it["questions"]) == 3


def test_preview_section_difficulty_balance_reports_pool_and_expected_quotas():
    qs = (
        [{"difficulty": "easy", "mandatory": 0} for _ in range(12)]
        + [{"difficulty": "medium", "mandatory": 0} for _ in range(20)]
        + [{"difficulty": "hard", "mandatory": 0} for _ in range(8)]
    )
    prev = preview_section_difficulty_balance(qs, target_count=20, balance_mode="balanced_auto")
    assert prev["pool"] == {"easy": 12, "medium": 20, "hard": 8}
    assert prev["per_student"] == {"easy": 6, "medium": 10, "hard": 4}
    assert prev["balanced"] is True


def test_student_exam_html_and_online_api_never_leak_difficulty(tmp_path, monkeypatch):
    db_path = str(tmp_path / "student_iso.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO students (username, password, full_name, class, status) VALUES ('stu1', 'pass123', 'Ada Student', 'JSS 1', 'approved')"
    )
    conn.execute(
        "INSERT INTO teachers (username, password, full_name, class) VALUES ('teach1', 'pass123', 'Mr Obi', 'JSS 1')"
    )
    conn.execute(
        "INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag, difficulty_balance_mode) VALUES ('Math Quiz', 'JSS 1', 30, 1, 1, 'Mathematics', 'balanced_auto')"
    )
    conn.execute(
        "INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (1, 'Section A', 1, 6, 1, 1)"
    )
    for i in range(1, 13):
        diff = "easy" if i <= 4 else ("medium" if i <= 8 else "hard")
        conn.execute(
            """
            INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, display_order, mandatory, difficulty)
            VALUES (1, 1, ?, 'A1', 'B2', 'C3', 'D4', 'A1', ?, 0, ?)
            """,
            (f"Question #{i} text", i, diff),
        )
    conn.commit()
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path

    client = app.test_client()
    with client.session_transaction() as sess:
        sess["student_id"] = 1
        sess["role"] = "Student"
        sess["username"] = "stu1"
        sess["class"] = "JSS 1"

    resp_begin = client.get("/exam_begin/1", follow_redirects=False)
    assert resp_begin.status_code in (301, 302)

    # Verify stored attempt selected exactly 2 Easy, 2 Medium, 2 Hard
    conn = sqlite3.connect(db_path)
    prog = json.loads(conn.execute("SELECT current_progress FROM scores WHERE student_id=1 AND exam_id=1").fetchone()[0])
    qids = [it["question_id"] for it in prog["question_order"]]
    assert len(qids) == 6
    diffs = [
        conn.execute("SELECT difficulty FROM questions WHERE id=?", (qid,)).fetchone()[0]
        for qid in qids
    ]
    conn.close()
    assert diffs.count("easy") == 2
    assert diffs.count("medium") == 2
    assert diffs.count("hard") == 2

    # Render student exam page and guarantee zero difficulty metadata leaks to student browser
    resp_exam = client.get("/exam/1")
    assert resp_exam.status_code == 200
    html = resp_exam.get_data(as_text=True).lower()
    assert '"difficulty"' not in html
    assert "data-difficulty" not in html
    assert "difficulty-badge" not in html

    # Also verify online start/route.ts never selects difficulty in student response payload
    start_ts = (ROOT / "web" / "app" / "api" / "v1" / "portal" / "student" / "exams" / "[examId]" / "start" / "route.ts").read_text(encoding="utf-8")
    assert "selectBalancedSectionItems" in start_ts
    # The response payload mapping questions for student must explicitly omit difficulty
    assert "difficulty: q.difficulty" not in start_ts


def test_typescript_question_balancer_parity_with_python():
    ts_script = """
import { selectBalancedSectionItems, previewSectionDifficultyBalance } from "./lib/question-balancer";
const pool = [
  ...Array.from({ length: 9 }, (_, i) => ({ id: i + 1, difficulty: "easy", weight: 1 })),
  ...Array.from({ length: 15 }, (_, i) => ({ id: i + 10, difficulty: "medium", weight: 1 })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: i + 25, difficulty: "hard", weight: 1 })),
];
const res = selectBalancedSectionItems({
  normalItems: pool,
  mandatoryItems: [],
  targetCount: 10,
  balanceMode: "balanced_auto",
  randomize: true,
  seed: 123,
});
const prev = previewSectionDifficultyBalance(pool, 10, "balanced_auto");
console.log(JSON.stringify({ achieved: res.meta.achieved, len: res.selected.length, firstDiff: res.selected[0].difficulty, prev }));
"""
    proc = subprocess.run(
        ["npx", "tsx", "-e", ts_script],
        cwd=str(ROOT / "web"),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert proc.returncode == 0, f"TS balancer failed: {proc.stderr}"
    payload = json.loads(proc.stdout.strip().splitlines()[-1])
    assert payload["len"] == 10
    assert payload["achieved"] == {"easy": 3, "medium": 5, "hard": 2}
    assert payload["firstDiff"] in ("easy", "medium")
    assert payload["prev"]["per_student"] == {"easy": 3, "medium": 5, "hard": 2}


def test_mixed_mandatory_and_normal_passage_groups_never_exceed_target_count():
    # Mandatory passage of 3 questions + normal passage of 3 questions + standalone questions; target_count=5
    mandatory_passage = _mk_item(10, "easy", weight=3)
    normal_passage = _mk_item(20, "hard", weight=3)
    pool = [
        normal_passage,
        _mk_item(1, "easy"),
        _mk_item(2, "medium"),
        _mk_item(3, "medium"),
        _mk_item(4, "hard"),
    ]
    for seed in range(1, 25):
        chosen, _ = select_balanced_section_items(
            normal_items=pool,
            mandatory_items=[mandatory_passage],
            target_count=5,
            balance_mode="balanced_auto",
            randomize=True,
            rng=random.Random(seed),
        )
        total_q = sum(len(it["questions"]) if "questions" in it else 1 for it in chosen)
        assert total_q <= 5, f"Exceeded target_count=5 on seed {seed}: got {total_q}"
        assert total_q == 5


def test_legacy_zero_section_exam_routes_through_balanced_selection(tmp_path, monkeypatch):
    db_path = str(tmp_path / "legacy_zero_sec.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO students (username, password, full_name, class, status) VALUES ('stu_leg', 'pass123', 'Legacy Student', 'JSS 1', 'approved')"
    )
    conn.execute(
        "INSERT INTO teachers (username, password, full_name, class) VALUES ('teach_leg', 'pass123', 'Mr Legacy', 'JSS 1')"
    )
    # Exam with NO exam_sections rows at all!
    conn.execute(
        "INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag, difficulty_balance_mode) VALUES ('Legacy Flat Exam', 'JSS 1', 30, 1, 1, 'Mathematics', 'balanced_auto')"
    )
    for i in range(1, 10):
        diff = "easy" if i <= 3 else ("medium" if i <= 6 else "hard")
        conn.execute(
            """
            INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, display_order, mandatory, difficulty)
            VALUES (1, NULL, ?, 'A1', 'B2', 'C3', 'D4', 'A1', ?, 0, ?)
            """,
            (f"Legacy Q{i}", i, diff),
        )
    conn.commit()
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    client = app.test_client()

    with client.session_transaction() as sess:
        sess["student_id"] = 1
        sess["role"] = "Student"
        sess["username"] = "stu_leg"
        sess["class"] = "JSS 1"

    resp = client.get("/exam_begin/1", follow_redirects=False)
    assert resp.status_code in (301, 302)

    conn = sqlite3.connect(db_path)
    prog = json.loads(conn.execute("SELECT current_progress FROM scores WHERE student_id=1 AND exam_id=1").fetchone()[0])
    qids = [it["question_id"] for it in prog["question_order"]]
    diffs = [conn.execute("SELECT difficulty FROM questions WHERE id=?", (qid,)).fetchone()[0] for qid in qids]
    conn.close()

    assert len(qids) == 9
    # Warm-up pacing ensures first question is not hard when easy/medium exist
    assert diffs[0] in ("easy", "medium")
    # Never 3 hard questions clustered in a row
    assert not any(diffs[i] == diffs[i + 1] == diffs[i + 2] == "hard" for i in range(len(diffs) - 2))

