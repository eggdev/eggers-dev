import { useParams } from 'one';
import { useState } from 'react';
import { View } from 'react-native';

import { sampleCompanies } from '@/lib/proposals/companies-portal-data';
import { sampleOpenings } from '@/lib/proposals/companies-portal-jobs';
import { OpeningsFirstCompanies } from '@/lib/proposals/companies-portal-openings';
import { TodayCompanies } from '@/lib/proposals/companies-portal-parts';
import { RadarCompanies } from '@/lib/proposals/companies-portal-radar';
import { TriageCompanies } from '@/lib/proposals/companies-portal-triage';
import { ProposalPicker } from '@/lib/proposals/proposal-picker';

/**
 * Interactive prototype for the Companies portal design proposal,
 * docs/design/proposals/companies-portal.md. Renders Today (baseline) plus
 * three distinct directions behind the top floating pill picker.
 * Development builds only via apps/app/app/proposals/companies-portal.tsx.
 */

type Key = 'today' | 'a' | 'b' | 'c';

const variants: ReadonlyArray<{ readonly key: Key; readonly name: string }> = [
  { key: 'today', name: 'Today' },
  { key: 'a', name: 'A\u00A0Radar' },
  { key: 'b', name: 'B\u00A0Triage' },
  { key: 'c', name: 'C\u00A0Openings' },
];

const pickerNames = variants.map((variant) => variant.name);

function initialIndexOf(v?: string, d?: string): number {
  if (d === 'today' || v === 'today' || v === '1') {
    return 0;
  }
  if (v === 'b' || v === '3') {
    return 2;
  }
  if (v === 'c' || v === '4') {
    return 3;
  }
  if (v === 'a' || v === '2') {
    return 1;
  }
  return 1;
}

function defaultWatched(): ReadonlySet<string> {
  return new Set(
    sampleCompanies.filter((company) => company.initialWatched).map((company) => company.id),
  );
}

function defaultQueued(): ReadonlySet<string> {
  return new Set(
    sampleOpenings.filter((opening) => opening.initialInJobs).map((opening) => opening.id),
  );
}

function toggleMember(current: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(current);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

function remember(index: number) {
  const selected = variants[index];
  if (!selected || typeof window === 'undefined') {
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('d');
  url.searchParams.set('v', selected.key);
  window.history.replaceState(null, '', url);
}

export function CompaniesPortalProposal() {
  const params = useParams<{ v?: string; d?: string; empty?: string }>();
  const [active, setActive] = useState(() => initialIndexOf(params.v, params.d));
  const [mount, setMount] = useState(0);
  const [watchedIds, setWatchedIds] = useState<ReadonlySet<string>>(defaultWatched);
  const [queuedIds, setQueuedIds] = useState<ReadonlySet<string>>(defaultQueued);

  const isEmpty = params.empty === '1';
  const activeCompanies = isEmpty ? [] : sampleCompanies;
  const activeWatched = isEmpty ? new Set<string>() : watchedIds;
  const activeQueued = isEmpty ? new Set<string>() : queuedIds;
  const jobsCount = isEmpty ? 0 : 12 + Math.max(0, queuedIds.size - defaultQueued().size);

  const toggleWatch = (id: string) => setWatchedIds((prev) => toggleMember(prev, id));
  const toggleJob = (id: string) => setQueuedIds((prev) => toggleMember(prev, id));

  const current = variants[active]?.key ?? 'a';

  return (
    <View className="h-dvh bg-bg">
      <View aria-hidden className="h-14 shrink-0 border-b border-line" />
      <View key={`${current}-${mount}-${params.empty ?? 'full'}`} className="min-h-0 flex-1">
        {current === 'today' ? (
          <TodayCompanies
            companies={activeCompanies}
            watchedIds={activeWatched}
            jobsCount={jobsCount}
          />
        ) : null}
        {current === 'a' ? (
          <RadarCompanies
            companies={activeCompanies}
            watchedIds={activeWatched}
            queuedIds={activeQueued}
            jobsCount={jobsCount}
            onToggleWatch={toggleWatch}
            onToggleJob={toggleJob}
          />
        ) : null}
        {current === 'b' ? (
          <TriageCompanies
            companies={activeCompanies}
            watchedIds={activeWatched}
            queuedIds={activeQueued}
            jobsCount={jobsCount}
            onToggleWatch={toggleWatch}
            onToggleJob={toggleJob}
          />
        ) : null}
        {current === 'c' ? (
          <OpeningsFirstCompanies
            companies={activeCompanies}
            watchedIds={activeWatched}
            queuedIds={activeQueued}
            jobsCount={jobsCount}
            onToggleWatch={toggleWatch}
            onToggleJob={toggleJob}
          />
        ) : null}
      </View>
      <ProposalPicker
        names={pickerNames}
        active={active}
        position="top"
        onSelect={(index) => {
          setActive(index);
          remember(index);
        }}
        onReplay={() => {
          setWatchedIds(defaultWatched);
          setQueuedIds(defaultQueued);
          setMount((prev) => prev + 1);
        }}
      />
    </View>
  );
}
