import { relativeAge } from '@features/studio/components/companies-filters';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { matchedOpeningRows } from '@features/studio/components/company-openings-table.model';
import { externalLink, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Badge } from '@repo/design-system/ui/badge';
import type { BadgeVariant } from '@repo/design-system/ui/badge';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { TableCell, TableRow } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import type { IndexedOpening } from '@repo/jobs/contract/board-search';
import { boardOf, postingUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { sizeBandShortLabels } from '@repo/jobs/contract/company-metadata';
import { addJob } from '@repo/jobs/contract/jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

export type EnrichedOpening = IndexedOpening & {
  readonly parsedBoard?: Board;
  readonly studioJobId?: string;
  readonly matchByName?: boolean;
};

const stageVariant: Record<Job['stage'], BadgeVariant> = {
  Found: 'neutral',
  Saved: 'info',
  Applied: 'success',
  Interviewing: 'success',
  Closed: 'outline',
};

function fitBadgeVariant(fit: Fit): BadgeVariant {
  if (fit.recommendation === 'Apply') {
    return 'success';
  }
  return fit.recommendation === 'Maybe' ? 'warning' : 'outline';
}

/** Joins indexed cross-company openings with tracked Studio jobs for stage badges and deduplication. */
export function resolveAvailableJobRows(
  openings: ReadonlyArray<IndexedOpening>,
  allJobs: ReadonlyArray<Job>,
): Array<EnrichedOpening> {
  const withBoard = openings
    .map((item) => ({ item, board: boardOf(item.boardUrl) }))
    .filter((entry): entry is { item: IndexedOpening; board: Board } => Boolean(entry.board));
  const matched = matchedOpeningRows(
    withBoard.map(({ item, board }) => ({ ...item, board })),
    allJobs,
  );
  const byKey = new Map(matched.map((item) => [`${item.boardId}\t${item.id}`, item]));
  return openings.map((opening) => {
    const hit = byKey.get(`${opening.boardId}\t${opening.id}`);
    return hit
      ? {
          ...opening,
          parsedBoard: hit.board,
          studioJobId: hit.studioJobId,
          matchByName: hit.matchByName,
        }
      : { ...opening, parsedBoard: boardOf(opening.boardUrl) };
  });
}

function AvailableJobAction({
  opening,
  job,
  fit,
}: {
  readonly opening: EnrichedOpening;
  readonly job?: Job;
  readonly fit?: Fit;
}) {
  const { ExternalLink } = useStudioRouter();
  const { run, pending, refused } = usePendingCommand(addJob);
  const once = useOnePress();
  const postingHref = webAddressOf(opening.url);

  if (opening.studioJobId) {
    const label = job?.stage ?? (pending ? 'Adding…' : 'In Jobs');
    return (
      <View className="items-end gap-1">
        <View className="flex-row flex-wrap items-center justify-end gap-1.5">
          <Badge variant={job ? stageVariant[job.stage] : 'neutral'} size="sm">
            {label}
          </Badge>
          {fit?.state === 'rated' ? (
            <Badge variant={fitBadgeVariant(fit)} size="sm">
              {`${fit.score}/10`}
            </Badge>
          ) : null}
        </View>
        {postingHref ? (
          <ExternalLink
            href={postingHref}
            className={cn(externalLink, 'h-auto min-h-8 py-1 pointer-coarse:min-h-11')}
          >
            Employer posting
          </ExternalLink>
        ) : null}
      </View>
    );
  }

  const parsed = opening.parsedBoard;
  if (!parsed) {
    return null;
  }
  const add = () => {
    const readUrl = postingUrlOf(parsed, opening.id);
    run({
      company: opening.companyName,
      title: opening.title,
      place: opening.place,
      url: postingHref ?? readUrl,
      readUrl,
      matchByName: opening.matchByName,
      read: true,
    });
  };
  return (
    <View className="items-end gap-1">
      <Button
        size="compact"
        aria-label={`Add to Jobs, ${opening.title} at ${opening.companyName}`}
        disabled={pending}
        onPress={() => once(add)}
      >
        <Text variant="caption" className="font-medium whitespace-nowrap">
          Add to Jobs
        </Text>
      </Button>
      {refused ? (
        <Text role="alert" variant="caption" tone="danger">
          {refused.reason}
        </Text>
      ) : null}
    </View>
  );
}

/** Renders one cross-company opening row in the Available jobs table. */
export function AvailableJobRow({
  opening,
  companyRow,
  softwareOnly,
  now,
  job,
  fit,
}: {
  readonly opening: EnrichedOpening;
  readonly companyRow?: CompanyTableRow;
  readonly softwareOnly: boolean;
  readonly now: number;
  readonly job?: Job;
  readonly fit?: Fit;
}) {
  const { Link, ExternalLink } = useStudioRouter();
  const href = webAddressOf(opening.url);
  const age = relativeAge(opening.postedAt, now);
  const mobileMeta = [
    opening.companyName,
    opening.place.trim(),
    opening.workplace.trim(),
    opening.pay.trim(),
    age === '—' ? '' : age,
  ]
    .filter(Boolean)
    .join(' · ');

  let roleLink = <Text variant="label">{opening.title}</Text>;
  if (opening.studioJobId) {
    roleLink = (
      <Link href={studioPaths.job(opening.studioJobId)}>
        <Text
          variant="label"
          className="font-semibold text-fg underline decoration-line-strong underline-offset-4"
        >
          {opening.title}
        </Text>
      </Link>
    );
  } else if (href) {
    roleLink = (
      <ExternalLink
        href={href}
        className="font-sans text-label font-semibold text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
      >
        {opening.title}
      </ExternalLink>
    );
  }

  return (
    <TableRow>
      <TableCell className="min-w-0">
        <View className="min-w-0 gap-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            {roleLink}
            {opening.isSoftware && !softwareOnly ? (
              <Badge variant="info" size="sm">
                SWE
              </Badge>
            ) : null}
          </View>
          {opening.department ? (
            <Text variant="caption" tone="muted" className="hidden desktop:flex">
              {opening.department}
            </Text>
          ) : null}
          {mobileMeta ? (
            <Text variant="caption" tone="muted" className="text-pretty desktop:hidden">
              {mobileMeta}
            </Text>
          ) : null}
        </View>
      </TableCell>
      <TableCell className="hidden desktop:table-cell">
        <View className="items-start gap-1">
          {companyRow ? (
            <Link href={studioPaths.company(companyRow.company.id)}>
              <Text
                variant="caption"
                className="font-medium text-fg underline decoration-line underline-offset-4"
              >
                {companyRow.company.name}
              </Text>
            </Link>
          ) : (
            <Text variant="caption" className="font-medium">
              {opening.companyName}
            </Text>
          )}
          {companyRow && companyRow.sizeBand !== 'unknown' ? (
            <Badge variant="outline" size="sm">
              {sizeBandShortLabels[companyRow.sizeBand]}
            </Badge>
          ) : null}
        </View>
      </TableCell>
      <TableCell className="hidden desktop:table-cell">
        <View className="flex-row flex-wrap items-center gap-1.5">
          <Text variant="caption">{opening.place.trim() || 'Not specified'}</Text>
          {opening.workplace ? (
            <Badge variant={opening.workplace === 'Remote' ? 'info' : 'outline'} size="sm">
              {opening.workplace}
            </Badge>
          ) : null}
        </View>
      </TableCell>
      <TableCell className="hidden desktop:table-cell">
        <Text variant="caption" tone={opening.pay ? 'default' : 'muted'} className="tabular-nums">
          {opening.pay.trim() || '—'}
        </Text>
      </TableCell>
      <TableCell className="hidden desktop:table-cell">
        <Text variant="caption" tone={age === '—' ? 'muted' : 'default'} className="tabular-nums">
          {age}
        </Text>
      </TableCell>
      <TableCell align="right" className="w-28 whitespace-nowrap">
        <AvailableJobAction opening={opening} job={job} fit={fit} />
      </TableCell>
    </TableRow>
  );
}
