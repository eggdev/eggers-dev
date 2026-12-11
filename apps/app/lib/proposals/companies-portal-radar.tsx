import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Select } from '@repo/design-system/ui/select';
import { PanelBody } from '@repo/design-system/ui/shell';
import { Switch } from '@repo/design-system/ui/switch';
import { TextField } from '@repo/design-system/ui/text-field';
import { useId, useState } from 'react';
import { View } from 'react-native';

import { sampleCompanies } from '@/lib/proposals/companies-portal-data';
import { companyOpeningsOf } from '@/lib/proposals/companies-portal-jobs';
import { EmptyFilterNotice, ProposalStudioFrame } from '@/lib/proposals/companies-portal-parts';
import { RadarCompanyRow } from '@/lib/proposals/companies-portal-radar-row';
import {
  emptyPortalFilter,
  postedWindows,
  sampleNow,
  sizeBands,
  withinWindow,
  workplaceOptions,
} from '@/lib/proposals/companies-portal-types';
import type {
  PortalFilter,
  PostedWindow,
  SampleCompany,
  SizeBand,
} from '@/lib/proposals/companies-portal-types';

type Lens = 'fresh' | 'fit' | 'watching' | 'boards' | 'all';
type SortOrder = 'newest' | 'swe' | 'fit' | 'smallest' | 'largest' | 'name';

const sortOptions: ReadonlyArray<{ readonly value: SortOrder; readonly label: string }> = [
  { value: 'newest', label: 'Newest SWE' },
  { value: 'swe', label: 'Most SWE' },
  { value: 'fit', label: 'Best Fit' },
  { value: 'smallest', label: 'Smallest first' },
  { value: 'largest', label: 'Largest first' },
  { value: 'name', label: 'A–Z' },
];

const smallRank: Record<SizeBand, number> = {
  startup: 1,
  growth: 2,
  midsize: 3,
  enterprise: 4,
  unknown: 5,
};

const largeRank: Record<SizeBand, number> = {
  enterprise: 1,
  midsize: 2,
  growth: 3,
  startup: 4,
  unknown: 5,
};

function matchesLens(company: SampleCompany, lens: Lens, watchedIds: ReadonlySet<string>): boolean {
  switch (lens) {
    case 'fresh': {
      return company.sweOpenings > 0 && withinWindow(company.newestSweAt, 'week', sampleNow);
    }
    case 'fit': {
      return (company.bestFitScore ?? 0) >= 8;
    }
    case 'watching': {
      return watchedIds.has(company.id);
    }
    case 'boards': {
      return company.status === 'board';
    }
    case 'all': {
      return true;
    }
  }
}

const newestTime = (company: SampleCompany) =>
  company.newestSweAt ? Date.parse(company.newestSweAt) : -1;

const comparators: Record<SortOrder, (a: SampleCompany, b: SampleCompany) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, 'en'),
  swe: (a, b) => b.sweOpenings - a.sweOpenings || a.name.localeCompare(b.name, 'en'),
  fit: (a, b) =>
    (b.bestFitScore ?? 0) - (a.bestFitScore ?? 0) ||
    b.sweOpenings - a.sweOpenings ||
    a.name.localeCompare(b.name, 'en'),
  smallest: (a, b) =>
    smallRank[a.sizeBand] - smallRank[b.sizeBand] ||
    b.sweOpenings - a.sweOpenings ||
    a.name.localeCompare(b.name, 'en'),
  largest: (a, b) =>
    largeRank[a.sizeBand] - largeRank[b.sizeBand] ||
    b.sweOpenings - a.sweOpenings ||
    a.name.localeCompare(b.name, 'en'),
  newest: (a, b) =>
    newestTime(b) - newestTime(a) ||
    b.sweOpenings - a.sweOpenings ||
    a.name.localeCompare(b.name, 'en'),
};

const lensItems: ReadonlyArray<{ readonly id: Lens; readonly label: string }> = [
  { id: 'fresh', label: 'Fresh SWE' },
  { id: 'fit', label: 'High Fit' },
  { id: 'watching', label: 'Watching' },
  { id: 'boards', label: 'Live boards' },
  { id: 'all', label: 'All' },
];

export function RadarCompanies({
  companies = sampleCompanies,
  watchedIds,
  queuedIds,
  jobsCount,
  onToggleWatch,
  onToggleJob,
}: {
  readonly companies?: ReadonlyArray<SampleCompany>;
  readonly watchedIds: ReadonlySet<string>;
  readonly queuedIds: ReadonlySet<string>;
  readonly jobsCount: number;
  readonly onToggleWatch: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
}) {
  const id = useId();
  const [lens, setLens] = useState<Lens>('fresh');
  const [order, setOrder] = useState<SortOrder>('newest');
  const [filter, setFilter] = useState<PortalFilter>({ ...emptyPortalFilter, sweOnly: false });
  const [expandedId, setExpandedId] = useState<string>('linear');

  const words = filter.query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const filtered = companies
    .filter((company) => {
      if (!matchesLens(company, lens, watchedIds)) {
        return false;
      }
      if (filter.sweOnly && company.sweOpenings === 0) {
        return false;
      }
      if (filter.size && company.sizeBand !== filter.size) {
        return false;
      }
      if (filter.workplace && !company.workplaces.some((item) => item === filter.workplace)) {
        return false;
      }
      if (filter.posted && !withinWindow(company.newestSweAt, filter.posted, sampleNow)) {
        return false;
      }
      if (words.length > 0) {
        const text = [
          company.name,
          company.domain,
          company.sector,
          company.hq,
          ...companyOpeningsOf(company.id).flatMap((o) => [o.title, ...o.matchedTech]),
        ]
          .join(' ')
          .toLowerCase();
        return words.every((word) => text.includes(word));
      }
      return true;
    })
    .toSorted(comparators[order]);

  const totalSwe = filtered.reduce((sum, item) => sum + item.sweOpenings, 0);

  return (
    <ProposalStudioFrame
      title="Companies"
      jobsCount={jobsCount}
      action={
        <Button size="compact" onPress={() => setLens('watching')}>
          {`${watchedIds.size} watching`}
        </Button>
      }
      bar={
        <View className="min-h-10 shrink-0 justify-center border-b border-line px-2.5 py-1.5 desktop:px-3.5">
          <Nav variant="top" aria-label="Company lenses" className="flex-wrap gap-y-1">
            {lensItems.map((item) => (
              <NavItem
                key={item.id}
                label={item.label}
                count={String(companies.filter((c) => matchesLens(c, item.id, watchedIds)).length)}
                selected={lens === item.id}
                onPress={() => {
                  setLens(item.id);
                  if (item.id === 'all') {
                    setFilter((prev) => ({ ...prev, sweOnly: false }));
                  }
                }}
              />
            ))}
          </Nav>
        </View>
      }
    >
      <PanelBody>
        <View className="mx-auto w-full max-w-4xl gap-4 px-4 py-5 desktop:px-8 desktop:py-7">
          <TextField
            label="Search companies or software roles"
            placeholder="Company, role title, location, or stack"
            value={filter.query}
            onChangeText={(query) => setFilter((prev) => ({ ...prev, query }))}
            inputMode="search"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
          />
          <View className="flex-row flex-wrap gap-2.5">
            <View className="min-w-36 flex-1 gap-1">
              <FieldLabel htmlFor={`${id}-size`}>Company size</FieldLabel>
              <Select
                id={`${id}-size`}
                value={filter.size}
                options={sizeBands}
                onChange={(value) => {
                  const found = sizeBands.find((option) => option.value === value);
                  if (found) {
                    setFilter((prev) => ({ ...prev, size: found.value }));
                  }
                }}
              />
            </View>
            <View className="min-w-36 flex-1 gap-1">
              <FieldLabel htmlFor={`${id}-posted`}>Newest SWE posted</FieldLabel>
              <Select
                id={`${id}-posted`}
                value={filter.posted}
                options={postedWindows}
                onChange={(value) => {
                  const found = postedWindows.find((option) => option.value === value);
                  if (found) {
                    const posted: PostedWindow = found.value;
                    setFilter((prev) => ({ ...prev, posted }));
                  }
                }}
              />
            </View>
            <View className="min-w-36 flex-1 gap-1">
              <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
              <Select
                id={`${id}-workplace`}
                value={filter.workplace}
                options={workplaceOptions}
                onChange={(workplace) => setFilter((prev) => ({ ...prev, workplace }))}
              />
            </View>
            <View className="min-w-36 flex-1 gap-1">
              <FieldLabel htmlFor={`${id}-sort`}>Sort by</FieldLabel>
              <Select
                id={`${id}-sort`}
                value={order}
                options={sortOptions}
                onChange={(value) => {
                  const found = sortOptions.find((option) => option.value === value);
                  if (found) {
                    setOrder(found.value);
                  }
                }}
              />
            </View>
          </View>
          <Switch
            label="Software roles only"
            hint={`${filtered.length} companies · ${totalSwe} open SWE roles shown`}
            checked={filter.sweOnly}
            onCheckedChange={(sweOnly) => setFilter((prev) => ({ ...prev, sweOnly }))}
          />
          {filtered.length > 0 ? (
            <View className="overflow-hidden rounded-surface border border-line bg-surface">
              {filtered.map((company) => (
                <RadarCompanyRow
                  key={company.id}
                  company={company}
                  watched={watchedIds.has(company.id)}
                  expanded={expandedId === company.id}
                  filter={filter}
                  queuedIds={queuedIds}
                  onToggleWatch={onToggleWatch}
                  onToggleExpand={(targetId) =>
                    setExpandedId((prev) => (prev === targetId ? '' : targetId))
                  }
                  onToggleJob={onToggleJob}
                />
              ))}
            </View>
          ) : (
            <EmptyFilterNotice
              title="No matching companies"
              body="No companies in this lens match all selected filters."
              actionLabel="Show all companies"
              onAction={() => {
                setLens('all');
                setFilter({ ...emptyPortalFilter, sweOnly: false });
              }}
            />
          )}
        </View>
      </PanelBody>
    </ProposalStudioFrame>
  );
}
