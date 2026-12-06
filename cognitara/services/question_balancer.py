"""
CogniTara Balanced Question Difficulty Engine (Teacher-Only, Hidden from Students).

Guarantees every student draws an equitable Easy / Medium / Hard question mix per
randomized section using Hamilton (largest-remainder) stratified apportionment,
nearest-tier deficit redistribution, atomic passage/sequence group preservation,
and anti-clustering warm-up interleaving.
"""

from __future__ import annotations

import math
import random
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

TIERS: Tuple[str, str, str] = ("easy", "medium", "hard")
VALID_BALANCE_MODES: Tuple[str, str, str] = ("balanced_auto", "custom_mix", "off")
_TIER_SCORE = {"easy": 1.0, "medium": 2.0, "hard": 3.0}
_TIE_PRIORITY = {"medium": 0, "easy": 1, "hard": 2}


def normalize_difficulty(raw: Any) -> str:
    val = str(raw or "medium").strip().lower()
    if val in ("easy", "e", "1", "low", "basic", "beginner", "foundational", "simple"):
        return "easy"
    if val in ("hard", "h", "3", "high", "difficult", "challenging", "advanced", "tough"):
        return "hard"
    return "medium"


def normalize_balance_mode(raw: Any) -> str:
    val = str(raw or "balanced_auto").strip().lower()
    if val in VALID_BALANCE_MODES:
        return val
    return "balanced_auto"


def normalize_mix(
    easy: Any = 30, medium: Any = 50, hard: Any = 20
) -> Tuple[int, int, int]:
    try:
        e = max(0, min(100, int(easy)))
    except Exception:
        e = 30
    try:
        m = max(0, min(100, int(medium)))
    except Exception:
        m = 50
    try:
        h = max(0, min(100, int(hard)))
    except Exception:
        h = 20
    total = e + m + h
    if total <= 0:
        return (30, 50, 20)
    return (e, m, h)


def _item_questions(item: Dict[str, Any]) -> List[Dict[str, Any]]:
    if isinstance(item, dict):
        if isinstance(item.get("questions"), list):
            return item["questions"]
        if isinstance(item.get("question"), dict):
            return [item["question"]]
    return [item] if isinstance(item, dict) else []


def item_weight(item: Dict[str, Any]) -> int:
    qs = _item_questions(item)
    return max(1, len(qs))


def item_difficulty(item: Dict[str, Any]) -> str:
    qs = _item_questions(item)
    if not qs:
        return "medium"
    if len(qs) == 1:
        return normalize_difficulty(qs[0].get("difficulty"))
    avg = sum(_TIER_SCORE[normalize_difficulty(q.get("difficulty"))] for q in qs) / float(len(qs))
    if avg < 1.67:
        return "easy"
    if avg <= 2.33:
        return "medium"
    return "hard"


def _hamilton_apportion(target: int, weights: Dict[str, float]) -> Dict[str, int]:
    if target <= 0:
        return {t: 0 for t in TIERS}
    total_w = sum(max(0.0, float(weights.get(t, 0.0))) for t in TIERS)
    if total_w <= 0.0:
        # Equal fallback when all weights are zero
        raw = {t: target / 3.0 for t in TIERS}
    else:
        raw = {t: target * (max(0.0, float(weights.get(t, 0.0))) / total_w) for t in TIERS}

    quotas = {t: int(math.floor(raw[t])) for t in TIERS}
    remainder = target - sum(quotas.values())
    if remainder > 0:
        order = sorted(
            TIERS,
            key=lambda t: (-(raw[t] - quotas[t]), _TIE_PRIORITY[t]),
        )
        for idx in range(remainder):
            quotas[order[idx % len(order)]] += 1
    return quotas


def _redistribute_deficits(
    quotas: Dict[str, int], available: Dict[str, int]
) -> Tuple[Dict[str, int], bool]:
    adjusted = dict(quotas)
    redistributed = False

    deficits: Dict[str, int] = {}
    for t in TIERS:
        avail = max(0, int(available.get(t, 0)))
        if adjusted[t] > avail:
            deficits[t] = adjusted[t] - avail
            adjusted[t] = avail
            redistributed = True
        else:
            deficits[t] = 0

    spill_map = {
        "easy": ("medium", "hard"),
        "hard": ("medium", "easy"),
        "medium": ("easy", "hard"),
    }

    for src in ("hard", "easy", "medium"):
        rem = deficits.get(src, 0)
        if rem <= 0:
            continue
        if src == "medium":
            # Favor whichever adjacent tier has more spare capacity
            targets = sorted(
                ("easy", "hard"),
                key=lambda t: (-(available.get(t, 0) - adjusted[t]), _TIE_PRIORITY[t]),
            )
        else:
            targets = list(spill_map[src])
        for dst in targets:
            if rem <= 0:
                break
            spare = max(0, available.get(dst, 0) - adjusted[dst])
            if spare > 0:
                take = min(rem, spare)
                adjusted[dst] += take
                rem -= take

    return adjusted, redistributed


def _interleave_tiers(
    selected_by_tier: Dict[str, List[Dict[str, Any]]]
) -> List[Dict[str, Any]]:
    """
    Smooth anti-clustering interleaving across difficulty tiers using weighted
    deficit pacing. Always starts with an easy (or medium) warm-up question
    when available, and spreads hard questions evenly across the paper.
    """
    queues = {t: list(selected_by_tier.get(t, [])) for t in TIERS}
    counts = {t: len(queues[t]) for t in TIERS}
    total = sum(counts.values())
    if total <= 1:
        out: List[Dict[str, Any]] = []
        for t in TIERS:
            out.extend(queues[t])
        return out

    # Weighted smooth pacing (Bresenham-style deficit accumulator)
    # Warm-up bias: give easy a slight initial head-start, medium second, hard last
    # so index 0 is never hard when easy or medium exists.
    weights = {t: counts[t] / float(total) for t in TIERS}
    emitted = {t: 0 for t in TIERS}
    warmup_tiebreak = {"easy": 0, "medium": 1, "hard": 2}
    result: List[Dict[str, Any]] = []

    for step in range(total):
        non_empty = [t for t in TIERS if queues[t]]
        if not non_empty:
            break
        if step == 0:
            # Prefer easy -> medium -> hard for warm-up start
            pick = min(non_empty, key=lambda t: warmup_tiebreak[t])
        else:
            # Pick tier furthest behind its ideal cumulative count at step+1,
            # while avoiding back-to-back hard items whenever another tier is available.
            prev_tier = item_difficulty(result[-1]) if result else ""
            candidates = non_empty
            if prev_tier == "hard" and len(non_empty) > 1:
                non_hard = [t for t in non_empty if t != "hard"]
                if non_hard:
                    candidates = non_hard
            # Deficit = expected_by_now - emitted_so_far
            pick = max(
                candidates,
                key=lambda t: (
                    ((step + 1) * weights[t]) - emitted[t],
                    -warmup_tiebreak[t],
                ),
            )
        result.append(queues[pick].pop(0))
        emitted[pick] += 1

    return result


def select_balanced_section_items(
    normal_items: Sequence[Dict[str, Any]],
    mandatory_items: Optional[Sequence[Dict[str, Any]]] = None,
    target_count: int = 0,
    balance_mode: str = "balanced_auto",
    mix: Tuple[int, int, int] = (30, 50, 20),
    randomize: bool = True,
    rng: Optional[random.Random] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Selects and orders atomic question items for one exam section.

    - `mandatory_items` are always kept pinned first (never dropped, never split).
    - `target_count` is the total number of questions desired for the section
      (including mandatory_items); `<= 0` means all available items.
    - When `randomize=False`, exact input order is preserved (bypassing shuffle &
      difficulty interleaving so ordered sections never change unexpectedly).
    """
    rand = rng if rng is not None else random
    mand_list = list(mandatory_items or [])
    norm_list = list(normal_items or [])
    mode = normalize_balance_mode(balance_mode)
    e_pct, m_pct, h_pct = normalize_mix(*mix)

    mand_weight = sum(item_weight(it) for it in mand_list)
    total_norm_weight = sum(item_weight(it) for it in norm_list)
    effective_target = target_count if target_count and target_count > 0 else (mand_weight + total_norm_weight)
    normal_allocation = max(0, effective_target - mand_weight)

    def _tally(items: Iterable[Dict[str, Any]]) -> Dict[str, int]:
        counts = {t: 0 for t in TIERS}
        for it in items:
            for q in _item_questions(it):
                counts[normalize_difficulty(q.get("difficulty"))] += 1
        return counts

    pool_tally = _tally(list(mand_list) + list(norm_list))
    mand_tally = _tally(mand_list)

    # Non-randomized section: strictly preserve display_order up to normal_allocation
    if not randomize:
        selected_norm: List[Dict[str, Any]] = []
        added = 0
        for it in norm_list:
            if added >= normal_allocation:
                break
            w = item_weight(it)
            if added + w <= normal_allocation:
                selected_norm.append(it)
                added += w
        final_items = mand_list + selected_norm
        achieved = _tally(final_items)
        return final_items, {
            "mode": mode,
            "randomized": False,
            "pool": pool_tally,
            "target": effective_target,
            "quotas": achieved,
            "achieved": achieved,
            "deficit_redistributed": False,
        }

    # Check if balancing is disabled or the normal pool is homogeneous (1 tier only)
    norm_by_tier: Dict[str, List[Dict[str, Any]]] = {t: [] for t in TIERS}
    for it in norm_list:
        norm_by_tier[item_difficulty(it)].append(it)

    active_tiers = [t for t in TIERS if norm_by_tier[t]]
    if normal_allocation <= 0:
        return mand_list, {
            "mode": mode,
            "randomized": True,
            "pool": pool_tally,
            "target": effective_target,
            "quotas": mand_tally,
            "achieved": mand_tally,
            "deficit_redistributed": False,
        }

    if mode == "off" or len(active_tiers) <= 1:
        shuffled = list(norm_list)
        rand.shuffle(shuffled)
        selected_norm = []
        added = 0
        for it in shuffled:
            if added >= normal_allocation:
                break
            w = item_weight(it)
            if added + w <= normal_allocation:
                selected_norm.append(it)
                added += w
        final_items = mand_list + selected_norm
        achieved = _tally(final_items)
        return final_items, {
            "mode": mode,
            "randomized": True,
            "pool": pool_tally,
            "target": effective_target,
            "quotas": achieved,
            "achieved": achieved,
            "deficit_redistributed": False,
        }

    # Stratified Hamilton quota apportionment
    avail_weights = {t: sum(item_weight(it) for it in norm_by_tier[t]) for t in TIERS}
    if mode == "custom_mix":
        desired_total = _hamilton_apportion(
            effective_target, {"easy": e_pct, "medium": m_pct, "hard": h_pct}
        )
        raw_rem = {t: max(0.0, float(desired_total[t] - mand_tally[t])) for t in TIERS}
        if sum(raw_rem.values()) <= 0:
            raw_quotas = _hamilton_apportion(
                normal_allocation, {"easy": e_pct, "medium": m_pct, "hard": h_pct}
            )
        else:
            raw_quotas = _hamilton_apportion(normal_allocation, raw_rem)
    else:
        raw_quotas = _hamilton_apportion(
            normal_allocation, {t: float(avail_weights[t]) for t in TIERS}
        )

    quotas, deficit_redistributed = _redistribute_deficits(raw_quotas, avail_weights)

    # Shuffle each tier independently and greedily pick atomic units up to quota
    selected_by_tier: Dict[str, List[Dict[str, Any]]] = {t: [] for t in TIERS}
    leftovers_by_tier: Dict[str, List[Dict[str, Any]]] = {t: [] for t in TIERS}
    total_added = 0

    for t in TIERS:
        tier_pool = list(norm_by_tier[t])
        rand.shuffle(tier_pool)
        q_target = quotas[t]
        tier_added = 0
        for it in tier_pool:
            w = item_weight(it)
            if tier_added + w <= q_target and total_added + w <= normal_allocation:
                selected_by_tier[t].append(it)
                tier_added += w
                total_added += w
            else:
                leftovers_by_tier[t].append(it)

    # Fill any tiny residual gap caused by atomic passage group granularity
    if total_added < normal_allocation:
        gap = normal_allocation - total_added
        remaining_candidates: List[Tuple[str, Dict[str, Any]]] = []
        for t in ("medium", "easy", "hard"):
            for it in leftovers_by_tier[t]:
                remaining_candidates.append((t, it))
        for t, it in remaining_candidates:
            if gap <= 0:
                break
            w = item_weight(it)
            if w <= gap:
                selected_by_tier[t].append(it)
                gap -= w
                total_added += w

    interleaved_norm = _interleave_tiers(selected_by_tier)
    final_items = mand_list + interleaved_norm
    achieved = _tally(final_items)
    return final_items, {
        "mode": mode,
        "randomized": True,
        "pool": pool_tally,
        "target": effective_target,
        "quotas": {t: mand_tally[t] + quotas[t] for t in TIERS},
        "achieved": achieved,
        "deficit_redistributed": deficit_redistributed,
    }


def preview_section_difficulty_balance(
    questions: Sequence[Dict[str, Any]],
    target_count: int = 0,
    balance_mode: str = "balanced_auto",
    mix: Tuple[int, int, int] = (30, 50, 20),
) -> Dict[str, Any]:
    """
    Computes a teacher-facing Fairness Preview showing pool composition,
    guaranteed per-student Easy / Medium / Hard counts, and shortage warnings.
    """
    q_list = list(questions or [])
    pool = {t: 0 for t in TIERS}
    mand_items: List[Dict[str, Any]] = []
    norm_items: List[Dict[str, Any]] = []

    for idx, q in enumerate(q_list):
        d = normalize_difficulty(q.get("difficulty"))
        pool[d] += 1
        unit = {"type": "preview_q", "question": {"id": q.get("id", idx + 1), "difficulty": d}}
        if q.get("mandatory"):
            mand_items.append(unit)
        else:
            norm_items.append(unit)

    eff_target = target_count if target_count and target_count > 0 else len(q_list)
    _, meta = select_balanced_section_items(
        normal_items=norm_items,
        mandatory_items=mand_items,
        target_count=eff_target,
        balance_mode=balance_mode,
        mix=mix,
        randomize=True,
        rng=random.Random(1),
    )

    active_tiers = [t for t in TIERS if pool[t] > 0]
    warnings: List[str] = []
    if len(q_list) > 0 and len(active_tiers) == 1:
        warnings.append(
            f"All {len(q_list)} questions are tagged '{active_tiers[0].title()}'. Tag a mix of Easy, Medium, and Hard questions to activate balanced distribution."
        )
    if meta.get("deficit_redistributed"):
        warnings.append(
            "One or more difficulty tiers have fewer questions than the target mix; the balancer automatically fills the shortfall from the nearest tier."
        )

    return {
        "mode": meta["mode"],
        "total_pool": len(q_list),
        "target_count": eff_target,
        "pool": pool,
        "per_student": meta["achieved"],
        "deficit_redistributed": bool(meta.get("deficit_redistributed")),
        "balanced": meta["mode"] != "off" and len(active_tiers) >= 2,
        "warnings": warnings,
    }
