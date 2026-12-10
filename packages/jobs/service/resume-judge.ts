import type { ResumeLine } from '@repo/jobs/contract/resume';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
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
    if ([...words].some((word) => !otherWords.has(word) && lineWords.has(word))) {
      return true;
    }
    const without = draft.factIds.filter((other) => other !== id);
    const restSources = grounding.sourcesOf({ ...draft, factIds: without });
    return restSources === null || claimProblem(draft.text, restSources) !== null;
  });
  return kept.length > 0 && kept.length < draft.factIds.length
    ? { ...draft, factIds: kept }
    : draft;
}

/** The rules of a written line, with the length of a bullet or a summary sentence. */
export function judge(draft: Draft, grounding: Grounding, over: string | null = null): Judged {
  const narrowed = narrowedDraft(draft, grounding);
  const verdict = judged(narrowed, grounding);
  const checkLength =
    verdict.kind === 'reword' || (narrowed.part === 'Summary' && verdict.kind === 'quote');
  const long = checkLength
    ? (lengthProblem(narrowed.text, narrowed.part === 'Summary' ? summaryLength : undefined) ??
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

/** Keeps summary lines within the 45-word whole-summary cap, including profile fallbacks. */
export function capSummaryWords(lines: ReadonlyArray<ResumeLine>): ReadonlyArray<ResumeLine> {
  const kept: Array<ResumeLine> = [];
  let words = 0;
  for (const line of lines) {
    const count = wordCount(line.text);
    if (words + count > summaryWords) {
      continue;
    }
    words += count;
    kept.push(line);
  }
  return kept;
}
