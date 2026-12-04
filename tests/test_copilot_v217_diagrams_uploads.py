"""
CogniTara Copilot v2.17.0 - Task 5 TDD Suite:
6-Type Deterministic Monochrome STEM Diagram Generator (Safe SVG Preview + PNG-only Storage <= 350 KB + Undo)
and 5-Photo Batch Upload + Cross-Photo Stem Deduplication.
"""

from __future__ import annotations

import base64
import io
import sqlite3
from pathlib import Path

import pytest
from PIL import Image

from cognitara.services.copilot_diagrams import (
    render_stem_diagram_png_data_uri,
    render_stem_diagram_svg,
    validate_png_data_uri,
)
from cognitara.services.copilot_tools import ActorContext, execute_write_action, run_read_tool
from cognitara.services.copilot_uploads import (
    MAX_ATTACHMENTS,
    deduplicate_extracted_questions,
    validate_attachment_payloads,
)


def _tiny_png_data_uri(color=(255, 255, 255)) -> str:
    img = Image.new("RGB", (24, 24), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _seed_diag_db(tmp_path: Path) -> sqlite3.Connection:
    db_path = tmp_path / "task5_diag.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE teachers (id INTEGER PRIMARY KEY, username TEXT, full_name TEXT, class TEXT, teaching_classes TEXT, class_teacher_of TEXT);
        INSERT INTO teachers VALUES (1, 'makinde', 'Mrs Makinde', 'SS 2', 'SS 2', 'SS 2');
        CREATE TABLE exams (id INTEGER PRIMARY KEY, name TEXT, class TEXT, teacher_id INTEGER, active INTEGER DEFAULT 0, deactivated INTEGER DEFAULT 0);
        INSERT INTO exams VALUES (10, 'Physics Paper 1', 'SS 2', 1, 0, 0);
        CREATE TABLE exam_sections (id INTEGER PRIMARY KEY, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1);
        INSERT INTO exam_sections VALUES (101, 10, 'Section A', 1);
        CREATE TABLE questions (
            id INTEGER PRIMARY KEY, exam_id INTEGER, section_id INTEGER,
            question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT,
            answer TEXT, image TEXT DEFAULT ''
        );
        INSERT INTO questions VALUES (501, 10, 101, 'Find the hypotenuse of a 3-4 right triangle.', '5 cm', '6 cm', '7 cm', '8 cm', '5 cm', 'old_fig.png');
        CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_type TEXT, username TEXT, action TEXT, details TEXT, timestamp TEXT);
        """
    )
    conn.commit()
    return conn


def test_all_six_stem_diagram_types_render_valid_monochrome_svg():
    cases = [
        ("coordinate_graph", "Linear Function y = 2x + 1", {"points": [(-2, -3), (0, 1), (2, 5)], "x_label": "x", "y_label": "y"}),
        ("geometry_triangle", "Right Triangle ABC", {"vertices": ["A", "B", "C"], "sides": ["3 cm", "4 cm", "5 cm"], "right_angle": True}),
        ("geometry_circle", "Circle with Chord AB", {"radius_label": "r = 7 cm", "angle_label": "60 deg", "show_chord": True}),
        ("venn_diagram", "Physics vs Chemistry", {"set_a": "Physics", "set_b": "Chemistry", "only_a": "12", "both": "8", "only_b": "10", "outside": "4"}),
        ("number_line", "Inequality -2 <= x < 4", {"min": -5, "max": 5, "from": -2, "to": 4, "from_closed": True, "to_closed": False}),
        ("supply_demand", "Market Equilibrium", {"eq_price": "N500", "eq_qty": "120 units"}),
    ]
    for dtype, title, spec in cases:
        res = render_stem_diagram_svg(dtype, title, spec)
        assert res["diagram_type"] == dtype
        assert res["width"] == 720 and res["height"] == 440
        svg = res["svg"]
        assert svg.startswith("<svg") and svg.strip().endswith("</svg>")
        assert 'viewBox="0 0 720 440"' in svg
        assert "<script" not in svg.lower()
        assert "onload=" not in svg.lower()
        assert title.split()[0] in svg

        # Pillow headless PNG fallback produces valid PNG <= 350 KB
        png_uri = render_stem_diagram_png_data_uri(dtype, title, spec)
        raw_png = validate_png_data_uri(png_uri)
        assert raw_png.startswith(b"\x89PNG\r\n\x1a\n")
        assert len(raw_png) <= 358_400


def test_stem_diagram_escapes_xss_labels_and_forbids_scripts():
    malicious_title = '<script>alert("xss")</script> Triangle'
    malicious_spec = {
        "vertices": ['A" onload="alert(1)', "B<img src=x onerror=alert(2)>", "C"],
        "sides": ["3<script>", "4", "5"],
        "right_angle": True,
    }
    res = render_stem_diagram_svg("geometry_triangle", malicious_title, malicious_spec)
    svg = res["svg"]
    assert "<script" not in svg.lower()
    assert 'onload="alert' not in svg.lower()
    assert "<img" not in svg.lower()
    assert "&lt;script&gt;" in svg


def test_attach_question_diagram_rejects_svg_write_and_saves_png_to_questions_image_with_undo(tmp_path, monkeypatch):
    conn = _seed_diag_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    img_dir = tmp_path / "static_images"
    img_dir.mkdir()
    monkeypatch.setenv("COGNITARA_STATIC_IMAGES_DIR", str(img_dir))

    # 1. Read tool generate_stem_diagram returns diagram_preview visual block
    preview = run_read_tool(
        conn,
        teacher,
        "generate_stem_diagram",
        {"diagram_type": "geometry_triangle", "title": "3-4-5 Right Triangle", "spec": {"sides": ["3 cm", "4 cm", "5 cm"], "right_angle": True}},
    )
    assert preview["ok"] is True
    assert preview["visual_blocks"][0]["type"] == "diagram_preview"
    assert "<svg" in preview["svg"]

    # 2. Raw SVG write MUST be rejected!
    svg_b64 = base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').decode("ascii")
    with pytest.raises(ValueError, match="(?i)png"):
        execute_write_action(
            conn,
            teacher,
            "attach_question_diagram",
            {"exam_id": 10, "question_id": 501, "image_data": f"data:image/svg+xml;base64,{svg_b64}"},
        )

    # 3. Oversized > 350 KB PNG MUST be rejected!
    huge_raw = b"\x89PNG\r\n\x1a\n" + (b"\x00" * 370_000)
    huge_uri = "data:image/png;base64," + base64.b64encode(huge_raw).decode("ascii")
    with pytest.raises(ValueError, match="350"):
        validate_png_data_uri(huge_uri)

    # 4. Headless Pillow PNG render attaches .png to static/images/ and updates questions.image, and Undo restores 'old_fig.png'
    res = execute_write_action(
        conn,
        teacher,
        "attach_question_diagram",
        {
            "exam_id": 10,
            "question_id": 501,
            "diagram_type": "geometry_triangle",
            "title": "3-4-5 Right Triangle",
            "spec": {"sides": ["3 cm", "4 cm", "5 cm"], "right_angle": True},
        },
    )
    assert res["ok"] is True
    saved_fname = res["image_filename"]
    assert saved_fname.endswith(".png")
    saved_path = img_dir / saved_fname
    assert saved_path.exists()
    assert saved_path.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
    assert conn.execute("SELECT image FROM questions WHERE id = 501").fetchone()["image"] == saved_fname

    # Undo restores original 'old_fig.png' cleanly
    undone = execute_write_action(conn, teacher, "attach_question_diagram", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert conn.execute("SELECT image FROM questions WHERE id = 501").fetchone()["image"] == "old_fig.png"
    assert not saved_path.exists()
    conn.close()


def test_batch_upload_allows_five_files_and_deduplicates_overlapping_stems():
    assert MAX_ATTACHMENTS == 5
    tiny_png = _tiny_png_data_uri()
    five_files = [
        {"kind": "image", "filename": f"page_{i}.png", "images": [tiny_png], "extracted_text": f"Page {i}"}
        for i in range(1, 6)
    ]
    res5 = validate_attachment_payloads(five_files)
    assert len(res5["attachments"]) == 5
    assert len(res5["images"]) == 5

    # 6 files MUST be rejected
    six_files = five_files + [{"kind": "image", "filename": "page_6.png", "images": [tiny_png]}]
    with pytest.raises(ValueError, match="5"):
        validate_attachment_payloads(six_files)

    # Overlapping stems across two photos collapse to the fuller copy
    deduped = deduplicate_extracted_questions(
        [
            {
                "question": "1. What is the SI unit of force?",
                "option1": "Newton",
                "option2": "Joule",
                "option3": "",
                "option4": "",
                "answer": "",
            },
            {
                "question": "Q1) What is the SI unit of force?",
                "option1": "Newton",
                "option2": "Joule",
                "option3": "Watt",
                "option4": "Pascal",
                "answer": "A",
            },
            {
                "question": "2. State Ohm's law formula.",
                "option1": "V = IR",
                "option2": "F = ma",
                "option3": "E = mc^2",
                "option4": "P = IV",
                "answer": "A",
            },
        ]
    )
    assert len(deduped) == 2
    q1 = deduped[0]
    assert q1["option3"] == "Watt" and q1["option4"] == "Pascal" and q1["answer"] == "A"
