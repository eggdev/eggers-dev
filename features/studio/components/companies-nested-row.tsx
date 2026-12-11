import { formatUtcDate } from '@features/studio/components/companies-filters';
import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import { externalLink, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Badge } from '@repo/design-system/ui/badge';
import type { BadgeVariant } from '@repo/design-system/ui/badge';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Switch } from '@repo/design-system/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/design-system/ui/table';
import type { SortDirection } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { postingUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { addJob } from '@repo/jobs/contract/jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

export type NestedOpeningSource = { readonly board: Board; readonly company: string };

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

function stageLabel(pending: boolean, job: Job | undefined): string {
  if (pending) {
    return 'Adding…';
  }
  return job ? job.stage : 'In Jobs';
}

function RoleLink({ opening }: { readonly opening: CompanyOpeningRow }) {
  const { Link, ExternalLink } = useStudioRouter();
  const title = opening.title.trim() || 'Untitled opening';
  if (opening.studioJobId) {
    return (
      <Link href={studioPaths.job(opening.studioJobId)}>
        <Text
          variant="label"
          className="text-fg underline decoration-line-strong underline-offset-4"
        >
          {title}
        </Text>
      </Link>
    );
  }
  const url = webAddressOf(opening.url);
  return url ? (
    <ExternalLink
      href={url}
      className="font-sans text-label font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
    >
      {title}
    </ExternalLink>
  ) : (
    <Text variant="label">{title}</Text>
  );
}

function NestedOpeningAction({
  opening,
  source,
  job,
  fit,
}: {
  readonly opening: CompanyOpeningRow;
  readonly source?: NestedOpeningSource;
  readonly job?: Job;
  readonly fit?: Fit;
}) {
  const { ExternalLink } = useStudioRouter();
  const { run, pending, refused } = usePendingCommand(addJob);
  const once = useOnePress();
  const url = webAddressOf(opening.url);

  if (opening.studioJobId) {
    return (
      <View className="items-end gap-1">
        <View className="flex-row flex-wrap items-center justify-end gap-1.5">
          <Badge variant={job ? stageVariant[job.stage] : 'neutral'} size="sm">
            {stageLabel(pending, job)}
          </Badge>
          {fit?.state === 'rated' ? (
            <Badge variant={fitBadgeVariant(fit)} size="sm">
              {`${fit.score}/10`}
            </Badge>
          ) : null}
        </View>
        {url ? (
          <ExternalLink
            href={url}
            className={cn(externalLink, 'h-auto min-h-8 py-1 pointer-coarse:min-h-11')}
          >
            Employer posting
          </ExternalLink>
        ) : null}
      </View>
    );
  }
  if (!source) {
    return null;
  }
  const add = () => {
    const readUrl = postingUrlOf(source.board, opening.id);
    run({
      company: source.company,
      title: opening.title,
      place: opening.place,
      url: url ?? readUrl,
      readUrl,
      matchByName: opening.matchByName,
      read: true,
    });
  };
  return (
    <View className="items-end gap-1">
      <Button
        size="compact"
        aria-label={`Add to Jobs, ${opening.title}`}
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

function NestedOpeningRow({
  opening,
  sweOnly,
  source,
  job,
  fit,
}: {
  readonly opening: CompanyOpeningRow;
  readonly sweOnly: boolean;
  readonly source?: NestedOpeningSource;
  readonly job?: Job;
  readonly fit?: Fit;
}) {
  const isSwe = isSoftwareRole(opening.title, opening.department);
  const payText = opening.pay?.trim() || '—';
  const mobileMeta = [
    opening.department.trim(),
    opening.place.trim(),
    opening.workplace.trim(),
    opening.pay?.trim(),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <TableRow>
      <TableCell className="min-w-0">
        <View className="min-w-0 gap-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            <RoleLink opening={opening} />
            {isSwe && !sweOnly ? (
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
            <Text variant="caption" tone="muted" className="desktop:hidden">
              {mobileMeta}
            </Text>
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
        <Text variant="caption" tone={opening.pay ? 'default' : 'muted'}>
          {payText}
        </Text>
      </TableCell>
      <TableCell className="hidden desktop:table-cell">
        <Text variant="caption" tone="muted" className="tabular-nums">
          {formatUtcDate(opening.postedAt)}
        </Text>
      </TableCell>
      <TableCell align="right" className="w-28 whitespace-nowrap">
        <NestedOpeningAction opening={opening} source={source} job={job} fit={fit} />
      </TableCell>
    </TableRow>
  );
}

export type NestedSort = 'newest' | 'title';

function sortStateFor(active: NestedSort, dir: 'asc' | 'desc', target: NestedSort): SortDirection {
  return active === target ? dir : false;
}

export function NestedJobsContent({
  companyName,
  sweOnly,
  sweCount,
  totalOpenings,
  roleQuery,
  sortBy,
  sortDir,
  visible,
  filteredCount,
  start,
  boundedPage,
  pageCount,
  source,
  jobsById,
  fitsByJobId,
  onRoleQueryChange,
  onSweOnlyChange,
  onResetFilters,
  onToggleSort,
  onPageChange,
}: {
  readonly companyName: string;
  readonly sweOnly: boolean;
  readonly sweCount: number;
  readonly totalOpenings: number;
  readonly roleQuery: string;
  readonly sortBy: NestedSort;
  readonly sortDir: 'asc' | 'desc';
  readonly visible: ReadonlyArray<CompanyOpeningRow>;
  readonly filteredCount: number;
  readonly start: number;
  readonly boundedPage: number;
  readonly pageCount: number;
  readonly source?: NestedOpeningSource;
  readonly jobsById: ReadonlyMap<string, Job>;
  readonly fitsByJobId: ReadonlyMap<string, Fit>;
  readonly onRoleQueryChange: (text: string) => void;
  readonly onSweOnlyChange: (checked: boolean) => void;
  readonly onResetFilters: () => void;
  readonly onToggleSort: (col: NestedSort) => void;
  readonly onPageChange: (nextPage: number) => void;
}) {
  return (
    <>
      <View className="flex-row flex-wrap items-end justify-between gap-3">
        <TextField
          label={`Filter roles at ${companyName}`}
          placeholder="Role title, team, or city"
          value={roleQuery}
          onChangeText={onRoleQueryChange}
          inputMode="search"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          className="min-w-48 flex-1"
        />
        <View className="shrink-0">
          <Switch label="Software only" checked={sweOnly} onCheckedChange={onSweOnlyChange} />
        </View>
      </View>

      {filteredCount === 0 ? (
        <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-surface px-4 py-4">
          <Text variant="caption" tone="muted">
            {sweOnly && sweCount === 0
              ? 'No software engineering roles matched right now on this board.'
              : 'No roles match that filter.'}
          </Text>
          {sweOnly || roleQuery ? (
            <Button size="compact" onPress={onResetFilters}>
              {`Show all roles (${totalOpenings})`}
            </Button>
          ) : null}
        </View>
      ) : (
        <TableFrame>
          <Table nested caption={`${companyName} jobs`}>
            <TableHeader>
              <TableRow>
                <TableHead
                  sortDirection={sortStateFor(sortBy, sortDir, 'title')}
                  onSort={() => onToggleSort('title')}
                >
                  Role
                </TableHead>
                <TableHead className="hidden desktop:table-cell">Location</TableHead>
                <TableHead className="hidden desktop:table-cell">Pay</TableHead>
                <TableHead
                  className="hidden desktop:table-cell"
                  sortDirection={sortStateFor(sortBy, sortDir, 'newest')}
                  onSort={() => onToggleSort('newest')}
                >
                  Listed
                </TableHead>
                <TableHead align="right" className="w-28 whitespace-nowrap">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((opening) => (
                <NestedOpeningRow
                  key={opening.id}
                  opening={opening}
                  sweOnly={sweOnly}
                  source={source}
                  job={opening.studioJobId ? jobsById.get(opening.studioJobId) : undefined}
                  fit={opening.studioJobId ? fitsByJobId.get(opening.studioJobId) : undefined}
                />
              ))}
            </TableBody>
          </Table>
          {pageCount > 1 ? (
            <TableFooter>
              <Text variant="caption" tone="muted" className="tabular-nums">
                {`${start + 1}–${start + visible.length} of ${filteredCount} roles`}
              </Text>
              <View className="flex-row gap-2">
                <Button
                  size="compact"
                  disabled={boundedPage === 0}
                  onPress={() => onPageChange(boundedPage - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="compact"
                  disabled={boundedPage + 1 >= pageCount}
                  onPress={() => onPageChange(boundedPage + 1)}
                >
                  Next
                </Button>
              </View>
            </TableFooter>
          ) : null}
        </TableFrame>
      )}
    </>
  );
}
