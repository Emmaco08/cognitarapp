"""
Comprehensive unit & integration tests for CogniTara Studio v2.10.0:
  1. Python zipimport overlay (`_ZipOverlayFinder` + `build_app_zip`) for small delta updates
  2. Small differential delta patch builder + SHA-256 verification + stale file pruning + tamper rejection
  3. Cloud-to-PC sync (`/api/internal/portal/merge-online`) decoding and persisting question & passage diagram images
"""

from __future__ import annotations

import base64
import importlib.util
import json
import os
import py_compile
import sqlite3
import sys
import zipfile

import pytest

from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.config import get_upload_path

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# Minimal valid 1x1 transparent PNG
SAMPLE_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)
SAMPLE_PNG_DATA_URI = f"data:image/png;base64,{SAMPLE_PNG_B64}"


def _load_module_from_path(name: str, filepath: str):
    spec = importlib.util.spec_from_file_location(name, filepath)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_build_app_zip_contains_bytecode_only_and_zip_overlay_overrides(tmp_path):
    build_engine = _load_module_from_path(
        "ct_build_engine_test", os.path.join(ROOT_DIR, "desktop", "build_engine.py")
    )
    out_dir = str(tmp_path / "engine_out")
    zip_path = build_engine.build_app_zip(out_dir, ROOT_DIR)
    assert os.path.isfile(zip_path)

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        assert "app.pyc" in names
        assert "cognitara/__init__.pyc" in names
        assert "cognitara/security/license_guard.pyc" in names
        # Ensure ZERO raw .py source files are bundled inside cognitara_app.zip
        assert not any(n.endswith(".py") for n in names)

    # Verify _ZipOverlayFinder loads a patched synthetic module ahead of standard import path
    wsgi_mod = _load_module_from_path("ct_wsgi_overlay_test", os.path.join(ROOT_DIR, "wsgi.py"))
    src_root = tmp_path / "synthetic_src"
    (src_root / "ctoverlaypkg").mkdir(parents=True)
    (src_root / "ctoverlaypkg" / "__init__.py").write_text("PATCH_TAG = 'v2.10.0-patched'\n", encoding="utf-8")
    (src_root / "ctoverlaypkg" / "sub.py").write_text("from . import PATCH_TAG\nVAL = PATCH_TAG + ':ok'\n", encoding="utf-8")

    overlay_zip = str(tmp_path / "synthetic_app.zip")
    with zipfile.ZipFile(overlay_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in ("ctoverlaypkg/__init__.py", "ctoverlaypkg/sub.py"):
            src = str(src_root / rel)
            pyc = str(tmp_path / f"{rel}c")
            os.makedirs(os.path.dirname(pyc), exist_ok=True)
            py_compile.compile(src, cfile=pyc, dfile=rel, optimize=0, doraise=True)
            zf.write(pyc, f"{rel}c")

    finder = wsgi_mod._ZipOverlayFinder(overlay_zip, roots=("ctoverlaypkg",))
    sys.meta_path.insert(0, finder)
    try:
        import ctoverlaypkg.sub as sub_mod
        assert sub_mod.VAL == "v2.10.0-patched:ok"
        # Unrelated stdlib modules return None cleanly from overlay finder
        assert finder.find_spec("json") is None
    finally:
        sys.meta_path.remove(finder)
        for mod_key in list(sys.modules.keys()):
            if mod_key == "ctoverlaypkg" or mod_key.startswith("ctoverlaypkg."):
                sys.modules.pop(mod_key, None)


def test_delta_patch_build_verify_prune_and_tamper_detection(tmp_path):
    delta_mod = _load_module_from_path(
        "ct_delta_patch_test",
        os.path.join(ROOT_DIR, "desktop", "scripts", "build_delta_patch.py"),
    )
    build_engine = _load_module_from_path(
        "ct_build_engine_test2", os.path.join(ROOT_DIR, "desktop", "build_engine.py")
    )

    unpacked = tmp_path / "win-unpacked"
    res_dir = unpacked / "resources"
    engine_dir = res_dir / "engine"
    internal_dir = engine_dir / "_internal"
    tpl_dir = internal_dir / "templates"
    static_dir = internal_dir / "static" / "css"
    tpl_dir.mkdir(parents=True)
    static_dir.mkdir(parents=True)

    # Huge native runtime binaries that MUST NOT enter the small delta patch
    (unpacked / "CogniTara Studio.exe").write_bytes(b"\x00" * (4 * 1024 * 1024))
    (internal_dir / "python311.dll").write_bytes(b"\x01" * (4 * 1024 * 1024))

    # Required delta files
    (res_dir / "app.asar").write_bytes(b"simulated-asar-payload-v2100" * 100)
    (res_dir / "runtime-fingerprint.json").write_text(
        json.dumps(
            {
                "schema_version": 1,
                "runtime_fingerprint": "abc123fingerprint999",
                "electron_version": "35.1.5",
                "engine_runtime_abi": "py311-v1",
                "app_version": "2.10.0",
            }
        ),
        encoding="utf-8",
    )
    build_engine.build_app_zip(str(engine_dir), ROOT_DIR)
    (tpl_dir / "exam.html").write_text("<h1>Exam v2.10.0</h1>", encoding="utf-8")
    (static_dir / "app.css").write_text("body { color: #111; }", encoding="utf-8")

    out_dir = tmp_path / "release_out"
    patch_zip, manifest_path, manifest = delta_mod.build_delta_patch(
        unpacked_dir=str(unpacked),
        out_dir=str(out_dir),
        version="2.10.0",
        max_mb=20.0,
    )

    assert os.path.isfile(patch_zip)
    assert os.path.isfile(manifest_path)
    assert manifest["version"] == "2.10.0"
    assert manifest["runtime_fingerprint"] == "abc123fingerprint999"
    # Native 8 MB binaries were excluded so patch stays tiny (< 2 MB in this fixture)
    assert os.path.getsize(patch_zip) < 2 * 1024 * 1024
    patched_paths = {item["path"] for item in manifest["files"]}
    assert "resources/app.asar" in patched_paths
    assert "resources/runtime-fingerprint.json" in patched_paths
    assert "resources/engine/cognitara_app.zip" in patched_paths
    assert "resources/engine/_internal/templates/exam.html" in patched_paths
    assert "CogniTara Studio.exe" not in patched_paths
    assert "resources/engine/_internal/python311.dll" not in patched_paths

    # Roundtrip apply + stale template pruning verification
    delta_mod.verify_apply_roundtrip(str(unpacked), patch_zip, manifest_path)

    # Tamper detection: flipping one byte in the ZIP must fail checksum verification
    tampered_zip = tmp_path / "tampered.zip"
    raw = bytearray(open(patch_zip, "rb").read())
    raw[-1] ^= 0xFF
    tampered_zip.write_bytes(bytes(raw))
    with pytest.raises(RuntimeError, match="SHA-256 mismatch"):
        delta_mod.apply_delta_patch_python(str(tmp_path / "mock_bad"), str(tampered_zip), manifest_path)


def test_merge_online_persists_question_and_passage_diagram_images(tmp_path, monkeypatch):
    data_dir = str(tmp_path / "studio_data_v210")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "exam.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DESKTOP_TOKEN", "v210_token")
    monkeypatch.setenv("COGNITARA_DATA_DIR", data_dir)

    from cognitara import create_app

    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    app.config["DESKTOP_CONTROL_TOKEN"] = "v210_token"

    client = app.test_client()
    headers = {"X-CogniTara-Desktop-Token": "v210_token"}

    delta = {
        "teachers": [],
        "students": [],
        "exams": [
            {
                "local_id": 200001,
                "name": "SS 2 Biology Practical",
                "exam_class": "SS 2",
                "duration": 50,
                "active": True,
                "specialisation": "Science",
                "subject_tag": "BIOLOGY",
                "calculator_type": "simple",
                "max_warnings": 3,
            }
        ],
        "sections": [
            {
                "local_id": 200010,
                "exam_local_id": 200001,
                "section_name": "Section A: Cell Structure",
                "questions_to_show": 10,
                "randomize": True,
                "is_active": True,
            }
        ],
        "groups": [
            {
                "local_id": 200020,
                "exam_local_id": 200001,
                "section_local_id": 200010,
                "group_name": "Plant Cell Micrograph",
                "group_type": "comprehension",
                "group_content": "Study the diagram carefully before answering.",
                "group_instruction": "Answer questions 1 to 2 using the diagram.",
                "group_image_data": SAMPLE_PNG_DATA_URI,
            }
        ],
        "questions": [
            {
                "local_id": 200030,
                "exam_local_id": 200001,
                "section_local_id": 200010,
                "group_local_id": 200020,
                "question": "Which organelle is labelled X in the diagram?",
                "option1": "Chloroplast",
                "option2": "Mitochondrion",
                "option3": "Nucleus",
                "option4": "Ribosome",
                "answer": "Chloroplast",
                "explanation": "Chloroplasts carry out photosynthesis.",
                "mandatory": True,
                "image_data": SAMPLE_PNG_DATA_URI,
            }
        ],
        "attempts": [],
    }

    resp = client.post("/api/internal/portal/merge-online", json={"delta": delta}, headers=headers)
    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["ok"] is True

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        grp = conn.execute(
            "SELECT id, group_image FROM exam_question_groups WHERE group_name = ?",
            ("Plant Cell Micrograph",),
        ).fetchone()
        q = conn.execute(
            "SELECT id, group_id, image FROM questions WHERE question = ?",
            ("Which organelle is labelled X in the diagram?",),
        ).fetchone()
        assert grp is not None and grp["group_image"], "Expected passage group_image filename to be saved"
        assert q is not None and q["image"], "Expected question image filename to be saved"
        assert q["group_id"] == grp["id"], "Expected question to stay linked to merged passage group"

        grp_file = get_upload_path(grp["group_image"])
        q_file = get_upload_path(q["image"])
        assert os.path.isfile(grp_file), f"Missing decoded passage image file at {grp_file}"
        assert os.path.isfile(q_file), f"Missing decoded question image file at {q_file}"
        assert open(grp_file, "rb").read() == base64.b64decode(SAMPLE_PNG_B64)
        assert open(q_file, "rb").read() == base64.b64decode(SAMPLE_PNG_B64)
    finally:
        conn.close()
