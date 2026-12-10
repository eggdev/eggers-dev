import type { ResumeLine } from '@repo/jobs/contract/resume';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
import { quotesFact } from '@repo/jobs/contract/resume-grounding';
import { judged, lengthProblem, summarySentencesOf } from '@repo/jobs/service/resume';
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
  'to of in on at by for and the was are its our his her who how all can did has had not out one two any may new per via off set run get put use that this with from into over when then than their them they were have been which while about after before across using used each more most other some such only also very just make made work team teams'.split(
    ' ',
  ),
);

/** Lightweight English suffix stemmer so "coordinating" matches "coordinated" during post-verification narrowing. */
const stemOf = (word: string) => {
  if (word.length <= 4) {
    return word;
  }
  return word.replace(/(?:ating|ated|ings?|ions?|ers?|ied|ies|ed|es|s)$/u, '');
};

const tokensOf = (text: string) =>
  new Set(
    [...text.toLowerCase().matchAll(/\p{L}[\p{L}\p{N}-]{1,}|\p{N}+/gu)]
      .map(([word]) => word)
      .filter((word) => !fillerWords.has(word))
      .map(stemOf)
      .filter((word) => word.length >= 2),
  );

/** Before LLM verification, narrow only exact single-fact quotes so reworded multi-fact syntheses keep all sources for the verifier. */
function quoteNarrowed(draft: Draft, grounding: Grounding): Draft {
  if (draft.part === 'Summary' || draft.factIds.length <= 1) {
    return draft;
  }
  const quoted = draft.factIds.filter((id) => quotesFact(draft.text, [id], grounding.factTexts));
  return quoted.length > 0 ? { ...draft, factIds: quoted } : draft;
}

/**
 * After LLM verification succeeds, narrows a reworded multi-fact bullet's
 * cited IDs to the facts its text actually expresses (updating its sources
 * so server and client `basis` agree), preventing unexpressed facts from
 * falsely crediting point coverage.
 */
export function narrowedVerdict(verdict: Judged, grounding: Grounding): Judged {
  if (verdict.kind !== 'reword') {
    return verdict;
  }
  const { draft } = verdict;
  if (draft.part === 'Summary' || draft.factIds.length <= 1) {
    return verdict;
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
    return restSources === null || claimProblem(draft.text, restSources) !== null;
  });
  let narrowedIds: ReadonlyArray<string> | null = null;
  if (kept.length > 0 && kept.length < draft.factIds.length) {
    narrowedIds = kept;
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
    const singleSources = best ? grounding.sourcesOf({ ...draft, factIds: [best] }) : null;
    if (best && singleSources && claimProblem(draft.text, singleSources) === null) {
      narrowedIds = [best];
    }
  }
  if (!narrowedIds) {
    return verdict;
  }
  const nextDraft: Draft = { ...draft, factIds: narrowedIds };
  const nextSources = grounding.sourcesOf(nextDraft);
  return nextSources ? { ...verdict, draft: nextDraft, sources: nextSources } : verdict;
}

/** The rules of a written line, with the length of a bullet or a summary sentence. */
export function judge(draft: Draft, grounding: Grounding, over: string | null = null): Judged {
  const narrowed = quoteNarrowed(draft, grounding);
  const verdict = judged(narrowed, grounding);
  const checkLength =
    verdict.kind === 'reword' || (narrowed.part === 'Summary' && verdict.kind === 'quote');
  const multiSentence =
    narrowed.part === 'Summary' && summarySentencesOf(narrowed.text).length > 1
      ? 'Each summary entry holds one sentence.'
      : null;
  const long = checkLength
    ? (multiSentence ??
      lengthProblem(narrowed.text, narrowed.part === 'Summary' ? summaryLength : undefined) ??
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
  const kept: Array<ResumeLine> = [];
  let words = 0;
  for (const line of lines) {
    if (
      kept.length >= 2 ||
      summarySentencesOf(line.text).length > 1 ||
      lengthProblem(line.text, summaryLength) !== null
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
