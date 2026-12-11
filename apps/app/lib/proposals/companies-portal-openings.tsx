import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Select } from '@repo/design-system/ui/select';
import { PanelBody } from '@repo/design-system/ui/shell';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useId, useState } from 'react';
import { View } from 'react-native';

import { sampleCompanies } from '@/lib/proposals/companies-portal-data';
import { matchingOpenings, sampleOpenings } from '@/lib/proposals/companies-portal-jobs';
import { OpeningsBody } from '@/lib/proposals/companies-portal-openings-list';
import { ProposalStudioFrame } from '@/lib/proposals/companies-portal-parts';
import {
  emptyPortalFilter,
  postedWindows,
  roleTracks,
  sizeBands,
  sizeLabels,
  workplaceOptions,
} from '@/lib/proposals/companies-portal-types';
import type {
  PortalFilter,
  PostedWindow,
  RoleTrack,
  SampleCompany,
} from '@/lib/proposals/companies-portal-types';

export function OpeningsFirstCompanies({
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
  const [mode, setMode] = useState<'stream' | 'size'>('stream');
  const [filter, setFilter] = useState<PortalFilter>({ ...emptyPortalFilter });
  const [companyFilterId, setCompanyFilterId] = useState('');

  const companiesById = new Map(companies.map((company) => [company.id, company]));
  const stream = matchingOpenings(
    sampleOpenings,
    companiesById,
    filter,
    watchedIds,
    companyFilterId,
  );
  const directoryMatches = companies.filter((company) => {
    if (filter.size && company.sizeBand !== filter.size) {
      return false;
    }
    if (filter.watchedOnly && !watchedIds.has(company.id)) {
      return false;
    }
    if (filter.workplace && !company.workplaces.some((item) => item === filter.workplace)) {
      return false;
    }
    if (!filter.query.trim()) {
      return true;
    }
    const text = `${company.name} ${company.sector} ${company.hq}`.toLowerCase();
    return filter.query
      .trim()
      .toLowerCase()
      .split(/\s+/u)
      .filter(Boolean)
      .every((word) => text.includes(word));
  });

  const scopedCompany = companyFilterId ? companiesById.get(companyFilterId) : undefined;

  return (
    <ProposalStudioFrame
      title="Companies"
      jobsCount={jobsCount}
      action={
        <Text variant="caption" tone="muted" className="tabular-nums">
          {`${companies.length} orgs · ${stream.length} SWE roles`}
        </Text>
      }
      bar={
        <View className="min-h-10 shrink-0 justify-center border-b border-line px-2.5 py-1.5 desktop:px-3.5">
          <Nav variant="top" aria-label="View mode" className="flex-wrap gap-y-1">
            <NavItem
              label="Live SWE stream"
              count={String(stream.length)}
              selected={mode === 'stream'}
              onPress={() => setMode('stream')}
            />
            <NavItem
              label="By company size"
              count={String(directoryMatches.length)}
              selected={mode === 'size'}
              onPress={() => setMode('size')}
            />
          </Nav>
        </View>
      }
    >
      <PanelBody>
        <View className="mx-auto w-full max-w-4xl gap-4 px-4 py-5 desktop:px-8 desktop:py-7">
          <TextField
            label="Search roles, companies, or stack"
            placeholder="Fullstack, Linear, TypeScript, Austin..."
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
              <FieldLabel htmlFor={`${id}-posted`}>Posted</FieldLabel>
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
              <FieldLabel htmlFor={`${id}-track`}>Engineering track</FieldLabel>
              <Select
                id={`${id}-track`}
                value={filter.track}
                options={roleTracks}
                onChange={(value) => {
                  const found = roleTracks.find((option) => option.value === value);
                  if (found) {
                    const track: RoleTrack | '' = found.value;
                    setFilter((prev) => ({ ...prev, track }));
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
          </View>
          <Switch
            label="Watched companies only"
            checked={filter.watchedOnly}
            onCheckedChange={(watchedOnly) => setFilter((prev) => ({ ...prev, watchedOnly }))}
          />
          {scopedCompany ? (
            <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-control border border-accent bg-selected px-3 py-2">
              <Text variant="caption" className="font-medium text-fg">
                {`Scoped to ${scopedCompany.name} (${sizeLabels[scopedCompany.sizeBand]})`}
              </Text>
              <Button size="compact" onPress={() => setCompanyFilterId('')}>
                Show all companies
              </Button>
            </View>
          ) : null}
          <OpeningsBody
            mode={mode}
            stream={stream}
            directoryMatches={directoryMatches}
            companiesById={companiesById}
            watchedIds={watchedIds}
            queuedIds={queuedIds}
            onToggleWatch={onToggleWatch}
            onToggleJob={onToggleJob}
            onSelectCompany={(targetId) => {
              setCompanyFilterId(targetId);
              setMode('stream');
            }}
            onReset={() => {
              setCompanyFilterId('');
              setFilter({ ...emptyPortalFilter });
            }}
          />
        </View>
      </PanelBody>
    </ProposalStudioFrame>
  );
}
