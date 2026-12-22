import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeClaims from '@repo/jobs/contract/resume-claims';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as PromptGuard from '@repo/jobs/service/prompt-guard';
import * as Resume from '@repo/jobs/service/resume';
import type { Draft, Grounding, Judged } from '@repo/jobs/service/resume';

/**
 * Pure draft-judging helpers for a resume run: narrowing a multi-fact bullet
 * to the facts its text actually expresses, enforcing bullet and summary
 * length limits, and capping the whole summary at 45 words.
 */

/** The length of a summary sentence, and of the whole summary. */
const summaryLength = { words: 30, characters: 220 } as const;
const summaryWords = 45;

/** Words too common to prove that a reworded bullet expresses a second fact. */
const fillerWords = new Set(
  'to of in on at by for and the was are be its our his her who how all can did has had not out one two any may new per via off set run get put use that this with from into over when then than their them they were have been which while about after before across using used each more most other some such only also very just make made work team teams'.split(
    ' ',
  ),
);

/**
 * Lightweight English suffix stemmer so inflections like "coordinating" and
 * "coordinated" share a stem without collapsing short words ("beating" -> "be").
 */
const stemOf = (word: string) => {
  if (word.length <= 4) {
    return word;
  }
  const verb = word.replace(/(?:ating|ated)$/u, '');
  if (verb !== word && verb.length >= 3) {
    return verb;
  }
  const stem = word.replace(/(?:ings?|ions?|ers?|ied|ies|ed|es|s)$/u, '');
  return stem.length >= 3 ? stem : word;
};

const tokensOf = (text: string) =>
  new Set(
    [...text.toLowerCase().matchAll(/\p{L}[\p{L}\p{N}-]{1,}|\p{N}+/gu)]
      .map(([word]) => word)
      .filter((word) => !fillerWords.has(word))
      .map(stemOf)
      .filter((word) => word.length >= 3 && !fillerWords.has(word)),
  );

/** Restores dropped facts in order if removing several together drops a shared claim. */
function completeCitations(
  draft: Draft,
  candidate: ReadonlyArray<string>,
  grounding: Grounding,
): ReadonlyArray<string> {
  const chosen = [...candidate];
  const valid = (factIds: ReadonlyArray<string>) => {
    const sources = grounding.sourcesOf({ ...draft, factIds });
    return sources !== null && ResumeClaims.claimProblem(draft.text, sources) === null;
  };
  if (valid(chosen)) {
    return chosen;
  }
  for (const id of draft.factIds) {
    if (chosen.includes(id)) {
      continue;
    }
    chosen.push(id);
    if (valid(chosen)) {
      return draft.factIds.filter((factId) => chosen.includes(factId));
    }
  }
  return draft.factIds;
}

/**
 * Narrows a multi-fact bullet's cited IDs to the facts its text actually
 * expresses before LLM verification, so the verifier always checks the exact
 * stored sources and an unexpressed fact never credits point coverage.
 */
function narrowedDraft(draft: Draft, grounding: Grounding): Draft {
  if (draft.part === 'Summary' || draft.factIds.length <= 1) {
    return draft;
  }
  const quoted = draft.factIds.filter((id) =>
    ResumeGrounding.quotesFact(draft.text, [id], grounding.factTexts),
  );
  if (quoted.length > 0) {
    return { ...draft, factIds: quoted };
  }
  const lineWords = tokensOf(draft.text);
  const factWords = new Map(
    draft.factIds.map((id) => [id, tokensOf(grounding.factTexts.get(id) ?? '')]),
  );
  const kept = draft.factIds.filter((id) => {
    const words = factWords.get(id) ?? new Set<string>();
    const otherWords = new Set(
      draft.factIds
        .filter((other) => other !== id)
        .flatMap((other) => [...(factWords.get(other) ?? [])]),
    );
    const unique = [...words].filter((word) => !otherWords.has(word));
    const uniqueHits = unique.filter((word) => lineWords.has(word)).length;
    const multiUniqueHit = uniqueHits >= 2;
    const fullFactHit =
      uniqueHits >= 1 && words.size > 0 && [...words].every((word) => lineWords.has(word));
    if (multiUniqueHit || fullFactHit) {
      return true;
    }
    const without = draft.factIds.filter((other) => other !== id);
    const restSources = grounding.sourcesOf({ ...draft, factIds: without });
    return restSources === null || ResumeClaims.claimProblem(draft.text, restSources) !== null;
  });
  let candidate: ReadonlyArray<string> | null = null;
  if (kept.length > 0 && kept.length < draft.factIds.length) {
    candidate = kept;
  } else if (kept.length === 0) {
    // No distinguishing stem matched: keep only the single best-overlapping fact so a paraphrase
    // of shared words never falsely credits an unmentioned second fact for point coverage.
    let best = draft.factIds[0];
    let bestScore = -1;
    for (const id of draft.factIds) {
      const words = factWords.get(id) ?? new Set<string>();
      const hits = [...words].filter((word) => lineWords.has(word)).length;
      const score = hits / Math.max(1, words.size);
      if (score > bestScore) {
        best = id;
        bestScore = score;
      }
    }
    if (best) {
      candidate = [best];
    }
  }
  if (!candidate) {
    return draft;
  }
  const complete = completeCitations(draft, candidate, grounding);
  return complete.length < draft.factIds.length ? { ...draft, factIds: complete } : draft;
}

/** The rules of a written line, with the length of a bullet or a summary sentence. */
export function judge(
  draft: Draft,
  grounding: Grounding,
  over: string | null = null,
  avoidTerms: ReadonlyArray<string> = [],
): Judged {
  const narrowed = narrowedDraft(draft, grounding);
  const verdict = Resume.judged(narrowed, grounding);
  if (verdict.kind !== 'refused' && avoidTerms.length > 0) {
    const trapped = PromptGuard.avoidTermProblem(narrowed.text, verdict.sources, avoidTerms);
    if (trapped) {
      return { draft: narrowed, kind: 'refused', reason: trapped };
    }
  }
  const checkLength =
    verdict.kind === 'reword' || (narrowed.part === 'Summary' && verdict.kind === 'quote');
  const multiSentence =
    narrowed.part === 'Summary' && Resume.summarySentencesOf(narrowed.text).length > 1
      ? 'Each summary entry holds one sentence.'
      : null;
  const long = checkLength
    ? (multiSentence ??
      Resume.lengthProblem(
        narrowed.text,
        narrowed.part === 'Summary' ? summaryLength : undefined,
      ) ??
      over)
    : null;
  return long ? { draft: narrowed, kind: 'refused', reason: long } : verdict;
}

export const wordCount = (text: string) => text.split(/\s+/u).filter(Boolean).length;

/** Why each summary sentence runs past the 45 words of the whole summary, counting `before` words already kept. */
export function pastSummary(
  drafts: ReadonlyArray<Draft>,
  before = 0,
): ReadonlyArray<string | null> {
  let words = before;
  return drafts.map((draft) => {
    words += wordCount(draft.text);
    return words > summaryWords
      ? `The summary runs to ${String(words)} words, past the ${String(summaryWords)} of both sentences.`
      : null;
  });
}

/** Keeps summary lines within per-sentence and 45-word aggregate caps, including profile fallbacks. */
export function capSummaryWords(lines: ReadonlyArray<ResumeLine>): ReadonlyArray<ResumeLine> {
  const kept: ResumeLine[] = [];
  let words = 0;
  for (const line of lines) {
    if (
      kept.length >= 2 ||
      Resume.summarySentencesOf(line.text).length > 1 ||
      Resume.lengthProblem(line.text, summaryLength) !== null
    ) {
      continue;
    }
    const count = wordCount(line.text);
    if (words + count > summaryWords) {
      continue;
    }
    words += count;
    kept.push(line);
  }
  return kept;
}
