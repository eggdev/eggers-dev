import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Select } from '@repo/design-system/ui/select';
import { PanelBody } from '@repo/design-system/ui/shell';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useId, useState } from 'react';
import { View } from 'react-native';

import { sampleCompanies } from '@/lib/proposals/companies-portal-data';
import { sampleOpenings } from '@/lib/proposals/companies-portal-jobs';
import { EmptyFilterNotice, ProposalStudioFrame } from '@/lib/proposals/companies-portal-parts';
import { BatchQueuePane, CompanyDossier } from '@/lib/proposals/companies-portal-triage-pane';
import type { RoleFilter } from '@/lib/proposals/companies-portal-triage-pane';
import {
  emptyPortalFilter,
  postedWindows,
  relativeAge,
  sampleNow,
  sizeBands,
  sizeLabels,
  withinWindow,
  workplaceOptions,
} from '@/lib/proposals/companies-portal-types';
import type {
  PortalFilter,
  PostedWindow,
  SampleCompany,
} from '@/lib/proposals/companies-portal-types';

function triageTitle(
  showQueue: boolean,
  detailActive: boolean,
  activeCompany: SampleCompany | undefined,
): string {
  if (showQueue) {
    return 'Apply queue';
  }
  if (detailActive && activeCompany) {
    return activeCompany.name;
  }
  return 'Companies';
}

export function TriageCompanies({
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
  const [filter, setFilter] = useState<PortalFilter>({ ...emptyPortalFilter, sweOnly: false });
  const [selectedId, setSelectedId] = useState<string>(companies[0]?.id ?? '');
  const [mobileDetail, setMobileDetail] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [batchConfirmed, setBatchConfirmed] = useState(false);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [expandedOpeningId, setExpandedOpeningId] = useState('');

  const words = filter.query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const filtered = companies
    .filter((company) => {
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
        const text =
          `${company.name} ${company.domain} ${company.sector} ${company.hq}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }
      return true;
    })
    .toSorted((a, b) => {
      const left = a.newestSweAt ? Date.parse(a.newestSweAt) : -1;
      const right = b.newestSweAt ? Date.parse(b.newestSweAt) : -1;
      return right - left || a.name.localeCompare(b.name, 'en');
    });

  const activeCompany =
    filtered.find((company) => company.id === selectedId) ?? filtered[0] ?? undefined;
  const companiesById = new Map(companies.map((company) => [company.id, company]));
  const queuedOpenings = sampleOpenings.filter((opening) => queuedIds.has(opening.id));
  const detailActive = mobileDetail || showQueue;

  return (
    <ProposalStudioFrame
      title={triageTitle(showQueue, detailActive, activeCompany)}
      jobsCount={jobsCount}
      action={
        <Button
          size="compact"
          variant={showQueue ? 'primary' : 'quiet'}
          onPress={() => {
            setShowQueue((prev) => !prev);
            setBatchConfirmed(false);
          }}
        >
          {`Apply queue (${queuedOpenings.length})`}
        </Button>
      }
    >
      <View className="min-h-0 flex-1 desktop:flex-row">
        <View
          className={
            detailActive
              ? 'hidden min-h-0 desktop:flex desktop:w-80 desktop:shrink-0 desktop:border-r desktop:border-line'
              : 'min-h-0 flex-1 desktop:w-80 desktop:flex-none desktop:shrink-0 desktop:border-r desktop:border-line'
          }
        >
          <View className="gap-2.5 border-b border-line p-3.5">
            <TextField
              label="Find company"
              placeholder="Name, sector, HQ"
              value={filter.query}
              onChangeText={(query) => setFilter((prev) => ({ ...prev, query }))}
              inputMode="search"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
            />
            <View className="flex-row gap-2">
              <View className="min-w-0 flex-1 gap-1">
                <FieldLabel htmlFor={`${id}-size`}>Size</FieldLabel>
                <Select
                  id={`${id}-size`}
                  size="compact"
                  className="w-full"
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
              <View className="min-w-0 flex-1 gap-1">
                <FieldLabel htmlFor={`${id}-posted`}>Newest SWE</FieldLabel>
                <Select
                  id={`${id}-posted`}
                  size="compact"
                  className="w-full"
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
            </View>
            <View className="gap-1">
              <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
              <Select
                id={`${id}-workplace`}
                size="compact"
                className="w-full"
                value={filter.workplace}
                options={workplaceOptions}
                onChange={(workplace) => setFilter((prev) => ({ ...prev, workplace }))}
              />
            </View>
            <Switch
              label="SWE roles only"
              checked={filter.sweOnly}
              onCheckedChange={(sweOnly) => setFilter((prev) => ({ ...prev, sweOnly }))}
            />
          </View>
          <PanelBody>
            {filtered.length > 0 ? (
              <List variant="flush" aria-label="Selectable company triage list">
                {filtered.map((company) => {
                  const selected = activeCompany?.id === company.id && !showQueue;
                  return (
                    <ListLink
                      key={company.id}
                      className={selected ? 'bg-selected' : undefined}
                      onPress={() => {
                        setSelectedId(company.id);
                        setShowQueue(false);
                        setMobileDetail(true);
                        setRoleFilter('all');
                      }}
                    >
                      <View className="min-w-0 flex-1 gap-0.5">
                        <Text variant="label" numberOfLines={1}>
                          {company.name}
                        </Text>
                        <Text
                          variant="micro"
                          tone="muted"
                          numberOfLines={1}
                          className="tabular-nums"
                        >
                          {`${sizeLabels[company.sizeBand]} · ${company.sweOpenings} SWE · ${relativeAge(company.newestSweAt, sampleNow)}`}
                        </Text>
                      </View>
                      {company.bestFitScore ? (
                        <Text variant="caption" tone="muted" className="tabular-nums">
                          {`${company.bestFitScore}/10`}
                        </Text>
                      ) : null}
                    </ListLink>
                  );
                })}
              </List>
            ) : (
              <View className="p-4">
                <EmptyFilterNotice
                  title="No matching companies"
                  body="Reset filters to inspect the full company triage list."
                  actionLabel="Reset filters"
                  onAction={() => setFilter({ ...emptyPortalFilter, sweOnly: false })}
                />
              </View>
            )}
          </PanelBody>
        </View>

        <View
          className={detailActive ? 'min-h-0 flex-1' : 'hidden min-h-0 desktop:flex desktop:flex-1'}
        >
          {detailActive ? (
            <View className="border-b border-line px-4 py-2 desktop:hidden">
              <Button
                size="compact"
                onPress={() => {
                  setMobileDetail(false);
                  setShowQueue(false);
                }}
              >
                ← Back to companies
              </Button>
            </View>
          ) : null}
          <PanelBody>
            {showQueue ? (
              <BatchQueuePane
                queuedOpenings={queuedOpenings}
                companiesById={companiesById}
                batchConfirmed={batchConfirmed}
                onToggleJob={onToggleJob}
                onConfirmBatch={() => setBatchConfirmed(true)}
                onCloseQueue={() => setShowQueue(false)}
              />
            ) : (
              <CompanyDossier
                company={activeCompany}
                watched={activeCompany ? watchedIds.has(activeCompany.id) : false}
                queuedIds={queuedIds}
                roleFilter={roleFilter}
                expandedOpeningId={expandedOpeningId}
                onChangeRoleFilter={setRoleFilter}
                onToggleExpandOpening={(target) =>
                  setExpandedOpeningId((prev) => (prev === target ? '' : target))
                }
                onToggleWatch={onToggleWatch}
                onToggleJob={onToggleJob}
              />
            )}
          </PanelBody>
        </View>
      </View>
    </ProposalStudioFrame>
  );
}
