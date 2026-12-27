"""Studio update, network and recovery boundaries with an isolated school."""
import sqlite3
import pytest
from flask import Flask
from cognitara.routes import internal_desktop as api


@pytest.fixture
def studio(tmp_path, monkeypatch):
    db = tmp_path / "exam_school.db"
    with sqlite3.connect(db) as con:
        for table in ("exams", "students", "ce_attempts", "scores"):
            con.execute(f"CREATE TABLE {table}(status TEXT)")
    con.close()
    monkeypatch.setattr(api, "get_db_connection", lambda: sqlite3.connect(db))
    app = Flask(__name__)
    app.config.update(DATABASE_NAME=str(db), BACKUP_DIR=str(tmp_path), DESKTOP_CONTROL_TOKEN="local")
    app.register_blueprint(api.internal_desktop_bp)
    client = app.test_client()
    client.environ_base.update(HTTP_X_COGNITARA_DESKTOP_TOKEN="local")
    return client, db


def test_unfinished_and_unavailable(studio):
    client, db = studio
    route = "/api/internal/maintenance-status"
    assert client.get(route).json["attempts"] == 0
    con = sqlite3.connect(db)
    con.executescript("""
        INSERT INTO scores VALUES ('in_progress'), ('completed');
        INSERT INTO ce_attempts VALUES ('in_progress');
    """)
    assert client.get(route).json["attempts"] == 2
    con.execute("DROP TABLE scores")
    con.close()
    assert client.get(route).status_code == 503


def test_snapshot_inventory(studio):
    client, db = studio
    with sqlite3.connect(db) as source:
        source.execute("PRAGMA journal_mode=WAL")
        source.execute("INSERT INTO students VALUES ('approved')")
    source.close()
    def create():
        return client.post("/api/internal/hot-backup", json={"type":"pre_update"}).json["backup"]
    first, second = create(), create()
    assert first["filename"] != second["filename"]
    (db.parent / first["filename"]).write_bytes(b"corrupt")
    (db.parent / "other.db").write_bytes(b"unrelated")
    rows = client.get("/api/internal/backups").json["backups"]
    assert {r["filename"]:r["verified"] for r in rows} == {first["filename"]:False, second["filename"]:True}
    assert not list(db.parent.glob("exam_pre_update*.db*[-.]*"))
    for name in [db.name, "other.db", "../exam_copy.db"]:
        assert client.post("/api/internal/backups/delete", json={"filename":name}).status_code >= 400
    assert db.exists()


def test_network_and_local_activity(studio, monkeypatch):
    client, db = studio
    monkeypatch.setenv("COGNITARA_DESKTOP_MANAGED", "1")
    monkeypatch.setenv("COGNITARA_LAN_ONLY", "1")
    monkeypatch.setattr(api, "_activity_seconds", api.Counter())
    monkeypatch.setattr(api, "_last_seen", {})
    route = "/api/internal/activity"
    assert client.get("/", environ_overrides={"REMOTE_ADDR":"8.8.8.8"}).status_code == 403
    for ip in ["192.168.1.7", "192.168.1.7", "192.168.1.8"]:
        client.get("/", environ_overrides={"REMOTE_ADDR":ip})
    assert client.get(route, headers={"X-CogniTara-Desktop-Token":"wrong"}).status_code == 401
    report = client.get(route).json
    assert report["clients"] == 2 and sum(report["samples"]) == report["requests"] == 3
    assert len(report["samples"]) == 60
    now = api.time.monotonic()
    monkeypatch.setattr(api.time, "monotonic", lambda: now + 61)
    assert client.get(route).json["clients"] == 0


def test_cloud_snapshot_integrity(studio):
    import base64
    import gzip
    import hashlib

    client, db = studio
    res = client.post("/api/internal/backups/export-cloud-snapshot", json={})
    assert res.status_code == 200, res.data[:160]
    snapshot = res.get_json()
    compressed = base64.b64decode(snapshot["payload_b64"], validate=True)
    assert hashlib.sha256(compressed).hexdigest() == snapshot["sha256"]
    raw = gzip.decompress(compressed)
    assert raw.startswith(b"SQLite format 3")
    assert len(raw) == snapshot["raw_size_bytes"] == db.stat().st_size
