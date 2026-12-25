"""Clean-up applied to everything the model says before it reaches the UI."""

import re

# Models drift back into markdown and typographic dashes however firmly the
# prompt forbids them, and the dashboard renders replies as plain text, so the
# markup lands on screen verbatim. Strip it on the way out rather than trusting
# the model to comply.
# An em dash or horizontal bar is always punctuation, spaced or not, and the
# unspaced one is the giveaway. Always becomes a comma.
_EM_DASH_RE = re.compile(r"\s*[—―]\s*")
# An en dash, figure dash or minus sign is punctuation when it has space around
# it, and a range or a join when it does not (5-60k miles).
_SPACED_DASH_RE = re.compile(r"\s+[–‒−]\s+")
# Whatever is left, plus the non-breaking hyphen, sits inside a word.
_TIGHT_DASH_RE = re.compile(r"[–‒−‑]")

_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s*", re.MULTILINE)
_TABLE_ROW_RE = re.compile(r"^\s*\|.*\|\s*$", re.MULTILINE)
_EMPHASIS_RE = re.compile(r"\*{1,3}(\S.*?\S|\S)\*{1,3}")
# A "* item" or "+ item" bullet. The UI renders "- item" lines as a list.
_BULLET_RE = re.compile(r"^(\s*)[*+•]\s+", re.MULTILINE)


def _flatten_table_row(match: "re.Match[str]") -> str:
    cells = [c.strip() for c in match.group(0).strip().strip("|").split("|")]
    # Drop the |---|---| separator row entirely.
    if all(set(c) <= set("-: ") for c in cells):
        return ""
    return ": ".join(c for c in cells if c)


def plain_text(value: str) -> str:
    """Reduce a model reply to plain prose the dashboard can render as-is."""
    if not value:
        return value

    # The model groups thousands and joins units with narrow and ordinary
    # no-break spaces. They copy and search badly, so make them plain spaces.
    value = value.replace(" ", " ").replace(" ", " ")
    value = _EM_DASH_RE.sub(", ", value)
    value = _SPACED_DASH_RE.sub(", ", value)
    value = _TIGHT_DASH_RE.sub("-", value)

    value = _HEADING_RE.sub("", value)
    value = _TABLE_ROW_RE.sub(_flatten_table_row, value)
    value = _BULLET_RE.sub(r"\1- ", value)
    value = _EMPHASIS_RE.sub(r"\1", value)
    value = value.replace("`", "")

    # Tidy the artefacts the substitutions above leave behind.
    value = re.sub(r" ,", ",", value)
    value = re.sub(r",\s*,", ",", value)
    value = re.sub(r"[ \t]{2,}", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()


# The schema and the prompt both tell the model to stay inside its abilities and
# it still offers to book a garage slot now and then. Suggestions are a fixed
# short list rendered as tappable buttons, so a wrong one is a promise the app
# cannot keep. Drop them outright rather than asking more nicely.
_UNSUPPORTED_SUGGESTION_RE = re.compile(
    r"\b(schedul\w*|book\w*|appointment|reserv\w*|order\w*|purchas\w*|buy|"
    r"call|phone|contact\w*|navigat\w*|directions|tow\w*|nearby|"
    r"charging station\w*|locate|upload\w*|scan\w*|connect\w*)\b",
    re.IGNORECASE,
)

FALLBACK_SUGGESTIONS = [
    "Is it safe to drive?",
    "What maintenance is due?",
    "Check warranty cover",
]

_MAX_SUGGESTION_CHARS = 48


def supported_suggestions(suggestions: list) -> list:
    kept: list[str] = []
    for s in suggestions:
        if not isinstance(s, str):
            continue
        s = plain_text(s).rstrip(".")
        if not s or len(s) > _MAX_SUGGESTION_CHARS or _UNSUPPORTED_SUGGESTION_RE.search(s):
            continue
        if s.lower() not in {k.lower() for k in kept}:
            kept.append(s)
    # Never leave the user with a single lonely button.
    for spare in FALLBACK_SUGGESTIONS:
        if len(kept) >= 2:
            break
        if spare not in kept:
            kept.append(spare)
    return kept[:3]


_DTC_RE = re.compile(r"\b[PBCU][0-3][0-9A-F]{3}\b", re.IGNORECASE)


def fault_codes(*texts: str) -> list[str]:
    """OBD-II trouble codes mentioned anywhere in the given text, in order."""
    seen: list[str] = []
    for text in texts:
        for code in _DTC_RE.findall(text or ""):
            code = code.upper()
            if code not in seen:
                seen.append(code)
    return seen
