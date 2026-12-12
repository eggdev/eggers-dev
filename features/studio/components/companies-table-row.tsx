import { relativeAge } from '@features/studio/components/companies-filters';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { CompaniesNestedJobs } from '@features/studio/components/companies-nested-jobs';
import type { BoardLoadState } from '@features/studio/components/companies-nested-jobs';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Badge } from '@repo/design-system/ui/badge';
import type { BadgeVariant } from '@repo/design-system/ui/badge';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { TableCell, TableExpandedRow, TableRow } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import type { CompanyMatchSample } from '@repo/jobs/contract/board-search';
import { sizeBandShortLabels } from '@repo/jobs/contract/company-metadata';
import { addCompany, removeCompany } from '@repo/jobs/contract/jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

const compactCount = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const sizeVariant: Record<CompanyTableRow['sizeBand'], BadgeVariant> = {
  startup: 'info',
  growth: 'success',
  midsize: 'neutral',
  enterprise: 'neutral',
  unknown: 'outline',
};

const stageVariants: Record<Exclude<CompanyTableRow['activeStage'], ''>, BadgeVariant> = {
  Interviewing: 'success',
  Applied: 'success',
  Saved: 'info',
  Found: 'neutral',
  Closed: 'outline',
};

const fitVariants: Record<string, BadgeVariant> = { Apply: 'success', Maybe: 'warning' };

function fitBadge(bestFit: Fit | undefined, activeStage: CompanyTableRow['activeStage']) {
  if (bestFit?.state === 'rated') {
    return {
      variant: fitVariants[bestFit.recommendation] ?? 'outline',
      label: bestFit.recommendation
        ? `${bestFit.score}/10 ${bestFit.recommendation}`
        : `${bestFit.score}/10`,
    };
  }
  return activeStage && activeStage !== 'Closed'
    ? { variant: stageVariants[activeStage], label: activeStage }
    : null;
}

function rolesSummary(row: CompanyTableRow): { primary: string; secondary: string } {
  if (row.matchingOpenings !== undefined) {
    return {
      primary: `${row.matchingOpenings.toLocaleString('en-US')} matching`,
      secondary:
        row.totalOpenings === null ? '' : `${row.totalOpenings.toLocaleString('en-US')} total`,
    };
  }
  if (row.sweOpenings !== null && row.totalOpenings !== null) {
    return {
      primary: `${row.sweOpenings.toLocaleString('en-US')} SWE`,
      secondary: `${row.totalOpenings.toLocaleString('en-US')} open`,
    };
  }
  if (row.totalOpenings !== null) {
    return {
      primary: `${row.totalOpenings.toLocaleString('en-US')} open`,
      secondary: row.company.board?.provider ?? '',
    };
  }
  if (row.trackedCount > 0) {
    return {
      primary: `${row.trackedCount} in Jobs`,
      secondary: row.company.board?.provider ?? '',
    };
  }
  return {
    primary: row.company.board?.provider ?? (row.company.careers ? 'Careers' : 'No feed'),
    secondary: row.isLiveBoard ? 'Expand to load' : '',
  };
}

function WatchCell({ row }: { readonly row: CompanyTableRow }) {
  const { ExternalLink } = useStudioRouter();
  const { company } = row;
  const add = useCommand(addCompany);
  const remove = useCommand(removeCompany);
  const watchRecord = company.watch;
  if (watchRecord) {
    return (
      <Button
        size="compact"
        aria-label={`Stop watching ${company.name}`}
        aria-pressed
        onPress={() => remove({ id: watchRecord.id })}
      >
        <Icon name="check" className="text-success-fg" />
        <Text variant="caption" className="font-medium">
          Watching
        </Text>
      </Button>
    );
  }
  if (company.watched) {
    return (
      <Badge variant="success" dot>
        Watching
      </Badge>
    );
  }
  const { board } = company;
  if (row.isLiveBoard && board) {
    return (
      <Button
        size="compact"
        aria-label={`Watch ${company.name}`}
        onPress={() => add({ name: company.name, boardUrl: board.url })}
      >
        <Icon name="plus" className="text-fg-muted" />
        <Text variant="caption" className="font-medium">
          Watch
        </Text>
      </Button>
    );
  }
  const href = webAddressOf(board?.url || company.careers);
  if (href) {
    return (
      <ExternalLink
        href={href}
        className="inline-flex min-h-8 items-center rounded-control px-1.5 font-sans text-caption font-medium text-fg-muted underline decoration-line-strong underline-offset-4 hover:text-fg pointer-coarse:min-h-11"
      >
        {board ? board.provider : 'Careers'}
      </ExternalLink>
    );
  }
  return (
    <Text variant="caption" tone="subtle">
      —
    </Text>
  );
}

function MatchingSamplesPreview({
  row,
  samples,
  onExpand,
}: {
  readonly row: CompanyTableRow;
  readonly samples: ReadonlyArray<CompanyMatchSample>;
  readonly onExpand: (row: CompanyTableRow) => void;
}) {
  const { ExternalLink } = useStudioRouter();
  const shown = samples.slice(0, 3);
  const remaining = Math.max(0, (row.matchingOpenings ?? shown.length) - shown.length);
  return (
    <View className="mt-1 gap-1 border-l-2 border-line pl-2.5">
      {shown.map((sample) => {
        const href = webAddressOf(sample.url);
        const detail = [sample.workplace || sample.place, sample.pay].filter(Boolean).join(' · ');
        return (
          <View key={sample.id} className="flex-row flex-wrap items-baseline gap-1.5">
            {href ? (
              <ExternalLink
                href={href}
                className="font-sans text-caption font-medium text-fg underline decoration-line underline-offset-2 hover:decoration-fg"
              >
                {sample.title}
              </ExternalLink>
            ) : (
              <Text variant="caption" className="font-medium">
                {sample.title}
              </Text>
            )}
            {detail ? (
              <Text variant="caption" tone="muted">
                {detail}
              </Text>
            ) : null}
          </View>
        );
      })}
      {remaining > 0 ? (
        <View className="items-start pt-0.5">
          <Button size="compact" onPress={() => onExpand(row)}>
            {`+${remaining} more`}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function MobileRowBadges({
  row,
  rolesPrimary,
  age,
  fit,
}: {
  readonly row: CompanyTableRow;
  readonly rolesPrimary: string;
  readonly age: string;
  readonly fit: ReturnType<typeof fitBadge>;
}) {
  return (
    <View className="flex-row flex-wrap items-center gap-1.5 pt-0.5 desktop:hidden">
      <Badge variant={sizeVariant[row.sizeBand]} size="sm">
        {row.employees
          ? `${sizeBandShortLabels[row.sizeBand]} · ${compactCount.format(row.employees)}`
          : sizeBandShortLabels[row.sizeBand]}
      </Badge>
      <Badge variant="outline" size="sm">
        {rolesPrimary}
      </Badge>
      {age === '—' ? null : (
        <Badge variant="info" size="sm">
          {age}
        </Badge>
      )}
      {fit ? (
        <Badge variant={fit.variant} size="sm">
          {fit.label}
        </Badge>
      ) : null}
    </View>
  );
}

/**
 * Renders one company row in the Companies data table together with its expandable nested jobs drawer.
 */
export function CompanyDirectoryRow({
  row,
  now,
  expanded,
  boardState,
  defaultSoftwareOnly,
  initialRoleQuery,
  onToggleExpand,
  onRefreshBoard,
  allJobs,
}: {
  readonly row: CompanyTableRow;
  readonly now: number;
  readonly expanded: boolean;
  readonly boardState: BoardLoadState;
  readonly defaultSoftwareOnly: boolean;
  readonly initialRoleQuery?: string;
  readonly onToggleExpand: (row: CompanyTableRow) => void;
  readonly onRefreshBoard: (row: CompanyTableRow) => void;
  readonly allJobs: ReadonlyArray<Job>;
}) {
  const { Link } = useStudioRouter();
  const { company } = row;
  const roles = rolesSummary(row);
  const fit = fitBadge(row.bestFit, row.activeStage);
  const age = relativeAge(row.matchingNewestAt || row.newestSweAt, now);
  const contextLine = [company.domain, row.headquarters, row.sector].filter(Boolean).join(' · ');

  return (
    <>
      <TableRow selected={expanded}>
        <TableCell className="min-w-0">
          <View className="flex-row items-start gap-2">
            <Button
              size="icon"
              aria-expanded={expanded}
              aria-label={
                expanded ? `Collapse jobs for ${company.name}` : `Expand jobs for ${company.name}`
              }
              onPress={() => onToggleExpand(row)}
            >
              <Icon
                name={expanded ? 'chevron-down' : 'chevron-right'}
                className={expanded ? 'text-fg' : 'text-fg-muted'}
              />
            </Button>
            <View className="min-h-10 min-w-0 flex-1 gap-1 pt-0.5">
              <View className="flex-row flex-wrap items-center gap-1.5">
                <Link href={studioPaths.company(company.id)}>
                  <Text
                    variant="label"
                    className={cn(
                      'font-semibold text-fg underline decoration-line underline-offset-4',
                    )}
                  >
                    {company.name}
                  </Text>
                </Link>
              </View>
              {contextLine ? (
                <Text variant="caption" tone="muted" className="text-pretty">
                  {contextLine}
                </Text>
              ) : null}
              {!expanded && row.sampleOpenings && row.sampleOpenings.length > 0 ? (
                <MatchingSamplesPreview
                  row={row}
                  samples={row.sampleOpenings}
                  onExpand={onToggleExpand}
                />
              ) : null}
              <MobileRowBadges row={row} rolesPrimary={roles.primary} age={age} fit={fit} />
            </View>
          </View>
        </TableCell>
        <TableCell className="hidden desktop:table-cell">
          <View className="items-start gap-1">
            <Badge variant={sizeVariant[row.sizeBand]} size="sm">
              {sizeBandShortLabels[row.sizeBand]}
            </Badge>
            {row.employees ? (
              <Text variant="caption" tone="muted" className="tabular-nums">
                {`${row.employees.toLocaleString('en-US')} staff`}
              </Text>
            ) : null}
          </View>
        </TableCell>
        <TableCell className="hidden desktop:table-cell">
          <View className="items-start gap-1">
            <Text variant="caption" className="font-medium tabular-nums">
              {roles.primary}
            </Text>
            <View className="flex-row flex-wrap items-center gap-1">
              {roles.secondary ? (
                <Text variant="caption" tone="muted" className="tabular-nums">
                  {roles.secondary}
                </Text>
              ) : null}
              {company.board &&
              roles.primary !== company.board.provider &&
              roles.secondary !== company.board.provider ? (
                <Badge variant="outline" size="sm">
                  {company.board.provider}
                </Badge>
              ) : null}
            </View>
          </View>
        </TableCell>
        <TableCell className="hidden desktop:table-cell">
          <Text variant="caption" tone={age === '—' ? 'muted' : 'default'} className="tabular-nums">
            {age}
          </Text>
        </TableCell>
        <TableCell className="hidden desktop:table-cell">
          <View className="items-start gap-1">
            <View className="flex-row flex-wrap items-center gap-1">
              {row.workplaces.slice(0, 2).map((place) => (
                <Badge key={place} variant={place === 'Remote' ? 'info' : 'outline'} size="sm">
                  {place}
                </Badge>
              ))}
              {fit ? (
                <Badge variant={fit.variant} size="sm">
                  {fit.label}
                </Badge>
              ) : null}
            </View>
            {row.paySummary ? (
              <Text
                variant="caption"
                tone="muted"
                numberOfLines={1}
                className="max-w-full truncate tabular-nums"
              >
                {row.paySummary}
              </Text>
            ) : null}
          </View>
        </TableCell>
        <TableCell align="right" className="w-28">
          <View className="items-end">
            <WatchCell row={row} />
          </View>
        </TableCell>
      </TableRow>
      {expanded ? (
        <TableExpandedRow colSpan={6}>
          <CompaniesNestedJobs
            key={`${company.id}:${initialRoleQuery ?? ''}`}
            row={row}
            state={boardState}
            defaultSoftwareOnly={defaultSoftwareOnly}
            initialRoleQuery={initialRoleQuery}
            onRefresh={() => onRefreshBoard(row)}
            allJobs={allJobs}
          />
        </TableExpandedRow>
      ) : null}
    </>
  );
}
