import type { Actor } from '@repo/identity/types/actor';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Resume from '@repo/jobs/contract/resume';
import * as StudioJobs from '@repo/jobs/service/studio-jobs';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

import * as Helpers from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';
import { runJobsActionTool } from '@/mcp/jobs-action-tools';

export function runJobsTool<R>(
  name: string,
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  const handlers = {
    get_preferences: () =>
      Effect.gen(function* () {
        const preferences = yield* StudioJobs.readStudioPreferences(
          yield* Database2.Database,
          organizationId,
        );
        return Helpers.toolOk({ preferences });
      }),
    update_preferences: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const before = yield* StudioJobs.readStudioPreferences(db, organizationId);
        const input = Helpers.definedFields({
          titleWords: Helpers.rawField(args, 'titleWords'),
          excludedWords: Helpers.rawField(args, 'excludedWords'),
          places: Helpers.rawField(args, 'places'),
          remote: Helpers.optBool(args, 'remote'),
          leftOut: Helpers.rawField(args, 'leftOut'),
          authorizedIn: Helpers.rawField(args, 'authorizedIn'),
          needsSponsorship: Helpers.optBool(args, 'needsSponsorship'),
          payFloor: Helpers.optInt(args, 'payFloor'),
          payCurrency: Helpers.optString(args, 'payCurrency'),
          workplaces: Helpers.rawField(args, 'workplaces'),
          targetProblems: Helpers.optString(args, 'targetProblems'),
          careerDirection: Helpers.optString(args, 'careerDirection'),
          workPace: Helpers.optString(args, 'workPace'),
          targetStages: Helpers.rawField(args, 'targetStages'),
          priorities: Helpers.rawField(args, 'priorities'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/edit-preferences', input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const after = yield* StudioJobs.readStudioPreferences(db, organizationId);
        return Helpers.toolOk({
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          preferences: after,
        });
      }),
    get_linkedin: () =>
      Effect.gen(function* () {
        const linkedin = yield* StudioJobs.readStudioLinkedIn(
          yield* Database2.Database,
          organizationId,
        );
        return Helpers.toolOk({ linkedin });
      }),
    update_linkedin: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const section = Helpers.reqString(args, 'section');
        const text = Helpers.optString(args, 'text');
        if (!section || text === undefined) {
          return Helpers.toolErr('`section` and `text` are required.');
        }
        const before = yield* StudioJobs.readStudioLinkedIn(db, organizationId);
        const input = Helpers.definedFields({
          section,
          roleId: Helpers.optString(args, 'roleId'),
          text,
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/edit-linkedin', input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const after = yield* StudioJobs.readStudioLinkedIn(db, organizationId);
        return Helpers.toolOk({
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          linkedin: after,
        });
      }),
    generate_linkedin: () =>
      Effect.gen(function* () {
        const res = yield* Helpers.runCommand(
          commands,
          'jobs/write-linkedin',
          { at: yield* Helpers.nowIso },
          actor,
        );
        return res.ok
          ? Helpers.toolOk({ queued: true, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    list_companies: () =>
      Effect.gen(function* () {
        const companies = yield* StudioJobs.readStudioCompanies(
          yield* Database2.Database,
          organizationId,
        );
        return Helpers.toolOk({ companies });
      }),
    check_company_apply: () =>
      Effect.gen(function* () {
        const company = Helpers.reqString(args, 'company');
        if (!company) {
          return Helpers.toolErr('`company` is required.');
        }
        const input = Helpers.definedFields({
          company,
          careersUrl: Helpers.optString(args, 'careersUrl'),
          jobUrl: Helpers.optString(args, 'jobUrl'),
          force: Helpers.optBool(args, 'force'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/check-company-apply', input, actor);
        return res.ok
          ? Helpers.toolOk({ queued: true, company, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    manage_company: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        const beforeCompanies = yield* StudioJobs.readStudioCompanies(db, organizationId);
        if (op === 'remove') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to remove a company.');
          }
          const before = beforeCompanies.find((item) => item.id === id) ?? null;
          if (!before) {
            return Helpers.toolOk({ deleted: false, id, note: 'Company not found.' });
          }
          const res = yield* Helpers.runCommand(commands, 'jobs/remove-company', { id }, actor);
          return res.ok
            ? Helpers.toolOk({ deleted: true, id, syncId: res.syncId, before })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return Helpers.toolErr('`operation` must be add, edit, or remove.');
        }
        const id =
          op === 'add'
            ? Helpers.optString(args, 'id') || SecureRandom.uuidV4Unsafe()
            : Helpers.reqString(args, 'id');
        if (!id) {
          return Helpers.toolErr('`id` is required to edit a company.');
        }
        const before = beforeCompanies.find((item) => item.id === id) ?? null;
        const input = Helpers.definedFields({
          id,
          name: Helpers.optString(args, 'name'),
          boardUrl: Helpers.optString(args, 'boardUrl'),
          at,
        });
        const command = op === 'add' ? 'jobs/add-company' : 'jobs/edit-company';
        const res = yield* Helpers.runCommand(commands, command, input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const afterCompanies = yield* StudioJobs.readStudioCompanies(db, organizationId);
        const after = afterCompanies.find((item) => item.id === id) ?? null;
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          company: after,
        });
      }),
    list_jobs: () =>
      Effect.gen(function* () {
        const filter = Helpers.definedFields({
          stage: Helpers.optString(args, 'stage'),
          company: Helpers.optString(args, 'company'),
          recommendation: Helpers.optString(args, 'recommendation'),
          limit: Helpers.optInt(args, 'limit'),
        });
        const result = yield* StudioJobs.readStudioJobs(
          yield* Database2.Database,
          organizationId,
          filter,
        );
        return Helpers.toolOk(result);
      }),
    get_job: () =>
      Effect.gen(function* () {
        const jobId = Helpers.reqString(args, 'jobId');
        if (!jobId) {
          return Helpers.toolErr('`jobId` is required.');
        }
        const detail = yield* StudioJobs.readStudioJob(
          yield* Database2.Database,
          organizationId,
          jobId,
        );
        return detail
          ? Helpers.toolOk({
              ...detail,
              fitChecked: detail.fit ? FitChecks.checkedSummaryOf(detail.fit) : null,
            })
          : Helpers.toolErr('Job not found.', { jobId });
      }),
    get_resume: () =>
      Effect.gen(function* () {
        const id = Helpers.optString(args, 'id') ?? Resume.generalResumeId;
        const resume = yield* StudioJobs.readStudioResume(
          yield* Database2.Database,
          organizationId,
          id,
        );
        return Helpers.toolOk({ id, resume });
      }),
  };
  const handler = Object.entries(handlers).find(([key]) => key === name)?.[1];
  if (handler) {
    return handler();
  }
  return runJobsActionTool(name, args, commands, actor);
}
