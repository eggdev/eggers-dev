import { Button } from '@repo/design-system/ui/button';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

import { companyOpeningsOf } from '@/lib/proposals/companies-portal-jobs';
import { EmptyFilterNotice, MetaTag } from '@/lib/proposals/companies-portal-parts';
import {
  atsDisplay,
  relativeAge,
  sampleNow,
  sizeDisplay,
  withinWindow,
} from '@/lib/proposals/companies-portal-types';
import type { SampleCompany, SampleOpening } from '@/lib/proposals/companies-portal-types';

export type RoleFilter = 'all' | 'remote' | 'recent' | 'pay';

const dossierFilters: ReadonlyArray<{ readonly id: RoleFilter; readonly label: string }> = [
  { id: 'all', label: 'All SWE' },
  { id: 'remote', label: 'Remote' },
  { id: 'recent', label: '≤ 7 days' },
  { id: 'pay', label: 'Has pay' },
];

function DossierOpeningCard({
  opening,
  queued,
  detailsOpen,
  onToggleExpandOpening,
  onToggleJob,
}: {
  readonly opening: SampleOpening;
  readonly queued: boolean;
  readonly detailsOpen: boolean;
  readonly onToggleExpandOpening: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
}) {
  const subtitle = [
    opening.department,
    opening.place,
    opening.workplace,
    relativeAge(opening.postedAt, sampleNow),
  ]
    .filter(Boolean)
    .join(' · ');
  const fitText = `${opening.fitScore}/10 ${opening.fitRecommendation || 'Fit'}`;
  return (
    <View className="gap-3 rounded-surface border border-line bg-surface-raised p-4">
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="label" className="text-pretty">
            {opening.title}
          </Text>
          <Text variant="caption" tone="muted">
            {subtitle}
          </Text>
        </View>
        {opening.fitScore ? <MetaTag label={fitText} tone="accent" /> : null}
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {opening.pay ? <MetaTag label={opening.pay} /> : null}
        {opening.matchedTech.map((tech) => (
          <MetaTag key={tech} label={tech} />
        ))}
      </View>
      {detailsOpen ? (
        <Text variant="caption" tone="muted" className="border-t border-line pt-2 text-pretty">
          {`Posting URL: ${opening.url}. Queuing adds this opening directly into Studio Jobs for tailored resume and cover-note preparation.`}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap items-center gap-2">
        <Button
          size="small"
          variant={queued ? 'quiet' : 'primary'}
          onPress={() => onToggleJob(opening.id)}
        >
          {queued ? 'Queued in Jobs ✓' : 'Queue for apply'}
        </Button>
        <Button size="small" onPress={() => onToggleExpandOpening(opening.id)}>
          {detailsOpen ? 'Hide link' : 'Posting details'}
        </Button>
      </View>
    </View>
  );
}

export function CompanyDossier({
  company,
  watched,
  queuedIds,
  roleFilter,
  expandedOpeningId,
  onChangeRoleFilter,
  onToggleExpandOpening,
  onToggleWatch,
  onToggleJob,
}: {
  readonly company: SampleCompany | undefined;
  readonly watched: boolean;
  readonly queuedIds: ReadonlySet<string>;
  readonly roleFilter: RoleFilter;
  readonly expandedOpeningId: string;
  readonly onChangeRoleFilter: (next: RoleFilter) => void;
  readonly onToggleExpandOpening: (id: string) => void;
  readonly onToggleWatch: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
}) {
  if (!company) {
    return (
      <View className="p-6">
        <EmptyFilterNotice
          title="No company selected"
          body="Select a company from the list to inspect its headcount, hiring speed, and software openings."
        />
      </View>
    );
  }
  const allOpenings = companyOpeningsOf(company.id);
  const shownOpenings = allOpenings.filter((opening) => {
    if (roleFilter === 'remote') {
      return opening.workplace === 'Remote';
    }
    if (roleFilter === 'recent') {
      return withinWindow(opening.postedAt, 'week', sampleNow);
    }
    if (roleFilter === 'pay') {
      return opening.pay !== '';
    }
    return true;
  });
  const headerSub = [company.domain, company.hq, company.sector].filter(Boolean).join(' · ');
  const fallbackBody = company.careers
    ? `${company.name} hosts roles on ${company.provider || 'its careers site'} (${company.careers}). Open the careers page directly and paste a posting URL into Studio Add Job.`
    : `No live job board was found for ${company.domain}.`;

  return (
    <View className="gap-5 p-4 desktop:p-6">
      <View className="gap-3 border-b border-line pb-4">
        <View className="flex-row flex-wrap items-start justify-between gap-2">
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="title" className="text-pretty">
              {company.name}
            </Text>
            <Text variant="caption" tone="muted">
              {headerSub}
            </Text>
          </View>
          <Button
            size="small"
            variant={watched ? 'quiet' : 'primary'}
            onPress={() => onToggleWatch(company.id)}
          >
            {watched ? 'Watching ✓' : 'Watch board'}
          </Button>
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          <MetaTag label={sizeDisplay(company)} />
          <MetaTag label={`Source: ${company.sizeSource}`} />
          <MetaTag label={atsDisplay(company, true)} />
          {company.newestSweAt ? (
            <MetaTag
              label={`Newest SWE ${relativeAge(company.newestSweAt, sampleNow)}`}
              tone="accent"
            />
          ) : null}
        </View>
      </View>

      {allOpenings.length === 0 ? (
        <EmptyFilterNotice title="No live software board feed" body={fallbackBody} />
      ) : (
        <View className="gap-3">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Nav variant="top" aria-label="Filter company openings" className="flex-wrap gap-y-1">
              {dossierFilters.map((item) => (
                <NavItem
                  key={item.id}
                  label={item.label}
                  selected={roleFilter === item.id}
                  onPress={() => onChangeRoleFilter(item.id)}
                />
              ))}
            </Nav>
            <Text variant="caption" tone="muted" className="tabular-nums">
              {`${shownOpenings.length} of ${allOpenings.length} sample roles`}
            </Text>
          </View>
          {shownOpenings.length > 0 ? (
            shownOpenings.map((opening) => (
              <DossierOpeningCard
                key={opening.id}
                opening={opening}
                queued={queuedIds.has(opening.id)}
                detailsOpen={expandedOpeningId === opening.id}
                onToggleExpandOpening={onToggleExpandOpening}
                onToggleJob={onToggleJob}
              />
            ))
          ) : (
            <EmptyFilterNotice
              title="No openings match this role filter"
              body="Try All SWE to inspect every open software role at this company."
              actionLabel="Show all SWE"
              onAction={() => onChangeRoleFilter('all')}
            />
          )}
        </View>
      )}
    </View>
  );
}

export function BatchQueuePane({
  queuedOpenings,
  companiesById,
  batchConfirmed,
  onToggleJob,
  onConfirmBatch,
  onCloseQueue,
}: {
  readonly queuedOpenings: ReadonlyArray<SampleOpening>;
  readonly companiesById: ReadonlyMap<string, SampleCompany>;
  readonly batchConfirmed: boolean;
  readonly onToggleJob: (id: string) => void;
  readonly onConfirmBatch: () => void;
  readonly onCloseQueue: () => void;
}) {
  return (
    <View className="gap-4 p-4 desktop:p-6">
      <View className="flex-row flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
        <View className="gap-1">
          <Text variant="title">Apply Queue</Text>
          <Text variant="caption" tone="muted">
            {`${queuedOpenings.length} roles queued for Studio Jobs fit rating and tailored resumes`}
          </Text>
        </View>
        <Button size="small" onPress={onCloseQueue}>
          Back to dossier
        </Button>
      </View>
      {batchConfirmed ? (
        <View className="rounded-surface border border-accent bg-selected p-3.5">
          <Text variant="caption" className="font-medium text-fg">
            {`Queued ${queuedOpenings.length} openings into Studio Jobs. Tailored resumes and fit checks are ready under Jobs.`}
          </Text>
        </View>
      ) : null}
      {queuedOpenings.length > 0 ? (
        <>
          <View className="gap-2.5">
            {queuedOpenings.map((opening) => {
              const employer = companiesById.get(opening.companyId);
              return (
                <View
                  key={opening.id}
                  className="flex-row flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-surface-raised p-3.5"
                >
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text variant="label" className="text-pretty">
                      {opening.title}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {`${employer?.name ?? opening.companyId} · ${opening.place} · ${opening.pay || 'Pay unlisted'}`}
                    </Text>
                  </View>
                  <Button size="compact" onPress={() => onToggleJob(opening.id)}>
                    Remove
                  </Button>
                </View>
              );
            })}
          </View>
          <Button variant="primary" className="self-start" onPress={onConfirmBatch}>
            {`Send ${queuedOpenings.length} roles to Jobs & rate fit`}
          </Button>
        </>
      ) : (
        <EmptyFilterNotice
          title="Your apply queue is empty"
          body="Pick companies on the left and press Queue for apply on roles you want to target."
        />
      )}
    </View>
  );
}
