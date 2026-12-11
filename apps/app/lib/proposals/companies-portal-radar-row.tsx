import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

import { companyOpeningsOf } from '@/lib/proposals/companies-portal-jobs';
import { MetaTag } from '@/lib/proposals/companies-portal-parts';
import {
  atsDisplay,
  relativeAge,
  sampleNow,
  sizeDisplay,
  withinWindow,
} from '@/lib/proposals/companies-portal-types';
import type {
  PortalFilter,
  SampleCompany,
  SampleOpening,
} from '@/lib/proposals/companies-portal-types';

function momentumOf(company: SampleCompany): string {
  if (company.status === 'board') {
    const places = company.workplaces.length ? ` · ${company.workplaces.join(', ')}` : '';
    return `${company.sweOpenings} SWE / ${company.totalOpenings} open · ${relativeAge(company.newestSweAt, sampleNow)}${places}`;
  }
  if (company.trackedCount > 0) {
    return `${company.trackedCount} role tracked in Studio · external careers only`;
  }
  return 'External careers link only';
}

function OpeningInlineCard({
  opening,
  inJobs,
  onToggleJob,
}: {
  readonly opening: SampleOpening;
  readonly inJobs: boolean;
  readonly onToggleJob: (id: string) => void;
}) {
  const stack = opening.matchedTech.slice(0, 3).join(' · ');
  const fitLabel = `${opening.fitScore}/10 ${opening.fitRecommendation || 'Fit'}`;
  const meta = [
    opening.department,
    opening.place,
    opening.workplace,
    relativeAge(opening.postedAt, sampleNow),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View className="gap-2 border-t border-line pt-2.5 first:border-t-0 first:pt-0">
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="caption" className="font-medium text-fg text-pretty">
            {opening.title}
          </Text>
          <Text variant="micro" tone="muted">
            {meta}
          </Text>
        </View>
        <Button
          size="compact"
          variant={inJobs ? 'quiet' : 'primary'}
          onPress={() => onToggleJob(opening.id)}
        >
          {inJobs ? 'In Jobs ✓' : 'Add to Jobs'}
        </Button>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {opening.pay ? <MetaTag label={opening.pay} /> : null}
        {opening.fitScore ? <MetaTag label={fitLabel} tone="accent" /> : null}
        {stack ? <MetaTag label={stack} /> : null}
      </View>
    </View>
  );
}

function ExpandedDrawer({
  company,
  shownOpenings,
  queuedIds,
  onToggleJob,
}: {
  readonly company: SampleCompany;
  readonly shownOpenings: ReadonlyArray<SampleOpening>;
  readonly queuedIds: ReadonlySet<string>;
  readonly onToggleJob: (id: string) => void;
}) {
  if (shownOpenings.length === 0) {
    const emptyText = company.careers
      ? `No public JSON feed for ${company.provider || 'this careers page'}. Use ${company.careers} to browse and paste a link into Studio Add Job.`
      : 'No job board or careers URL found for this domain yet.';
    return (
      <View className="gap-2 border-t border-line bg-surface-raised px-4 py-3 desktop:px-5">
        <Text variant="caption" tone="muted">
          {emptyText}
        </Text>
      </View>
    );
  }
  const sourceLine =
    company.status === 'board'
      ? `${company.sweOpenings} software openings on ${company.provider} · Size source: ${company.sizeSource}`
      : `Tracked Studio openings · Size source: ${company.sizeSource}`;
  return (
    <View className="gap-3 border-t border-line bg-surface-raised px-4 py-3 desktop:px-5">
      <Text variant="micro" tone="muted">
        {sourceLine}
      </Text>
      {shownOpenings.map((opening) => (
        <OpeningInlineCard
          key={opening.id}
          opening={opening}
          inJobs={queuedIds.has(opening.id)}
          onToggleJob={onToggleJob}
        />
      ))}
    </View>
  );
}

function expandLabel(openingCount: number, expanded: boolean): string {
  if (openingCount > 0) {
    return expanded ? 'Hide roles' : `Inspect SWE (${openingCount})`;
  }
  return expanded ? 'Hide info' : 'Careers info';
}

export function RadarCompanyRow({
  company,
  watched,
  expanded,
  filter,
  queuedIds,
  onToggleWatch,
  onToggleExpand,
  onToggleJob,
}: {
  readonly company: SampleCompany;
  readonly watched: boolean;
  readonly expanded: boolean;
  readonly filter: PortalFilter;
  readonly queuedIds: ReadonlySet<string>;
  readonly onToggleWatch: (id: string) => void;
  readonly onToggleExpand: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
}) {
  const allOpenings = companyOpeningsOf(company.id);
  const rawOpenings = allOpenings.filter(
    (opening) =>
      (!filter.workplace || opening.workplace === filter.workplace) &&
      (!filter.posted || withinWindow(opening.postedAt, filter.posted, sampleNow)),
  );
  const shownOpenings = rawOpenings.length > 0 ? rawOpenings : allOpenings;
  const subline = [company.domain, company.hq, company.sector].filter(Boolean).join(' · ');

  return (
    <View className="border-t border-line first:border-t-0">
      <View className="gap-2.5 px-4 py-3.5 desktop:px-5">
        <View className="flex-row flex-wrap items-start justify-between gap-2">
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="label" className="text-pretty">
              {company.name}
            </Text>
            <Text variant="caption" tone="muted">
              {subline}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <Button size="compact" variant="quiet" onPress={() => onToggleWatch(company.id)}>
              {watched ? 'Watching ✓' : 'Watch'}
            </Button>
            <Button
              size="compact"
              variant={shownOpenings.length > 0 && !expanded ? 'primary' : 'quiet'}
              onPress={() => onToggleExpand(company.id)}
            >
              {expandLabel(shownOpenings.length, expanded)}
            </Button>
          </View>
        </View>
        <View className="flex-row flex-wrap items-center gap-1.5">
          <MetaTag label={sizeDisplay(company)} />
          <MetaTag label={atsDisplay(company)} />
          {company.bestFitScore ? (
            <MetaTag label={`${company.bestFitScore}/10 ${company.fitGrade ?? ''}`} tone="accent" />
          ) : null}
          {company.payRangeSummary ? <MetaTag label={company.payRangeSummary} /> : null}
        </View>
        <Text variant="caption" tone="subtle" className="tabular-nums">
          {momentumOf(company)}
        </Text>
      </View>
      {expanded ? (
        <ExpandedDrawer
          company={company}
          shownOpenings={shownOpenings}
          queuedIds={queuedIds}
          onToggleJob={onToggleJob}
        />
      ) : null}
    </View>
  );
}
