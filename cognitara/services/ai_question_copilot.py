"""
CogniTara AI Question Copilot (Hybrid Instant-Local + Structured AI Patch Engine)

Powers teacher natural-language instructions across both:
  1. Smart Document Importer staging previews (Section Import + Bulk Import Exam)
  2. Live saved Exam Section question banks

Architecture:
  - Layer 1 (Instant Local, <5 ms, $0 quota): executes deterministic teacher commands
    ("remove explanations", "remove question 10", "delete Q3-Q6", "keep first 20",
    "remove duplicates", "set Q4 answer to C", "mark all mandatory", "shuffle options",
    "swap options A and B on Q2", "strip question numbers", plus compound combinations)
    100% offline with zero API calls.
  - Layer 2 (Structured AI Patch Engine): routes semantic/reasoning prompts
    ("check if all answers are correct", "fix wrong answers", "rewrite Q4", "fix math/LaTeX",
    "improve distractors", "add 5 similar questions", "translate to French") to either the
    school's direct BYOK free key (NVIDIA Nemotron 3.5 / Gemini / Groq / OpenRouter) or the
    CogniTara Cloud proxy (/api/v1/ai/copilot-questions) authenticated via Ed25519 lease.
  - Safety invariants:
    * Never transmits or erases attached diagrams (`image_data` / `image`).
    * Validates all 1-based indices and option letters before returning ops.
    * Auto-batches large question banks (>25 items) to prevent LLM output truncation.
"""

from __future__ import annotations

import json
import random
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from cognitara.services.document_parser import (
    AI_PROVIDER_DEFAULTS,
    NVIDIA_FALLBACK_TEXT_MODELS,
    _AiHttpError,
    _extract_option_values,
    _http_post_json,
    normalize_nvidia_model,
    repair_latex_json,
    resolve_answer_letter,
)

# ---------------------------------------------------------------------------
# Question Normalization & Index Utilities
# ---------------------------------------------------------------------------

LETTER_TO_FIELD = {
    "A": "option1",
    "B": "option2",
    "C": "option3",
    "D": "option4",
}
LETTERS = ("A", "B", "C", "D")


def resolve_stored_answer_letter(
    raw_answer: str,
    o1: str,
    o2: str,
    o3: str,
    o4: str,
) -> str:
    """
    Convert a stored database `questions.answer` (which holds full option text, e.g. '3')
    into 'A'..'D' safely: checks exact option-text equality FIRST so numeric math answers
    like '1', '2', '3', '4' match the right option instead of being misread as 1-4 indices.
    """
    s = str(raw_answer or "").strip()
    if not s:
        return "A"
    for letter, opt in (("A", o1), ("B", o2), ("C", o3), ("D", o4)):
        if opt and s == opt.strip():
            return letter
    low = s.lower()
    for letter, opt in (("A", o1), ("B", o2), ("C", o3), ("D", o4)):
        if opt and low == opt.strip().lower():
            return letter
    return resolve_answer_letter(s, o1, o2, o3, o4) or "A"


def normalize_copilot_questions(
    raw_questions: List[Dict[str, Any]],
    default_section: str = "Section A",
) -> List[Dict[str, Any]]:
    """Normalize incoming staged or saved questions into a clean 1-based list."""
    out: List[Dict[str, Any]] = []
    for pos, raw in enumerate(raw_questions or [], start=1):
        if not isinstance(raw, dict):
            continue
        o1, o2, o3, o4 = _extract_option_values(raw)
        q_txt = str(raw.get("question") or raw.get("text") or "").strip()
        ans_raw = str(raw.get("answer") or raw.get("correct_answer") or "")
        ans = resolve_stored_answer_letter(ans_raw, o1, o2, o3, o4)
        raw_idx = raw.get("index")
        try:
            idx_val = int(raw_idx) if raw_idx is not None else pos
        except Exception:
            idx_val = pos
        if idx_val < 1:
            idx_val = pos
        q_id = raw.get("id")
        if q_id is None:
            q_id = raw.get("local_id")
        out.append({
            "index": idx_val,
            "id": q_id,
            "section": str(raw.get("section") or raw.get("section_name") or default_section).strip() or default_section,
            "question": q_txt,
            "option1": o1,
            "option2": o2,
            "option3": o3,
            "option4": o4,
            "answer": ans,
            "explanation": str(raw.get("explanation") or "").strip(),
            "mandatory": bool(raw.get("mandatory")),
            "has_image": bool(raw.get("has_image") or raw.get("image_data") or raw.get("image")),
        })
    return out


def _extract_index_refs(clause: str, max_index: int) -> List[int]:
    """Extract 1-based question indices and ranges (e.g. 'Q3, 5, 8-10', 'questions 2 to 4')."""
    found: List[int] = []
    seen: Set[int] = set()

    def _add(n: int) -> None:
        if 1 <= n <= max_index and n not in seen:
            seen.add(n)
            found.append(n)

    # First parse explicit ranges like "3-6", "Q3-Q6", "3 to 6", "3 through 6"
    range_re = re.compile(
        r"(?:questions?|qs?|q|#)?\s*(\d{1,3})\s*(?:-|to|through)\s*(?:questions?|qs?|q|#)?\s*(\d{1,3})",
        re.IGNORECASE,
    )
    scrubbed = clause
    for m in range_re.finditer(clause):
        a, b = int(m.group(1)), int(m.group(2))
        lo, hi = (a, b) if a <= b else (b, a)
        for n in range(lo, hi + 1):
            _add(n)
    scrubbed = range_re.sub(" ", scrubbed)

    # Then parse individual numbers
    for m in re.finditer(r"(?:questions?|qs?|q|#|no\.?)?\s*(\d{1,3})\b", scrubbed, re.IGNORECASE):
        _add(int(m.group(1)))

    return found


def _norm_stem_for_dedupe(text: str) -> str:
    s = re.sub(r"^\s*(?:Q(?:uestion)?\s*)?\d+[\.\)\:]\s*", "", text or "", flags=re.IGNORECASE)
    s = re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
    return s


# ---------------------------------------------------------------------------
# Layer 1: Deterministic Zero-Quota Instant Local Copilot Engine
# ---------------------------------------------------------------------------

RE_SEMANTIC_AI_INTENT = re.compile(
    r"\b("
    r"check|verify|audit|validate|is\s+the\s+answer|are\s+the\s+answers|wrong\s+answer|solve|"
    r"rewrite|rephrase|reword|paraphrase|improve|better|polish|simplify|simpler|easier|harder|tougher|challenging|"
    r"translate|grammar|spelling|typo|proofread|katex|latex|formula|equation|format\s+math|"
    r"generate|create|write\s+\d+|add\s+\d+|more\s+question|similar\s+question|new\s+question|"
    r"add\s+(?:brief\s+|short\s+|detailed\s+)?explanation|explain|distractor|shorten|summarize|expand|"
    r"wrong|incorrect|ambiguous|unclear|fix\s+(?:all|wrong|the|math|grammar|spelling|question|answer|option)"
    r")\b",
    re.IGNORECASE,
)


def _split_deterministic_clauses(prompt: str) -> List[str]:
    """
    Split compound commands like "remove explanations and remove Q10; mark Q1 mandatory"
    without breaking "swap options A and B" or "remove Q3, Q5, and Q8".
    """
    text = re.sub(r"\s+", " ", (prompt or "").strip())
    if not text:
        return []
    # Split on semicolons, newlines, " then ", or " and " / ", " followed by an action verb
    action_lead = (
        r"(?:remove|delete|drop|clear|strip|erase|wipe|keep|set|change|make|mark|unmark|"
        r"shuffle|randomize|swap|trim|clean|dedupe|deduplicate)"
    )
    parts = re.split(
        rf"\s*(?:;|\n|\bthen\b|(?:,|\band\b)\s+(?={action_lead}\b))\s*",
        text,
        flags=re.IGNORECASE,
    )
    return [p.strip(" ,.;") for p in parts if p and p.strip(" ,.;")]


def _prompt_explicitly_clears_explanations(prompt: str) -> bool:
    return bool(
        re.search(
            r"\b(?:remove|delete|clear|strip|erase|wipe|drop)\s+(?:all\s+)?(?:the\s+)?(?:explanations?|notes?|solutions?|rationales?)\b",
            prompt or "",
            re.IGNORECASE,
        )
    )


def try_run_deterministic_copilot(
    prompt: str,
    questions: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """
    Execute 100% deterministic teacher commands locally in <5 ms at $0 quota.
    Returns None if any part of the prompt requires LLM reasoning.
    """
    clean_prompt = (prompt or "").strip()
    if not clean_prompt or not questions:
        return None

    # Any semantic/reasoning verb routes cleanly to the AI engine
    if RE_SEMANTIC_AI_INTENT.search(clean_prompt):
        return None

    clauses = _split_deterministic_clauses(clean_prompt)
    if not clauses:
        return None

    by_index: Dict[int, Dict[str, Any]] = {q["index"]: q for q in questions}
    max_idx = max(by_index.keys()) if by_index else len(questions)

    updates_by_idx: Dict[int, Dict[str, Any]] = {}
    update_reasons: Dict[int, List[str]] = {}
    update_cats: Dict[int, str] = {}
    remove_reasons: Dict[int, str] = {}
    clause_summaries: List[str] = []

    def _queue_patch(idx: int, patch: Dict[str, Any], reason: str, category: str = "edit") -> None:
        if idx not in by_index or idx in remove_reasons:
            return
        cur = updates_by_idx.setdefault(idx, {})
        cur.update(patch)
        reasons = update_reasons.setdefault(idx, [])
        if reason not in reasons:
            reasons.append(reason)
        if idx not in update_cats:
            update_cats[idx] = category

    for clause in clauses:
        matched = False

        # 1. Remove / clear explanations (all or specific question indices)
        if re.match(
            r"^(?:please\s+)?(?:remove|delete|clear|strip|erase|wipe|drop)\s+(?:all\s+)?(?:the\s+)?(?:explanations?|notes?|solutions?|rationales?)(?:\s+(?:from|for|on|in|of)\s+.+)?$",
            clause,
            re.IGNORECASE,
        ):
            matched = True
            has_target = bool(re.search(r"\d", clause))
            target_indices = _extract_index_refs(clause, max_idx) if has_target else list(by_index.keys())
            cleared = 0
            for idx in target_indices:
                q = by_index.get(idx)
                if q and q.get("explanation"):
                    _queue_patch(idx, {"explanation": ""}, "Removed explanation.", "cleanup")
                    cleared += 1
            if cleared:
                clause_summaries.append(f"cleared explanations on {cleared} question{'s' if cleared != 1 else ''}")
            else:
                clause_summaries.append("no explanations to remove")

        # 2. Remove duplicate questions
        elif re.match(
            r"^(?:please\s+)?(?:remove|delete|drop|strip|clear)?\s*(?:all\s+)?(?:duplicate|duplicated|repeated)(?:\s+questions?)?$|^dedup(?:e|licate)(?:\s+questions?)?$",
            clause,
            re.IGNORECASE,
        ):
            matched = True
            seen_stems: Dict[str, int] = {}
            dupes = 0
            for q in questions:
                idx = q["index"]
                if idx in remove_reasons:
                    continue
                norm = _norm_stem_for_dedupe(q["question"])
                if not norm:
                    continue
                if norm in seen_stems:
                    remove_reasons[idx] = f"Duplicate of Q{seen_stems[norm]}."
                    updates_by_idx.pop(idx, None)
                    dupes += 1
                else:
                    seen_stems[norm] = idx
            clause_summaries.append(
                f"marked {dupes} duplicate question{'s' if dupes != 1 else ''} for removal"
                if dupes
                else "no duplicate questions found"
            )

        # 3. Keep only first N questions
        elif re.match(
            r"^(?:please\s+)?keep\s+(?:only\s+)?(?:the\s+)?(?:first\s+)?(\d{1,3})(?:\s+questions?)?$",
            clause,
            re.IGNORECASE,
        ):
            m = re.match(
                r"^(?:please\s+)?keep\s+(?:only\s+)?(?:the\s+)?(?:first\s+)?(\d{1,3})(?:\s+questions?)?$",
                clause,
                re.IGNORECASE,
            )
            assert m is not None
            matched = True
            keep_n = max(1, int(m.group(1)))
            removed = 0
            for pos, q in enumerate(questions, start=1):
                if pos > keep_n:
                    remove_reasons[q["index"]] = f"Trimmed to keep first {keep_n} questions."
                    updates_by_idx.pop(q["index"], None)
                    removed += 1
            clause_summaries.append(f"keeping first {keep_n} (removing {removed})")

        # 4. Remove last N / first N questions
        elif re.match(
            r"^(?:please\s+)?(?:remove|delete|drop)\s+(?:the\s+)?(last|first)(?:\s+(\d{1,3}))?(?:\s+questions?)?$",
            clause,
            re.IGNORECASE,
        ):
            m = re.match(
                r"^(?:please\s+)?(?:remove|delete|drop)\s+(?:the\s+)?(last|first)(?:\s+(\d{1,3}))?(?:\s+questions?)?$",
                clause,
                re.IGNORECASE,
            )
            assert m is not None
            matched = True
            side = m.group(1).lower()
            count = max(1, int(m.group(2) or 1))
            active_qs = [q for q in questions if q["index"] not in remove_reasons]
            targets = active_qs[-count:] if side == "last" else active_qs[:count]
            for q in targets:
                remove_reasons[q["index"]] = f"Removed ({side} {count})."
                updates_by_idx.pop(q["index"], None)
            clause_summaries.append(f"removed {side} {len(targets)} question{'s' if len(targets) != 1 else ''}")

        # 5. Remove specific question numbers / ranges (e.g. "remove question 10", "delete Q3-Q6, Q9")
        elif re.match(
            r"^(?:please\s+)?(?:remove|delete|drop)\s+(?:questions?|qs?|q|#|no\.?)?\s*\d[\d\s,\-a-z#]*$",
            clause,
            re.IGNORECASE,
        ) and not re.search(r"\b(?:explanation|note|mandatory|number|option|diagram|image)\b", clause, re.IGNORECASE):
            matched = True
            indices = _extract_index_refs(clause, max_idx)
            for idx in indices:
                remove_reasons[idx] = f"Removed Q{idx} as requested."
                updates_by_idx.pop(idx, None)
            if indices:
                label = ", ".join(f"Q{i}" for i in indices[:8]) + ("..." if len(indices) > 8 else "")
                clause_summaries.append(f"marked {label} for removal")
            else:
                clause_summaries.append(f"no matching question numbers found (1-{max_idx})")

        # 6. Set correct answer directly ("set Q4 answer to C", "change question 2 answer to B")
        elif re.match(
            r"^(?:please\s+)?(?:set|change|make|update)\s+(?:the\s+)?(?:correct\s+)?(?:answer\s+(?:of|for|on)\s+)?(?:questions?|qs?|q|#)?\s*(\d{1,3})(?:'s)?\s*(?:correct\s+)?(?:answer|ans)?\s*(?:to|as|=|is)\s*(?:option\s*)?([A-Da-d])\b$",
            clause,
            re.IGNORECASE,
        ) or re.match(
            r"^(?:questions?|qs?|q|#)\s*(\d{1,3})\s*(?:correct\s+)?(?:answer|ans)\s*(?:is|=|:|->|to)\s*(?:option\s*)?([A-Da-d])\b$",
            clause,
            re.IGNORECASE,
        ):
            m = re.match(
                r"^(?:please\s+)?(?:set|change|make|update)\s+(?:the\s+)?(?:correct\s+)?(?:answer\s+(?:of|for|on)\s+)?(?:questions?|qs?|q|#)?\s*(\d{1,3})(?:'s)?\s*(?:correct\s+)?(?:answer|ans)?\s*(?:to|as|=|is)\s*(?:option\s*)?([A-Da-d])\b$",
                clause,
                re.IGNORECASE,
            ) or re.match(
                r"^(?:questions?|qs?|q|#)\s*(\d{1,3})\s*(?:correct\s+)?(?:answer|ans)\s*(?:is|=|:|->|to)\s*(?:option\s*)?([A-Da-d])\b$",
                clause,
                re.IGNORECASE,
            )
            assert m is not None
            matched = True
            idx = int(m.group(1))
            letter = m.group(2).upper()
            q = by_index.get(idx)
            if q and q.get(LETTER_TO_FIELD[letter]):
                _queue_patch(idx, {"answer": letter}, f"Set Q{idx} answer to {letter}.", "answer_fix")
                clause_summaries.append(f"set Q{idx} answer to {letter}")
            else:
                clause_summaries.append(f"Q{idx} option {letter} not found")

        # 7. Mark mandatory / unmark mandatory
        elif re.match(
            r"^(?:please\s+)?(?:mark|make|set)\s+(?:all\s+)?(?:questions?\s+)?(?:[\d\s,\-q#to]+)?\s*(mandatory|required|optional|not\s+mandatory)$",
            clause,
            re.IGNORECASE,
        ) or re.match(
            r"^(?:please\s+)?(?:remove|clear|unmark)\s+(?:all\s+)?mandatory(?:\s+(?:flags?|tags?|from|on|for)\s*.*)?$",
            clause,
            re.IGNORECASE,
        ):
            matched = True
            make_mand = bool(re.search(r"\b(?:mandatory|required)\b", clause, re.IGNORECASE)) and not bool(
                re.search(r"\b(?:remove|clear|unmark|optional|not\s+mandatory)\b", clause, re.IGNORECASE)
            )
            has_target = bool(re.search(r"\d", clause))
            target_indices = _extract_index_refs(clause, max_idx) if has_target else list(by_index.keys())
            changed = 0
            for idx in target_indices:
                q = by_index.get(idx)
                if q and bool(q.get("mandatory")) != make_mand:
                    _queue_patch(
                        idx,
                        {"mandatory": make_mand},
                        "Marked mandatory." if make_mand else "Marked optional.",
                        "cleanup",
                    )
                    changed += 1
            lbl = "mandatory" if make_mand else "optional"
            clause_summaries.append(f"marked {changed} question{'s' if changed != 1 else ''} {lbl}")

        # 8. Swap options A and B (optionally on specific Q)
        elif re.match(
            r"^(?:please\s+)?swap\s+(?:options?\s+)?([A-Da-d])\s+(?:and|with|&)\s+(?:option\s+)?([A-Da-d])(?:\s+(?:on|for|in)\s+.+)?$",
            clause,
            re.IGNORECASE,
        ):
            m = re.match(
                r"^(?:please\s+)?swap\s+(?:options?\s+)?([A-Da-d])\s+(?:and|with|&)\s+(?:option\s+)?([A-Da-d])(?:\s+(?:on|for|in)\s+.+)?$",
                clause,
                re.IGNORECASE,
            )
            assert m is not None
            matched = True
            la, lb = m.group(1).upper(), m.group(2).upper()
            if la != lb:
                has_target = bool(re.search(r"\d", clause))
                target_indices = _extract_index_refs(clause, max_idx) if has_target else list(by_index.keys())
                fa, fb = LETTER_TO_FIELD[la], LETTER_TO_FIELD[lb]
                swapped = 0
                for idx in target_indices:
                    q = by_index.get(idx)
                    if not q or idx in remove_reasons:
                        continue
                    va = updates_by_idx.get(idx, {}).get(fa, q[fa])
                    vb = updates_by_idx.get(idx, {}).get(fb, q[fb])
                    if not va or not vb:
                        continue
                    cur_ans = updates_by_idx.get(idx, {}).get("answer", q["answer"])
                    new_ans = lb if cur_ans == la else (la if cur_ans == lb else cur_ans)
                    _queue_patch(
                        idx,
                        {fa: vb, fb: va, "answer": new_ans},
                        f"Swapped options {la} and {lb} (answer now {new_ans}).",
                        "edit",
                    )
                    swapped += 1
                clause_summaries.append(f"swapped options {la} & {lb} on {swapped} question{'s' if swapped != 1 else ''}")

        # 9. Shuffle / randomize options (preserves exact answer text!)
        elif re.match(
            r"^(?:please\s+)?(?:shuffle|randomize)\s+(?:all\s+)?options?(?:\s+(?:for|on|in)\s+.+)?$",
            clause,
            re.IGNORECASE,
        ):
            matched = True
            has_target = bool(re.search(r"\d", clause))
            target_indices = _extract_index_refs(clause, max_idx) if has_target else list(by_index.keys())
            shuffled = 0
            rng = random.Random()
            for idx in target_indices:
                q = by_index.get(idx)
                if not q or idx in remove_reasons:
                    continue
                cur_state = {**q, **updates_by_idx.get(idx, {})}
                non_empty: List[Tuple[str, str]] = []
                for l in LETTERS:
                    val = str(cur_state.get(LETTER_TO_FIELD[l]) or "").strip()
                    if val:
                        non_empty.append((l, val))
                if len(non_empty) < 2:
                    continue
                correct_letter = cur_state.get("answer", "A")
                correct_val = str(cur_state.get(LETTER_TO_FIELD.get(correct_letter, "option1")) or "")
                vals = [v for _, v in non_empty]
                orig_vals = list(vals)
                for _ in range(4):
                    rng.shuffle(vals)
                    if vals != orig_vals:
                        break
                patch: Dict[str, Any] = {}
                new_ans = "A"
                for pos_i, l in enumerate(LETTERS):
                    val = vals[pos_i] if pos_i < len(vals) else ""
                    patch[LETTER_TO_FIELD[l]] = val
                    if val == correct_val and correct_val:
                        new_ans = l
                patch["answer"] = new_ans
                _queue_patch(idx, patch, f"Shuffled options (answer tracked to {new_ans}).", "edit")
                shuffled += 1
            clause_summaries.append(f"shuffled options on {shuffled} question{'s' if shuffled != 1 else ''}")

        # 10. Strip leading question/option numbering or clean whitespace
        elif re.match(
            r"^(?:please\s+)?(?:remove|strip|clean)\s+(?:leading\s+)?(?:question\s+)?(?:numbers?|numbering|prefixes?|extra\s+spaces?|whitespace)$",
            clause,
            re.IGNORECASE,
        ):
            matched = True
            cleaned = 0
            for q in questions:
                idx = q["index"]
                if idx in remove_reasons:
                    continue
                new_q = re.sub(r"^\s*(?:Q(?:uestion)?\s*)?\d+[\.\)\:]\s*", "", q["question"], flags=re.IGNORECASE)
                new_q = re.sub(r"\s{2,}", " ", new_q).strip()
                patch = {}
                if new_q and new_q != q["question"]:
                    patch["question"] = new_q
                for l in LETTERS:
                    f = LETTER_TO_FIELD[l]
                    orig = q[f]
                    if orig:
                        stripped = re.sub(r"^\s*\(?[A-Da-d]\)?[\.\)\:]\s+", "", orig)
                        stripped = re.sub(r"\s{2,}", " ", stripped).strip()
                        if stripped != orig:
                            patch[f] = stripped
                if patch:
                    _queue_patch(idx, patch, "Cleaned numbering/whitespace.", "cleanup")
                    cleaned += 1
            clause_summaries.append(f"cleaned numbering/whitespace on {cleaned} question{'s' if cleaned != 1 else ''}")

        if not matched:
            return None

    # Build normalized ops list
    ops: List[Dict[str, Any]] = []
    for idx in sorted(remove_reasons.keys()):
        q = by_index[idx]
        ops.append({
            "op": "remove",
            "index": idx,
            "id": q.get("id"),
            "reason": remove_reasons[idx],
            "category": "remove",
        })
    for idx in sorted(updates_by_idx.keys()):
        q = by_index[idx]
        ops.append({
            "op": "update",
            "index": idx,
            "id": q.get("id"),
            "patch": updates_by_idx[idx],
            "reason": " ".join(update_reasons.get(idx) or ["Updated."]),
            "category": update_cats.get(idx, "edit"),
        })

    joined_summary = "; ".join(clause_summaries)
    summary = "Instant local action: " + (joined_summary[:1].upper() + joined_summary[1:] if joined_summary else "") + "."
    if not ops:
        summary = "Instant local check: " + joined_summary + " (no changes needed)."

    return {
        "ok": True,
        "mode": "local",
        "provider": "local",
        "provider_label": "Instant Local ($0)",
        "model": "deterministic-v1",
        "summary": summary,
        "ops": ops,
        "verifications": [],
        "stats": {
            "verified_correct": 0,
            "flagged_wrong": 0,
            "ambiguous": 0,
            "updates": sum(1 for o in ops if o["op"] == "update"),
            "removals": sum(1 for o in ops if o["op"] == "remove"),
            "additions": 0,
        },
    }


# ---------------------------------------------------------------------------
# Layer 2: Structured AI Patch Engine (NVIDIA Nemotron 3.5 / Gemini / Groq / OpenRouter)
# ---------------------------------------------------------------------------

AI_COPILOT_SYSTEM_PROMPT = (
    "You are CogniTara AI Question Copilot, an expert CBT exam editor and answer auditor for school teachers.\n"
    "Given a teacher's instruction and a JSON list of existing multiple-choice questions (numbered by 1-based `index`), "
    "return ONLY a valid JSON object (no markdown fences, no commentary outside JSON) with this exact schema:\n"
    "{\n"
    '  "summary": "Concise 1-sentence summary of what you audited or changed.",\n'
    '  "verifications": [\n'
    '    {"index": 1, "note": "Brief step-by-step check before answer", "current_answer": "A", "suggested_answer": "B", "status": "wrong"}\n'
    "  ],\n"
    '  "ops": [\n'
    '    {"op": "update", "index": 1, "patch": {"answer": "B", "explanation": "..."}, "reason": "Why changed", "category": "answer_fix"},\n'
    '    {"op": "remove", "index": 10, "reason": "Why removed"},\n'
    '    {"op": "add", "question": {"section": "Section A", "question": "...", "option1": "...", "option2": "...", "option3": "...", "option4": "...", "answer": "C", "explanation": "", "mandatory": false}, "reason": "Why added"}\n'
    "  ]\n"
    "}\n"
    "Strict Rules:\n"
    "1. Return ONLY targeted `ops` for questions that actually need changes. Do NOT emit no-op updates for untouched questions.\n"
    "2. Never invent or drop questions unless explicitly asked to add or remove them. Use the exact 1-based `index` provided.\n"
    "3. When verifying/checking answers, include an entry in `verifications` for EVERY checked question with `note` written BEFORE `suggested_answer` so your calculation is accurate. Set `status` strictly to 'correct', 'wrong', or 'ambiguous'. For every 'wrong' question, ALSO emit an `update` op with `patch.answer` set to the correct letter ('A', 'B', 'C', or 'D').\n"
    "4. Format math with KaTeX LaTeX inside $...$ (double-escape backslashes in JSON, e.g. $\\\\frac{3}{4}$, $x^2 + 5x + 6 = 0$) and chemistry with $\\\\ce{H2O}$.\n"
    "5. Keep `patch` minimal (only include changed keys among: question, option1, option2, option3, option4, answer, explanation, mandatory, section). Never empty out `question`, `option1`, or `option2`.\n"
    "6. If the teacher asks to remove explanations, set `explanation` to \"\" in `patch` and leave `explanation` as \"\" on any added questions.\n"
    "7. Valid `category` values for `update`: 'answer_fix', 'edit', 'math', 'cleanup'."
)


def _try_parse_json_object(raw_output: str) -> Optional[Dict[str, Any]]:
    text = (raw_output or "").strip()
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()
    fence_m = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    if fence_m:
        text = fence_m.group(1).strip()

    candidates: List[str] = [text]
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        sliced = text[start:end + 1]
        if sliced != text:
            candidates.append(sliced)

    for cand in candidates:
        for attempt in (repair_latex_json(cand), cand):
            try:
                parsed = json.loads(attempt)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue
    return None


def parse_copilot_ai_response(
    raw_output: str,
    questions: List[Dict[str, Any]],
    default_section: str = "Section A",
    prompt: str = "",
) -> Dict[str, Any]:
    """Parse, validate, and sanitize structured AI Copilot JSON output."""
    parsed = _try_parse_json_object(raw_output)
    if not parsed:
        raise ValueError("AI returned an unreadable response. Please retry or simplify the prompt.")

    by_index: Dict[int, Dict[str, Any]] = {q["index"]: q for q in questions}
    clear_explanations = _prompt_explicitly_clears_explanations(prompt)

    # 1. Validate verifications
    verifications: List[Dict[str, Any]] = []
    ver_seen: Set[int] = set()
    raw_vers = parsed.get("verifications")
    if isinstance(raw_vers, list):
        for v in raw_vers:
            if not isinstance(v, dict):
                continue
            try:
                idx = int(v.get("index"))
            except Exception:
                continue
            if idx not in by_index or idx in ver_seen:
                continue
            q = by_index[idx]
            cur_ans = q["answer"]
            sugg = resolve_answer_letter(
                str(v.get("suggested_answer") or v.get("answer") or cur_ans),
                q["option1"],
                q["option2"],
                q["option3"],
                q["option4"],
            ) or cur_ans
            raw_status = str(v.get("status") or "").strip().lower()
            if raw_status not in ("correct", "wrong", "ambiguous"):
                raw_status = "wrong" if sugg != cur_ans else "correct"
            elif raw_status == "correct" and sugg != cur_ans:
                raw_status = "wrong"
            ver_seen.add(idx)
            verifications.append({
                "index": idx,
                "id": q.get("id"),
                "status": raw_status,
                "current_answer": cur_ans,
                "suggested_answer": sugg,
                "note": str(v.get("note") or v.get("reason") or "").strip()[:280],
            })

    # 2. Validate ops
    ops: List[Dict[str, Any]] = []
    removed_indices: Set[int] = set()
    updated_indices: Dict[int, Dict[str, Any]] = {}

    raw_ops = parsed.get("ops")
    if isinstance(raw_ops, list):
        for raw_op in raw_ops:
            if not isinstance(raw_op, dict):
                continue
            kind = str(raw_op.get("op") or raw_op.get("action") or "").strip().lower()

            if kind in ("remove", "delete"):
                try:
                    idx = int(raw_op.get("index"))
                except Exception:
                    continue
                if idx not in by_index or idx in removed_indices:
                    continue
                removed_indices.add(idx)
                ops.append({
                    "op": "remove",
                    "index": idx,
                    "id": by_index[idx].get("id"),
                    "reason": str(raw_op.get("reason") or f"Removed Q{idx}.").strip()[:220],
                    "category": "remove",
                })

            elif kind in ("update", "edit", "patch", "fix"):
                try:
                    idx = int(raw_op.get("index"))
                except Exception:
                    continue
                if idx not in by_index or idx in removed_indices:
                    continue
                q = by_index[idx]
                raw_patch = raw_op.get("patch") if isinstance(raw_op.get("patch"), dict) else raw_op
                clean_patch: Dict[str, Any] = {}

                if "question" in raw_patch:
                    qv = str(raw_patch.get("question") or "").strip()
                    if qv and qv != q["question"]:
                        clean_patch["question"] = qv

                new_opts = [q["option1"], q["option2"], q["option3"], q["option4"]]
                for pos_i, fkey in enumerate(("option1", "option2", "option3", "option4")):
                    alt_keys = {
                        "option1": ("option1", "option_a"),
                        "option2": ("option2", "option_b"),
                        "option3": ("option3", "option_c"),
                        "option4": ("option4", "option_d"),
                    }[fkey]
                    found_val = None
                    for ak in alt_keys:
                        if ak in raw_patch:
                            found_val = str(raw_patch.get(ak) or "").strip()
                            break
                    if found_val is not None:
                        # Protect option1/option2 from being wiped empty
                        if fkey in ("option1", "option2") and not found_val:
                            continue
                        if found_val != q[fkey]:
                            clean_patch[fkey] = found_val
                            new_opts[pos_i] = found_val

                if "answer" in raw_patch or "correct_answer" in raw_patch:
                    ans_val = resolve_answer_letter(
                        str(raw_patch.get("answer") or raw_patch.get("correct_answer") or ""),
                        new_opts[0],
                        new_opts[1],
                        new_opts[2],
                        new_opts[3],
                    )
                    if ans_val and ans_val != q["answer"]:
                        clean_patch["answer"] = ans_val

                if "explanation" in raw_patch:
                    exp_val = "" if clear_explanations else str(raw_patch.get("explanation") or "").strip()
                    if exp_val != q["explanation"]:
                        clean_patch["explanation"] = exp_val

                if "mandatory" in raw_patch and isinstance(raw_patch.get("mandatory"), bool):
                    if bool(raw_patch["mandatory"]) != bool(q["mandatory"]):
                        clean_patch["mandatory"] = bool(raw_patch["mandatory"])

                if "section" in raw_patch:
                    sec_val = str(raw_patch.get("section") or "").strip()
                    if sec_val and sec_val != q["section"]:
                        clean_patch["section"] = sec_val

                if not clean_patch:
                    continue

                cat = str(raw_op.get("category") or "").strip().lower()
                if cat not in ("answer_fix", "edit", "math", "cleanup"):
                    cat = "answer_fix" if "answer" in clean_patch else "edit"

                if idx in updated_indices:
                    updated_indices[idx]["patch"].update(clean_patch)
                    if "answer" in clean_patch:
                        updated_indices[idx]["category"] = "answer_fix"
                else:
                    op_obj = {
                        "op": "update",
                        "index": idx,
                        "id": q.get("id"),
                        "patch": clean_patch,
                        "reason": str(raw_op.get("reason") or "Updated by AI Copilot.").strip()[:240],
                        "category": cat,
                    }
                    updated_indices[idx] = op_obj
                    ops.append(op_obj)

            elif kind in ("add", "create", "insert"):
                raw_q = raw_op.get("question") if isinstance(raw_op.get("question"), dict) else raw_op
                if not isinstance(raw_q, dict):
                    continue
                q_txt = str(raw_q.get("question") or raw_q.get("text") or "").strip()
                o1, o2, o3, o4 = _extract_option_values(raw_q)
                if not q_txt or (not o1 and not o2):
                    continue
                ans = resolve_answer_letter(
                    str(raw_q.get("answer") or raw_q.get("correct_answer") or ""),
                    o1, o2, o3, o4,
                ) or "A"
                exp = "" if clear_explanations else str(raw_q.get("explanation") or "").strip()
                sec = str(raw_q.get("section") or raw_q.get("section_name") or default_section).strip() or default_section
                ops.append({
                    "op": "add",
                    "question": {
                        "section": sec,
                        "question": q_txt,
                        "option1": o1,
                        "option2": o2,
                        "option3": o3,
                        "option4": o4,
                        "answer": ans,
                        "answer_detected": True,
                        "explanation": exp,
                        "mandatory": bool(raw_q.get("mandatory")),
                        "image_data": None,
                    },
                    "reason": str(raw_op.get("reason") or "Generated by AI Copilot.").strip()[:220],
                    "category": "add",
                })

    # 3. Auto-promote any "wrong" verification without an explicit answer update op
    for v in verifications:
        idx = v["index"]
        if (
            v["status"] == "wrong"
            and v["suggested_answer"] != v["current_answer"]
            and idx not in removed_indices
        ):
            if idx in updated_indices:
                if "answer" not in updated_indices[idx]["patch"]:
                    updated_indices[idx]["patch"]["answer"] = v["suggested_answer"]
                    updated_indices[idx]["category"] = "answer_fix"
            else:
                op_obj = {
                    "op": "update",
                    "index": idx,
                    "id": by_index[idx].get("id"),
                    "patch": {"answer": v["suggested_answer"]},
                    "reason": v["note"] or f"AI verified answer should be {v['suggested_answer']} instead of {v['current_answer']}.",
                    "category": "answer_fix",
                }
                updated_indices[idx] = op_obj
                ops.append(op_obj)

    # 4. If prompt explicitly asked to remove explanations alongside an AI task, guarantee all are cleared
    if clear_explanations:
        for q in questions:
            idx = q["index"]
            if idx in removed_indices:
                continue
            if q.get("explanation"):
                if idx in updated_indices:
                    updated_indices[idx]["patch"]["explanation"] = ""
                else:
                    op_obj = {
                        "op": "update",
                        "index": idx,
                        "id": q.get("id"),
                        "patch": {"explanation": ""},
                        "reason": "Removed explanation as requested.",
                        "category": "cleanup",
                    }
                    updated_indices[idx] = op_obj
                    ops.append(op_obj)

    stats = {
        "verified_correct": sum(1 for v in verifications if v["status"] == "correct"),
        "flagged_wrong": sum(1 for v in verifications if v["status"] == "wrong"),
        "ambiguous": sum(1 for v in verifications if v["status"] == "ambiguous"),
        "updates": sum(1 for o in ops if o["op"] == "update"),
        "removals": sum(1 for o in ops if o["op"] == "remove"),
        "additions": sum(1 for o in ops if o["op"] == "add"),
    }

    summary = str(parsed.get("summary") or "").strip()
    if not summary:
        bits = []
        if verifications:
            bits.append(f"Checked {len(verifications)} questions ({stats['verified_correct']} correct, {stats['flagged_wrong']} wrong)")
        if stats["updates"]:
            bits.append(f"{stats['updates']} update{'s' if stats['updates'] != 1 else ''}")
        if stats["removals"]:
            bits.append(f"{stats['removals']} removal{'s' if stats['removals'] != 1 else ''}")
        if stats["additions"]:
            bits.append(f"{stats['additions']} new question{'s' if stats['additions'] != 1 else ''}")
        summary = " · ".join(bits) if bits else "AI reviewed your questions (no changes required)."

    return {
        "summary": summary,
        "ops": ops,
        "verifications": verifications,
        "stats": stats,
    }


def _build_copilot_user_prompt(
    prompt: str,
    questions_batch: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
) -> str:
    ctx = context or {}
    compact_qs = []
    for q in questions_batch:
        item: Dict[str, Any] = {
            "index": q["index"],
            "section": q["section"],
            "question": q["question"],
            "option1": q["option1"],
            "option2": q["option2"],
            "option3": q["option3"],
            "option4": q["option4"],
            "answer": q["answer"],
            "explanation": q["explanation"],
            "mandatory": q["mandatory"],
        }
        if q.get("has_image"):
            item["has_image"] = True
        compact_qs.append(item)

    header_parts = []
    if ctx.get("exam_name"):
        header_parts.append(f"Exam: {ctx['exam_name']}")
    if ctx.get("section_name"):
        header_parts.append(f"Section: {ctx['section_name']}")
    ctx_line = ("Context: " + " | ".join(header_parts) + "\n") if header_parts else ""

    return (
        f"{ctx_line}"
        f"TEACHER INSTRUCTION:\n{prompt.strip()}\n\n"
        f"CURRENT QUESTIONS (1-based `index`):\n"
        f"{json.dumps(compact_qs, ensure_ascii=False)}"
    )


def _call_byok_copilot_single_batch(
    provider: str,
    api_key: str,
    prompt: str,
    questions_batch: List[Dict[str, Any]],
    model_override: str = "",
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    prov = (provider or "").strip().lower()
    if prov not in AI_PROVIDER_DEFAULTS:
        raise ValueError(f"Unsupported AI provider: {provider}")
    if not api_key:
        raise ValueError("Missing API key.")

    defaults = AI_PROVIDER_DEFAULTS[prov]
    raw_model = (model_override or "").strip() or defaults["text_model"]
    model = normalize_nvidia_model(raw_model, has_vision=False) if prov == "nvidia" else raw_model
    default_sec = str((context or {}).get("default_section") or (context or {}).get("section_name") or "Section A")
    user_prompt = _build_copilot_user_prompt(prompt, questions_batch, context)

    if prov == "gemini":
        candidate_models = list(dict.fromkeys(m for m in [model, "gemini-2.5-flash", "gemini-2.5-flash-lite"] if m))
        last_err: Optional[Exception] = None
        for m in candidate_models:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"
                resp = _http_post_json(
                    url,
                    {
                        "system_instruction": {"parts": [{"text": AI_COPILOT_SYSTEM_PROMPT}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "maxOutputTokens": 4096,
                            "responseMimeType": "application/json",
                        },
                    },
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                    timeout=55,
                )
                cands = resp.get("candidates") or []
                content_txt = ""
                if cands:
                    c_parts = (cands[0].get("content") or {}).get("parts") or []
                    content_txt = "".join(str(p.get("text") or "") for p in c_parts)
                parsed = parse_copilot_ai_response(content_txt, questions_batch, default_sec, prompt)
                return {
                    "ok": True,
                    "mode": "ai",
                    "provider": "gemini",
                    "provider_label": "Google Gemini (School Key)",
                    "model": m,
                    **parsed,
                }
            except _AiHttpError as e:
                last_err = e
                if e.status in (401, 403):
                    raise
            except Exception as e:
                last_err = e
        if last_err:
            raise last_err
        raise RuntimeError("Gemini Copilot call failed.")

    endpoint_map = {
        "groq": "https://api.groq.com/openai/v1/chat/completions",
        "nvidia": "https://integrate.api.nvidia.com/v1/chat/completions",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
    }
    label_map = {
        "groq": "Groq (School Key)",
        "nvidia": "NVIDIA NIM (School Key)",
        "openrouter": "OpenRouter (School Key)",
    }
    fallback_map = {
        "groq": [model, "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"],
        "nvidia": [model, *NVIDIA_FALLBACK_TEXT_MODELS],
        "openrouter": [model, "openrouter/free"],
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }
    if prov == "openrouter":
        headers["HTTP-Referer"] = "https://cognitara.net"
        headers["X-Title"] = "CogniTara CBT AI Question Copilot"

    candidate_models = list(dict.fromkeys(m for m in fallback_map[prov] if m))
    last_err = None
    for m in candidate_models:
        try:
            payload: Dict[str, Any] = {
                "model": m,
                "temperature": 0.1,
                "max_tokens": 4096,
                "messages": [
                    {"role": "system", "content": AI_COPILOT_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
            }
            if prov == "nvidia" and m.lower().startswith("nvidia/nemotron-"):
                payload["chat_template_kwargs"] = {"enable_thinking": False}

            resp = _http_post_json(endpoint_map[prov], payload, headers=headers, timeout=55)
            choices = resp.get("choices") or []
            content_txt = ""
            if choices:
                msg = choices[0].get("message") or {}
                content_txt = str(msg.get("content") or msg.get("reasoning_content") or "")
            parsed = parse_copilot_ai_response(content_txt, questions_batch, default_sec, prompt)
            return {
                "ok": True,
                "mode": "ai",
                "provider": prov,
                "provider_label": label_map[prov],
                "model": m,
                **parsed,
            }
        except _AiHttpError as e:
            last_err = e
            if e.status in (401, 403):
                raise
        except Exception as e:
            last_err = e

    if last_err:
        raise last_err
    raise RuntimeError(f"{prov.upper()} Copilot call failed.")


def call_byok_copilot_directly(
    provider: str,
    api_key: str,
    prompt: str,
    questions: List[Dict[str, Any]],
    model_override: str = "",
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run AI Question Copilot directly against a school's BYOK free API key with auto-batching."""
    batch_size = 25
    if len(questions) <= batch_size:
        return _call_byok_copilot_single_batch(provider, api_key, prompt, questions, model_override, context)

    # Check if prompt is purely additive ("add 5 questions") -> send only first 6 as style reference
    is_pure_add = bool(
        re.match(r"^(?:please\s+)?(?:add|generate|create|write)\s+\d+\b", prompt.strip(), re.IGNORECASE)
        and not re.search(r"\b(?:check|verify|fix|remove|delete|update|all)\b", prompt, re.IGNORECASE)
    )
    if is_pure_add:
        return _call_byok_copilot_single_batch(provider, api_key, prompt, questions[:6], model_override, context)

    merged_ops: List[Dict[str, Any]] = []
    merged_vers: List[Dict[str, Any]] = []
    summaries: List[str] = []
    last_meta: Dict[str, Any] = {}

    for start in range(0, min(len(questions), 100), batch_size):
        batch = questions[start:start + batch_size]
        res = _call_byok_copilot_single_batch(provider, api_key, prompt, batch, model_override, context)
        last_meta = {
            "provider": res.get("provider", provider),
            "provider_label": res.get("provider_label", provider),
            "model": res.get("model", ""),
        }
        merged_ops.extend(res.get("ops") or [])
        merged_vers.extend(res.get("verifications") or [])
        if res.get("summary"):
            summaries.append(res["summary"])

    stats = {
        "verified_correct": sum(1 for v in merged_vers if v["status"] == "correct"),
        "flagged_wrong": sum(1 for v in merged_vers if v["status"] == "wrong"),
        "ambiguous": sum(1 for v in merged_vers if v["status"] == "ambiguous"),
        "updates": sum(1 for o in merged_ops if o["op"] == "update"),
        "removals": sum(1 for o in merged_ops if o["op"] == "remove"),
        "additions": sum(1 for o in merged_ops if o["op"] == "add"),
    }
    return {
        "ok": True,
        "mode": "ai",
        **last_meta,
        "summary": summaries[0] if len(summaries) == 1 else (
            f"Processed {len(questions)} questions: {stats['verified_correct']} verified, "
            f"{stats['flagged_wrong']} wrong flagged, {stats['updates']} updates, "
            f"{stats['removals']} removals, {stats['additions']} additions."
        ),
        "ops": merged_ops,
        "verifications": merged_vers,
        "stats": stats,
    }


def call_cloud_copilot_proxy(
    cloud_base_url: str,
    lease_token: str,
    prompt: str,
    questions: List[Dict[str, Any]],
    context: Optional[Dict[str, Any]] = None,
    cloud_bearer: str = "",
) -> Dict[str, Any]:
    """Proxy AI Copilot request via CogniTara Cloud's managed AI pool authenticated by lease or Cloud Bearer."""
    from cognitara.services.document_parser import post_cloud_ai_json

    payload = {
        "prompt": prompt[:1200],
        "questions": questions[:100],
        "context": context or {},
    }
    resp = post_cloud_ai_json(
        {
            "cloud_base": cloud_base_url or "https://cognitara.net",
            "lease_b64": lease_token or "",
            "cloud_bearer": cloud_bearer or "",
        },
        "/api/v1/ai/copilot-questions",
        payload,
        timeout=65,
    )
    if not resp.get("ok"):
        raise RuntimeError(resp.get("message") or resp.get("error") or "Cloud AI Copilot request failed.")
    return resp


def run_question_copilot(
    prompt: str,
    raw_questions: List[Dict[str, Any]],
    ai_ctx: Optional[Dict[str, Any]] = None,
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Top-level orchestrator for Offline Studio:
      1. Try instant local deterministic engine (<5 ms, $0 quota, works offline).
      2. If school configured a BYOK free API key, call provider directly (falling back to Cloud AI pool if BYOK fails).
      3. Otherwise proxy safely through CogniTara Cloud's managed AI pool via lease or Cloud Bearer token.
    """
    clean_prompt = (prompt or "").strip()
    if not clean_prompt:
        raise ValueError("Enter an instruction for AI Copilot (e.g. 'Check all answers' or 'Remove explanations').")

    ctx = context or {}
    default_section = str(ctx.get("default_section") or ctx.get("section_name") or "Section A").strip() or "Section A"
    questions = normalize_copilot_questions(raw_questions, default_section=default_section)

    # Allow generating brand-new questions even when question list is empty
    is_generate_empty = not questions and bool(
        re.search(r"\b(?:generate|create|add|write|make)\b", clean_prompt, re.IGNORECASE)
    )
    if not questions and not is_generate_empty:
        raise ValueError("Load or add at least one question before running this command.")

    # Layer 1: Instant zero-quota deterministic execution
    if questions:
        local_res = try_run_deterministic_copilot(clean_prompt, questions)
        if local_res is not None:
            return local_res

    # Layer 2 / 3: Free AI waterfall (School BYOK direct -> automatic CogniTara Cloud managed pool fallback)
    ai_info = ai_ctx or {}
    has_cloud_auth = bool(str(ai_info.get("lease_b64") or "").strip() or str(ai_info.get("cloud_bearer") or "").strip())
    if ai_info.get("byok_provider") and ai_info.get("byok_key"):
        try:
            return call_byok_copilot_directly(
                provider=str(ai_info["byok_provider"]),
                api_key=str(ai_info["byok_key"]),
                prompt=clean_prompt,
                questions=questions,
                model_override=str(ai_info.get("byok_model") or ""),
                context=ctx,
            )
        except Exception:
            if not has_cloud_auth:
                raise

    return call_cloud_copilot_proxy(
        cloud_base_url=str(ai_info.get("cloud_base") or "https://cognitara.net"),
        lease_token=str(ai_info.get("lease_b64") or ""),
        prompt=clean_prompt,
        questions=questions,
        context=ctx,
        cloud_bearer=str(ai_info.get("cloud_bearer") or ""),
    )
