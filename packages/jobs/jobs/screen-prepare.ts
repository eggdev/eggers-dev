import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as TriageDigest from '@repo/jobs/contract/triage-digest';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import type { TriageCandidate } from '@repo/jobs/jobs/screen-discovered';
import type { ScreenedRow } from '@repo/jobs/repo/rows-boards';
import * as Screened from '@repo/jobs/repo/screened';
import * as HardStops from '@repo/jobs/service/hard-stops';
import * as Triage from '@repo/jobs/service/triage';

export type CleanCandidate = {
  readonly candidate: TriageCandidate;
  readonly promptAlerts: ReadonlyArray<PromptAlert>;
};

export type PreparedCandidate = {
  readonly candidate: TriageCandidate;
  readonly scrubbed: Pick<
    TriageCandidate,
    'company' | 'title' | 'place' | 'posting' | 'department' | 'workplace' | 'employment' | 'pay'
  >;
  readonly promptAlerts: ReadonlyArray<PromptAlert>;
  readonly contentHash: string;
};

/** Stores clean listing metadata only when no prompt-injection alert was detected. */
export function screenedMeta(
  candidate: TriageCandidate,
  promptAlerts: ReadonlyArray<PromptAlert>,
  scrubbed?: { readonly company: string; readonly title: string },
) {
  if (promptAlerts.length > 0) {
    return { company: '', title: '', url: '' };
  }
  return {
    company: (scrubbed?.company ?? candidate.company).slice(
      0,
      TriageDigest.triageDigestLimits.company,
    ),
    title: (scrubbed?.title ?? candidate.title).slice(0, TriageDigest.triageDigestLimits.title),
    url: (candidate.url ?? '').slice(0, TriageDigest.triageDigestLimits.url),
  };
}

export function dedupeCandidates(candidates: ReadonlyArray<TriageCandidate>): TriageCandidate[] {
  const unique: TriageCandidate[] = [];
  const seenKeys = new Set<string>();
  for (const candidate of candidates) {
    if (!seenKeys.has(candidate.postingKey)) {
      seenKeys.add(candidate.postingKey);
      unique.push(candidate);
    }
  }
  return unique;
}

export function splitDeterministicSpam(
  organizationId: string,
  unique: ReadonlyArray<TriageCandidate>,
  at: Date,
) {
  const rejectedKeys = new Set<string>();
  const screenedRows: ScreenedRow[] = [];
  const clean: CleanCandidate[] = [];
  for (const candidate of unique) {
    const promptAlerts = PromptGuard.reconcilePromptAlerts(
      [],
      {
        company: candidate.company,
        title: candidate.title,
        department: candidate.department,
        place: candidate.place,
        posting: candidate.posting,
      },
      candidate.stealthAlerts ?? [],
    );
    if (JobAlerts.isAllInjectionPosting({ ...candidate, promptAlerts })) {
      rejectedKeys.add(candidate.postingKey);
      screenedRows.push(
        Screened.screenedRowOf({
          organizationId,
          postingKey: candidate.postingKey,
          contentHash: Triage.postingContentHash(candidate),
          profileVersion: 'deterministic',
          decision: 'reject',
          score: 1,
          confidence: 100,
          screenedAt: at,
          ...screenedMeta(candidate, promptAlerts),
        }),
      );
    } else {
      clean.push({ candidate, promptAlerts });
    }
  }
  return { rejectedKeys, screenedRows, clean };
}

export function prepareCandidates(params: {
  readonly clean: ReadonlyArray<CleanCandidate>;
  readonly cached: ReadonlyMap<string, ScreenedRow>;
  readonly preferences: PreferenceLists;
  readonly profileVersion: string;
  readonly rejectedKeys: Set<string>;
}) {
  const toScreen: PreparedCandidate[] = [];

  for (const { candidate, promptAlerts } of params.clean) {
    const cleaned = PromptGuard.scrubListingWithAlerts(candidate, promptAlerts);
    const scrubbed = { ...candidate, ...cleaned };
    if (HardStops.hardStopsOf(scrubbed, params.preferences).length > 0) {
      // Keep hard-stopped postings so `rateNewJobs` records explicit Skip · hard stop.
      continue;
    }

    const contentHash = Triage.postingContentHash(scrubbed);
    const hit = params.cached.get(candidate.postingKey);
    if (
      hit &&
      hit.decision === 'reject' &&
      hit.contentHash === contentHash &&
      hit.profileVersion === params.profileVersion
    ) {
      params.rejectedKeys.add(candidate.postingKey);
      continue;
    }

    toScreen.push({ candidate, scrubbed, promptAlerts, contentHash });
  }

  return toScreen;
}
