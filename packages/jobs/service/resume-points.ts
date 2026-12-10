import { strongestFirst } from '@repo/jobs/contract/fit-checks';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import { resumeLimits } from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { basisOf } from '@repo/jobs/contract/resume-grounding';
import { fallbackOf } from '@repo/jobs/service/resume';
import type { Grounding, ResumeProfile } from '@repo/jobs/service/resume';

/**
 * The last guard of every backed point of the posting: the line that code
 * adds for a backed point no kept bullet answers, so no point the bank backs
 * is left off. The plan (`resume-plan.ts`) gives each backed point a slot
 * already; a slot refused twice falls back to its highest fact, which may
 * not be the point's. See docs/contributing/architecture/owner-gets-a-resume.md.
 */

/** What `coveredLines` may know of the plan. */
export type CoverOptions = {
  /** The facts of the plan's backfill slots: a bullet of these alone may give way to a backed point at the cap. */
  readonly backfill?: ReadonlySet<string>;
  /** The facts that no line may state, such as those of a role marked `omit`. */
  readonly omitted?: ReadonlySet<string>;
};

/**
 * The stored lines, with a bullet for each backed point that no bullet
 * answers: a point is backed when the rating found it, and a bullet answers
 * it when the bullet cites one of its facts. A Summary line does not count:
 * it sits under no role, and feeds neither Experience nor Skills. The added
 * line is the point's strongest fact that the bank still holds and no
 * omitted role keeps, as the owner wrote it, through the fallback of a
 * refused line, so it states nothing new and needs no check. It is added by
 * the fact, even when another line holds the same sentence from another
 * fact. The bullets stay within `resumeLimits.lines`: at the cap, the added
 * line takes the place of the last backfill bullet that answers no point
 * alone, or the point stays open. An adjacent or missing point gets no line
 * here, and a caller passes no points from a rating whose bank has changed
 * since.
 */
export function coveredLines(
  lines: ReadonlyArray<ResumeLine>,
  points: ReadonlyArray<FitPoint>,
  grounding: Grounding,
  profile: ResumeProfile,
  options: CoverOptions = {},
): ReadonlyArray<ResumeLine> {
  const out = [...lines];
  const omitted = options.omitted ?? new Set<string>();
  const backfill = options.backfill ?? new Set<string>();
  const backed = points.flatMap((point) => {
    const ids = point.factIds.filter((id) => !omitted.has(id) && grounding.factTexts.has(id));
    return point.status === 'found' && ids.length > 0 ? [ids] : [];
  });
  const bullets = () => out.filter((line) => line.part !== 'Summary');
  const answered = (ids: ReadonlyArray<string>, without?: ResumeLine) =>
    out.some(
      (line) =>
        line !== without && line.part !== 'Summary' && line.factIds.some((id) => ids.includes(id)),
    );
  /** The last backfill bullet whose leaving opens no backed point. */
  const spare = () =>
    out.findLastIndex(
      (line) =>
        line.part !== 'Summary' &&
        line.factIds.length > 0 &&
        line.factIds.every((id) => backfill.has(id)) &&
        backed.every((ids) => !answered(ids) || answered(ids, line)),
    );
  for (const ids of backed) {
    if (answered(ids)) {
      continue;
    }
    const factIds = strongestFirst(ids, (id) => grounding.factTexts.get(id));
    const fact = fallbackOf({ part: 'Action', text: '', factIds }, grounding, profile, new Set());
    if (!fact) {
      continue;
    }
    const part = /\p{N}/u.test(fact.text) ? 'Result' : 'Action';
    const line: ResumeLine = { ...fact, part, basis: basisOf(grounding.sourcesOf(fact) ?? []) };
    if (bullets().length < resumeLimits.lines) {
      out.push(line);
      continue;
    }
    const at = spare();
    if (at >= 0) {
      out.splice(at, 1);
      out.push(line);
    }
  }
  return out;
}
