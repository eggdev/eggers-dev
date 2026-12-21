import type { Actor } from '@repo/identity/types/actor';
import { boardOf } from '@repo/jobs/contract/boards';
import { generalResumeId } from '@repo/jobs/contract/resume';
import { readStudioJob, readStudioResume } from '@repo/jobs/service/studio-jobs';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

import {
  changedFields,
  definedFields,
  nowIso,
  optBool,
  optInt,
  optString,
  optStringList,
  recordOf,
  reqString,
  runCommand,
  toolErr,
  toolOk,
} from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

type JobUpdateSpec =
  | { readonly ok: true; readonly command: string; readonly input: Record<string, unknown> }
  | { readonly ok: false; readonly error: string };

function jobUpdateSpec(
  op: string,
  id: string,
  args: Record<string, unknown>,
  at: string,
): JobUpdateSpec {
  if (op === 'edit') {
    return {
      ok: true,
      command: 'jobs/edit-job',
      input: definedFields({
        id,
        company: optString(args, 'company'),
        title: optString(args, 'title'),
        place: optString(args, 'place'),
        posting: optString(args, 'posting'),
        url: optString(args, 'url'),
        at,
      }),
    };
  }
  if (op === 'set_stage') {
    const stage = reqString(args, 'stage');
    if (!stage) {
      return { ok: false, error: '`stage` is required for set_stage.' };
    }
    return { ok: true, command: 'jobs/set-stage', input: { id, stage, at } };
  }
  if (op === 'edit_application') {
    return {
      ok: true,
      command: 'jobs/edit-application',
      input: definedFields({
        id,
        appliedVia: optString(args, 'appliedVia'),
        appliedAt: optString(args, 'appliedAt'),
        followUpAt: optString(args, 'followUpAt'),
        followUpInDays: optInt(args, 'followUpInDays'),
        notes: optString(args, 'notes'),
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
  db: Database['Service'],
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  return Effect.gen(function* () {
    const id = reqString(args, 'id');
    if (!id) {
      return toolErr('`id` is required to delete a job.');
    }
    const before = yield* readStudioJob(db, actor.organizationId, id);
    if (!before) {
      return toolOk({ deleted: false, id, note: 'Job not found.' });
    }
    const res = yield* runCommand(commands, 'jobs/delete-job', { id }, actor);
    return res.ok
      ? toolOk({
          deleted: true,
          id,
          syncId: res.syncId,
          before: before.job,
          cascadedContacts: before.contacts.length,
          hadFit: Boolean(before.fit),
          hadResume: Boolean(before.resume),
          hadInterviewPrep: Boolean(before.interviewPrep),
        })
      : toolErr(res.reason, { code: res.code });
  });
}

function addJobTool<R>(
  db: Database['Service'],
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const id = optString(args, 'id') ?? crypto.randomUUID();
    const url = optString(args, 'url') ?? '';
    const readUrl = optString(args, 'readUrl');
    const input = definedFields({
      id,
      url,
      readUrl,
      read: Boolean(boardOf(readUrl || url)?.postingId),
      company: optString(args, 'company'),
      title: optString(args, 'title'),
      place: optString(args, 'place'),
      posting: optString(args, 'posting'),
      at,
    });
    const res = yield* runCommand(commands, 'jobs/add-job', input, actor);
    if (!res.ok) {
      return toolErr(res.reason, { code: res.code });
    }
    const after = yield* readStudioJob(db, actor.organizationId, id);
    return toolOk({ id, operation: 'add', syncId: res.syncId, job: after?.job ?? null });
  });
}

function handleManageJob<R>(args: Record<string, unknown>, commands: CommandMap<R>, actor: Actor) {
  return Effect.gen(function* () {
    const { organizationId } = actor;
    const db = yield* Database;
    const op = reqString(args, 'operation');
    const at = yield* nowIso;
    if (op === 'delete') {
      return yield* deleteJobTool(db, args, commands, actor);
    }
    if (op === 'add') {
      return yield* addJobTool(db, args, commands, actor, at);
    }
    const id = reqString(args, 'id');
    if (!id || !op) {
      return toolErr('`operation` and `id` are required.');
    }
    const spec = jobUpdateSpec(op, id, args, at);
    if (!spec.ok) {
      return toolErr(spec.error);
    }
    const before = yield* readStudioJob(db, organizationId, id);
    const res = yield* runCommand(commands, spec.command, spec.input, actor);
    if (!res.ok) {
      return toolErr(res.reason, { code: res.code });
    }
    const after = yield* readStudioJob(db, organizationId, id);
    return toolOk({
      id,
      operation: op,
      syncId: res.syncId,
      changed: changedFields(recordOf(before?.job ?? null), recordOf(after?.job ?? null)),
      job: after?.job ?? null,
    });
  });
}

export function runJobsActionTool<R>(
  name: string,
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  switch (name) {
    case 'manage_job': {
      return handleManageJob(args, commands, actor);
    }
    case 'manage_contact': {
      return Effect.gen(function* () {
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        if (op === 'remove') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to remove a contact.');
          }
          const res = yield* runCommand(commands, 'jobs/remove-contact', { id }, actor);
          return res.ok
            ? toolOk({ deleted: true, id, syncId: res.syncId })
            : toolErr(res.reason, { code: res.code });
        }
        if (op === 'add') {
          const jobId = reqString(args, 'jobId');
          const nameValue = reqString(args, 'name');
          if (!jobId || !nameValue) {
            return toolErr('`jobId` and `name` are required to add a contact.');
          }
          const id = optString(args, 'id') ?? crypto.randomUUID();
          const res = yield* runCommand(
            commands,
            'jobs/add-contact',
            {
              id,
              jobId,
              name: nameValue,
              kind: optString(args, 'kind') ?? 'other',
              email: optString(args, 'email') ?? '',
              profileUrl: optString(args, 'profileUrl') ?? '',
              notes: optString(args, 'notes') ?? '',
              lastContactedAt: optString(args, 'lastContactedAt') ?? '',
              at,
            },
            actor,
          );
          if (!res.ok) {
            return toolErr(res.reason, { code: res.code });
          }
          const detail = yield* readStudioJob(yield* Database, organizationId, jobId);
          return toolOk({
            id,
            operation: 'add',
            syncId: res.syncId,
            contact: detail?.contacts.find((item) => item.id === id) ?? null,
          });
        }
        if (op === 'edit') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to edit a contact.');
          }
          const input = definedFields({
            id,
            name: optString(args, 'name'),
            kind: optString(args, 'kind'),
            email: optString(args, 'email'),
            profileUrl: optString(args, 'profileUrl'),
            notes: optString(args, 'notes'),
            lastContactedAt: optString(args, 'lastContactedAt'),
            contactedNow: optBool(args, 'contactedNow'),
            at,
          });
          const res = yield* runCommand(commands, 'jobs/edit-contact', input, actor);
          return res.ok
            ? toolOk({ id, operation: 'edit', syncId: res.syncId })
            : toolErr(res.reason, { code: res.code });
        }
        return toolErr('`operation` must be add, edit, or remove.');
      });
    }
    case 'edit_resume': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const id = optString(args, 'id') ?? generalResumeId;
        const index = optInt(args, 'index');
        const text = optString(args, 'text');
        if (index === undefined || text === undefined) {
          return toolErr('`index` and `text` are required.');
        }
        const before = yield* readStudioResume(db, organizationId, id);
        const input = definedFields({
          id,
          index,
          text,
          factIds: optStringList(args, 'factIds'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/edit-resume', input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const after = yield* readStudioResume(db, organizationId, id);
        return toolOk({
          id,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          resume: after,
        });
      });
    }
    case 'generate_resume': {
      return Effect.gen(function* () {
        const id = optString(args, 'id') ?? generalResumeId;
        const input = definedFields({
          id,
          allowFlagged: optBool(args, 'allowFlagged'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/write-resume', input, actor);
        return res.ok
          ? toolOk({ id, queued: true, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'save_resume_snapshot': {
      return Effect.gen(function* () {
        const id = optString(args, 'id') ?? generalResumeId;
        const res = yield* runCommand(
          commands,
          'jobs/save-resume-snapshot',
          { id, at: yield* nowIso },
          actor,
        );
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const resume = yield* readStudioResume(yield* Database, organizationId, id);
        return toolOk({ id, syncId: res.syncId, snapshotCount: resume?.snapshots.length ?? 0 });
      });
    }
    case 'generate_interview_prep': {
      return Effect.gen(function* () {
        const jobId = reqString(args, 'jobId');
        if (!jobId) {
          return toolErr('`jobId` is required.');
        }
        const input = definedFields({
          id: jobId,
          allowFlagged: optBool(args, 'allowFlagged'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'jobs/write-interview-prep', input, actor);
        return res.ok
          ? toolOk({ jobId, queued: true, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'rate_job': {
      return Effect.gen(function* () {
        const jobId = reqString(args, 'jobId');
        if (!jobId) {
          return toolErr('`jobId` is required.');
        }
        const res = yield* runCommand(
          commands,
          'jobs/rate-job',
          { id: jobId, at: yield* nowIso },
          actor,
        );
        return res.ok
          ? toolOk({ jobId, queued: true, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'set_source': {
      return Effect.gen(function* () {
        const id = reqString(args, 'id');
        const enabled = optBool(args, 'enabled');
        if (!id || enabled === undefined) {
          return toolErr('`id` and boolean `enabled` are required.');
        }
        const res = yield* runCommand(
          commands,
          'jobs/set-source',
          { id, enabled, at: yield* nowIso },
          actor,
        );
        return res.ok
          ? toolOk({ id, enabled, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'pull_jobs_now': {
      return Effect.gen(function* () {
        const res = yield* runCommand(commands, 'jobs/pull-now', { at: yield* nowIso }, actor);
        return res.ok
          ? toolOk({ queued: true, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    default: {
      return null;
    }
  }
}
