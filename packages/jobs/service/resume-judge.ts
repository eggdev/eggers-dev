import type { ResumeLine } from '@repo/jobs/contract/resume';
import { claimProblem, normalized } from '@repo/jobs/contract/resume-claims';
import { quotesFact } from '@repo/jobs/contract/resume-grounding';
import { judged, lengthProblem } from '@repo/jobs/service/resume';
import type { Draft, Grounding, Judged } from '@repo/jobs/service/resume';

/**
 * Pure draft-judging helpers for a resume run: narrowing a multi-fact bullet
 * to the facts its text actually expresses, enforcing bullet and summary
 * length limits, and capping the whole summary at 45 words.
 */

/** The length of a summary sentence, and of the whole summary. */
const summaryLength = { words: 30, characters: 220 } as const;
const summaryWords = 45;

/** Strict sentence counter for Summary caps (does not merge boundaries after `Inc.`). */
const summarySegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const summarySentenceCount = (text: string) =>
  [...summarySegmenter.segment(normalized(text))].filter((part) => part.segment.trim().length > 0)
    .length;

/** Words too common to prove that a reworded bullet expresses a second fact. */
const fillerWords = new Set(
  'to of in on at by for and the was are its our his her who how all can did has had not out one two any may new per via off set run get put use that this with from into over when then than their them they were have been which while about after before across using used each more most other some such only also very just make made work team teams'.split(
    ' ',
  ),
);

const tokensOf = (text: string) =>
  new Set(
    [...text.toLowerCase().matchAll(/\p{L}[\p{L}\p{N}-]{1,}|\p{N}+/gu)]
      .map(([word]) => word)
      .filter((word) => !fillerWords.has(word)),
  );

/**
 * Narrows a multi-fact bullet's cited IDs to the facts its text actually
 * expresses, so quoting or rewording only one fact of a cluster never
 * credits an unexpressed fact for point coverage.
 */
function narrowedDraft(draft: Draft, grounding: Grounding): Draft {
  if (draft.part === 'Summary' || draft.factIds.length <= 1) {
    return draft;
  }
  const quoted = draft.factIds.filter((id) => quotesFact(draft.text, [id], grounding.factTexts));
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
    const needed = Math.min(unique.length, Math.max(2, Math.ceil(unique.length / 2)));
    if (unique.length > 0 && uniqueHits >= needed) {
      return true;
    }
    const without = draft.factIds.filter((other) => other !== id);
    const restSources = grounding.sourcesOf({ ...draft, factIds: without });
    return restSources === null || claimProblem(draft.text, restSources) !== null;
  });
  if (kept.length > 0 && kept.length < draft.factIds.length) {
    return { ...draft, factIds: kept };
  }
  if (kept.length === 0) {
    // No distinguishing token matched: keep only the single best-overlapping fact so a paraphrase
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
      return { ...draft, factIds: [best] };
    }
  }
  return draft;
}

/** The rules of a written line, with the length of a bullet or a summary sentence. */
export function judge(draft: Draft, grounding: Grounding, over: string | null = null): Judged {
  const narrowed = narrowedDraft(draft, grounding);
  const verdict = judged(narrowed, grounding);
  const checkLength =
    verdict.kind === 'reword' || (narrowed.part === 'Summary' && verdict.kind === 'quote');
  const multiSentence =
    narrowed.part === 'Summary' && summarySentenceCount(narrowed.text) > 1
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
      summarySentenceCount(line.text) > 1 ||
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
