import type { Actor } from '@repo/identity/types/actor';
import { generalResumeId } from '@repo/jobs/contract/resume';
import {
  readStudioCompanies,
  readStudioJob,
  readStudioJobs,
  readStudioLinkedIn,
  readStudioPreferences,
  readStudioResume,
} from '@repo/jobs/service/studio-jobs';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

import {
  changedFields,
  definedFields,
  nowIso,
  optBool,
  optInt,
  optString,
  rawField,
  recordOf,
  reqString,
  runCommand,
  toolErr,
  toolOk,
} from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';
import { runJobsActionTool } from '@/mcp/jobs-action-tools';

export function runJobsTool<R>(
  name: string,
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  switch (name) {
    case 'get_preferences': {
      return Effect.gen(function* () {
        const preferences = yield* readStudioPreferences(yield* Database, organizationId);
        return toolOk({ preferences });
      });
    }
    case 'update_preferences': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const before = yield* readStudioPreferences(db, organizationId);
        const input = definedFields({
          titleWords: rawField(args, 'titleWords'),
          excludedWords: rawField(args, 'excludedWords'),
          places: rawField(args, 'places'),
          remote: optBool(args, 'remote'),
          leftOut: rawField(args, 'leftOut'),
          authorizedIn: rawField(args, 'authorizedIn'),
          needsSponsorship: optBool(args, 'needsSponsorship'),
          payFloor: optInt(args, 'payFloor'),
          payCurrency: optString(args, 'payCurrency'),
          workplaces: rawField(args, 'workplaces'),
          targetProblems: optString(args, 'targetProblems'),
          careerDirection: optString(args, 'careerDirection'),
          workPace: optString(args, 'workPace'),
          targetStages: rawField(args, 'targetStages'),
          priorities: rawField(args, 'priorities'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/edit-preferences', input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const after = yield* readStudioPreferences(db, organizationId);
        return toolOk({
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          preferences: after,
        });
      });
    }
    case 'get_linkedin': {
      return Effect.gen(function* () {
        const linkedin = yield* readStudioLinkedIn(yield* Database, organizationId);
        return toolOk({ linkedin });
      });
    }
    case 'update_linkedin': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const section = reqString(args, 'section');
        const text = optString(args, 'text');
        if (!section || text === undefined) {
          return toolErr('`section` and `text` are required.');
        }
        const before = yield* readStudioLinkedIn(db, organizationId);
        const input = definedFields({
          section,
          roleId: optString(args, 'roleId'),
          text,
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/edit-linkedin', input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const after = yield* readStudioLinkedIn(db, organizationId);
        return toolOk({
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          linkedin: after,
        });
      });
    }
    case 'generate_linkedin': {
      return Effect.gen(function* () {
        const res = yield* runCommand(
          commands,
          'jobs/write-linkedin',
          { at: yield* nowIso },
          actor,
        );
        return res.ok
          ? toolOk({ queued: true, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'list_companies': {
      return Effect.gen(function* () {
        const companies = yield* readStudioCompanies(yield* Database, organizationId);
        return toolOk({ companies });
      });
    }
    case 'check_company_apply': {
      return Effect.gen(function* () {
        const company = reqString(args, 'company');
        if (!company) {
          return toolErr('`company` is required.');
        }
        const input = definedFields({
          company,
          careersUrl: optString(args, 'careersUrl'),
          jobUrl: optString(args, 'jobUrl'),
          force: optBool(args, 'force'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/check-company-apply', input, actor);
        return res.ok
          ? toolOk({ queued: true, company, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'manage_company': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        const beforeCompanies = yield* readStudioCompanies(db, organizationId);
        if (op === 'remove') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to remove a company.');
          }
          const before = beforeCompanies.find((item) => item.id === id) ?? null;
          if (!before) {
            return toolOk({ deleted: false, id, note: 'Company not found.' });
          }
          const res = yield* runCommand(commands, 'jobs/remove-company', { id }, actor);
          return res.ok
            ? toolOk({ deleted: true, id, syncId: res.syncId, before })
            : toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return toolErr('`operation` must be add, edit, or remove.');
        }
        const id =
          op === 'add' ? (optString(args, 'id') ?? crypto.randomUUID()) : reqString(args, 'id');
        if (!id) {
          return toolErr('`id` is required to edit a company.');
        }
        const before = beforeCompanies.find((item) => item.id === id) ?? null;
        const input = definedFields({
          id,
          name: optString(args, 'name'),
          boardUrl: optString(args, 'boardUrl'),
          at,
        });
        const command = op === 'add' ? 'jobs/add-company' : 'jobs/edit-company';
        const res = yield* runCommand(commands, command, input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const afterCompanies = yield* readStudioCompanies(db, organizationId);
        const after = afterCompanies.find((item) => item.id === id) ?? null;
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          company: after,
        });
      });
    }
    case 'list_jobs': {
      return Effect.gen(function* () {
        const result = yield* readStudioJobs(yield* Database, organizationId, {
          stage: optString(args, 'stage'),
          company: optString(args, 'company'),
          recommendation: optString(args, 'recommendation'),
          limit: optInt(args, 'limit'),
        });
        return toolOk(result);
      });
    }
    case 'get_job': {
      return Effect.gen(function* () {
        const jobId = reqString(args, 'jobId');
        if (!jobId) {
          return toolErr('`jobId` is required.');
        }
        const detail = yield* readStudioJob(yield* Database, organizationId, jobId);
        return detail ? toolOk(detail) : toolErr('Job not found.', { jobId });
      });
    }
    case 'get_resume': {
      return Effect.gen(function* () {
        const id = optString(args, 'id') ?? generalResumeId;
        const resume = yield* readStudioResume(yield* Database, organizationId, id);
        return toolOk({ id, resume });
      });
    }
    default: {
      return runJobsActionTool(name, args, commands, actor);
    }
  }
}
