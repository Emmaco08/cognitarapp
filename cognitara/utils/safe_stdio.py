"""
Safe stdio wrappers for console-less frozen Windows executables (`cognitara-engine.exe`).

When PyInstaller builds with `console=False` on Windows, `sys.stdout` and `sys.stderr`
may be `None`, backed by an invalid handle, or attached to an undrained/closed pipe.
Calling `print(..., flush=True)` or logging can raise `OSError: [Errno 22] Invalid argument`
or `OSError: [Errno 9] Bad file descriptor`. Wrapping stdio streams prevents startup
crashes while optionally mirroring output to a local runtime log file.
"""

from __future__ import annotations

import os
import sys
import traceback
from datetime import datetime, timezone
from typing import Any, Optional


class SafeStream:
    """File-like wrapper that absorbs invalid-handle OSErrors on console-less Windows."""

    _ct_safe_stdio = True

    def __init__(self, wrapped: Any = None, fallback_log_path: Optional[str] = None) -> None:
        self._wrapped = wrapped
        self._fallback_log_path = fallback_log_path
        self._broken = wrapped is None
        self.encoding = getattr(wrapped, "encoding", None) or "utf-8"
        self.errors = getattr(wrapped, "errors", None) or "replace"

    def set_fallback_log_path(self, path: Optional[str]) -> None:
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

    def write(self, data: Any) -> int:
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

    def writelines(self, lines: Any) -> None:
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

    def fileno(self) -> int:
        if not self._broken and self._wrapped is not None:
            try:
                return int(self._wrapped.fileno())
            except (OSError, ValueError, AttributeError):
                pass
        raise OSError("SafeStream has no active file descriptor")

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


def install_safe_stdio(fallback_log_path: Optional[str] = None) -> None:
    """Idempotently wrap sys.stdout and sys.stderr so writes/flushes never raise OSError."""
    for attr in ("stdout", "stderr"):
        current = getattr(sys, attr, None)
        if getattr(current, "_ct_safe_stdio", False):
            if fallback_log_path and hasattr(current, "set_fallback_log_path"):
                current.set_fallback_log_path(fallback_log_path)
            continue
        setattr(sys, attr, SafeStream(current, fallback_log_path=fallback_log_path))


def log_fatal_exception(exc: BaseException, log_dir: Optional[str] = None) -> Optional[str]:
    """Write an unhandled startup traceback to engine_fatal.log without raising."""
    candidates = []
    if log_dir:
        candidates.append(os.path.join(log_dir, "engine_fatal.log"))
    data_dir = os.environ.get("COGNITARA_DATA_DIR")
    if data_dir:
        candidates.append(os.path.join(data_dir, "logs", "engine_fatal.log"))
    prog_data = os.environ.get("PROGRAMDATA")
    if prog_data:
        candidates.append(os.path.join(prog_data, "CogniTara", "data", "logs", "engine_fatal.log"))

    stamp = datetime.now(timezone.utc).isoformat()
    tb_text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
    entry = f"\n[{stamp}] Fatal engine error:\n{tb_text}\n"

    for path in candidates:
        try:
            parent = os.path.dirname(path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            with open(path, "a", encoding="utf-8", errors="replace") as fh:
                fh.write(entry)
            return path
        except Exception:
            continue
    return None
