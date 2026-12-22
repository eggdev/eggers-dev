import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import * as ApplyGuides from '@repo/jobs/repo/apply-guides';
import * as ApplyGuideModule from '@repo/jobs/service/apply-guide';
import * as Publication from '@repo/jobs/service/publication.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Jobs from '@repo/sync/service/jobs';
import type { Outbox } from '@repo/sync/service/jobs';
import type { Context } from 'effect';
import { Clock, Effect, Result } from 'effect';

/**
 * Fetches one company's careers page HTML and extracts deterministic,
 * prompt-safe application instructions (email, subject hint, external forms,
 * required artifacts, and a scrubbed `"How to apply"` snippet).
 */
export const checkApplyGuide = Jobs.defineJob(
  ApplyGuide.checkApplyGuideJob,
  (payload, { organizationId, commit }) =>
    Effect.gen(function* () {
      if (organizationId === null) {
        return;
      }
      const key = CompanyRules.companyKeyOf(payload.company);
      if (!key) {
        return;
      }
      const careersUrl =
        payload.careersUrl?.trim() ||
        ApplyGuideModule.careersUrlOfCompany(payload.company, payload.jobUrl ?? '');
      const now = new Date(yield* Clock.currentTimeMillis);
      if (!careersUrl) {
        yield* Publication.jobCommit(
          organizationId,
          commit,
        )((tx) =>
          Effect.gen(function* () {
            const prev = yield* ApplyGuides.findApplyGuide(tx, organizationId, key);
            if (
              !payload.force &&
              prev &&
              ApplyGuide.isApplyGuideFresh(ApplyGuides.applyGuideToRecord(prev), now.getTime())
            ) {
              return [];
            }
            const saved = yield* ApplyGuides.saveApplyGuide(tx, {
              id: key,
              organizationId,
              company: payload.company.trim().slice(0, ApplyGuide.applyGuideLimits.company),
              careersUrl: prev?.careersUrl ?? '',
              channel: prev?.channel ?? 'ats',
              email: prev?.email ?? '',
              subjectHint: prev?.subjectHint ?? '',
              externalUrl: prev?.externalUrl ?? '',
              artifacts: prev?.artifacts ?? [],
              snippet: prev?.snippet ?? '',
              overridesAts: prev?.overridesAts ?? false,
              lastCheckedAt: now,
              lastProblem: 'No careers page URL is on file for this company.',
              updatedAt: now,
            });
            return [ApplyGuides.applyGuideChange(saved)];
          }),
        );
        return;
      }
      const pages = yield* ApplyGuideModule.CareersPages;
      const read = yield* pages.readHtml(careersUrl).pipe(Effect.result);
      yield* Publication.jobCommit(
        organizationId,
        commit,
      )((tx) =>
        Effect.gen(function* () {
          const prev = yield* ApplyGuides.findApplyGuide(tx, organizationId, key);
          if (Result.isFailure(read)) {
            const saved = yield* ApplyGuides.saveApplyGuide(tx, {
              id: key,
              organizationId,
              company: payload.company.trim().slice(0, ApplyGuide.applyGuideLimits.company),
              careersUrl,
              channel: prev?.channel ?? 'ats',
              email: prev?.email ?? '',
              subjectHint: prev?.subjectHint ?? '',
              externalUrl: prev?.externalUrl ?? '',
              artifacts: prev?.artifacts ?? [],
              snippet: prev?.snippet ?? '',
              overridesAts: prev?.overridesAts ?? false,
              lastCheckedAt: now,
              lastProblem: read.failure.problem.slice(0, ApplyGuide.applyGuideLimits.problem),
              updatedAt: now,
            });
            return [ApplyGuides.applyGuideChange(saved)];
          }
          const extracted = ApplyGuideModule.extractApplyGuideFromHtml(read.success, careersUrl);
          const saved = yield* ApplyGuides.saveApplyGuide(tx, {
            id: key,
            organizationId,
            company: payload.company.trim().slice(0, ApplyGuide.applyGuideLimits.company),
            careersUrl,
            channel: extracted.channel,
            email: extracted.email,
            subjectHint: extracted.subjectHint,
            externalUrl: extracted.externalUrl,
            artifacts: extracted.artifacts,
            snippet: extracted.snippet,
            overridesAts: extracted.overridesAts,
            lastCheckedAt: now,
            lastProblem: '',
            updatedAt: now,
          });
          return [ApplyGuides.applyGuideChange(saved)];
        }),
      );
    }),
);

/**
 * Queues a per-company careers-page check when the company has a name and its
 * cached guide is missing or stale (older than 7 days), unless `force` is set.
 */
export function queueCompanyApplyCheck(
  db: SqlDatabase,
  organizationId: string,
  params: {
    readonly company: string;
    readonly careersUrl?: string;
    readonly jobUrl?: string;
    readonly force?: boolean;
  },
  outbox: Context.Service.Shape<typeof Outbox>,
) {
  return Effect.gen(function* () {
    const key = CompanyRules.companyKeyOf(params.company);
    if (!key) {
      return false;
    }
    const nowMs = yield* Clock.currentTimeMillis;
    if (!params.force) {
      const existing = yield* ApplyGuides.findApplyGuide(db, organizationId, key);
      if (
        existing &&
        ApplyGuide.isApplyGuideFresh(ApplyGuides.applyGuideToRecord(existing), nowMs)
      ) {
        return false;
      }
    }
    const bucket = params.force ? String(nowMs) : String(Math.floor(nowMs / (24 * 60 * 60 * 1000)));
    yield* outbox.enqueue(
      db,
      checkApplyGuide,
      {
        company: params.company.trim().slice(0, ApplyGuide.applyGuideLimits.company),
        ...(params.careersUrl ? { careersUrl: params.careersUrl } : {}),
        ...(params.jobUrl ? { jobUrl: params.jobUrl } : {}),
        ...(params.force ? { force: true } : {}),
      },
      { id: `jobs/apply-guide:${organizationId}:${key}:${bucket}`, organizationId },
    );
    return true;
  });
}
