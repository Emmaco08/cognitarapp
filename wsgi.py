"""
Cognitara Examination Portal - Production WSGI Entrypoint
Serves the Flask application via Waitress multi-threaded WSGI server on Windows
(both standalone and when frozen into `cognitara-engine.exe` for CogniTara Studio).
"""

import os
import sys
import traceback
import zipimport
from datetime import datetime, timezone


class _EarlySafeStream:
    """Guards stdout/stderr on Windows console=False builds before cognitara is mounted."""

    _ct_safe_stdio = True

    def __init__(self, wrapped=None, fallback_log_path: str | None = None):
        self._wrapped = wrapped
        self._fallback_log_path = fallback_log_path
        self._broken = wrapped is None
        self.encoding = getattr(wrapped, "encoding", None) or "utf-8"
        self.errors = getattr(wrapped, "errors", None) or "replace"

    def set_fallback_log_path(self, path: str | None) -> None:
        self._fallback_log_path = path

    def _write_fallback(self, text: str) -> None:
        if not self._fallback_log_path or not text:
            return
        try:
            parent = os.path.dirname(self._fallback_log_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            with open(self._fallback_log_path, "a", encoding="utf-8", errors="replace") as fh:
                fh.write(text)
        except Exception:
            pass

    def write(self, data) -> int:
        text = data if isinstance(data, str) else str(data)
        if not text:
            return 0
        if not self._broken and self._wrapped is not None:
            try:
                res = self._wrapped.write(text)
                return len(text) if res is None else int(res)
            except (OSError, ValueError):
                self._broken = True
        self._write_fallback(text)
        return len(text)

    def writelines(self, lines) -> None:
        for line in lines:
            self.write(line)

    def flush(self) -> None:
        if not self._broken and self._wrapped is not None:
            try:
                self._wrapped.flush()
            except (OSError, ValueError):
                self._broken = True

    def isatty(self) -> bool:
        if not self._broken and self._wrapped is not None:
            try:
                return bool(self._wrapped.isatty())
            except (OSError, ValueError):
                return False
        return False

    def readable(self) -> bool:
        return False

    def writable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return False

    def close(self) -> None:
        return None

    @property
    def closed(self) -> bool:
        return False


def _install_early_safe_stdio(fallback_log_path: str | None = None) -> None:
    if not (getattr(sys, "frozen", False) or os.name == "nt" or sys.stdout is None or sys.stderr is None):
        return
    for attr in ("stdout", "stderr"):
        cur = getattr(sys, attr, None)
        if getattr(cur, "_ct_safe_stdio", False):
            if fallback_log_path and hasattr(cur, "set_fallback_log_path"):
                cur.set_fallback_log_path(fallback_log_path)
            continue
        setattr(sys, attr, _EarlySafeStream(cur, fallback_log_path=fallback_log_path))


def _safe_print(*args, **kwargs) -> None:
    try:
        print(*args, **kwargs)
    except (OSError, ValueError):
        pass


_install_early_safe_stdio()


class _ZipOverlayFinder:
    """Loads patched app.py and cognitara/* bytecode from cognitara_app.zip ahead of PyInstaller's FrozenImporter."""

    def __init__(self, zip_path: str, roots: tuple[str, ...] = ("cognitara", "app")):
        self._importer = zipimport.zipimporter(zip_path)
        self._roots = set(roots)

    def find_spec(self, fullname: str, path=None, target=None):
        top = fullname.split(".", 1)[0]
        if top not in self._roots:
            return None
        return self._importer.find_spec(fullname, target)


def _install_zip_overlay(engine_dir: str) -> str | None:
    overlay_zip = os.path.join(engine_dir, "cognitara_app.zip")
    if not os.path.isfile(overlay_zip):
        return None
    try:
        finder = _ZipOverlayFinder(overlay_zip)
        sys.meta_path.insert(0, finder)
        return overlay_zip
    except Exception as exc:
        _safe_print(f"[wsgi] Warning: could not mount {overlay_zip}: {exc}", flush=True)
        return None


if getattr(sys, "frozen", False):
    PROJECT_ROOT = os.path.dirname(os.path.abspath(sys.executable))
    BUNDLE_DIR = getattr(sys, "_MEIPASS", PROJECT_ROOT)
    _install_zip_overlay(PROJECT_ROOT)
    if BUNDLE_DIR not in sys.path:
        sys.path.insert(0, BUNDLE_DIR)
else:
    PROJECT_ROOT = os.path.abspath(os.path.dirname(__file__))

if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

os.environ.setdefault("FLASK_ENV", "production")
from cognitara.config import resolve_data_dir

DATA_ROOT = resolve_data_dir()
_ENGINE_LOG_DIR = os.path.join(DATA_ROOT, "logs")
_install_early_safe_stdio(os.path.join(_ENGINE_LOG_DIR, "engine_runtime.log"))

default_db_path = os.path.join(DATA_ROOT, "exam.db")
raw_db_env = os.environ.get("COGNITARA_DB_NAME")
if not raw_db_env:
    os.environ["COGNITARA_DB_NAME"] = default_db_path
elif not os.path.isabs(raw_db_env):
    os.environ["COGNITARA_DB_NAME"] = os.path.abspath(os.path.join(DATA_ROOT, raw_db_env))

from app import app
from cognitara.security.license_guard import get_license_guard, should_enforce_license
from waitress import serve


def _record_fatal(exc: BaseException) -> None:
    try:
        os.makedirs(_ENGINE_LOG_DIR, exist_ok=True)
        fatal_path = os.path.join(_ENGINE_LOG_DIR, "engine_fatal.log")
        stamp = datetime.now(timezone.utc).isoformat()
        tb_text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
        with open(fatal_path, "a", encoding="utf-8", errors="replace") as fh:
            fh.write(f"\n[{stamp}] Fatal wsgi error:\n{tb_text}\n")
    except Exception:
        pass


if __name__ == "__main__":
    try:
        host = os.environ.get("COGNITARA_HOST", "0.0.0.0")
        port = int(os.environ.get("COGNITARA_PORT", 5000))
        threads = int(os.environ.get("COGNITARA_THREADS", 24))
        conn_limit = int(os.environ.get("COGNITARA_CONN_LIMIT", 300))
        channel_timeout = int(os.environ.get("COGNITARA_CHANNEL_TIMEOUT", 30))
        cleanup_interval = int(os.environ.get("COGNITARA_CLEANUP_INTERVAL", 15))

        guard = get_license_guard()
        if should_enforce_license(app):
            lic_status = guard.evaluate(advance_monotonic=False)
            if os.environ.get("COGNITARA_VAULT_READONLY_WATCHDOG", "").strip() != "1":
                guard.start_watchdog()
            lock_state = lic_status.get("lock_state", "UNACTIVATED")
        else:
            lock_state = "BYPASS_DEV"

        _safe_print("=" * 65)
        _safe_print("COGNITARA EXAMINATION PORTAL - PRODUCTION WSGI SERVER (WAITRESS)")
        _safe_print(f"Binding Address: http://{host}:{port}")
        _safe_print(f"Worker Threads:  {threads}")
        _safe_print(f"Conn Limit:      {conn_limit}")
        _safe_print(f"Channel Timeout: {channel_timeout}s")
        _safe_print(f"Active Database: {os.environ.get('COGNITARA_DB_NAME')}")
        _safe_print(f"Licence State:   {lock_state}")
        _safe_print("=" * 65, flush=True)

        serve(
            app,
            host=host,
            port=port,
            threads=threads,
            connection_limit=conn_limit,
            channel_timeout=channel_timeout,
            cleanup_interval=cleanup_interval,
            backlog=1024,
        )
    except KeyboardInterrupt:
        pass
    except BaseException as exc:
        _record_fatal(exc)
        raise SystemExit(1)

