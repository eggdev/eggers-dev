import {
  emptyOpeningFilters,
  listedPeriods,
  matchingOpenings,
  openingChoices,
  openingOrders,
  openingsPage,
  postedTime,
} from '@features/studio/components/company-openings-table.model';
import type { OpeningFilters } from '@features/studio/components/company-openings-table.model';
import { externalLink, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Badge } from '@repo/design-system/ui/badge';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Select } from '@repo/design-system/ui/select';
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
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { BoardOpening } from '@repo/jobs/contract/board-openings';
import { postingUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { addJob } from '@repo/jobs/contract/jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { useId, useState } from 'react';
import { Platform, View } from 'react-native';

export type CompanyOpeningRow = BoardOpening & {
  readonly studioJobId?: string;
  readonly matchByName?: boolean;
};

type OpeningSource = { readonly board: Board; readonly company: string };

const dateFormat = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function OpeningTitle({ opening }: { readonly opening: CompanyOpeningRow }) {
  const { Link, ExternalLink } = useStudioRouter();
  const title = opening.title.trim() || 'Untitled opening';
  const shape = cn(externalLink, 'h-auto min-h-11 py-2 break-words');
  if (opening.studioJobId) {
    return (
      <Link href={studioPaths.job(opening.studioJobId)}>
        <Text variant="label" className={shape}>
          {title}
        </Text>
      </Link>
    );
  }
  const url = webAddressOf(opening.url);
  return url ? (
    <ExternalLink href={url} className={shape}>
      {title}
    </ExternalLink>
  ) : (
    <Text variant="label" className="block py-2 break-words">
      {title}
    </Text>
  );
}

function OpeningAction({ opening, source }: { opening: CompanyOpeningRow; source: OpeningSource }) {
  const { ExternalLink } = useStudioRouter();
  const { run, pending, refused } = usePendingCommand(addJob);
  const once = useOnePress();
  const url = webAddressOf(opening.url);
  if (opening.studioJobId) {
    return (
      <View className="flex-row flex-wrap items-center gap-x-2">
        <Badge variant="success" size="sm">
          {pending ? 'Adding to Jobs…' : 'In Jobs'}
        </Badge>
        {url ? (
          <ExternalLink href={url} className={externalLink}>
            Employer posting
          </ExternalLink>
        ) : null}
      </View>
    );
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
    <View className="items-start gap-1">
      <Button
        size="small"
        aria-label={`Add to Jobs, ${opening.title}`}
        disabled={pending}
        onPress={() => once(add)}
      >
        Add to Jobs
      </Button>
      {refused ? (
        <Text role="alert" variant="caption" tone="danger">
          {refused.reason}
        </Text>
      ) : null}
    </View>
  );
}

function OpeningRows({
  rows,
  source,
}: {
  readonly rows: ReadonlyArray<CompanyOpeningRow>;
  readonly source?: OpeningSource;
}) {
  if (Platform.OS === 'web') {
    return (
      <TableFrame>
        <Table caption="Company openings">
          <TableHeader>
            <TableRow>
              <TableHead className="w-1/2">Job title</TableHead>
              <TableHead>Location</TableHead>
              <TableHead className="w-1/4">Date listed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((opening) => {
              const time = postedTime(opening.postedAt);
              const metadata = [
                opening.department.trim(),
                opening.workplace.trim(),
                opening.pay?.trim() ?? '',
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <TableRow key={opening.id}>
                  <TableCell>
                    <OpeningTitle opening={opening} />
                    {metadata ? <p className="pb-2 break-words text-fg-muted">{metadata}</p> : null}
                    {source ? <OpeningAction opening={opening} source={source} /> : null}
                  </TableCell>
                  <TableCell className="py-5 break-words">
                    <View className="items-start gap-1">
                      <Text variant="caption">{opening.place.trim() || 'Not provided'}</Text>
                      {opening.workplace.trim() ? (
                        <Badge
                          variant={opening.workplace.trim() === 'Remote' ? 'info' : 'outline'}
                          size="sm"
                        >
                          {opening.workplace.trim()}
                        </Badge>
                      ) : null}
                    </View>
                  </TableCell>
                  <TableCell className="py-5 tabular-nums">
                    {time === undefined ? (
                      'Unknown'
                    ) : (
                      <time dateTime={opening.postedAt}>{dateFormat.format(time)}</time>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>
    );
  }
  return (
    <View role="list" aria-label="Company openings">
      {rows.map((opening) => {
        const time = postedTime(opening.postedAt);
        return (
          <View key={opening.id} role="listitem" className="gap-1 border-b border-line py-3">
            <OpeningTitle opening={opening} />
            <Text variant="caption" tone="muted">
              {[opening.place, opening.department, opening.workplace, opening.pay]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text variant="caption">{`Date listed · ${time === undefined ? 'Unknown' : dateFormat.format(time)}`}</Text>
            {source ? <OpeningAction opening={opening} source={source} /> : null}
          </View>
        );
      })}
    </View>
  );
}

export function CompanyOpeningsTable({
  openings,
  source,
}: {
  readonly openings: ReadonlyArray<CompanyOpeningRow>;
  readonly source?: OpeningSource;
}) {
  const id = useId();
  const [filters, setFilters] = useState<OpeningFilters>(emptyOpeningFilters);
  const [requestedPage, setRequestedPage] = useState(0);
  const departments = openingChoices(openings, 'department');
  const workplaces = openingChoices(openings, 'workplace');
  const now = useDisplayClock();
  const matches = matchingOpenings(openings, filters, now);
  const { rows, page, pageCount, start, end } = openingsPage(matches, requestedPage);
  const changeFilters = (next: OpeningFilters) => {
    setFilters(next);
    setRequestedPage(0);
  };
  const filtered = Boolean(
    filters.keyword || filters.department || filters.workplace || filters.listed,
  );

  return (
    <View className="min-w-0 gap-4">
      <View className="min-w-0 gap-3">
        <TextField
          label="Search openings"
          value={filters.keyword}
          onChangeText={(keyword) => changeFilters({ ...filters, keyword })}
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
          placeholder="Title, location or team"
        />
        <View className="flex-row flex-wrap gap-3">
          {source || departments.length > 0 ? (
            <View className="min-w-32 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-department`}>Department</FieldLabel>
              <Select
                id={`${id}-department`}
                aria-label="Department"
                disabled={departments.length === 0}
                value={filters.department}
                options={[{ value: '', label: 'All departments' }, ...departments]}
                onChange={(department) => changeFilters({ ...filters, department })}
              />
            </View>
          ) : null}
          {source || workplaces.length > 0 ? (
            <View className="min-w-32 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
              <Select
                id={`${id}-workplace`}
                aria-label="Workplace"
                disabled={workplaces.length === 0}
                value={filters.workplace}
                options={[{ value: '', label: 'All workplaces' }, ...workplaces]}
                onChange={(workplace) => changeFilters({ ...filters, workplace })}
              />
            </View>
          ) : null}
          <View className="min-w-32 flex-1 gap-1.5">
            <FieldLabel htmlFor={`${id}-listed`}>Listed</FieldLabel>
            <Select
              id={`${id}-listed`}
              aria-label="Listed"
              value={filters.listed}
              options={listedPeriods}
              onChange={(value) => {
                const period = listedPeriods.find((option) => option.value === value);
                if (period) {
                  changeFilters({ ...filters, listed: period.value });
                }
              }}
            />
          </View>
          <View className="min-w-32 flex-1 gap-1.5">
            <FieldLabel htmlFor={`${id}-order`}>Sort openings</FieldLabel>
            <Select
              id={`${id}-order`}
              aria-label="Sort openings"
              value={filters.order}
              options={openingOrders}
              onChange={(value) => {
                const order = openingOrders.find((option) => option.value === value)?.value;
                if (order) {
                  changeFilters({ ...filters, order });
                }
              }}
            />
          </View>
        </View>
      </View>
      <View className="min-h-11 flex-row flex-wrap items-center justify-between gap-3">
        <Text role="status" variant="caption" tone="muted" className="tabular-nums">
          {matches.length < 2
            ? `${matches.length} ${matches.length ? 'opening' : 'openings'}`
            : `${start}–${end} of ${matches.length} openings`}
          {filtered ? ` (${openings.length} total)` : ''}
        </Text>
        {filtered ? (
          <Button onPress={() => changeFilters({ ...emptyOpeningFilters, order: filters.order })}>
            Clear filters
          </Button>
        ) : null}
      </View>
      {matches.length === 0 ? (
        <Text tone="muted" className="py-6">
          {openings.length === 0
            ? 'No openings to show.'
            : 'No openings match these filters. Try different words or clear the filters.'}
        </Text>
      ) : (
        <OpeningRows rows={rows} source={source} />
      )}
      {pageCount > 1 ? (
        <TableFooter
          role="navigation"
          aria-label="Openings pages"
          className="rounded-surface border border-line"
        >
          <Button disabled={page === 0} onPress={() => setRequestedPage(page - 1)}>
            Previous page
          </Button>
          <Text variant="caption" tone="muted" className="tabular-nums">
            Page {page + 1} of {pageCount}
          </Text>
          <Button disabled={page + 1 === pageCount} onPress={() => setRequestedPage(page + 1)}>
            Next page
          </Button>
        </TableFooter>
      ) : null}
    </View>
  );
}
