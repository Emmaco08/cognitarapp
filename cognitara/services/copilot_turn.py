"""Turn-level constraints shared in behavior with web/lib/copilot-turn.ts."""
import re
import unicodedata


def is_social(text):
    return bool(re.fullmatch(
        r"(?:hi+|hey+|hello+|good (?:morning|afternoon|evening)|thanks(?: a lot)?|thank you)"
        r"(?:[ ,!]+(?:there|copilot|again|how are you(?: doing)?))?[.?!,\s]*", text.strip(), re.I))


_WORDS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen "
          "fourteen fifteen sixteen seventeen eighteen nineteen twenty").split()
_NUMBERS = {word: n for n, word in enumerate(_WORDS)}
_NUMBERS.update({"twenty " + _WORDS[n]: 20 + n for n in range(1, 10)})
_QUANTITY = re.compile(
    r"\b(\d{1,4}|" + "|".join(sorted(_NUMBERS, key=len, reverse=True)).replace(" ", "[ -]") +
    r")\s+(?:(?!and\b|section\b|questions?\b|or\b)[a-zA-Z'-]+\s+){0,9}(?:questions?|mcqs?|items?)\b", re.I)


def quantities(text):
    counts = []
    for match in _QUANTITY.finditer(text):
        if re.search(r"\b(?:grade|section|year|class|ss|jss|paper|form|term)\s*$", text[:match.start()], re.I):
            continue
        value = match.group(1).lower().replace("-", " ")
        counts.append(int(value) if value.isdigit() else _NUMBERS[value])
    return counts


def distinct_questions(items, limit):
    unique = {}
    for q in items:
        if not isinstance(q, dict):
            continue
        stem = re.sub(r"^\s*(?:Q(?:uestion)?\s*)?\d+[.)]\s+", "", str(q.get("question") or ""), flags=re.I)
        key = " ".join(unicodedata.normalize("NFC", stem).lower().split())
        choices = {str(q.get("option" + str(i)) or "").strip() for i in range(1, 5)}
        answer = str(q.get("answer") or "").strip().upper()
        if not key or "" in choices or len(choices) != 4 or answer not in {"A", "B", "C", "D"} or q.get("answer_detected") is False:
            continue
        unique.setdefault(key, {**q, "answer": answer})
        if len(unique) >= limit:
            break
    return list(unique.values())
