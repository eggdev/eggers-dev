import * as Linkedin from '@repo/jobs/contract/linkedin';
import type { LinkedInCopy } from '@repo/jobs/contract/linkedin';
import * as LinkedinSources from '@repo/jobs/contract/linkedin-sources';
import * as Problems from '@repo/jobs/contract/problems';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as LinkedinModule from '@repo/jobs/repo/linkedin';
import { writeLinkedInCopy } from '@repo/jobs/service/linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import * as ModelModule from '@repo/model/service/model';
import * as SyncDb from '@repo/sync/service/database';
import * as Jobs from '@repo/sync/service/jobs';
import { Clock, Effect, Result } from 'effect';

export const linkedInRunId = (organizationId: string, startedAt: Date) =>
  `linkedin:${organizationId}:${startedAt.getTime()}`;

export const writeLinkedIn = Jobs.defineJob(Linkedin.writeLinkedInJob, (_payload, context) =>
  Effect.gen(function* () {
    const { organizationId, jobId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* SyncDb.Database;
    const running = yield* LinkedinModule.findLinkedIn(db, organizationId);
    if (
      running?.state !== 'writing' ||
      linkedInRunId(organizationId, running.updatedAt) !== jobId
    ) {
      return;
    }

    const { bank, profile } = yield* linkedInRecordsOf(db, organizationId);
    const version = LinkedinSources.versionOf(bank, profile);
    const model = yield* ModelModule.Model;
    const outside = new Set(
      bank.projects.filter(({ roleId }) => roleId === '').map(({ id }) => id),
    );
    const hasFacts =
      LinkedinSources.linkedInRolesOf(bank).some(({ projects }) =>
        projects.some(({ facts }) => facts.some(({ text }) => text.trim())),
      ) || bank.facts.some(({ projectId, text }) => outside.has(projectId) && text.trim());
    let problem: FitProblem = '';
    let copy: LinkedInCopy | undefined;
    if (model.connected && hasFacts) {
      const result = yield* writeLinkedInCopy(bank, profile).pipe(Effect.result);
      if (Result.isFailure(result)) {
        problem = Problems.fitProblemOf(result.failure.problem);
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
        const current = yield* LinkedinModule.findLinkedIn(tx, organizationId);
        if (
          current?.state !== 'writing' ||
          linkedInRunId(organizationId, current.updatedAt) !== jobId
        ) {
          return [];
        }
        const latest = yield* linkedInRecordsOf(tx, organizationId);
        const fresh =
          version === LinkedinSources.versionOf(latest.bank, latest.profile) ? copy : undefined;
        return [
          LinkedinModule.linkedinChange(
            yield* LinkedinModule.saveLinkedIn(tx, {
              ...current,
              ...(fresh
                ? { ...fresh, bankVersion: LinkedinSources.linkedInBankVersion(bank, profile) }
                : {}),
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
