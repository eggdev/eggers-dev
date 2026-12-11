import { writeLinkedInJob } from '@repo/jobs/contract/linkedin';
import type { LinkedInCopy } from '@repo/jobs/contract/linkedin';
import {
  linkedInBankVersion,
  linkedInRolesOf,
  versionOf,
} from '@repo/jobs/contract/linkedin-sources';
import { fitProblemOf } from '@repo/jobs/contract/problems';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { findLinkedIn, linkedinChange, saveLinkedIn } from '@repo/jobs/repo/linkedin';
import { writeLinkedInCopy } from '@repo/jobs/service/linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import { defineJob } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

export const linkedInRunId = (organizationId: string, startedAt: Date) =>
  `linkedin:${organizationId}:${startedAt.getTime()}`;

export const writeLinkedIn = defineJob(writeLinkedInJob, (_payload, context) =>
  Effect.gen(function* () {
    const { organizationId, jobId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const running = yield* findLinkedIn(db, organizationId);
    if (
      running?.state !== 'writing' ||
      linkedInRunId(organizationId, running.updatedAt) !== jobId
    ) {
      return;
    }

    const { bank, profile } = yield* linkedInRecordsOf(db, organizationId);
    const version = versionOf(bank, profile);
    const model = yield* Model;
    const outside = new Set(
      bank.projects.filter(({ roleId }) => roleId === '').map(({ id }) => id),
    );
    const hasFacts =
      linkedInRolesOf(bank).some(({ projects }) =>
        projects.some(({ facts }) => facts.some(({ text }) => text.trim())),
      ) || bank.facts.some(({ projectId, text }) => outside.has(projectId) && text.trim());
    let problem: FitProblem = '';
    let copy: LinkedInCopy | undefined;
    if (model.connected && hasFacts) {
      const result = yield* writeLinkedInCopy(bank, profile).pipe(Effect.result);
      if (result._tag === 'Failure') {
        problem = fitProblemOf(result.failure.problem);
      } else if (result.success.headline || result.success.about || result.success.entries.length) {
        copy = result.success;
      } else {
        problem = 'unreadable';
      }
    } else {
      problem = model.connected ? 'empty-bank' : 'not-connected';
    }

    yield* context.commit((tx) =>
      Effect.gen(function* () {
        const current = yield* findLinkedIn(tx, organizationId);
        if (
          current?.state !== 'writing' ||
          linkedInRunId(organizationId, current.updatedAt) !== jobId
        ) {
          return [];
        }
        const latest = yield* linkedInRecordsOf(tx, organizationId);
        const fresh = version === versionOf(latest.bank, latest.profile) ? copy : undefined;
        return [
          linkedinChange(
            yield* saveLinkedIn(tx, {
              ...current,
              ...(fresh ? { ...fresh, bankVersion: linkedInBankVersion(bank, profile) } : {}),
              state: fresh ? 'ready' : 'failed',
              problem: fresh ? '' : problem || 'unreadable',
              updatedAt: new Date(
                Math.max(yield* Clock.currentTimeMillis, current.updatedAt.getTime() + 1),
              ),
            }),
          ),
        ];
      }),
    );
  }),
);
