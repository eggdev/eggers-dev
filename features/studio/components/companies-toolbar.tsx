import {
  companyLenses,
  discoveryViews,
  openingSortOptionValue,
  openingSortOptions,
  postedFilterOptions,
  sizeFilterOptions,
  sortFilterOptions,
  sortOptionValue,
  workplaceFilterOptions,
} from '@features/studio/components/companies-filters';
import type {
  CompanyFilters,
  CompanyLens,
  CompanyPostedFilter,
  CompanySizeFilter,
  CompanyWorkplaceFilter,
  DiscoveryView,
  SortOrder,
} from '@features/studio/components/companies-filters';
import { optionValue } from '@features/studio/components/companies-sort';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { TextField } from '@repo/design-system/ui/text-field';
import type { OpeningSortColumn } from '@repo/jobs/contract/board-search';
import { useId } from 'react';
import { View } from 'react-native';

/**
 * Shared discovery view switcher, Company lens bar, search field, and conjunction filter
 * controls shared between the Companies view and the Available jobs view.
 */
export function CompaniesToolbar({
  view,
  onViewChange,
  companyCount,
  jobsCount,
  filters,
  lensCounts,
  jobsSortBy,
  jobsSortDir,
  onFiltersChange,
  onJobsSortOptionChange,
  onCompanySortOptionChange,
  onCommitQuery,
}: {
  readonly view: DiscoveryView;
  readonly onViewChange: (next: DiscoveryView) => void;
  readonly companyCount: number;
  readonly jobsCount: number | null;
  readonly filters: CompanyFilters;
  readonly lensCounts: Record<CompanyLens, number>;
  readonly jobsSortBy: OpeningSortColumn;
  readonly jobsSortDir: SortOrder;
  readonly onFiltersChange: (next: CompanyFilters) => void;
  readonly onJobsSortOptionChange: (value: string) => void;
  readonly onCompanySortOptionChange: (value: string) => void;
  readonly onCommitQuery: () => void;
}) {
  const id = useId();
  const isJobsView = view === 'jobs';

  return (
    <View className="gap-4">
      <Nav variant="top" aria-label="Discovery view" className="flex-wrap">
        {discoveryViews.map((item) => {
          let count: string | undefined;
          if (item.id === 'companies') {
            count = companyCount.toLocaleString('en-US');
          } else if (jobsCount !== null && jobsCount > 0) {
            count = jobsCount.toLocaleString('en-US');
          }
          return (
            <NavItem
              key={item.id}
              label={item.label}
              count={count}
              selected={view === item.id}
              onPress={() => onViewChange(item.id)}
            />
          );
        })}
      </Nav>

      {view === 'companies' ? (
        <Nav variant="top" aria-label="Company views" className="flex-wrap">
          {companyLenses.map((lens) => (
            <NavItem
              key={lens.id}
              label={lens.label}
              count={lensCounts[lens.id].toLocaleString('en-US')}
              selected={filters.lens === lens.id}
              onPress={() => onFiltersChange({ ...filters, lens: lens.id })}
            />
          ))}
        </Nav>
      ) : null}

      <View className="gap-3">
        <TextField
          label={isJobsView ? 'Search available jobs' : 'Search companies'}
          placeholder={
            isJobsView
              ? 'Role title, skill, company, team, or city'
              : 'Company, role title, location, website, or sector'
          }
          value={filters.query}
          onChangeText={(query) => onFiltersChange({ ...filters, query })}
          onSubmit={onCommitQuery}
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
        />
        <View className="flex-row flex-wrap items-end gap-3">
          <View className="min-w-36 flex-1 gap-1.5">
            <FieldLabel htmlFor={`${id}-size`}>Company size</FieldLabel>
            <Select
              id={`${id}-size`}
              aria-label="Company size"
              value={filters.size}
              options={sizeFilterOptions}
              onChange={(value) =>
                onFiltersChange({
                  ...filters,
                  size: optionValue<CompanySizeFilter>(sizeFilterOptions, value, 'all'),
                })
              }
            />
          </View>
          <View className="min-w-36 flex-1 gap-1.5">
            <FieldLabel htmlFor={`${id}-posted`}>Freshness</FieldLabel>
            <Select
              id={`${id}-posted`}
              aria-label="Freshness"
              value={filters.posted}
              options={postedFilterOptions}
              onChange={(value) =>
                onFiltersChange({
                  ...filters,
                  posted: optionValue<CompanyPostedFilter>(postedFilterOptions, value, 'any'),
                })
              }
            />
          </View>
          <View className="min-w-36 flex-1 gap-1.5">
            <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
            <Select
              id={`${id}-workplace`}
              aria-label="Workplace"
              value={filters.workplace}
              options={workplaceFilterOptions}
              onChange={(value) =>
                onFiltersChange({
                  ...filters,
                  workplace: optionValue<CompanyWorkplaceFilter>(
                    workplaceFilterOptions,
                    value,
                    'all',
                  ),
                })
              }
            />
          </View>
          <View className="min-w-36 flex-1 gap-1.5 desktop:hidden">
            <FieldLabel htmlFor={`${id}-sort`}>Sort by</FieldLabel>
            <Select
              id={`${id}-sort`}
              aria-label="Sort by"
              value={
                isJobsView
                  ? openingSortOptionValue(jobsSortBy, jobsSortDir)
                  : sortOptionValue(filters.sortBy, filters.sortDir)
              }
              options={isJobsView ? openingSortOptions : sortFilterOptions}
              onChange={(value) =>
                isJobsView ? onJobsSortOptionChange(value) : onCompanySortOptionChange(value)
              }
            />
          </View>
          <View className="h-11 w-full justify-center desktop:w-auto">
            <Switch
              label="Software roles only"
              checked={filters.softwareOnly}
              onCheckedChange={(softwareOnly) => onFiltersChange({ ...filters, softwareOnly })}
            />
          </View>
          <View className="h-11 w-full justify-center desktop:w-auto">
            <Switch
              label="Has pay listed"
              checked={filters.hasPay}
              onCheckedChange={(hasPay) => onFiltersChange({ ...filters, hasPay })}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
