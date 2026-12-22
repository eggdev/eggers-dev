import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as PromptGuard from '@repo/jobs/service/prompt-guard';
import type { Grounding } from '@repo/jobs/service/resume';
import type { PlannedSlot } from '@repo/jobs/service/resume-plan';
import * as ResumeSlots from '@repo/jobs/service/resume-slots';

/** Canonical order-independent key for the exact set of facts a bullet cites. */
export const factKeyOf = (ids: ReadonlyArray<string>): string => [...ids].toSorted().join(',');

type SavedResume = {
  readonly state: string;
  readonly lines: ReadonlyArray<ResumeLine>;
};

/**
 * Indexes verified bullets from a ready general resume by their exact fact set.
 * Lines that are refused, pending check, stale against current grounding, or
 * trigger a listing trap term are excluded so targeted runs never inherit them.
 */
export function baselineLinesOf(
  resume: SavedResume | null,
  grounding: Grounding,
  avoidTerms: ReadonlyArray<string> = [],
): ReadonlyMap<string, ResumeLine> {
  const index = new Map<string, ResumeLine>();
  if (resume?.state !== 'ready') {
    return index;
  }
  for (const line of resume.lines) {
    if (
      line.part === 'Summary' ||
      line.refused !== undefined ||
      line.checking ||
      line.factIds.length === 0
    ) {
      continue;
    }
    const text = line.text.trim();
    if (text === '' || text.length > Resume.resumeLimits.line) {
      continue;
    }
    const sources = grounding.sourcesOf(line);
    if (!sources || ResumeGrounding.basisOf(sources) !== line.basis) {
      continue;
    }
    if (avoidTerms.length > 0 && PromptGuard.avoidTermProblem(text, sources, avoidTerms) !== null) {
      continue;
    }
    const key = factKeyOf(line.factIds);
    if (!index.has(key)) {
      index.set(key, line);
    }
  }
  return index;
}

/**
 * Returns the verified baseline bullet when a slot should skip the writer call:
 * always for unchanged anchor/backfill slots, and for point slots whose text
 * already names every posting word the slot holds.
 */
export function reusableBaseline(
  slot: PlannedSlot,
  baselineLines: ReadonlyMap<string, ResumeLine> | undefined,
  vocabulary: ReadonlyArray<string>,
): ResumeLine | undefined {
  const baseline = baselineLines?.get(factKeyOf(slot.factIds));
  if (!baseline) {
    return undefined;
  }
  if (slot.reason !== 'point') {
    return baseline;
  }
  const lower = baseline.text.toLowerCase();
  return ResumeSlots.wordsOf(slot, vocabulary).every((word) => lower.includes(word.toLowerCase()))
    ? baseline
    : undefined;
}
