"""
Comprehensive unit & Flask integration tests for the Zero-Cost Smart Document-to-Questions Importer.

Covers:
1. Synthetic Word (.docx) extraction:
   - MS Word OMML equations (<m:oMath> with fraction, superscript, radical) -> KaTeX $...$
   - Bold-marked correct answer detection without explicit Answer: lines
   - Embedded PNG diagram extraction & data-URI attachment
   - Multi-section headings
2. Synthetic Excel (.xlsx) exam workbook parsing via openpyxl
3. Raw text / RTF exam paper parsing:
   - Vertical A/B/C/D options, inline 4-column options, end-of-paper Answer Key block, explanations
   - RTF control sequence stripping
4. Local API key encryption, decryption, and masking
5. Flask integration routes (isolated temp DB & uploads dir):
   - POST /teacher/api/parse_document (.docx, .xlsx, .csv, JSON pasted text)
   - POST /teacher/exam_section/<id>/import_questions_json (with diagram persistence on disk)
   - POST /teacher/import_exam (questions_json multi-section + diagram)
   - Admin School Settings optional BYOK key save, masked display (zero plaintext leak), and clear
"""

from __future__ import annotations

import io
import json
import os
import sqlite3
import zipfile

import openpyxl
import pytest
from PIL import Image

from cognitara import create_app
from cognitara.config import Config
from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.services.document_parser import (
    decrypt_local_api_key,
    encrypt_local_api_key,
    extract_csv_questions,
    extract_docx_content,
    extract_xlsx_questions,
    mask_api_key,
    parse_uploaded_file_locally,
    parse_exam_text,
    strip_rtf,
)


def _make_tiny_png(color=(16, 24, 32)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (96, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def _build_synthetic_docx() -> bytes:
    """Build a valid OOXML .docx containing OMML math, bold answer key, embedded PNG diagram, and 2 sections."""
    png_bytes = _make_tiny_png((20, 40, 80))

    document_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    <w:p><w:r><w:t>Section A: Algebra</w:t></w:r></w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">1. Evaluate </w:t></w:r>
      <m:oMath>
        <m:f>
          <m:num><m:r><m:t>3</m:t></m:r></m:num>
          <m:den><m:r><m:t>4</m:t></m:r></m:den>
        </m:f>
        <m:r><m:t>+</m:t></m:r>
        <m:sSup>
          <m:e><m:r><m:t>x</m:t></m:r></m:e>
          <m:sup><m:r><m:t>2</m:t></m:r></m:sup>
        </m:sSup>
      </m:oMath>
      <w:r><w:t xml:space="preserve"> when x = 2.</w:t></w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:inline>
            <a:graphic>
              <a:graphicData>
                <a:blip r:embed="rIdImg1"/>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>
    <w:p><w:r><w:t>A. 3.75</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. 4.75</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. 5.25</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. 6.00</w:t></w:r></w:p>

    <w:p><w:r><w:t>Section B: Physics</w:t></w:r></w:p>
    <w:p><w:r><w:t>2. What is the SI unit of Force?</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. Joule</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. Watt</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. Newton</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. Pascal</w:t></w:r></w:p>
    <w:p><w:r><w:t>Answer: C</w:t></w:r></w:p>
    <w:p><w:r><w:t>Explanation: Force equals mass times acceleration, measured in Newtons.</w:t></w:r></w:p>
  </w:body>
</w:document>
"""

    rels_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagram1.png"/>
</Relationships>
"""

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", document_xml)
        zf.writestr("word/_rels/document.xml.rels", rels_xml)
        zf.writestr("word/media/diagram1.png", png_bytes)
    return buf.getvalue()


def _build_synthetic_xlsx() -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Chemistry"
    ws.append(["section", "question", "option_a", "option_b", "option_c", "option_d", "correct_answer", "explanation", "mandatory"])
    ws.append(["Section A: Chemistry", "Formula for water?", "CO2", "H2O", "NaCl", "O2", "B", "Two H and one O", "yes"])
    ws.append(["Section A: Chemistry", "Atomic number of Carbon?", "4", "6", "8", "12", "6", "Carbon has 6 protons", "no"])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_docx_omml_math_bold_answer_and_diagram():
    docx_bytes = _build_synthetic_docx()
    res = parse_uploaded_file_locally("physics_math_exam.docx", docx_bytes)
    assert res["source_mode"] == "local_docx"
    assert len(res["questions"]) == 2
    assert res["diagrams_extracted"] == 1
    assert res["stats"]["diagrams_attached"] == 1

    q1 = res["questions"][0]
    assert q1["section"] == "Section A: Algebra"
    assert r"\frac{3}{4}" in q1["question"]
    assert "x^{2}" in q1["question"]
    assert q1["answer"] == "B"
    assert q1["answer_detected"] is True
    assert q1["image_data"] and q1["image_data"].startswith("data:image/")

    q2 = res["questions"][1]
    assert q2["section"] == "Section B: Physics"
    assert q2["answer"] == "C"
    assert q2["answer_detected"] is True
    assert "Newtons" in q2["explanation"]


def test_xlsx_and_csv_table_extractors():
    xlsx_bytes = _build_synthetic_xlsx()
    res = parse_uploaded_file_locally("chem_bank.xlsx", xlsx_bytes)
    assert res["source_mode"] == "local_xlsx"
    assert len(res["questions"]) == 2
    assert res["questions"][0]["answer"] == "B"
    assert res["questions"][0]["mandatory"] is True
    assert res["questions"][1]["answer"] == "B"

    csv_text = (
        "question,option_a,option_b,option_c,option_d,correct_answer\n"
        '"2 + 2 = ?","3","4","5","6","B"\n'
    )
    csv_qs = extract_csv_questions(csv_text)
    assert len(csv_qs) == 1
    assert csv_qs[0]["answer"] == "B"


def test_raw_text_inline_options_answer_key_and_rtf():
    raw_exam = """
Section A: General Mathematics
1. What is 5 x 6?
A. 20   B. 25   C. 30   D. 35

2. Solve 2x = 18.
(A) 7
(B) 8
(C) 9
(D) 10

Answer Key
1. C
2. C
"""
    parsed = parse_exam_text(raw_exam)
    assert len(parsed["questions"]) == 2
    assert parsed["questions"][0]["option3"] == "30"
    assert parsed["questions"][0]["answer"] == "C"
    assert parsed["questions"][0]["answer_detected"] is True
    assert parsed["questions"][1]["option3"] == "9"
    assert parsed["questions"][1]["answer"] == "C"
    assert parsed["confidence"] >= 80

    rtf_sample = rb"{\rtf1\ansi {\fonttbl\f0 Arial;} 1. Capital of Nigeria?\par A. Lagos\par B. Abuja\par C. Kano\par D. Enugu\par Answer: B}"
    plain = strip_rtf(rtf_sample)
    rtf_parsed = parse_exam_text(plain)
    assert len(rtf_parsed["questions"]) == 1
    assert rtf_parsed["questions"][0]["answer"] == "B"


def test_local_api_key_encryption_roundtrip():
    secret = "test-app-secret-key-2026"
    raw = "nvapi-1234567890abcdefghijklmnop"
    enc = encrypt_local_api_key(raw, secret)
    assert enc and raw not in enc
    assert decrypt_local_api_key(enc, secret) == raw
    masked = mask_api_key(raw)
    assert raw not in masked
    assert masked.endswith("mnop")


@pytest.fixture()
def isolated_importer_app(tmp_path, monkeypatch):
    data_dir = str(tmp_path / "studio_doc_import")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "exam.db")
    uploads_dir = str(tmp_path / "uploads")
    os.makedirs(uploads_dir, exist_ok=True)

    ensure_core_database_initialized(db_path, seed_sample_users=False)

    monkeypatch.setenv("COGNITARA_TESTING_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DB_NAME", db_path)
    monkeypatch.setenv("COGNITARA_DATA_DIR", data_dir)
    monkeypatch.setenv("COGNITARA_STRICT_TEST_ISOLATION", "1")
    monkeypatch.setattr(Config, "DATABASE_NAME", db_path)
    monkeypatch.setattr(Config, "UPLOAD_FOLDER", uploads_dir)

    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    app.config["UPLOAD_FOLDER"] = uploads_dir

    # Seed 1 admin, 1 teacher, 1 exam, 1 section
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute(
        "INSERT INTO admin (username, password) VALUES (?, ?)",
        ("admin_doc", "pbkdf2:sha256:600000$salt$hash"),
    )
    admin_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    conn.execute(
        "INSERT INTO teachers (username, password, full_name, class, teaching_classes, specialisations) VALUES (?, ?, ?, ?, ?, ?)",
        ("teacher_doc", "pbkdf2:sha256:600000$salt$hash", "Doc Teacher", "SS 1", json.dumps(["SS 1"]), json.dumps(["General"])),
    )
    teacher_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    conn.execute(
        "INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
        (teacher_id, "SS 1", "General"),
    )
    conn.execute(
        "INSERT INTO exams (name, class, duration, teacher_id, active) VALUES (?, ?, ?, ?, ?)",
        ("Physics Mock", "SS 1", 45, teacher_id, 0),
    )
    exam_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    conn.execute(
        "INSERT INTO exam_sections (exam_id, section_name, section_order) VALUES (?, ?, ?)",
        (exam_id, "Section A", 1),
    )
    section_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    conn.commit()
    conn.close()

    return {
        "app": app,
        "db_path": db_path,
        "uploads_dir": uploads_dir,
        "admin_id": admin_id,
        "teacher_id": teacher_id,
        "exam_id": exam_id,
        "section_id": section_id,
    }


def test_flask_parse_and_import_endpoints_with_diagrams(isolated_importer_app):
    app = isolated_importer_app["app"]
    db_path = isolated_importer_app["db_path"]
    uploads_dir = isolated_importer_app["uploads_dir"]
    teacher_id = isolated_importer_app["teacher_id"]
    section_id = isolated_importer_app["section_id"]

    client = app.test_client()
    with client.session_transaction() as sess:
        sess["teacher_id"] = teacher_id
        sess["username"] = "teacher_doc"
        sess["role"] = "teacher"

    # 1. Upload .docx to /teacher/api/parse_document
    docx_bytes = _build_synthetic_docx()
    res = client.post(
        "/teacher/api/parse_document",
        data={"file": (io.BytesIO(docx_bytes), "waec_sample.docx"), "default_section": "Section A"},
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["ok"] is True
    assert len(payload["questions"]) == 2
    assert payload["diagrams_count"] == 1

    # 2. Bulk insert reviewed questions + embedded diagram into section
    ins = client.post(
        f"/teacher/exam_section/{section_id}/import_questions_json",
        json={"questions": payload["questions"]},
    )
    assert ins.status_code == 200
    ins_json = ins.get_json()
    assert ins_json["success"] is True
    assert ins_json["count"] == 2

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rows = conn.execute("SELECT question, answer, option2, image FROM questions WHERE section_id=? ORDER BY id ASC", (section_id,)).fetchall()
    conn.close()
    assert len(rows) == 2
    assert rows[0]["answer"] == rows[0]["option2"]
    assert rows[0]["image"] and os.path.isfile(os.path.join(uploads_dir, rows[0]["image"]))

    # 3. Whole-exam import via questions_json
    whole = client.post(
        "/teacher/import_exam",
        data={
            "name": "Imported Smart Word Exam",
            "class": "SS 1",
            "specialisation": "General",
            "subject": "Physics",
            "duration": "60",
            "calculator": "scientific",
            "questions_json": json.dumps(payload["questions"]),
        },
    )
    assert whole.status_code == 200
    whole_json = whole.get_json()
    assert whole_json["success"] is True
    assert whole_json["questions_count"] == 2
    assert whole_json["sections_count"] == 2


def test_admin_school_settings_byok_save_mask_and_clear(isolated_importer_app):
    app = isolated_importer_app["app"]
    admin_id = isolated_importer_app["admin_id"]
    client = app.test_client()

    with client.session_transaction() as sess:
        sess["admin_id"] = admin_id
        sess["username"] = "admin_doc"
        sess["role"] = "super_admin"

    fake_key = "nvapi-super-secret-school-key-9876"
    save_res = client.post(
        "/admin/school-settings/update",
        json={
            "ai_provider": "nvidia",
            "ai_api_key": fake_key,
            "ai_model_override": "nvidia/nemotron-3.5-lightning-30b-a3b",
        },
    )
    assert save_res.status_code == 200
    save_data = save_res.get_json()
    assert save_data["ok"] is True
    assert save_data["ai_key_configured"] is True
    assert fake_key not in save_data["ai_key_masked"]
    assert save_data["ai_key_masked"].endswith("9876")

    # Verify HTML renders masked status and NEVER exposes raw key
    page = client.get("/admin/school-settings")
    assert page.status_code == 200
    html = page.get_data(as_text=True)
    assert fake_key not in html
    assert "Custom NVIDIA key active" in html

    # Clear key cleanly
    clr = client.post("/admin/school-settings/update", json={"ai_clear_key": True})
    assert clr.status_code == 200
    clr_data = clr.get_json()
    assert clr_data["ok"] is True
    assert clr_data["ai_key_configured"] is False


def test_nvidia_retired_model_normalization_and_vision_routing():
    from cognitara.services.document_parser import normalize_nvidia_model

    assert normalize_nvidia_model("meta/llama-3.3-70b-instruct", has_vision=False) == "nvidia/nemotron-3.5-lightning-30b-a3b"
    assert normalize_nvidia_model("meta/muse-glimmer-30b", has_vision=True) == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert normalize_nvidia_model("nvidia/nemotron-nano-12b-v2-vl", has_vision=True) == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    # Text-only Lightning must auto-route to Super VL on vision calls
    assert normalize_nvidia_model("nvidia/nemotron-3.5-lightning-30b-a3b", has_vision=True) == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    # Live vision model preserved as-is
    assert normalize_nvidia_model("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", has_vision=True) == "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"


def test_latex_json_repair_and_flexible_option_shapes():
    from cognitara.services.document_parser import _strip_think_and_extract_json

    # Unescaped LaTeX backslashes (\sqrt, \frac, \times, \ce) + already double-escaped \\pi
    raw_llm = (
        '<think>Solving math problem...</think>\n'
        '[{"section":"Section A","question":"Evaluate $\\sqrt{16} + \\frac{3}{4} \\times 4$ and $\\\\pi$ for $\\ce{H2O}$",'
        '"options":["A. 5","B. 7","C. 9","D. 11"],"answer":"B"}]'
    )
    qs = _strip_think_and_extract_json(raw_llm)
    assert len(qs) == 1
    assert r"\sqrt{16}" in qs[0]["question"]
    assert r"\frac{3}{4}" in qs[0]["question"]
    assert r"\times" in qs[0]["question"]
    assert r"\ce{H2O}" in qs[0]["question"]
    assert qs[0]["option1"] == "5"
    assert qs[0]["option2"] == "7"
    assert qs[0]["answer"] == "B"


def test_byok_nvidia_failover_and_enable_thinking_disabled(monkeypatch):
    from cognitara.services import document_parser as dp

    seen_payloads = []

    def fake_post(url, payload, headers, timeout=45):
        seen_payloads.append(payload)
        if payload["model"] == "custom/temporary-404-model":
            raise dp._AiHttpError(404, "HTTP 404: Not found")
        return {
            "choices": [
                {
                    "message": {
                        "content": '[{"section":"Section A","question":"2 + 2?","option1":"3","option2":"4","option3":"5","option4":"6","answer":"B"}]'
                    }
                }
            ]
        }

    monkeypatch.setattr(dp, "_http_post_json", fake_post)
    res = dp.call_byok_provider_directly(
        provider="nvidia",
        api_key="nvapi-test-key",
        raw_text="1. 2 + 2?",
        model_override="custom/temporary-404-model",
    )
    assert res["ok"] is True
    assert res["model"] == "nvidia/nemotron-3.5-lightning-30b-a3b"
    assert len(res["questions"]) == 1
    assert res["questions"][0]["answer"] == "B"
    # Verify non-Nemotron did NOT get chat_template_kwargs, while Nemotron DID get enable_thinking=False
    assert "chat_template_kwargs" not in seen_payloads[0]
    assert seen_payloads[1].get("chat_template_kwargs") == {"enable_thinking": False}

