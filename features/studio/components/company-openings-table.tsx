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
import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Select } from '@repo/design-system/ui/select';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { BoardOpening } from '@repo/jobs/contract/board-openings';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useId, useState } from 'react';
import { Platform, View } from 'react-native';

export type CompanyOpeningRow = BoardOpening & {
  readonly studioJobId?: string;
};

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

function OpeningRows({ rows }: { readonly rows: ReadonlyArray<CompanyOpeningRow> }) {
  if (Platform.OS === 'web') {
    return (
      <div role="region" aria-label="Company openings table" className="min-w-0">
        <table className="w-full min-w-0 table-fixed border-collapse text-left font-sans text-caption text-fg">
          <caption className="sr-only">Company openings</caption>
          <thead className="border-b border-line text-fg-muted">
            <tr>
              <th scope="col" className="w-1/2 px-2 py-3 font-medium">
                Job title
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Location
              </th>
              <th scope="col" className="w-1/4 px-2 py-3 font-medium">
                Date listed
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((opening) => {
              const time = postedTime(opening.postedAt);
              const metadata = [opening.department.trim(), opening.workplace.trim()]
                .filter(Boolean)
                .join(' · ');
              return (
                <tr key={opening.id} className="border-b border-line align-top">
                  <td className="px-2 py-2">
                    <OpeningTitle opening={opening} />
                    {metadata ? <p className="pb-2 break-words text-fg-muted">{metadata}</p> : null}
                  </td>
                  <td className="px-2 py-5 break-words">
                    {opening.place.trim() || 'Not provided'}
                  </td>
                  <td className="px-2 py-5 tabular-nums">
                    {time === undefined ? (
                      'Unknown'
                    ) : (
                      <time dateTime={opening.postedAt}>{dateFormat.format(time)}</time>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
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
              {[opening.place, opening.department, opening.workplace].filter(Boolean).join(' · ')}
            </Text>
            <Text variant="caption">{`Date listed · ${time === undefined ? 'Unknown' : dateFormat.format(time)}`}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function CompanyOpeningsTable({
  openings,
}: {
  readonly openings: ReadonlyArray<CompanyOpeningRow>;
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
          {departments.length > 0 ? (
            <View className="min-w-32 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-department`}>Department</FieldLabel>
              <Select
                id={`${id}-department`}
                aria-label="Department"
                value={filters.department}
                options={[{ value: '', label: 'All departments' }, ...departments]}
                onChange={(department) => changeFilters({ ...filters, department })}
              />
            </View>
          ) : null}
          {workplaces.length > 0 ? (
            <View className="min-w-32 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
              <Select
                id={`${id}-workplace`}
                aria-label="Workplace"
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
        <OpeningRows rows={rows} />
      )}
      {pageCount > 1 ? (
        <View
          role="navigation"
          aria-label="Openings pages"
          className="flex-row flex-wrap items-center justify-between gap-3"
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
        </View>
      ) : null}
    </View>
  );
}
