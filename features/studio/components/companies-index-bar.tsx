import { relativeAge } from '@features/studio/components/companies-filters';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { BoardIndex, BoardIndexProblem } from '@repo/jobs/contract/board-index';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { View } from 'react-native';

function problemCopy(
  problem: BoardIndexProblem | undefined,
  refusedReason: string | undefined,
): string {
  if (refusedReason) {
    return refusedReason;
  }
  if (problem === 'no-answer') {
    return 'Some boards did not answer during the last sweep.';
  }
  if (problem === 'unreadable') {
    return 'Some boards returned unreadable listings during the last sweep.';
  }
  return '';
}

function buttonLabel(indexing: boolean, indexedBoards: number): string {
  if (indexing) {
    return 'Indexing…';
  }
  return indexedBoards === 0 ? 'Index live boards' : 'Refresh index';
}

/**
 * Compact directory index coverage bar displaying how many ATS boards and live openings
 * are searchable server-side, paired with a manual trigger to start or refresh indexing.
 */
export function CompaniesIndexBar({
  boardIndex,
  indexedBoards,
  totalOpenings,
  sweOpenings,
  totalBoards,
  indexing,
  refusedReason,
  onStartIndex,
}: {
  readonly boardIndex?: BoardIndex;
  readonly indexedBoards: number;
  readonly totalOpenings: number;
  readonly sweOpenings: number;
  readonly totalBoards: number;
  readonly indexing: boolean;
  readonly refusedReason?: string;
  readonly onStartIndex: () => void;
}) {
  const now = useDisplayClock();
  const issue = problemCopy(boardIndex?.problem, refusedReason);
  const updated = boardIndex?.lastRunAt
    ? ` · Updated ${relativeAge(boardIndex.lastRunAt, now)}`
    : '';

  let summary: string;
  if (indexing) {
    summary = `Indexing live boards… ${indexedBoards.toLocaleString('en-US')} / ${totalBoards.toLocaleString('en-US')} boards · ${totalOpenings.toLocaleString('en-US')} open roles (${sweOpenings.toLocaleString('en-US')} SWE)`;
  } else if (indexedBoards === 0) {
    summary = `0 of ${totalBoards.toLocaleString('en-US')} live ATS boards indexed — index boards to search and filter open roles across every company.`;
  } else {
    summary = `${indexedBoards.toLocaleString('en-US')} / ${totalBoards.toLocaleString('en-US')} boards indexed · ${totalOpenings.toLocaleString('en-US')} open roles (${sweOpenings.toLocaleString('en-US')} SWE)${updated}`;
  }

  return (
    <View className="flex-row flex-wrap items-center justify-between gap-3 rounded-surface border border-line bg-surface px-4 py-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="caption" className="text-pretty tabular-nums">
          {summary}
        </Text>
        {issue ? (
          <Text variant="caption" tone={refusedReason ? 'danger' : 'muted'} className="text-pretty">
            {issue}
          </Text>
        ) : null}
      </View>
      <Button size="compact" disabled={indexing} onPress={onStartIndex}>
        {buttonLabel(indexing, indexedBoards)}
      </Button>
    </View>
  );
}
