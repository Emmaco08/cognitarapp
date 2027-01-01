import sqlite3
from datetime import datetime, timedelta, timezone
from cognitara.utils.helpers import get_utc_now


def _parse_utc_naive(raw_ts):
    if not raw_ts:
        return None
    text = str(raw_ts).strip()
    if not text:
        return None
    try:
        return datetime.strptime(text.split('.')[0], "%Y-%m-%d %H:%M:%S")
    except Exception:
        pass
    try:
        iso = text[:-1] + "+00:00" if text.endswith("Z") else text
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is not None:
            dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        return None


def calculate_authoritative_remaining_time(attempt, exam_duration_minutes=30):
    """
    Computes authoritative remaining seconds for an attempt (regular or Common Entrance).
    Rules:
    - Never trust browser-reported remaining time.
    - If attempt status is not 'in_progress', remaining time is 0.
    - If is_paused == 1, remaining time is strictly frozen at stored remaining_time.
    - If authoritative_deadline exists: remaining = (authoritative_deadline - utc_now).
    - If authoritative_deadline is missing: reconstruct from start_time / started_at + duration.
    - If both deadline and start_time are missing/unparseable: return 0.
    Returns: remaining_seconds (int, minimum 0).
    """
    if not attempt:
        return 0
    if isinstance(attempt, sqlite3.Row):
        attempt = dict(attempt)
    if attempt.get("status") and attempt.get("status") not in ("in_progress", "resumed"):
        return 0
    if attempt.get("is_paused") == 1:
        return max(0, int(attempt.get("remaining_time") or 0))
    
    deadline_dt = _parse_utc_naive(attempt.get("authoritative_deadline"))
            
    if not deadline_dt:
        st_dt = _parse_utc_naive(attempt.get("start_time") or attempt.get("started_at"))
        if st_dt:
            deadline_dt = st_dt + timedelta(minutes=int(exam_duration_minutes or 30))
                
    if not deadline_dt:
        return 0
        
    diff = int((deadline_dt - get_utc_now()).total_seconds())
    return max(0, diff)
