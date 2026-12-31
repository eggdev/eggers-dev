#!/usr/bin/env python3
"""Deterministic outward-copy gate and persistent voice profile CLI for Hermes.

Stdlib-only Python 3.9+ (cross-platform: macOS, Linux, Windows).

Subcommands:
  brief   Print a compact voice brief (rules, surface structure, custom bans,
          recent feedback, and matching exemplars) for a target surface.
  check   Run deterministic anti-slop, voice, and surface checks on a draft.
          Exits 0 when clean (no errors; warnings allowed unless --strict),
          exits 1 when blocking issues are found.
  bulk    Check multiple drafts in one Pangram Bulk API batch plus deterministic
          anti-slop checks (--file repeatable and/or --jsonl).
  learn   Record a new exemplar, custom avoid/replace rule, or voice note into
          the persistent voice directory (~/.hermes/voice by default).
  stats   Show counts and summary of active voice state.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import ssl
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SURFACES = (
    "email",
    "dm",
    "x-post",
    "linkedin",
    "hiring-manager-note",
    "cover-letter",
    "bio",
    "pitch",
    "public-chat",
    "resume",
    "resume-bullet",
    "resume-summary",
    "prep-answer",
    "general",
)

# Distilled from eggers-dev/packages/jobs/contract/prose-slop.ts,
# emil-unslop-writing, and no-ai-slop.
BANNED_VOCABULARY: Tuple[str, ...] = (
    "delve",
    "delving",
    "delved",
    "tapestry",
    "realm",
    "beacon",
    "multifaceted",
    "meticulous",
    "meticulously",
    "intricate",
    "paramount",
    "transformative",
    "elevate",
    "elevated",
    "elevating",
    "embark",
    "supercharge",
    "supercharged",
    "harness",
    "ever-evolving",
    "cutting-edge",
    "game-changer",
    "game changer",
    "paradigm shift",
    "paradigm",
    "nexus",
    "north star",
    "flywheel",
    "foster",
    "fostered",
    "fostering",
    "cultivate",
    "cultivated",
    "cultivating",
    "facilitate",
    "facilitated",
    "facilitating",
    "leverage",
    "leveraged",
    "leveraging",
    "utilize",
    "utilized",
    "utilizing",
    "empower",
    "empowered",
    "empowering",
    "streamline",
    "streamlined",
    "streamlining",
    "spearhead",
    "spearheaded",
    "spearheading",
    "orchestrate",
    "orchestrated",
    "orchestrating",
    "showcase",
    "showcased",
    "showcasing",
    "underscore",
    "underscored",
    "underscoring",
    "garner",
    "garnered",
    "seamless",
    "seamlessly",
    "robust",
    "holistic",
    "pivotal",
    "groundbreaking",
    "breathtaking",
    "stunning",
    "vibrant",
    "renowned",
    "indelible",
    "synergy",
    "synergies",
    "additionally",
    "furthermore",
    "moreover",
    "proven track record",
    "results-driven",
    "detail-oriented",
    "team player",
    "go-getter",
    "passionate about",
    "self-starter",
    "thought leader",
    "best-in-class",
    "world-class",
    "state-of-the-art",
    "mission-critical",
)

FILLER_PHRASES: Tuple[str, ...] = (
    "stands as a testament",
    "serves as a testament",
    "marks a pivotal",
    "plays a vital role",
    "solidifies its position",
    "in today's",
    "at the end of the day",
    "it is worth noting",
    "it's worth noting",
    "it is important to note",
    "it's important to note",
    "in order to",
    "due to the fact that",
    "here's the thing",
    "let me be clear",
    "the uncomfortable truth is",
    "what most people get wrong",
    "here's what nobody tells you",
    "the part everyone misses",
    "let's dive in",
    "in conclusion,",
    "the future looks bright",
    "only time will tell",
    "exciting times ahead",
    "I hope this helps",
    "let me know if you have any questions",
    "feel free to reach out",
    "I am excited to",
    "I am thrilled to",
    "I would be thrilled",
    "great question!",
    "certainly!",
)

WEASEL_ATTRIBUTIONS: Tuple[str, ...] = (
    "experts agree",
    "experts believe",
    "industry reports suggest",
    "studies show",
    "widely regarded as",
    "some critics argue",
    "many argue",
)

CLAIMED_SOFT_SKILLS: Tuple[str, ...] = (
    "low ego",
    "low-ego",
    "great communicator",
    "strong communicator",
    "natural leader",
    "servant leader",
    "humble engineer",
)

PROMO_ADJECTIVES = frozenset(
    {
        "fast",
        "reliable",
        "scalable",
        "secure",
        "clean",
        "modern",
        "intuitive",
        "flexible",
        "modular",
        "maintainable",
        "performant",
        "responsive",
        "resilient",
        "efficient",
        "simple",
        "lightweight",
        "powerful",
        "smart",
        "dynamic",
        "innovative",
        "impactful",
        "actionable",
        "strategic",
        "collaborative",
    }
)

EXACT_FIT_HEADERS = (
    "Partial fit — clarify gaps first.",
    "Not a fit — consider passing.",
)

WORD_CHAR = r"[A-Za-z0-9_]"


def _whole_pattern(phrases: Sequence[str]) -> re.Pattern[str]:
    escaped = "|".join(re.escape(p) for p in sorted(phrases, key=len, reverse=True))
    return re.compile(rf"(?<!{WORD_CHAR})(?:{escaped})(?!{WORD_CHAR})", re.IGNORECASE)


VOCAB_RE = _whole_pattern(BANNED_VOCABULARY)
FILLER_RE = _whole_pattern(FILLER_PHRASES)
WEASEL_RE = _whole_pattern(WEASEL_ATTRIBUTIONS)
SOFT_SKILL_RE = _whole_pattern(CLAIMED_SOFT_SKILLS)

CONTRASTS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bnot just\b[^.!?;]*?\bbut\b", re.IGNORECASE), "not just ... but"),
    (re.compile(r"\bnot only\b[^.!?;]*?\bbut\b", re.IGNORECASE), "not only ... but"),
    (
        re.compile(r"\bisn't just\b[^.!?;]*?(?:[.!?;]\s*)?\bit's\b", re.IGNORECASE),
        "isn't just ... it's",
    ),
    (re.compile(r"\bmore than just\b", re.IGNORECASE), "more than just"),
    (
        re.compile(r"\bthe question isn't\b[^.!?;]*?[,.:;—]\s*it's\b", re.IGNORECASE),
        "the question isn't ... it's",
    ),
    (
        re.compile(r"\bthis (?:is not|isn't) [^.!?]{2,50}\.\s+it's\b", re.IGNORECASE),
        "this isn't X. It's Y.",
    ),
)

TRAILING_ING_RE = re.compile(
    r",\s+(highlighting|underscoring|reflecting|showcasing|demonstrating|"
    r"fostering|empowering|solidifying|reinforcing|bolstering|cementing)\b",
    re.IGNORECASE,
)

RESUME_PARTICIPIAL_TAIL_RE = re.compile(
    r",\s+(serving|supporting|creating|enabling|ensuring|driving|delivering|"
    r"sharing|managing|providing|allowing|helping|making|producing)\b",
    re.IGNORECASE,
)

COLON_REVEAL_RE = re.compile(
    r"\b(?:the (?:best|real|hard|wild|funny|key) part|the catch|the secret|"
    r"the result|the takeaway|here's why|plot twist)\s*:",
    re.IGNORECASE,
)

COPULA_RE = re.compile(r"\b(?:serves as|stands as|boasts)\b(?! a testament\b)", re.IGNORECASE)
WEAK_OPENER_RE = re.compile(
    r"^(?:responsible for|worked on|tasked with|duties included)\b", re.IGNORECASE
)
FILLER_OPENER_RE = re.compile(r"^(?:served as|acted as|functioned as)\b", re.IGNORECASE)
FIRST_PERSON_RE = re.compile(
    r"(?<![A-Za-z0-9_/])(?:I(?:'m|'ve|'d|'ll)?|[Mm]y|[Mm]e|[Ww]e(?:'ve|'re|'d|'ll)?|[Oo]ur)(?![A-Za-z0-9_/])"
)
NUMERAL_PREFIX_RE = re.compile(
    r"\b(?:phase|stage|tier|level|part|type|class|grade|chapter|title|section|act|war|"
    r"engineer|developer|analyst|designer|manager|swe)\s+$",
    re.IGNORECASE,
)
INLINE_BOLD_LIST_RE = re.compile(r"^\s*[-*•]\s+\*\*[^*\n]{2,40}:\*\*\s+", re.MULTILINE)
HASHTAG_RE = re.compile(r"(?<!\w)#([A-Za-z][A-Za-z0-9_]{1,30})\b")
THREE_ADJ_RE = re.compile(r"\b([a-z]+),\s+([a-z]+),?\s+and\s+([a-z]+)\b", re.IGNORECASE)

# Basic Unicode emoji ranges (covers common pictographs/symbols without external regex lib).
EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001F5FF"
    "\U0001F600-\U0001F64F"
    "\U0001F680-\U0001F6FF"
    "\U0001F700-\U0001F77F"
    "\U0001F900-\U0001F9FF"
    "\U0001FA00-\U0001FAFF"
    "\u2600-\u26FF"
    "\u2700-\u27BF"
    "]"
)


@dataclass
class Finding:
    severity: str  # "error" | "warning"
    rule: str
    match: str
    message: str


def default_voice_dir() -> Path:
    env_dir = os.environ.get("OUTWARD_VOICE_DIR")
    if env_dir:
        return Path(env_dir).expanduser()
    hermes_home = os.environ.get("HERMES_HOME")
    if hermes_home:
        return Path(hermes_home).expanduser() / "voice"
    return Path.home() / ".hermes" / "voice"


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\u2019", "'").replace("\u2018", "'")).strip()


def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    rows: List[Dict[str, Any]] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
            if isinstance(obj, dict):
                rows.append(obj)
        except json.JSONDecodeError:
            continue
    return rows


def append_jsonl(path: Path, row: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def _in_sources(phrase: str, normalized_sources: Sequence[str]) -> bool:
    if not normalized_sources:
        return False
    pat = re.compile(rf"(?<!{WORD_CHAR}){re.escape(phrase)}(?!{WORD_CHAR})", re.IGNORECASE)
    return any(pat.search(src) for src in normalized_sources)


def _split_sentences(text: str) -> List[str]:
    cleaned = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    cleaned = re.sub(r"https?://\S+", "URL", cleaned)
    parts = re.split(r"(?<=[.!?])\s+|\n+", cleaned)
    sentences: List[str] = []
    for part in parts:
        words = re.findall(r"[A-Za-z0-9']+", part)
        if len(words) >= 3:
            sentences.append(part.strip())
    return sentences


def check_text(
    text: str,
    *,
    surface: str = "general",
    sources: Sequence[str] = (),
    profile: Optional[Dict[str, Any]] = None,
    allow_long: bool = False,
) -> List[Finding]:
    """Run deterministic anti-slop, voice, and surface checks."""
    findings: List[Finding] = []
    seen: set[Tuple[str, str]] = set()

    def add(severity: str, rule: str, match: str, message: str) -> None:
        key = (rule, match.lower())
        if key not in seen:
            seen.add(key)
            findings.append(Finding(severity=severity, rule=rule, match=match, message=message))

    norm = normalize(text)
    norm_sources = [normalize(s) for s in sources if s.strip()]
    raw_sources = [s for s in sources if s.strip()]

    # 1. Em dashes (except exact public-chat fit headers or quoted sources)
    em_check_text = norm
    if surface == "public-chat":
        for hdr in EXACT_FIT_HEADERS:
            em_check_text = em_check_text.replace(hdr, "")
    if "\u2014" in em_check_text and not any("\u2014" in s for s in raw_sources):
        add(
            "error",
            "em-dash",
            "—",
            "Replace the em dash (—) with a period or comma.",
        )

    # 2. Decorative emojis
    for m in EMOJI_RE.finditer(text):
        emoji = m.group(0)
        if not any(emoji in s for s in raw_sources):
            add("error", "decorative-emoji", emoji, f'Remove decorative emoji "{emoji}".')

    # 3. Binary contrasts
    for pattern, label in CONTRASTS:
        if pattern.search(norm):
            add(
                "error",
                "binary-contrast",
                label,
                f'State the point directly; drop the "{label}" construction.',
            )

    # 4. Filler, throat-clearing, chatbot residue
    for m in FILLER_RE.finditer(norm):
        phrase = m.group(0)
        if not _in_sources(phrase, norm_sources):
            add(
                "error",
                "filler",
                phrase,
                f'Remove filler "{phrase}" and state the fact or next step directly.',
            )

    # 5. Weasel attributions
    for m in WEASEL_RE.finditer(norm):
        phrase = m.group(0)
        if not _in_sources(phrase, norm_sources):
            add(
                "error",
                "weasel-attribution",
                phrase,
                f'Cut weasel attribution "{phrase}" or name the specific source.',
            )

    # 6. Trailing -ing commentary clauses
    for m in TRAILING_ING_RE.finditer(text):
        phrase = m.group(0).strip()
        add(
            "error",
            "trailing-ing",
            phrase,
            f'Cut trailing commentary "{phrase}" and keep the concrete action or result.',
        )

    # 7. Banned AI vocabulary
    for m in VOCAB_RE.finditer(norm):
        phrase = m.group(0)
        if not _in_sources(phrase, norm_sources):
            add(
                "error",
                "ai-vocab",
                phrase,
                f'Replace "{phrase}" with a plain word or name the specific work/result.',
            )

    # 8. Self-claimed soft-skill adjectives (Brendan voice contract)
    for m in SOFT_SKILL_RE.finditer(norm):
        phrase = m.group(0)
        if not _in_sources(phrase, norm_sources):
            add(
                "error",
                "claimed-soft-skill",
                phrase,
                f'Do not claim "{phrase}" directly; show it through a concrete action or outcome.',
            )

    # 9. Copula avoidance on outward surfaces
    if surface in ("linkedin", "bio", "pitch", "x-post", "email", "dm", "cover-letter", "general"):
        for m in COPULA_RE.finditer(norm):
            phrase = m.group(0)
            if not _in_sources(phrase, norm_sources):
                add(
                    "error",
                    "copula-avoidance",
                    phrase,
                    f'Replace "{phrase}" with "is", "has", or what it directly does.',
                )

    # 10. Dramatic colon reveals
    for m in COLON_REVEAL_RE.finditer(norm):
        phrase = m.group(0)
        sev = "error" if surface in ("x-post", "dm", "email", "hiring-manager-note") else "warning"
        add(
            sev,
            "colon-reveal",
            phrase,
            f'Drop the dramatic colon reveal "{phrase}" and write a plain sentence.',
        )

    # 11. Custom profile avoid rules (from voice-profile.json)
    if profile:
        for entry in profile.get("avoid", []):
            phrase = str(entry.get("phrase", "")).strip()
            if not phrase:
                continue
            pat = re.compile(rf"(?<!{WORD_CHAR}){re.escape(phrase)}(?!{WORD_CHAR})", re.IGNORECASE)
            if pat.search(norm) and not _in_sources(phrase, norm_sources):
                replace = str(entry.get("replace", "")).strip()
                hint = f' Use "{replace}" instead.' if replace else ""
                reason = str(entry.get("reason", "")).strip()
                extra = f" ({reason})" if reason else ""
                add(
                    "error",
                    "custom-avoid",
                    phrase,
                    f'Avoid "{phrase}" per voice profile.{hint}{extra}',
                )

    # 12. Inline-header bold list slop
    for m in INLINE_BOLD_LIST_RE.finditer(text):
        snippet = m.group(0).strip()
        add(
            "warning",
            "inline-bold-list",
            snippet,
            f'Inline-header bullet "{snippet}" reads like generated list slop; convert to plain prose or a tight lead-in.',
        )

    # 13. Three-adjective promo padding
    for m in THREE_ADJ_RE.finditer(norm):
        w1, w2, w3 = (g.lower() for g in m.groups())
        if w1 in PROMO_ADJECTIVES and w2 in PROMO_ADJECTIVES and w3 in PROMO_ADJECTIVES:
            add(
                "warning",
                "three-adj-padding",
                m.group(0),
                f'Cut the 3-adjective padding "{m.group(0)}" and name one concrete mechanism or number.',
            )

    # 14. Surface-specific checks
    if surface in ("resume", "resume-bullet", "resume-summary"):
        if surface == "resume-bullet":
            m_weak = WEAK_OPENER_RE.search(norm)
            if m_weak:
                add(
                    "error",
                    "resume-weak-opener",
                    m_weak.group(0),
                    f'Start with the action taken instead of "{m_weak.group(0)}".',
                )
            m_fill = FILLER_OPENER_RE.search(norm)
            if m_fill and not _in_sources(m_fill.group(0), norm_sources):
                add(
                    "error",
                    "resume-weak-opener",
                    m_fill.group(0),
                    f'Start with the action taken instead of "{m_fill.group(0)}".',
                )
        if surface == "resume":
            bullet_lines = [
                re.sub(r"^[•\-*]\s*", "", ln.strip())
                for ln in text.splitlines()
                if re.match(r"^[•\-*]\s+\S", ln.strip())
            ]
            tail_hits = [ln for ln in bullet_lines if RESUME_PARTICIPIAL_TAIL_RE.search(ln)]
            if len(tail_hits) >= 3:
                add(
                    "warning",
                    "stacked-participial-tails",
                    f"{len(tail_hits)} bullets",
                    f'{len(tail_hits)} bullets use ", <verb>-ing ..." tail clauses; rewrite with direct prepositions, finite verbs, or parenthetical metrics.',
                )
            across_hits = [ln for ln in bullet_lines if re.search(r"\bacross\b", ln, re.IGNORECASE)]
            if len(across_hits) >= 4:
                add(
                    "warning",
                    "across-repetition",
                    f"{len(across_hits)} bullets",
                    f'{len(across_hits)} bullets repeat "across"; vary prepositions (for, on, in, with) or cut scope padding.',
                )
        for m in FIRST_PERSON_RE.finditer(norm):
            pronoun = m.group(0)
            if pronoun == "I" and NUMERAL_PREFIX_RE.search(norm[: m.start()]):
                continue
            add(
                "error",
                "resume-first-person",
                pronoun,
                f'Remove first-person pronoun "{pronoun}" from {surface}.',
            )
        if surface == "resume-summary":
            if re.search(r"\bplain writing\b", norm, re.IGNORECASE) and not _in_sources(
                "plain writing", norm_sources
            ):
                add(
                    "error",
                    "meta-voice-leak",
                    "plain writing",
                    'Remove "plain writing" and describe the work itself.',
                )
            if "\n" in text.strip():
                add(
                    "error",
                    "resume-summary-multiline",
                    "newline",
                    "Resume summary must be one continuous line with no line breaks.",
                )
            if len(norm) > 360:
                add(
                    "error",
                    "length-budget",
                    f"{len(norm)} chars",
                    f"Resume summary is {len(norm)} chars (limit 360).",
                )
            words = norm.split()
            if len(words) > 45:
                add(
                    "warning",
                    "length-budget",
                    f"{len(words)} words",
                    f"Resume summary is {len(words)} words (target <= 45).",
                )

    if surface == "hiring-manager-note":
        if len(norm) > 500:
            add(
                "error",
                "length-budget",
                f"{len(norm)} chars",
                f"Hiring manager note is {len(norm)} chars (hard cap 500; target <= 400).",
            )
        elif len(norm) > 400:
            add(
                "warning",
                "length-budget",
                f"{len(norm)} chars",
                f"Hiring manager note is {len(norm)} chars (target <= 400).",
            )

    if surface == "x-post":
        for m in HASHTAG_RE.finditer(text):
            tag = "#" + m.group(1)
            if not any(tag.lower() in s.lower() for s in raw_sources):
                add(
                    "error",
                    "x-hashtag",
                    tag,
                    f'Drop hashtag "{tag}"; X posts in Brendan\'s voice do not use hashtags.',
                )
        if not allow_long and len(text.strip()) > 280:
            add(
                "warning",
                "length-budget",
                f"{len(text.strip())} chars",
                f"X post is {len(text.strip())} chars (>280 standard post cap; pass --long for long-form).",
            )

    if surface == "linkedin":
        non_empty = [ln.strip() for ln in text.splitlines() if ln.strip()]
        if non_empty and re.match(r"^(?:[-*•]|#+)\s+", non_empty[-1]):
            add(
                "warning",
                "linkedin-ending",
                non_empty[-1][:40],
                "End LinkedIn copy with a plain closing line, not a bullet or heading.",
            )

    if surface in ("email", "dm") and not allow_long:
        wc = len(re.findall(r"\S+", norm))
        cap = 140 if surface == "dm" else 220
        if wc > cap:
            add(
                "warning",
                "length-budget",
                f"{wc} words",
                f"{surface.upper()} draft is {wc} words (target <= {cap}; pass --long if intentional).",
            )

    # 15. Uniform sentence rhythm heuristic (5+ sentences)
    sentences = _split_sentences(text)
    if len(sentences) >= 5:
        lengths = [len(re.findall(r"[A-Za-z0-9']+", s)) for s in sentences]
        stdev = statistics.pstdev(lengths)
        if stdev < 2.2:
            add(
                "warning",
                "flat-rhythm",
                f"stdev={stdev:.1f}",
                "Sentence lengths are very uniform; vary short punchy sentences with longer ones.",
            )

    return findings


DEFAULT_PANGRAM_URL = "https://text.api.pangram.com/v3"
DEFAULT_PANGRAM_BULK_URL = "https://text.external-api.pangram.com/bulk"
DEFAULT_PANGRAM_BULK_MODEL = "pangram-4.2"
MAX_PANGRAM_BULK_ITEMS = 1000
PANGRAM_BULK_PAGE_LIMIT = 100


def _is_human_window_label(label: str) -> bool:
    clean = label.strip().lower()
    return clean in ("human", "fully human written", "human written", "human-written")


def _is_real_number(value: Any) -> bool:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    try:
        return math.isfinite(float(value))
    except OverflowError:
        return False


BINARY32_UNIT_COMPLEMENT_CUTOFF = 2.0**-25


def _is_binary32_unit_complement(frac_ai: float, frac_assisted: float) -> bool:
    if not (_is_real_number(frac_ai) and _is_real_number(frac_assisted)):
        return False
    a = float(frac_ai)
    b = float(frac_assisted)
    if a < 0.0 or b < 0.0:
        return False
    s = a + b
    err = (a - s + b) if a >= b else (b - s + a)
    return s < BINARY32_UNIT_COMPLEMENT_CUTOFF or (
        s == BINARY32_UNIT_COMPLEMENT_CUTOFF and err <= 0.0
    )


def _is_non_negative_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def _valid_stage(payload: Dict[str, Any]) -> Optional[str]:
    if "stage" not in payload:
        return ""
    raw_stage = payload["stage"]
    if not isinstance(raw_stage, str):
        return None
    return raw_stage.strip()


_COMPLETED_STAGES = frozenset({"", "STAGE_SUCCESS"})
_PENDING_STAGES = frozenset(
    {
        "STAGE_PENDING",
        "STAGE_QUEUED",
        "STAGE_RUNNING",
        "STAGE_PROCESSING",
        "STAGE_IN_PROGRESS",
    }
)
_COMPLETED_STATUSES = frozenset({"", "succeeded", "completed"})
_PENDING_STATUSES = frozenset({"queued", "pending", "running", "processing", "in_progress"})
_FAILED_STATUSES = frozenset(
    {
        "failed",
        "cancelled",
        "canceled",
        "partial",
        "partially_failed",
        "partial_failure",
        "timed_out",
        "timeout",
        "expired",
        "aborted",
        "errored",
        "error",
    }
)


def _check_pangram_envelope_fields(
    payload: Any, allow_pending: bool
) -> Optional[Finding]:
    if not isinstance(payload, dict):
        return Finding(
            severity="error",
            rule="pangram-unavailable",
            match="invalid-shape",
            message="Pangram returned a non-object JSON payload.",
        )
    stage_val = _valid_stage(payload)
    if "status" not in payload:
        status_val: Optional[str] = ""
    elif isinstance(payload["status"], str):
        status_val = payload["status"].strip()
    else:
        status_val = None
    if stage_val is None or status_val is None:
        return Finding(
            severity="error",
            rule="pangram-unavailable",
            match="invalid-shape",
            message="Pangram returned a non-string stage or status field.",
        )
    lower = status_val.lower()
    if (
        stage_val == "STAGE_FAILED"
        or lower in _FAILED_STATUSES
        or ("error" in payload and payload["error"] is not None)
    ):
        return Finding(
            severity="error",
            rule="pangram-unavailable",
            match="STAGE_FAILED" if stage_val == "STAGE_FAILED" else (lower or "pangram-error"),
            message="Pangram reported a failed status, stage, or error.",
        )
    if "failed" in payload:
        raw_failed = payload["failed"]
        if not _is_non_negative_int(raw_failed):
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram returned a non-integer failed count.",
            )
        if int(raw_failed) > 0:
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="bulk-failed",
                message="Pangram reported failed items.",
            )
    if "failed_items" in payload:
        raw_failed_items = payload["failed_items"]
        if not isinstance(raw_failed_items, list):
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram returned a non-list failed_items field.",
            )
        if len(raw_failed_items) > 0:
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="bulk-failed",
                message="Pangram reported non-empty failed_items.",
            )
    if not allow_pending:
        if stage_val not in _COMPLETED_STAGES or lower not in _COMPLETED_STATUSES:
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram completed payload lacked completion stage or status.",
            )
        return None
    stage_ok = stage_val in _COMPLETED_STAGES or stage_val in _PENDING_STAGES
    status_ok = lower in _COMPLETED_STATUSES or lower in _PENDING_STATUSES
    contradicts = (lower in ("succeeded", "completed") and stage_val in _PENDING_STAGES) or (
        stage_val == "STAGE_SUCCESS" and lower in _PENDING_STATUSES
    )
    if not stage_ok or not status_ok or contradicts:
        return Finding(
            severity="error",
            rule="pangram-unavailable",
            match="invalid-shape",
            message="Pangram returned unexpected stage or status metadata.",
        )
    return None


def _is_explicit_terminal_envelope(payload: Dict[str, Any]) -> bool:
    stage = _valid_stage(payload) or ""
    raw_status = payload.get("status")
    lower_status = raw_status.strip().lower() if isinstance(raw_status, str) else ""
    return stage == "STAGE_SUCCESS" or lower_status in ("succeeded", "completed")


def _has_complete_pangram_scores(payload: Any) -> bool:
    if _check_pangram_envelope_fields(payload, False) is not None or not isinstance(payload, dict):
        return False
    for opt_str in ("headline", "prediction_short"):
        if opt_str in payload and not isinstance(payload[opt_str], str):
            return False
    fraction_fields = ("fraction_human", "fraction_ai_assisted", "fraction_ai")
    if any(not _is_real_number(payload.get(field)) for field in fraction_fields):
        return False
    count_fields = ("num_ai_segments", "num_ai_assisted_segments")
    if any(not _is_non_negative_int(payload.get(field)) for field in count_fields):
        return False
    windows = payload.get("windows")
    if not isinstance(windows, list) or len(windows) == 0:
        return False
    for win in windows:
        if not isinstance(win, dict):
            return False
        if not isinstance(win.get("text"), str) or not isinstance(win.get("label"), str):
            return False
        if not win["label"].strip():
            return False
        if "is_humanized" in win and not isinstance(win["is_humanized"], bool):
            return False
        for opt_num in ("ai_assistance_score", "start_index", "end_index"):
            if opt_num in win and not _is_real_number(win[opt_num]):
                return False
    return True


def _redact_secret(text: str, secret: str) -> str:
    return text.replace(secret, "[REDACTED]") if secret else text


def _redact_payload(value: Any, secret: str) -> Any:
    if not secret:
        return value
    if isinstance(value, str):
        return _redact_secret(value, secret)
    if isinstance(value, list):
        return [_redact_payload(item, secret) for item in value]
    if isinstance(value, dict):
        return {
            (_redact_secret(k, secret) if isinstance(k, str) else k): _redact_payload(v, secret)
            for k, v in value.items()
        }
    return value


def evaluate_pangram_payload(payload: Dict[str, Any]) -> Tuple[bool, List[Finding]]:
    """Verify exact 100% human-written classification from a complete Pangram v3 payload."""
    if not _has_complete_pangram_scores(payload):
        return False, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram API returned an incomplete or non-success score payload.",
            )
        ]

    findings: List[Finding] = []
    frac_human = float(payload["fraction_human"])
    frac_ai = float(payload["fraction_ai"])
    frac_assisted = float(payload["fraction_ai_assisted"])
    num_ai = int(payload["num_ai_segments"])
    num_assisted = int(payload["num_ai_assisted_segments"])
    headline = str(payload.get("headline") or payload.get("prediction_short") or "").strip()

    windows = payload["windows"]
    flagged_windows: List[str] = []
    for idx, win in enumerate(windows, start=1):
        label = str(win.get("label") or "").strip()
        score = win.get("ai_assistance_score")
        humanized = bool(win.get("is_humanized"))
        snippet = normalize(str(win.get("text") or ""))[:90]
        if humanized or not _is_human_window_label(label):
            score_note = f", score={float(score):.2f}" if _is_real_number(score) else ""
            hum_note = ", humanized=true" if humanized else ""
            flagged_windows.append(
                f"window {idx} ({label or 'unlabeled'}{score_note}{hum_note}): \"{snippet}\""
            )

    strict_human = (
        frac_human == 1.0
        and _is_binary32_unit_complement(frac_ai, frac_assisted)
        and num_ai == 0
        and num_assisted == 0
        and len(windows) > 0
        and not flagged_windows
    )
    if not strict_human:
        detail = (
            f"Pangram classified draft below 100% human-written "
            f"(human={frac_human * 100:.4f}%, ai_assisted={frac_assisted * 100:.4f}%, ai={frac_ai * 100:.4f}%"
            + (f", headline={headline!r}" if headline else "")
            + ")."
        )
        if flagged_windows:
            detail += " Flagged: " + "; ".join(flagged_windows[:3])
        findings.append(
            Finding(
                severity="error",
                rule="pangram-human-gate",
                match=f"human={frac_human * 100:.4f}%",
                message=detail,
            )
        )
    return strict_human, findings


def _http_json_request(
    method: str,
    raw_url: str,
    headers: Dict[str, str],
    body: Optional[bytes],
    timeout: float,
) -> Tuple[int, Any]:
    parsed = urllib.parse.urlsplit(raw_url)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise ValueError("Unsupported Pangram API URL scheme or missing hostname.")
    try:
        _ = parsed.port
    except ValueError as exc:
        raise ValueError("Invalid Pangram API port.") from exc
    opener = urllib.request.build_opener(
        urllib.request.HTTPHandler(),
        urllib.request.HTTPSHandler(context=ssl.create_default_context()),
    )
    req = urllib.request.Request(raw_url, data=body, headers=headers, method=method)
    try:
        with opener.open(req, timeout=timeout) as resp:
            status = int(getattr(resp, "status", 200))
            raw_bytes = resp.read()
    except urllib.error.HTTPError as err:
        code = int(err.code)
        err.close()
        return code, None
    if status < 200 or status >= 300:
        return status, None
    return status, json.loads(raw_bytes.decode("utf-8"))


def check_pangram(
    text: str,
    *,
    api_key: Optional[str] = None,
    url: Optional[str] = None,
    timeout: float = 25.0,
    poll_interval: float = 0.4,
) -> Tuple[Optional[Dict[str, Any]], List[Finding]]:
    """Call Pangram API (sync /v3 or async /task) and enforce exact 100% human-written score."""
    key = (api_key if api_key is not None else os.environ.get("PANGRAM_API_KEY", "")).strip()
    if not key:
        return None, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match="PANGRAM_API_KEY",
                message="PANGRAM_API_KEY is not set; strict 100% human-written verification could not run.",
            )
        ]

    target = (url or os.environ.get("PANGRAM_API_URL") or DEFAULT_PANGRAM_URL).strip()
    headers = {
        "x-api-key": key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        status, payload = _http_json_request(
            "POST",
            target,
            headers,
            json.dumps({"text": text, "public_dashboard_link": False}).encode("utf-8"),
            timeout,
        )
    except (OSError, ValueError):
        return None, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match="network-error",
                message="Pangram API request failed before a valid JSON response was received.",
            )
        ]
    if status < 200 or status >= 300:
        return None, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match=f"HTTP {status}",
                message=f"Pangram API answered HTTP {status}.",
            )
        ]

    if not isinstance(payload, dict):
        return None, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram API returned a non-object JSON payload.",
            )
        ]

    initial_problem = _check_pangram_envelope_fields(payload, True)
    if initial_problem is not None:
        return None, [
            replace(
                initial_problem,
                match=_redact_secret(initial_problem.match, key),
                message=_redact_secret(initial_problem.message, key),
            )
        ]
    if _is_explicit_terminal_envelope(payload) and not _has_complete_pangram_scores(payload):
        return None, [
            Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram completed response lacked complete score fields.",
            )
        ]

    if "task_id" in payload and not _has_complete_pangram_scores(payload):
        raw_task_id = payload["task_id"]
        if not isinstance(raw_task_id, str) or not raw_task_id.strip():
            return None, [
                Finding(
                    severity="error",
                    rule="pangram-unavailable",
                    match="invalid-shape",
                    message="Pangram API returned an empty or non-string task_id.",
                )
            ]
        task_id = raw_task_id.strip()
        base = target.rsplit("/", 1)[0] if target.endswith("/task") else target.rstrip("/")
        poll_url = f"{base}/task/{urllib.parse.quote(task_id, safe='')}"
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            time.sleep(poll_interval)
            try:
                poll_status, polled = _http_json_request(
                    "GET",
                    poll_url,
                    {"x-api-key": key, "Accept": "application/json"},
                    None,
                    timeout,
                )
            except (OSError, ValueError):
                return None, [
                    Finding(
                        severity="error",
                        rule="pangram-unavailable",
                        match="poll-error",
                        message="Pangram task polling failed before a valid JSON response was received.",
                    )
                ]
            if poll_status < 200 or poll_status >= 300:
                return None, [
                    Finding(
                        severity="error",
                        rule="pangram-unavailable",
                        match=f"HTTP {poll_status}",
                        message=f"Pangram task polling answered HTTP {poll_status}.",
                    )
                ]
            if not isinstance(polled, dict):
                return None, [
                    Finding(
                        severity="error",
                        rule="pangram-unavailable",
                        match="invalid-shape",
                        message="Pangram task polling returned a non-object JSON payload.",
                    )
                ]
            if "task_id" in polled:
                if not isinstance(polled["task_id"], str) or polled["task_id"].strip() != task_id:
                    return None, [
                        Finding(
                            severity="error",
                            rule="pangram-unavailable",
                            match="invalid-shape",
                            message="Pangram task polling returned a mismatched task_id.",
                        )
                    ]
            poll_problem = _check_pangram_envelope_fields(polled, True)
            if poll_problem is not None:
                return None, [
                    replace(
                        poll_problem,
                        match=_redact_secret(poll_problem.match, key),
                        message=_redact_secret(poll_problem.message, key),
                    )
                ]
            stage = _valid_stage(polled) or ""
            if _is_explicit_terminal_envelope(polled) or (
                stage == "" and _has_complete_pangram_scores(polled)
            ):
                payload = polled
                break
        else:
            return None, [
                Finding(
                    severity="error",
                    rule="pangram-unavailable",
                    match="timeout",
                    message="Pangram analysis task timed out before STAGE_SUCCESS.",
                )
            ]

    redacted_payload = _redact_payload(payload, key)
    _, findings = evaluate_pangram_payload(redacted_payload)
    redacted_findings = [
        replace(
            item,
            match=_redact_secret(item.match, key),
            message=_redact_secret(item.message, key),
        )
        for item in findings
    ]
    return redacted_payload, redacted_findings


def _optional_str_field(payload: Dict[str, Any], field: str) -> Optional[str]:
    if field not in payload:
        return ""
    raw = payload[field]
    if not isinstance(raw, str):
        return None
    return raw.strip()


def _validate_bulk_envelope(
    payload: Dict[str, Any],
    require_completed_stage: bool,
    expected_bulk_id: Optional[str] = None,
) -> Optional[Finding]:
    if expected_bulk_id is not None and "bulk_id" in payload:
        raw_bid = payload["bulk_id"]
        if not isinstance(raw_bid, str) or raw_bid.strip() != expected_bulk_id:
            return Finding(
                severity="error",
                rule="pangram-unavailable",
                match="invalid-shape",
                message="Pangram bulk response returned a mismatched bulk_id.",
            )
    return _check_pangram_envelope_fields(payload, not require_completed_stage)


def check_pangram_bulk(
    items: Sequence[Tuple[str, str]],
    *,
    api_key: Optional[str] = None,
    url: Optional[str] = None,
    model: Optional[str] = None,
    timeout: float = 25.0,
    poll_interval: float = 1.0,
    max_polls: int = 80,
) -> Tuple[Optional[Dict[str, Dict[str, Any]]], Dict[str, List[Finding]], List[Finding]]:
    """Submit a batch to Pangram's Bulk API (/bulk -> /bulk/{id} -> /bulk/{id}/results)."""
    key = (api_key if api_key is not None else os.environ.get("PANGRAM_API_KEY", "")).strip()
    if not key:
        return (
            None,
            {},
            [
                Finding(
                    severity="error",
                    rule="pangram-unavailable",
                    match="PANGRAM_API_KEY",
                    message="PANGRAM_API_KEY is not set; strict 100% human-written verification could not run.",
                )
            ],
        )

    if len(items) == 0 or len(items) > MAX_PANGRAM_BULK_ITEMS:
        return (
            None,
            {},
            [
                Finding(
                    severity="error",
                    rule="pangram-unavailable",
                    match="invalid-batch",
                    message=f"Pangram bulk batch must contain 1 to {MAX_PANGRAM_BULK_ITEMS} items.",
                )
            ],
        )

    normalized: List[Dict[str, str]] = []
    seen_ids = set()
    for raw_id, raw_text in items:
        if not isinstance(raw_id, str) or not isinstance(raw_text, str):
            return (
                None,
                {},
                [
                    Finding(
                        severity="error",
                        rule="pangram-unavailable",
                        match="invalid-batch",
                        message="Pangram bulk items must have string IDs and texts.",
                    )
                ],
            )
        clean_id = raw_id.strip()
        if not clean_id or clean_id in seen_ids or not raw_text.strip():
            return (
                None,
                {},
                [
                    Finding(
                        severity="error",
                        rule="pangram-unavailable",
                        match="invalid-batch",
                        message="Pangram bulk items require unique non-empty IDs and non-empty text.",
                    )
                ],
            )
        seen_ids.add(clean_id)
        normalized.append({"id": clean_id, "text": raw_text})

    target = (
        url or os.environ.get("PANGRAM_BULK_API_URL") or DEFAULT_PANGRAM_BULK_URL
    ).strip().rstrip("/")
    chosen_model = (
        model or os.environ.get("PANGRAM_BULK_MODEL") or DEFAULT_PANGRAM_BULK_MODEL
    ).strip()
    headers = {
        "x-api-key": key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    def fail_batch(match: str, message: str) -> Tuple[None, Dict[str, List[Finding]], List[Finding]]:
        return (
            None,
            {},
            [
                Finding(
                    severity="error",
                    rule="pangram-unavailable",
                    match=_redact_secret(match, key),
                    message=_redact_secret(message, key),
                )
            ],
        )

    try:
        status, created = _http_json_request(
            "POST",
            target,
            headers,
            json.dumps({"model": chosen_model, "items": normalized}).encode("utf-8"),
            timeout,
        )
    except (OSError, ValueError):
        return fail_batch(
            "network-error",
            "Pangram Bulk API request failed before a valid JSON response was received.",
        )

    if status < 200 or status >= 300:
        return fail_batch(f"HTTP {status}", f"Pangram Bulk API answered HTTP {status}.")
    if not isinstance(created, dict):
        return fail_batch("invalid-shape", "Pangram Bulk API returned a non-object JSON payload.")

    initial_status = _optional_str_field(created, "status")
    ready = initial_status is not None and initial_status.lower() in ("succeeded", "completed")
    env_problem = _validate_bulk_envelope(created, ready)
    if env_problem is not None:
        return fail_batch(env_problem.match, env_problem.message)

    raw_bulk_id = created.get("bulk_id")
    if not isinstance(raw_bulk_id, str) or not raw_bulk_id.strip():
        return fail_batch("invalid-shape", "Pangram Bulk API returned an empty or non-string bulk_id.")
    bulk_id = raw_bulk_id.strip()

    status_url = f"{target}/{urllib.parse.quote(bulk_id, safe='')}"
    for _ in range(max_polls):
        if ready:
            break
        time.sleep(poll_interval)
        try:
            poll_code, polled = _http_json_request(
                "GET",
                status_url,
                {"x-api-key": key, "Accept": "application/json"},
                None,
                timeout,
            )
        except (OSError, ValueError):
            return fail_batch(
                "poll-error",
                "Pangram bulk polling failed before a valid JSON response was received.",
            )
        if poll_code < 200 or poll_code >= 300:
            return fail_batch(f"HTTP {poll_code}", f"Pangram bulk polling answered HTTP {poll_code}.")
        if not isinstance(polled, dict):
            return fail_batch("invalid-shape", "Pangram bulk polling returned a non-object JSON payload.")
        polled_status = _optional_str_field(polled, "status")
        is_done = polled_status is not None and polled_status.lower() in ("succeeded", "completed")
        poll_problem = _validate_bulk_envelope(polled, is_done, expected_bulk_id=bulk_id)
        if poll_problem is not None:
            return fail_batch(poll_problem.match, poll_problem.message)
        if is_done:
            ready = True

    if not ready:
        return fail_batch("timeout", "Pangram bulk job timed out before completion.")

    payloads_by_id: Dict[str, Dict[str, Any]] = {}
    findings_by_id: Dict[str, List[Finding]] = {}
    seen_indices: set[int] = set()
    max_pages = (len(normalized) + PANGRAM_BULK_PAGE_LIMIT - 1) // PANGRAM_BULK_PAGE_LIMIT
    for _ in range(max_pages):
        if len(payloads_by_id) >= len(normalized):
            break
        offset = len(payloads_by_id)
        results_url = f"{status_url}/results?offset={offset}&limit={PANGRAM_BULK_PAGE_LIMIT}"
        try:
            res_code, page = _http_json_request(
                "GET",
                results_url,
                {"x-api-key": key, "Accept": "application/json"},
                None,
                timeout,
            )
        except (OSError, ValueError):
            return fail_batch(
                "results-error",
                "Pangram bulk results fetch failed before a valid JSON response was received.",
            )
        if res_code < 200 or res_code >= 300:
            return fail_batch(f"HTTP {res_code}", f"Pangram bulk results answered HTTP {res_code}.")
        if not isinstance(page, dict):
            return fail_batch("invalid-shape", "Pangram bulk results returned a non-object JSON payload.")
        page_problem = _validate_bulk_envelope(page, True, expected_bulk_id=bulk_id)
        if page_problem is not None:
            return fail_batch(page_problem.match, page_problem.message)
        if "failed_items" in page:
            if not isinstance(page["failed_items"], list):
                return fail_batch("invalid-shape", "Pangram bulk failed_items was not a list.")
            if len(page["failed_items"]) > 0:
                return fail_batch("bulk-failed", "Pangram bulk results reported failed_items.")
        raw_items = page.get("items")
        if not isinstance(raw_items, list):
            return fail_batch("invalid-shape", "Pangram bulk results lacked an items list.")
        if len(raw_items) == 0:
            break
        for entry in raw_items:
            if not isinstance(entry, dict):
                return fail_batch("invalid-shape", "Pangram bulk result entry was not an object.")
            entry_problem = _check_pangram_envelope_fields(entry, False)
            if entry_problem is not None:
                return fail_batch(entry_problem.match, entry_problem.message)
            mapped_by_index: Optional[str] = None
            if "index" in entry:
                raw_idx = entry["index"]
                if (
                    not _is_non_negative_int(raw_idx)
                    or int(raw_idx) >= len(normalized)
                    or int(raw_idx) in seen_indices
                ):
                    return fail_batch(
                        "invalid-shape",
                        "Pangram bulk item returned an invalid or duplicate index.",
                    )
                seen_indices.add(int(raw_idx))
                mapped_by_index = normalized[int(raw_idx)]["id"]
            explicit_id: Optional[str] = None
            if "id" in entry and entry["id"] is not None:
                if not isinstance(entry["id"], str) or entry["id"].strip() not in seen_ids:
                    return fail_batch("invalid-shape", "Pangram bulk item returned an unknown id.")
                explicit_id = entry["id"].strip()
            if (
                explicit_id is not None
                and mapped_by_index is not None
                and explicit_id != mapped_by_index
            ):
                return fail_batch(
                    "invalid-shape",
                    "Pangram bulk item id and index did not match.",
                )
            resolved_id = explicit_id if explicit_id is not None else mapped_by_index
            if not resolved_id or resolved_id in payloads_by_id:
                return fail_batch(
                    "invalid-shape",
                    "Pangram bulk item had a missing or duplicate identifier.",
                )
            raw_result = entry["result"] if "result" in entry else entry
            redacted_result = _redact_payload(raw_result, key)
            if not isinstance(redacted_result, dict) or not _has_complete_pangram_scores(
                redacted_result
            ):
                return fail_batch("invalid-shape", "Pangram bulk item lacked complete score fields.")
            _, item_findings = evaluate_pangram_payload(redacted_result)
            payloads_by_id[resolved_id] = redacted_result
            findings_by_id[resolved_id] = [
                replace(
                    item,
                    match=_redact_secret(item.match, key),
                    message=_redact_secret(item.message, key),
                )
                for item in item_findings
            ]

    if len(payloads_by_id) != len(normalized):
        return fail_batch("invalid-shape", "Pangram bulk results did not include every item.")

    ordered_payloads = {item["id"]: payloads_by_id[item["id"]] for item in normalized}
    ordered_findings = {item["id"]: findings_by_id[item["id"]] for item in normalized}
    return ordered_payloads, ordered_findings, []


def _cmd_brief(args: argparse.Namespace) -> int:
    voice_dir = Path(args.voice_dir)
    profile = load_json(voice_dir / "voice-profile.json", {})
    exemplars = load_jsonl(voice_dir / "exemplars.jsonl")
    feedback = load_jsonl(voice_dir / "feedback.jsonl")

    surface = args.surface
    surface_cfg = (profile.get("surfaces") or {}).get(surface) or (
        profile.get("surfaces") or {}
    ).get("general", {})

    lines: List[str] = []
    owner = profile.get("owner", "Brendan Eggers")
    lines.append(f"# Voice Brief: {owner} ({surface})")
    if profile.get("summary"):
        lines.append(f"\nCore voice: {profile['summary']}")

    if profile.get("current_status_facts"):
        lines.append("\n## Grounding guardrails (never contradict)")
        for item in profile["current_status_facts"]:
            lines.append(f"- {item}")

    if profile.get("habits"):
        lines.append("\n## Tone & habits")
        for habit in profile["habits"]:
            lines.append(f"- {habit}")

    if surface_cfg:
        lines.append(f"\n## Surface structure ({surface})")
        if surface_cfg.get("structure"):
            lines.append(f"- Structure: {surface_cfg['structure']}")
        if surface_cfg.get("budget"):
            lines.append(f"- Budget: {surface_cfg['budget']}")
        for rule in surface_cfg.get("rules", []):
            lines.append(f"- {rule}")

    avoid = profile.get("avoid") or []
    if avoid:
        lines.append("\n## Custom avoid list")
        for entry in avoid[-15:]:
            phrase = entry.get("phrase", "")
            replace = entry.get("replace", "")
            suffix = f" -> {replace}" if replace else ""
            lines.append(f"- Avoid `{phrase}`{suffix}")

    matching_fb = [
        fb for fb in feedback if fb.get("surface") in (surface, "all", None, "")
    ][-8:]
    if matching_fb:
        lines.append("\n## Recent voice corrections")
        for fb in matching_fb:
            note = fb.get("note") or fb.get("rule") or ""
            if note:
                lines.append(f"- [{fb.get('kind', 'note')}] {note}")

    matched_ex = [ex for ex in exemplars if surface in (ex.get("surfaces") or [ex.get("surface")])]
    if not matched_ex:
        matched_ex = exemplars[: args.limit]
    else:
        matched_ex = matched_ex[-args.limit :]

    if matched_ex:
        lines.append("\n## Voice exemplars (match cadence, never copy facts unless relevant)")
        for ex in matched_ex:
            label = ex.get("label") or ex.get("surface") or "sample"
            note = f" — {ex['note']}" if ex.get("note") else ""
            lines.append(f"\n### {label}{note}")
            lines.append(ex.get("text", "").strip())

    print("\n".join(lines))
    return 0


def _cmd_check(args: argparse.Namespace) -> int:
    voice_dir = Path(args.voice_dir)
    profile = load_json(voice_dir / "voice-profile.json", {})

    if args.text is not None:
        text = args.text
    elif args.file:
        text = Path(args.file).read_text(encoding="utf-8")
    else:
        text = sys.stdin.read()

    if not text.strip():
        print("ERROR: empty input text.", file=sys.stderr)
        return 2

    sources: List[str] = list(args.source or [])
    if args.sources_file:
        sources.append(Path(args.sources_file).read_text(encoding="utf-8"))

    findings = check_text(
        text,
        surface=args.surface,
        sources=sources,
        profile=profile,
        allow_long=args.long,
    )
    pangram_summary: Optional[Dict[str, Any]] = None
    if getattr(args, "pangram", False):
        raw_pangram, pangram_findings = check_pangram(
            text,
            url=getattr(args, "pangram_url", None),
        )
        findings.extend(pangram_findings)
        if isinstance(raw_pangram, dict) and _has_complete_pangram_scores(raw_pangram):
            pangram_summary = {
                "headline": raw_pangram.get("headline"),
                "prediction_short": raw_pangram.get("prediction_short"),
                "fraction_human": raw_pangram.get("fraction_human"),
                "fraction_ai_assisted": raw_pangram.get("fraction_ai_assisted"),
                "fraction_ai": raw_pangram.get("fraction_ai"),
            }
    errors = [f for f in findings if f.severity == "error"]
    warnings = [f for f in findings if f.severity == "warning"]
    failed = bool(errors) or (args.strict and bool(warnings))

    if args.json:
        payload: Dict[str, Any] = {
            "ok": not failed,
            "surface": args.surface,
            "error_count": len(errors),
            "warning_count": len(warnings),
            "findings": [asdict(f) for f in findings],
        }
        if pangram_summary is not None:
            payload["pangram"] = pangram_summary
        print(json.dumps(payload, indent=2, ensure_ascii=False))
    else:
        pangram_note = (
            f" [Pangram human={float(pangram_summary['fraction_human']) * 100:.1f}%]"
            if pangram_summary is not None
            else ""
        )
        if not findings:
            print(f"PASS ({args.surface}): 0 errors, 0 warnings.{pangram_note}")
        else:
            status = "FAIL" if failed else "PASS WITH WARNINGS"
            print(
                f"{status} ({args.surface}): {len(errors)} error(s), {len(warnings)} warning(s){pangram_note}"
            )
            for f in findings:
                tag = "ERROR" if f.severity == "error" else "WARN "
                print(f"  [{tag}] ({f.rule}) {f.message}")

    return 1 if failed else 0


def _load_bulk_inputs(args: argparse.Namespace) -> Tuple[Optional[List[Tuple[str, str]]], Optional[str]]:
    batch: List[Tuple[str, str]] = []
    seen = set()
    for raw_file in args.file or []:
        path = Path(raw_file)
        item_id = path.name
        if item_id in seen:
            item_id = str(path)
        seen.add(item_id)
        batch.append((item_id, path.read_text(encoding="utf-8")))
    if args.jsonl:
        for line_no, raw_line in enumerate(
            Path(args.jsonl).read_text(encoding="utf-8").splitlines(), start=1
        ):
            stripped = raw_line.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError:
                return None, f"Invalid JSON on line {line_no} of {args.jsonl}."
            if (
                not isinstance(obj, dict)
                or not isinstance(obj.get("id"), str)
                or not isinstance(obj.get("text"), str)
            ):
                return None, f"Line {line_no} of {args.jsonl} must have string 'id' and 'text'."
            batch.append((obj["id"], obj["text"]))
    if not batch:
        return None, "Provide at least one --file or --jsonl input."
    return batch, None


def _cmd_bulk(args: argparse.Namespace) -> int:
    voice_dir = Path(args.voice_dir)
    profile = load_json(voice_dir / "voice-profile.json", {})
    batch, err = _load_bulk_inputs(args)
    if err is not None or batch is None:
        print(f"ERROR: {err}", file=sys.stderr)
        return 2

    sources: List[str] = list(args.source or [])
    if args.sources_file:
        sources.append(Path(args.sources_file).read_text(encoding="utf-8"))

    local_by_id: Dict[str, List[Finding]] = {}
    for item_id, text in batch:
        local_by_id[item_id.strip()] = check_text(
            text,
            surface=args.surface,
            sources=sources,
            profile=profile,
            allow_long=args.long,
        )

    pangram_by_id, pangram_findings_by_id, batch_findings = check_pangram_bulk(
        batch,
        url=getattr(args, "pangram_bulk_url", None),
        model=getattr(args, "model", None),
    )

    overall_failed = bool(batch_findings)
    item_reports: List[Dict[str, Any]] = []
    for raw_id, _ in batch:
        clean_id = raw_id.strip()
        combined = list(local_by_id.get(clean_id, [])) + list(
            pangram_findings_by_id.get(clean_id, [])
        )
        errors = [f for f in combined if f.severity == "error"]
        warnings = [f for f in combined if f.severity == "warning"]
        item_failed = bool(errors) or (args.strict and bool(warnings)) or bool(batch_findings)
        if item_failed:
            overall_failed = True
        raw_p = (pangram_by_id or {}).get(clean_id)
        p_summary = (
            {
                "headline": raw_p.get("headline"),
                "prediction_short": raw_p.get("prediction_short"),
                "fraction_human": raw_p.get("fraction_human"),
                "fraction_ai_assisted": raw_p.get("fraction_ai_assisted"),
                "fraction_ai": raw_p.get("fraction_ai"),
            }
            if isinstance(raw_p, dict)
            else None
        )
        item_reports.append(
            {
                "id": clean_id,
                "ok": not item_failed,
                "error_count": len(errors),
                "warning_count": len(warnings),
                "findings": [asdict(f) for f in combined],
                **({"pangram": p_summary} if p_summary is not None else {}),
            }
        )

    if args.json:
        out: Dict[str, Any] = {
            "ok": not overall_failed,
            "surface": args.surface,
            "batch_findings": [asdict(f) for f in batch_findings],
            "items": item_reports,
        }
        print(json.dumps(out, indent=2, ensure_ascii=False))
    else:
        for bf in batch_findings:
            print(f"FAIL [BATCH] ({bf.rule}) {bf.message}")
        for rep in item_reports:
            p_info = rep.get("pangram")
            p_note = (
                f" [Pangram human={float(p_info['fraction_human']) * 100:.1f}%]"
                if isinstance(p_info, dict)
                else ""
            )
            tag = "PASS" if rep["ok"] else "FAIL"
            print(
                f"{tag} ({rep['id']}): {rep['error_count']} error(s), {rep['warning_count']} warning(s){p_note}"
            )
            for f_dict in rep["findings"]:
                sev = "ERROR" if f_dict["severity"] == "error" else "WARN "
                print(f"  [{sev}] ({f_dict['rule']}) {f_dict['message']}")

    return 1 if overall_failed else 0


def _cmd_learn(args: argparse.Namespace) -> int:
    voice_dir = Path(args.voice_dir)
    voice_dir.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if args.kind == "exemplar":
        text = args.text
        if not text and args.file:
            text = Path(args.file).read_text(encoding="utf-8").strip()
        if not text:
            print("ERROR: --text or --file is required for kind=exemplar.", file=sys.stderr)
            return 2
        row = {
            "added_at": now,
            "label": args.label or f"{args.surface} sample",
            "surfaces": [s.strip() for s in args.surface.split(",") if s.strip()],
            "note": args.note or "",
            "text": text.strip(),
        }
        append_jsonl(voice_dir / "exemplars.jsonl", row)
        print(f"Saved exemplar ({row['label']}) to {voice_dir / 'exemplars.jsonl'}")
        return 0

    if args.kind == "avoid":
        if not args.phrase:
            print("ERROR: --phrase is required for kind=avoid.", file=sys.stderr)
            return 2
        profile_path = voice_dir / "voice-profile.json"
        profile = load_json(profile_path, {"owner": "Brendan Eggers", "avoid": []})
        avoid_list = list(profile.get("avoid") or [])
        existing = [e for e in avoid_list if str(e.get("phrase", "")).lower() == args.phrase.lower()]
        entry = {
            "phrase": args.phrase.strip(),
            "replace": (args.replace or "").strip(),
            "reason": (args.note or "").strip(),
            "added_at": now,
        }
        if existing:
            avoid_list = [
                entry if str(e.get("phrase", "")).lower() == args.phrase.lower() else e
                for e in avoid_list
            ]
        else:
            avoid_list.append(entry)
        profile["avoid"] = avoid_list
        profile["updated_at"] = now
        write_json_atomic(profile_path, profile)
        append_jsonl(
            voice_dir / "feedback.jsonl",
            {
                "added_at": now,
                "kind": "avoid",
                "surface": args.surface,
                "phrase": entry["phrase"],
                "replace": entry["replace"],
                "note": f'Avoid "{entry["phrase"]}"'
                + (f' -> "{entry["replace"]}"' if entry["replace"] else "")
                + (f" ({entry['reason']})" if entry["reason"] else ""),
            },
        )
        print(f'Added avoid rule "{entry["phrase"]}" to {profile_path}')
        return 0

    if args.kind == "note":
        note_text = (args.note or args.text or "").strip()
        if not note_text:
            print("ERROR: --note or --text is required for kind=note.", file=sys.stderr)
            return 2
        append_jsonl(
            voice_dir / "feedback.jsonl",
            {
                "added_at": now,
                "kind": "note",
                "surface": args.surface,
                "note": note_text,
            },
        )
        print(f"Logged voice note to {voice_dir / 'feedback.jsonl'}")
        return 0

    print(f"ERROR: unknown kind {args.kind}", file=sys.stderr)
    return 2


def _cmd_stats(args: argparse.Namespace) -> int:
    voice_dir = Path(args.voice_dir)
    profile = load_json(voice_dir / "voice-profile.json", {})
    exemplars = load_jsonl(voice_dir / "exemplars.jsonl")
    feedback = load_jsonl(voice_dir / "feedback.jsonl")
    print(f"Voice directory: {voice_dir}")
    print(f"Owner: {profile.get('owner', '(unset)')}")
    print(f"Updated: {profile.get('updated_at', '(unset)')}")
    print(f"Habits: {len(profile.get('habits') or [])}")
    print(f"Custom avoid rules: {len(profile.get('avoid') or [])}")
    print(f"Exemplars: {len(exemplars)}")
    print(f"Feedback entries: {len(feedback)}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="voice_gate.py",
        description="Deterministic outward-copy gate and voice calibration tool.",
    )
    parser.add_argument(
        "--voice-dir",
        default=str(default_voice_dir()),
        help="Path to persistent voice directory (default: ~/.hermes/voice).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_brief = sub.add_parser("brief", help="Print active voice brief for a surface.")
    p_brief.add_argument("--surface", default="general", choices=SURFACES)
    p_brief.add_argument("--limit", type=int, default=3, help="Max exemplars to include.")
    p_brief.set_defaults(func=_cmd_brief)

    p_check = sub.add_parser("check", help="Check a draft against anti-slop and voice rules.")
    p_check.add_argument("--surface", default="general", choices=SURFACES)
    p_check.add_argument("--text", default=None, help="Inline text to check.")
    p_check.add_argument("--file", default=None, help="File path to read draft from.")
    p_check.add_argument(
        "--source",
        action="append",
        default=[],
        help="Source text whose exact terms are exempt (repeatable).",
    )
    p_check.add_argument("--sources-file", default=None, help="File with source text to exempt.")
    p_check.add_argument("--long", action="store_true", help="Relax short-form length warnings.")
    p_check.add_argument("--strict", action="store_true", help="Exit 1 on warnings too.")
    p_check.add_argument("--json", action="store_true", help="Emit JSON report.")
    p_check.add_argument(
        "--pangram",
        action="store_true",
        help="Require strict 100%% human-written score from Pangram API (reads PANGRAM_API_KEY).",
    )
    p_check.add_argument(
        "--pangram-url",
        default=None,
        help="Optional Pangram endpoint URL override.",
    )
    p_check.set_defaults(func=_cmd_check)

    p_bulk = sub.add_parser(
        "bulk",
        help="Check multiple drafts against anti-slop rules and Pangram's Bulk API.",
    )
    p_bulk.add_argument("--surface", default="resume", choices=SURFACES)
    p_bulk.add_argument(
        "--file",
        action="append",
        default=[],
        help="Draft file path to include in the batch (repeatable).",
    )
    p_bulk.add_argument(
        "--jsonl",
        default=None,
        help='JSONL file of {"id": "...", "text": "..."} items.',
    )
    p_bulk.add_argument(
        "--source",
        action="append",
        default=[],
        help="Source text whose exact terms are exempt (repeatable).",
    )
    p_bulk.add_argument("--sources-file", default=None, help="File with source text to exempt.")
    p_bulk.add_argument("--long", action="store_true", help="Relax short-form length warnings.")
    p_bulk.add_argument("--strict", action="store_true", help="Exit 1 on warnings too.")
    p_bulk.add_argument("--json", action="store_true", help="Emit JSON report.")
    p_bulk.add_argument(
        "--pangram-bulk-url",
        default=None,
        help="Optional Pangram Bulk API URL override.",
    )
    p_bulk.add_argument(
        "--model",
        default=None,
        help="Optional Pangram model override (default: pangram-4.2).",
    )
    p_bulk.set_defaults(func=_cmd_bulk)

    p_learn = sub.add_parser("learn", help="Record an exemplar, custom ban, or voice note.")
    p_learn.add_argument("--kind", required=True, choices=("exemplar", "avoid", "note"))
    p_learn.add_argument("--surface", default="all", help="Surface(s), comma-separated for exemplars.")
    p_learn.add_argument("--label", default="", help="Short label for exemplar.")
    p_learn.add_argument("--text", default="", help="Exemplar or note text.")
    p_learn.add_argument("--file", default="", help="Read exemplar text from file.")
    p_learn.add_argument("--phrase", default="", help="Phrase to avoid (kind=avoid).")
    p_learn.add_argument("--replace", default="", help="Preferred replacement (kind=avoid).")
    p_learn.add_argument("--note", default="", help="Why/context note.")
    p_learn.set_defaults(func=_cmd_learn)

    p_stats = sub.add_parser("stats", help="Show voice profile summary.")
    p_stats.set_defaults(func=_cmd_stats)

    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
