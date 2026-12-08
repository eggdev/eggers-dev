import { groundingFrom } from '@features/studio/components/resume-export';
import type { ResumeSources } from '@features/studio/components/resume-export';
import { Text } from '@repo/design-system/ui/text';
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

/**
 * Why the resume shows fewer lines than it holds: the count of the lines its
 * facts no longer support, or, with none hidden, that the bank changed.
 */
export function HiddenLinesNotice({
  hidden,
  bankChanged,
}: {
  readonly hidden: number;
  readonly bankChanged: boolean;
}) {
  if (hidden > 0) {
    return (
      <Text role="status" variant="caption" tone="muted">
        {`${hiddenLinesLabel(hidden)} hidden because their facts changed. Write the resume again to use the current bank.`}
      </Text>
    );
  }
  return bankChanged ? (
    <Text role="status" variant="caption" tone="muted">
      Your bank changed since this resume. Lines it no longer supports are hidden. Write the resume
      again to use the current bank.
    </Text>
  ) : null;
}
