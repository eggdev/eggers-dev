import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

import { EmptyFilterNotice, MetaTag } from '@/lib/proposals/companies-portal-parts';
import {
  relativeAge,
  sampleNow,
  sizeDisplay,
  sizeGroupTitles,
} from '@/lib/proposals/companies-portal-types';
import type {
  SampleCompany,
  SampleOpening,
  SizeBand,
} from '@/lib/proposals/companies-portal-types';

const sizeOrder: ReadonlyArray<SizeBand> = [
  'startup',
  'growth',
  'midsize',
  'enterprise',
  'unknown',
];

function StreamOpeningRow({
  opening,
  company,
  watched,
  inJobs,
  onToggleWatch,
  onToggleJob,
}: {
  readonly opening: SampleOpening;
  readonly company: SampleCompany;
  readonly watched: boolean;
  readonly inJobs: boolean;
  readonly onToggleWatch: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
}) {
  const fitLabel = `${opening.fitScore}/10 ${opening.fitRecommendation || 'Fit'}`;
  const metaLine = [
    company.name,
    sizeDisplay(company),
    company.provider || 'Studio tracked',
    opening.place,
    opening.workplace,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View className="gap-2 border-t border-line px-4 py-3.5 first:border-t-0 desktop:px-5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-2">
        <Text variant="label" className="min-w-0 flex-1 text-pretty">
          {opening.title}
        </Text>
        <Text variant="caption" tone="muted" className="tabular-nums">
          {`Posted ${relativeAge(opening.postedAt, sampleNow)}`}
        </Text>
      </View>
      <Text variant="caption" tone="muted" className="text-pretty">
        {metaLine}
      </Text>
      <View className="flex-row flex-wrap items-center justify-between gap-2 pt-0.5">
        <View className="w-full flex-row flex-wrap gap-1.5 desktop:min-w-0 desktop:flex-1">
          {opening.fitScore ? <MetaTag label={fitLabel} tone="accent" /> : null}
          {opening.pay ? <MetaTag label={opening.pay} /> : null}
          {opening.matchedTech.slice(0, 3).map((tech) => (
            <MetaTag key={tech} label={tech} />
          ))}
        </View>
        <View className="flex-row items-center gap-2">
          <Button size="compact" onPress={() => onToggleWatch(company.id)}>
            {watched ? 'Watching ✓' : 'Watch'}
          </Button>
          <Button
            size="compact"
            variant={inJobs ? 'quiet' : 'primary'}
            onPress={() => onToggleJob(opening.id)}
          >
            {inJobs ? 'In Jobs ✓' : 'Add to Jobs'}
          </Button>
        </View>
      </View>
    </View>
  );
}

function SizeGroupSection({
  band,
  items,
  watchedIds,
  onToggleWatch,
  onOpenCompanyStream,
}: {
  readonly band: SizeBand;
  readonly items: ReadonlyArray<SampleCompany>;
  readonly watchedIds: ReadonlySet<string>;
  readonly onToggleWatch: (id: string) => void;
  readonly onOpenCompanyStream: (companyId: string) => void;
}) {
  if (items.length === 0) {
    return null;
  }
  const sweTotal = items.reduce((sum, item) => sum + item.sweOpenings, 0);
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-baseline justify-between gap-2">
        <Text variant="title">{sizeGroupTitles[band]}</Text>
        <Text variant="caption" tone="muted" className="tabular-nums">
          {`${items.length} companies · ${sweTotal} live SWE`}
        </Text>
      </View>
      <View className="overflow-hidden rounded-surface border border-line bg-surface">
        {items.map((company) => (
          <View
            key={company.id}
            className="flex-row flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 first:border-t-0 desktop:px-5"
          >
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="label" className="text-pretty">
                {company.name}
              </Text>
              <Text variant="caption" tone="muted" className="tabular-nums">
                {company.status === 'board'
                  ? `${company.employeesLabel} (${company.sizeSource}) · ${company.sweOpenings} SWE / ${company.totalOpenings} open · ${relativeAge(company.newestSweAt, sampleNow)}`
                  : `${company.employeesLabel} (${company.sizeSource}) · ${company.provider || 'No live ATS feed'}`}
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              <Button size="compact" onPress={() => onToggleWatch(company.id)}>
                {watchedIds.has(company.id) ? 'Watching ✓' : 'Watch'}
              </Button>
              <Button
                size="compact"
                variant={company.sweOpenings > 0 ? 'primary' : 'quiet'}
                onPress={() => onOpenCompanyStream(company.id)}
              >
                {company.sweOpenings > 0 ? `View ${company.sweOpenings} SWE` : 'View jobs'}
              </Button>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function OpeningsBody({
  mode,
  stream,
  directoryMatches,
  companiesById,
  watchedIds,
  queuedIds,
  onToggleWatch,
  onToggleJob,
  onSelectCompany,
  onReset,
}: {
  readonly mode: 'stream' | 'size';
  readonly stream: ReadonlyArray<SampleOpening>;
  readonly directoryMatches: ReadonlyArray<SampleCompany>;
  readonly companiesById: ReadonlyMap<string, SampleCompany>;
  readonly watchedIds: ReadonlySet<string>;
  readonly queuedIds: ReadonlySet<string>;
  readonly onToggleWatch: (id: string) => void;
  readonly onToggleJob: (id: string) => void;
  readonly onSelectCompany: (companyId: string) => void;
  readonly onReset: () => void;
}) {
  if (mode === 'stream') {
    if (stream.length === 0) {
      return (
        <EmptyFilterNotice
          title="No software roles match"
          body="Clear filters or widen the posted date window to see more live openings."
          actionLabel="Reset filters"
          onAction={onReset}
        />
      );
    }
    return (
      <View className="overflow-hidden rounded-surface border border-line bg-surface">
        {stream.map((opening) => {
          const employer = companiesById.get(opening.companyId);
          if (!employer) {
            return null;
          }
          return (
            <StreamOpeningRow
              key={opening.id}
              opening={opening}
              company={employer}
              watched={watchedIds.has(employer.id)}
              inJobs={queuedIds.has(opening.id)}
              onToggleWatch={onToggleWatch}
              onToggleJob={onToggleJob}
            />
          );
        })}
      </View>
    );
  }
  if (directoryMatches.length === 0) {
    return (
      <EmptyFilterNotice
        title="No companies match"
        body="Clear filters to browse companies across all size brackets."
        actionLabel="Reset filters"
        onAction={onReset}
      />
    );
  }
  return (
    <View className="gap-6">
      {sizeOrder.map((band) => (
        <SizeGroupSection
          key={band}
          band={band}
          items={directoryMatches.filter((company) => company.sizeBand === band)}
          watchedIds={watchedIds}
          onToggleWatch={onToggleWatch}
          onOpenCompanyStream={onSelectCompany}
        />
      ))}
    </View>
  );
}
