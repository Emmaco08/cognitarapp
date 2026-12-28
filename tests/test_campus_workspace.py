"""Shared portal / Studio Copilot regression checks on an isolated school."""
from pathlib import Path
import re
import sqlite3

from flask import Flask

from cognitara.routes import copilot
from cognitara.services.copilot_tools import ActorContext
from cognitara.services.copilot_memory import actor_controls
from cognitara.services.copilot_turn import quantities, distinct_questions


def test_quantity_and_option_guards():
    assert quantities("Grade 12 physics questions") == []
    assert quantities("Draft twenty-one physics questions and four new MCQs") == [21, 4]
    assert quantities("Add twelve questions to section 2") == [12]
    q = dict(question="1. Which is largest?", option1="1", option2="2", option3="3", option4="4", answer="D")
    assert distinct_questions([q, {**q, "question": "Q2) Which is largest?"}], 2) == [q]
    assert not distinct_questions([{**q, "answer": ""}, {**q, "option2": "1"}], 2)


def test_controls_are_independent_per_actor():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    a = ActorContext(role="teacher", user_id=1, username="test", display_name="A")
    b = ActorContext(role="admin", user_id=1, username="example", display_name="B")
    actor_controls(db, a, {"allow_recall": False, "allow_recent_context": False})
    assert not actor_controls(db, a)["memory_enabled"]
    assert not actor_controls(db, a)["allow_recent_context"]
    assert actor_controls(db, b)["allow_recall"]
    db.close()


def test_studio_entry_requires_staff_session(tmp_path):
    app = Flask(__name__)
    app.config.update(DATABASE_NAME=str(tmp_path / "school.db"), SECRET_KEY="test")
    app.register_blueprint(copilot.copilot_bp)
    client = app.test_client()
    assert client.get("/campus/assistant").status_code == 401
    with client.session_transaction() as session:
        session["student_id"] = 4
    assert client.get("/campus/assistant").status_code == 403
    with client.session_transaction() as session:
        session.clear()
        session["teacher_id"] = 4
    page = client.get("/campus/assistant")
    assert page.status_code == 200 and 'name="ct-studio"' in page.text
    src = re.search(r'src="(/campus/_expo/[^"]+\.js)"', page.text)[1]
    assert client.get(src).status_code == 200
    assert client.get("/campus/assets/../../exam.db").status_code == 404
    assert 'name="ct-studio"' not in (Path("web/public/campus") / "index.html").read_text(encoding="utf8")
