import { strongestFirst } from '@repo/jobs/contract/fit-checks';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { basisOf } from '@repo/jobs/contract/resume-grounding';
import type { BankPrompt } from '@repo/jobs/service/fit';
import { fallbackOf } from '@repo/jobs/service/resume';
import type { Grounding, ResumeProfile } from '@repo/jobs/service/resume';

/**
 * Every point of the posting on the resume: the checklist that the writer
 * reads, and the line that code adds for a backed point no kept line
 * answers, so no point the bank backs is left off. See
 * docs/contributing/architecture/owner-gets-a-resume.md.
 */

/**
 * The points of the posting as lines of the question: the backed ones (found
 * in the rating) with their facts, the adjacent ones (unclear) with the facts
 * near them, and the ones the bank does not show. Each fact is its short ID
 * in the prompt, and the bank numbers its newest role first, so the lowest ID
 * is the most recent. A point whose facts the bank no longer holds counts as
 * not shown.
 */
export function pointLinesOf(
  points: ReadonlyArray<FitPoint>,
  bank: Pick<BankPrompt, 'factIdOf'>,
): ReadonlyArray<string> {
  if (points.length === 0) {
    return ['The fit rating lists no points of the posting.'];
  }
  const shortOf = new Map([...bank.factIdOf].map(([short, id]) => [id, short]));
  const shortsOf = (point: FitPoint) =>
    point.factIds
      .flatMap((id) => {
        const short = shortOf.get(id);
        return short === undefined ? [] : [short];
      })
      .toSorted((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const backed: Array<string> = [];
  const adjacent: Array<string> = [];
  const shown: Array<string> = [];
  for (const [at, point] of points.entries()) {
    const shorts = point.status === 'missing' ? [] : shortsOf(point);
    const head = `- P${String(at + 1)} (${point.kind}): ${point.text.replaceAll('\n', ' ')}`;
    if (shorts.length === 0) {
      shown.push(head);
    } else if (point.status === 'found') {
      backed.push(`${head}. Facts: ${shorts.join(', ')}`);
    } else {
      adjacent.push(`${head}. Near facts: ${shorts.join(', ')}`);
    }
  }
  return [
    'The points of the posting, from the fit rating.',
    ...(backed.length > 0
      ? [
          'Backed points. Answer each one with a bullet that cites at least one of its facts:',
          ...backed,
        ]
      : []),
    ...(adjacent.length > 0
      ? ['Adjacent points. The bank shows work near each one, not the point itself:', ...adjacent]
      : []),
    ...(shown.length > 0
      ? ['Points the bank does not show. Write nothing about them:', ...shown]
      : []),
  ];
}

/**
 * The stored lines, and after them a bullet for each backed point that no
 * bullet answers: a point is backed when the rating found it, and a bullet
 * answers it when the bullet cites one of its facts. A Summary line does
 * not count: it sits under no role, and feeds neither Experience nor Skills.
 * The added line is the point's strongest fact that the bank still holds,
 * as the owner wrote it, through the fallback of a refused line, so it
 * states nothing new and needs no check. It is added by the fact, even when
 * another line holds the same sentence from another fact. The writer may
 * skip a point; this makes sure no backed point is left off. An adjacent or
 * missing point gets no line here, and a caller passes no points from a
 * rating whose bank has changed since.
 */
export function coveredLines(
  lines: ReadonlyArray<ResumeLine>,
  points: ReadonlyArray<FitPoint>,
  grounding: Grounding,
  profile: ResumeProfile,
): ReadonlyArray<ResumeLine> {
  const out = [...lines];
  for (const point of points) {
    const cited = new Set(
      out.filter((line) => line.part !== 'Summary').flatMap((line) => line.factIds),
    );
    if (point.status !== 'found' || point.factIds.some((id) => cited.has(id))) {
      continue;
    }
    const factIds = strongestFirst(point.factIds, (id) => grounding.factTexts.get(id));
    const fact = fallbackOf({ part: 'Action', text: '', factIds }, grounding, profile, new Set());
    if (fact) {
      const part = /\p{N}/u.test(fact.text) ? 'Result' : 'Action';
      out.push({ ...fact, part, basis: basisOf(grounding.sourcesOf(fact) ?? []) });
    }
  }
  return out;
}
