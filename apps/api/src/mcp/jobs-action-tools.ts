import type { Actor } from '@repo/identity/types/actor';
import * as Boards from '@repo/jobs/contract/boards';
import * as Resume from '@repo/jobs/contract/resume';
import * as StudioJobs from '@repo/jobs/service/studio-jobs';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

import * as Helpers from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

type JobUpdateSpec =
  | {
      readonly ok: true;
      readonly command: string;
      readonly input: globalThis.Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: string };

function jobUpdateSpec(
  op: string,
  id: string,
  args: globalThis.Record<string, unknown>,
  at: string,
): JobUpdateSpec {
  if (op === 'edit') {
    return {
      ok: true,
      command: 'jobs/edit-job',
      input: Helpers.definedFields({
        id,
        company: Helpers.optString(args, 'company'),
        title: Helpers.optString(args, 'title'),
        place: Helpers.optString(args, 'place'),
        posting: Helpers.optString(args, 'posting'),
        url: Helpers.optString(args, 'url'),
        at,
      }),
    };
  }
  if (op === 'set_stage') {
    const stage = Helpers.reqString(args, 'stage');
    if (!stage) {
      return { ok: false, error: '`stage` is required for set_stage.' };
    }
    return { ok: true, command: 'jobs/set-stage', input: { id, stage, at } };
  }
  if (op === 'edit_application') {
    return {
      ok: true,
      command: 'jobs/edit-application',
      input: Helpers.definedFields({
        id,
        appliedVia: Helpers.optString(args, 'appliedVia'),
        appliedAt: Helpers.optString(args, 'appliedAt'),
        followUpAt: Helpers.optString(args, 'followUpAt'),
        followUpInDays: Helpers.optInt(args, 'followUpInDays'),
        notes: Helpers.optString(args, 'notes'),
        at,
      }),
    };
  }
  return {
    ok: false,
    error: '`operation` must be add, edit, delete, set_stage, or edit_application.',
  };
}

function deleteJobTool<R>(
  db: Database2.Database['Service'],
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  return Effect.gen(function* () {
    const id = Helpers.reqString(args, 'id');
    if (!id) {
      return Helpers.toolErr('`id` is required to delete a job.');
    }
    const before = yield* StudioJobs.readStudioJob(db, actor.organizationId, id);
    if (!before) {
      return Helpers.toolOk({ deleted: false, id, note: 'Job not found.' });
    }
    const res = yield* Helpers.runCommand(commands, 'jobs/delete-job', { id }, actor);
    return res.ok
      ? Helpers.toolOk({
          deleted: true,
          id,
          syncId: res.syncId,
          before: before.job,
          cascadedContacts: before.contacts.length,
          hadFit: Boolean(before.fit),
          hadResume: Boolean(before.resume),
          hadInterviewPrep: Boolean(before.interviewPrep),
        })
      : Helpers.toolErr(res.reason, { code: res.code });
  });
}

function addJobTool<R>(
  db: Database2.Database['Service'],
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const id = Helpers.optString(args, 'id') ?? SecureRandom.uuidV4Unsafe();
    const url = Helpers.optString(args, 'url') ?? '';
    const readUrl = Helpers.optString(args, 'readUrl');
    const input = Helpers.definedFields({
      id,
      url,
      readUrl,
      read: Boolean(Boards.boardOf(readUrl || url)?.postingId),
      company: Helpers.optString(args, 'company'),
      title: Helpers.optString(args, 'title'),
      place: Helpers.optString(args, 'place'),
      posting: Helpers.optString(args, 'posting'),
      at,
    });
    const res = yield* Helpers.runCommand(commands, 'jobs/add-job', input, actor);
    if (!res.ok) {
      return Helpers.toolErr(res.reason, { code: res.code });
    }
    const after = yield* StudioJobs.readStudioJob(db, actor.organizationId, id);
    return Helpers.toolOk({ id, operation: 'add', syncId: res.syncId, job: after?.job ?? null });
  });
}

function handleManageJob<R>(
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  return Effect.gen(function* () {
    const { organizationId } = actor;
    const db = yield* Database2.Database;
    const op = Helpers.reqString(args, 'operation');
    const at = yield* Helpers.nowIso;
    if (op === 'delete') {
      return yield* deleteJobTool(db, args, commands, actor);
    }
    if (op === 'add') {
      return yield* addJobTool(db, args, commands, actor, at);
    }
    const id = Helpers.reqString(args, 'id');
    if (!id || !op) {
      return Helpers.toolErr('`operation` and `id` are required.');
    }
    const spec = jobUpdateSpec(op, id, args, at);
    if (!spec.ok) {
      return Helpers.toolErr(spec.error);
    }
    const before = yield* StudioJobs.readStudioJob(db, organizationId, id);
    const res = yield* Helpers.runCommand(commands, spec.command, spec.input, actor);
    if (!res.ok) {
      return Helpers.toolErr(res.reason, { code: res.code });
    }
    const after = yield* StudioJobs.readStudioJob(db, organizationId, id);
    return Helpers.toolOk({
      id,
      operation: op,
      syncId: res.syncId,
      changed: Helpers.changedFields(
        Helpers.recordOf(before?.job ?? null),
        Helpers.recordOf(after?.job ?? null),
      ),
      job: after?.job ?? null,
    });
  });
}

export function runJobsActionTool<R>(
  name: string,
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  const handlers = {
    manage_job: () => handleManageJob(args, commands, actor),
    manage_contact: () =>
      Effect.gen(function* () {
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        if (op === 'remove') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to remove a contact.');
          }
          const res = yield* Helpers.runCommand(commands, 'jobs/remove-contact', { id }, actor);
          return res.ok
            ? Helpers.toolOk({ deleted: true, id, syncId: res.syncId })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op === 'add') {
          const jobId = Helpers.reqString(args, 'jobId');
          const nameValue = Helpers.reqString(args, 'name');
          if (!jobId || !nameValue) {
            return Helpers.toolErr('`jobId` and `name` are required to add a contact.');
          }
          const id = Helpers.optString(args, 'id') ?? SecureRandom.uuidV4Unsafe();
          const res = yield* Helpers.runCommand(
            commands,
            'jobs/add-contact',
            {
              id,
              jobId,
              name: nameValue,
              kind: Helpers.optString(args, 'kind') ?? 'other',
              email: Helpers.optString(args, 'email') ?? '',
              profileUrl: Helpers.optString(args, 'profileUrl') ?? '',
              notes: Helpers.optString(args, 'notes') ?? '',
              lastContactedAt: Helpers.optString(args, 'lastContactedAt') ?? '',
              at,
            },
            actor,
          );
          if (!res.ok) {
            return Helpers.toolErr(res.reason, { code: res.code });
          }
          const detail = yield* StudioJobs.readStudioJob(
            yield* Database2.Database,
            organizationId,
            jobId,
          );
          return Helpers.toolOk({
            id,
            operation: 'add',
            syncId: res.syncId,
            contact: detail?.contacts.find((item) => item.id === id) ?? null,
          });
        }
        if (op === 'edit') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to edit a contact.');
          }
          const input = Helpers.definedFields({
            id,
            name: Helpers.optString(args, 'name'),
            kind: Helpers.optString(args, 'kind'),
            email: Helpers.optString(args, 'email'),
            profileUrl: Helpers.optString(args, 'profileUrl'),
            notes: Helpers.optString(args, 'notes'),
            lastContactedAt: Helpers.optString(args, 'lastContactedAt'),
            contactedNow: Helpers.optBool(args, 'contactedNow'),
            at,
          });
          const res = yield* Helpers.runCommand(commands, 'jobs/edit-contact', input, actor);
          return res.ok
            ? Helpers.toolOk({ id, operation: 'edit', syncId: res.syncId })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        return Helpers.toolErr('`operation` must be add, edit, or remove.');
      }),
    edit_resume: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const id = Helpers.optString(args, 'id') ?? Resume.generalResumeId;
        const index = Helpers.optInt(args, 'index');
        const text = Helpers.optString(args, 'text');
        if (index === undefined || text === undefined) {
          return Helpers.toolErr('`index` and `text` are required.');
        }
        const before = yield* StudioJobs.readStudioResume(db, organizationId, id);
        const input = Helpers.definedFields({
          id,
          index,
          text,
          factIds: Helpers.rawField(args, 'factIds'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/edit-resume', input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const after = yield* StudioJobs.readStudioResume(db, organizationId, id);
        return Helpers.toolOk({
          id,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          resume: after,
        });
      }),
    generate_resume: () =>
      Effect.gen(function* () {
        const id = Helpers.optString(args, 'id') ?? Resume.generalResumeId;
        const input = Helpers.definedFields({
          id,
          allowFlagged: Helpers.optBool(args, 'allowFlagged'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/write-resume', input, actor);
        return res.ok
          ? Helpers.toolOk({ id, queued: true, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    save_resume_snapshot: () =>
      Effect.gen(function* () {
        const id = Helpers.optString(args, 'id') ?? Resume.generalResumeId;
        const res = yield* Helpers.runCommand(
          commands,
          'jobs/save-resume-snapshot',
          { id, at: yield* Helpers.nowIso },
          actor,
        );
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const resume = yield* StudioJobs.readStudioResume(
          yield* Database2.Database,
          organizationId,
          id,
        );
        return Helpers.toolOk({
          id,
          syncId: res.syncId,
          snapshotCount: resume?.snapshots.length ?? 0,
        });
      }),
    generate_interview_prep: () =>
      Effect.gen(function* () {
        const jobId = Helpers.reqString(args, 'jobId');
        if (!jobId) {
          return Helpers.toolErr('`jobId` is required.');
        }
        const input = Helpers.definedFields({
          id: jobId,
          allowFlagged: Helpers.optBool(args, 'allowFlagged'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'jobs/write-interview-prep', input, actor);
        return res.ok
          ? Helpers.toolOk({ jobId, queued: true, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    rate_job: () =>
      Effect.gen(function* () {
        const jobId = Helpers.reqString(args, 'jobId');
        if (!jobId) {
          return Helpers.toolErr('`jobId` is required.');
        }
        const res = yield* Helpers.runCommand(
          commands,
          'jobs/rate-job',
          { id: jobId, at: yield* Helpers.nowIso },
          actor,
        );
        return res.ok
          ? Helpers.toolOk({ jobId, queued: true, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    set_source: () =>
      Effect.gen(function* () {
        const id = Helpers.reqString(args, 'id');
        const enabled = Helpers.optBool(args, 'enabled');
        if (!id || enabled === undefined) {
          return Helpers.toolErr('`id` and boolean `enabled` are required.');
        }
        const res = yield* Helpers.runCommand(
          commands,
          'jobs/set-source',
          { id, enabled, at: yield* Helpers.nowIso },
          actor,
        );
        return res.ok
          ? Helpers.toolOk({ id, enabled, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    pull_jobs_now: () =>
      Effect.gen(function* () {
        const res = yield* Helpers.runCommand(
          commands,
          'jobs/pull-now',
          { at: yield* Helpers.nowIso },
          actor,
        );
        return res.ok
          ? Helpers.toolOk({ queued: true, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
  };
  const handler = Object.entries(handlers).find(([key]) => key === name)?.[1];
  if (handler) {
    return handler();
  }
  return null;
}
