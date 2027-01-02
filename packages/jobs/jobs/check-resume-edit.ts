import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLineEdit } from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as WriteResumeCommit from '@repo/jobs/jobs/write-resume-commit';
import * as Fits from '@repo/jobs/repo/fits';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import * as PangramModule from '@repo/jobs/service/pangram';
import * as Publication from '@repo/jobs/service/publication.server';
import * as ResumeModule from '@repo/jobs/service/resume';
import * as ResumeHuman from '@repo/jobs/service/resume-human';
import * as ResumePlan from '@repo/jobs/service/resume-plan';
import * as ResumeRun from '@repo/jobs/service/resume-run';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Clock, Effect, Result } from 'effect';

function editInputs(db: SqlDatabase, current: ResumeRow) {
  return Effect.gen(function* () {
    const { organizationId, id } = current;
    const [sources, fit] = yield* Effect.all([
      WriteResumeCommit.resumeSourcesOf(db, organizationId, id),
      id === Resume.generalResumeId ? Effect.succeed(null) : Fits.findFit(db, organizationId, id),
    ]);
    const { bank, profile, fullProfile, voice } = sources;
    return {
      sources: ResumeHuman.documentSourcesOf(bank, fullProfile),
      omitted: ResumePlan.omittedFactIdsOf(bank),
      grounding: ResumeGrounding.groundingOf({ ...bank, profile }),
      version: WriteResumeCommit.versionOf(bank, profile, fullProfile, voice),
      render: (lines: ResumeRow['lines']) =>
        ResumeHuman.renderedResumeTextOf(
          lines,
          bank,
          fullProfile,
          id === Resume.generalResumeId,
          (fit?.technologies ?? []).map((tech) => tech.key),
        ),
    };
  });
}

function checkCandidate(
  current: ResumeRow,
  edit: ResumeLineEdit,
  inputs: Effect.Success<ReturnType<typeof editInputs>>,
) {
  return Effect.gen(function* () {
    const original = current.lines[edit.index];
    const { grounding, sources } = inputs;
    if (!Number.isSafeInteger(edit.index) || edit.index < 0 || edit.index > current.lines.length) {
      return { reason: 'Choose a visible resume line to edit.' } as const;
    }
    const verdict = ResumeModule.judged(
      { part: original?.part ?? 'Action', text: edit.text, factIds: edit.factIds },
      grounding,
    );
    if (verdict.kind === 'refused') {
      return { reason: verdict.reason } as const;
    }
    const saved = ResumeModule.editedLine(verdict, grounding);
    const lines = [...current.lines];
    lines[edit.index] = saved;
    if (
      edit.factIds.some((id) => inputs.omitted.has(id)) ||
      (original &&
        !ResumeDocument.visibleLineGroups([original], sources).some((group) => group.length > 0)) ||
      !ResumeDocument.visibleLineGroups([saved], sources).some((group) => group.length > 0)
    ) {
      return {
        reason: 'The bank changed while checking this edit. Reopen the resume and try again.',
      } as const;
    }
    const pangram = yield* PangramModule.Pangram;
    if (!pangram.configured) {
      return { reason: 'Pangram is not connected, so the resume could not be checked.' } as const;
    }
    if (verdict.kind === 'reword') {
      const refusalOf = yield* ResumeRun.refusalsOf([verdict]);
      const reason = refusalOf(verdict);
      if (reason) {
        return { reason } as const;
      }
    }
    const rendered = inputs.render(lines);
    const check = yield* pangram.check(rendered).pipe(Effect.result);
    if (Result.isFailure(check)) {
      return { reason: 'Pangram could not check the resume. Try again.' } as const;
    }
    if (!check.success.isStrictlyHuman) {
      return { reason: 'Pangram did not classify the full resume as 100% human-written.' } as const;
    }
    return { lines, rendered } as const;
  });
}

/** Checks proposed copy outside the transaction. Only the matching edit can replace confirmed lines. */
export function checkResumeEdit(current: ResumeRow, editVersion: string, key: string) {
  return Effect.gen(function* () {
    const edit = current.lineEdit;
    if (
      !edit ||
      edit.reason ||
      current.state === 'writing' ||
      current.updatedAt.toISOString() !== editVersion
    ) {
      return;
    }
    const { organizationId, id } = current;
    const inputs = yield* editInputs(yield* DatabaseModule.Database, current);
    const checked = yield* checkCandidate(current, edit, inputs);
    yield* Publication.commitAsSystem(organizationId, key, (tx) =>
      Effect.gen(function* () {
        const latest = yield* Resumes.findResume(tx, organizationId, id);
        if (
          !latest?.lineEdit ||
          latest.lineEdit.reason ||
          latest.state === 'writing' ||
          latest.updatedAt.toISOString() !== editVersion
        ) {
          return [];
        }
        let { reason } = checked;
        if (checked.lines) {
          const fresh = yield* editInputs(tx, latest);
          if (
            inputs.version !== fresh.version ||
            checked.rendered !== fresh.render(checked.lines)
          ) {
            reason = 'The resume sources changed during the check. Try again.';
          }
        }
        return [
          Resumes.resumeChange(
            yield* Resumes.saveResume(tx, {
              ...latest,
              lines: !reason && checked.lines ? checked.lines : latest.lines,
              lineEdit: reason
                ? { ...edit, reason: reason.slice(0, Resume.resumeLimits.reason) }
                : null,
              updatedAt: Resumes.nextEditVersion(latest, yield* Clock.currentTimeMillis),
            }),
          ),
        ];
      }),
    );
  });
}
