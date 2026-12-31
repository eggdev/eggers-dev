---
name: outward-voice
description: "Draft, revise, and gate outward copy and resumes in Brendan's real voice with deterministic anti-slop rules and strict 100% human-written Pangram checks."
version: 1.1.0
author: Brendan Eggers (@eggdev)
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [writing, voice, outward-copy, anti-slop, outreach, communication, resume, pangram]
    related_skills: [resume-writing, emil-unslop-writing]
---

# Outward Voice Skill

Draft, revise, and deterministically gate any outward-facing text written as Brendan Eggers so it carries his real cadence, passes deterministic anti-slop gates, and outputs as 100% human-written under Pangram scrutiny. This skill covers outward prose (resumes, emails, DMs, X posts, LinkedIn, hiring-manager notes, cover letters, bios, pitches, and interview prep copy); do not invoke it for terse internal ops replies.

## When to Use

Load this skill whenever drafting, editing, or reviewing outward text meant for another person or a public surface:
- Main (`general`) or job-targeted resume summaries and experience bullets (which must output as strictly 100% human-written)
- Cold or warm outreach emails, recruiter replies, DMs, and hiring-manager notes
- X posts, replies, threads, LinkedIn posts/bios, and public site copy
- Cover letters, interview prep answers, and product pitches
- Any time Brendan says a draft "sounds like AI", "doesn't sound like me", or gives a voice correction to remember

## Prerequisites

- Python 3.11+ (the bundled `scripts/voice_gate.py` uses stdlib only).
- Persistent voice state in `~/.hermes/voice/` (`voice-profile.json`, `exemplars.jsonl`, `feedback.jsonl`) when available locally.
- `PANGRAM_API_KEY` in environment (e.g. via `op-env-run cheef-ops -- ...`) when running `--pangram` verification for the strict 100% human-written rule.
- `eggers-dev` MCP (`get_profile`, `get_bank`, `get_resume`) when copy cites Brendan's work history, projects, metrics, or dates. Never guess career facts when the bank can verify them.

## How to Run

Run from the repository root using `.agents/skills/outward-voice/scripts/voice_gate.py` (or `~/.hermes/skills/outward-voice/scripts/voice_gate.py` inside Hermes):

```bash
# 1. Load active voice brief + surface rules + matching exemplars
python3 .agents/skills/outward-voice/scripts/voice_gate.py brief --surface resume

# 2. Gate the draft deterministically (+ --pangram for strict 100% human-written verification)
python3 .agents/skills/outward-voice/scripts/voice_gate.py check --surface resume --pangram --file draft.txt

# 2b. Or batch-verify multiple resumes/drafts at once via Pangram's Bulk API
python3 .agents/skills/outward-voice/scripts/voice_gate.py bulk --surface resume --strict --file general.txt --file targeted.txt

# 3. Persist any voice correction or new exemplar Brendan gives you
python3 .agents/skills/outward-voice/scripts/voice_gate.py learn --kind avoid --phrase "circle back" --replace "follow up" --note "too corporate"
```

Supported `--surface` values: `resume`, `resume-bullet`, `resume-summary`, `email`, `dm`, `x-post`, `linkedin`, `hiring-manager-note`, `cover-letter`, `bio`, `pitch`, `public-chat`, `prep-answer`, `general`.

## Procedure

Walk these five steps in order on every outward draft. Never skip step 4; prompt instructions alone drift on local models, while the deterministic gate catches survivors every run.

### Step 1: Load voice state and ground facts
1. Run `voice_gate.py brief --surface <surface>` via `terminal` to load current habits, custom avoid rules, recent feedback, and matching exemplars.
2. If the copy mentions jobs, projects, scale, metrics, or dates, check `eggers-dev` MCP (`get_profile` / `get_bank`) first. Never invent a number, title, employer, or date. Always keep Bar Savvy current (Aug 2023-Present) and LV Collective past tense (Oct 2024-Dec 2026).
3. If the copy claims a feature was built (e.g. a Hermes-built tool), verify it first: merged PR or live URL. Never present an unbuilt or in-review feature as built; describe it as in progress or omit it.

### Step 2: Pick the communication structure
Choose structure from the surface before writing sentence 1 (full rewrite pairs in `references/surfaces-and-patterns.md`):
- **Email / DM / Hiring-manager note:** `What -> So What -> Now What`. Open with the specific problem or shared context (what), follow with the concrete mechanism and verified number (so what), close with one plain low-friction next step (now what).
- **X post / Pitch:** Hook first (concrete result, observation, or contradiction), 1-2 specific details, clean landing. Zero hashtags, zero decorative emojis, zero engagement bait.
- **LinkedIn / Bio:** Primacy-Recency. Lead lines 1-3 (above the fold) with the strongest current anchor and outcome, back with at most 3 concrete proof pillars (never 3-adjective padding), end on a plain closing sentence (never a bullet or heading).
- **Cover letter:** Start with a real personal hook or concrete experience, pair with 2-3 verified parallels, close plainly. Preserve dry warmth and candid parentheticals rather than smoothing them into corporate prose.
- **Resume (`resume`, `resume-bullet`, `resume-summary`):** Action-first, zero first-person pronouns, exact verified numbers; summary must be one continuous line (`<= 360` chars, `<= 45` words). Vary bullet lengths naturally (mix crisp 9-14 word single-clause bullets with 16-26 word mechanism+outcome lines), drop stacked participial `-ing` tail clauses (`", serving..."`, `", supporting..."`, `", creating..."`), avoid repeating `"across"` across sibling bullets, and verify 100% human-written output (`fraction_human == 1.0`) with `--pangram`.

### Step 3: Draft in Brendan's voice
Apply these rules while drafting (each exists because LLMs default to the opposite):
- **Concrete over adjectives:** Name what broke, what shipped, and the exact number. Adjectives ("robust", "seamless", "passionate") signal missing evidence.
- **Never claim soft skills:** Never write "low ego", "great communicator", or "team player". Show the behavior (dropped own prototype when data disagreed, shipped CI/lint gates, credited the team).
- **Zero em-dash pauses:** Use periods or commas. Em dashes in short outward prose are one of the highest-signal AI watermarks.
- **Zero stock rhetoric:** Cut "Not just X, but Y", trailing `-ing` commentary (", highlighting..."), throat-clearing ("Here's the thing", "I am excited to"), and chatbot residue ("I hope this helps!", "Let me know if you have any questions!").
- **Add human pulse:** Stripping tells alone creates sterile text, which is its own tell. Vary sentence length (short beats next to longer explanations), keep a genuine reaction or honest aside where it fits, and repeat the clear noun instead of cycling synonyms.

### Step 4: Run the deterministic gate (max 2 repair passes)
1. Pipe or pass the draft to `voice_gate.py check --surface <surface>` via `terminal`. Pass `--source "<quoted text>"` if the draft intentionally quotes a term from a job posting or message so valid terminology is not flagged.
2. If exit code is `1` (blocking errors) or warnings point to real slop (inline bold lists, 3-adjective padding, flat rhythm), rewrite **only** the flagged spans while preserving all verified facts and Brendan's cadence, then re-run `voice_gate.py check`.
3. Stop after 2 repair passes. Never output a draft that still fails `voice_gate.py check` with exit code `1` unless Brendan explicitly asked to keep a quoted phrase.

### Step 5: Final human check and handoff
Read the clean draft once and ask: "Which sentence here would make a sharp reader suspect a model wrote it?" Fix any sterile or overly symmetrical line, then show the clean copy ready to send or paste. Never send emails or post publicly without Brendan's explicit approval (one-way door).

## Voice Calibration Loop

Make Brendan's voice sharper every week instead of resetting each conversation:
- **When Brendan says "I wouldn't say X, I'd say Y":** Run `voice_gate.py learn --kind avoid --phrase "X" --replace "Y" --note "<why>"`. The gate enforces it immediately on all future drafts.
- **When Brendan writes a strong email/post/letter himself or heavily edits your draft into his voice:** Ask `[Y/N] Save this to your voice exemplars?` (or save immediately if he asks to learn from it) via `voice_gate.py learn --kind exemplar --surface <surfaces> --label "<short label>" --text "..."`.
- **When Brendan states a standing nuance (audience, tone shift, topic constraint):** Record it with `voice_gate.py learn --kind note --surface <surface> --note "..."`.

## Pitfalls

- **Sterile over-editing:** Removing every tell without keeping Brendan's rhythm or candor produces lifeless brochure copy. Keep at least one concrete detail or natural beat from his real exemplars.
- **Prompt drift without running the script:** Never eyeball-check a draft and declare it clean; always run `voice_gate.py check`.
- **Breaking facts during rewrite:** Rewrites must keep exact numbers, dates, and active/past-tense boundaries intact (Bar Savvy active; LV Collective Oct 2024-Dec 2026).
- **Skipping `--source` on quoted terms:** If replying to a posting that uses a banned word as a product/process name, pass `--source` so the gate exempts the exact quote without weakening the rule.

## Verification

Confirm the voice tool and state are healthy:

```bash
python3 .agents/skills/outward-voice/scripts/voice_gate.py stats
python3 -m unittest discover -s .agents/skills/outward-voice/scripts -p "test_*.py"
```
