import { groundingFrom } from '@features/studio/components/resume-export';
import type { ResumeSources } from '@features/studio/components/resume-export';
import type { Resume } from '@repo/jobs/contract/resume';
import { groundedLine } from '@repo/jobs/contract/resume-grounding';

type Line = Resume['lines'][number];

/** "1 line is" or "3 lines are", as the screen counts the hidden lines. */
export const hiddenLinesLabel = (count: number) =>
  count === 1 ? '1 line is' : `${String(count)} lines are`;

/**
 * How many lines the current bank no longer supports, so the screen can say
 * so: a refresh of the agent stats keeps the bank's mark, so a reworded line
 * about a stats fact can hide with no other sign. A Learning line and a line
 * still checking do not count.
 */
export function hiddenLinesOf(lines: ReadonlyArray<Line>, sources: ResumeSources): number {
  const grounding = groundingFrom(sources);
  return lines.filter(
    (line) => line.part !== 'Learning' && !line.checking && !groundedLine(line, grounding),
  ).length;
}
