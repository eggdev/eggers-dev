import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLineEdit } from '@repo/jobs/contract/resume';
import * as ResumeClaims from '@repo/jobs/contract/resume-claims';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import type { ResumeEntry, ResumeSources } from '@repo/jobs/contract/resume-document';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as Publication from '@repo/jobs/service/publication.server';
import * as ResumeModule from '@repo/jobs/service/resume';
import type { Grounding } from '@repo/jobs/service/resume';
import * as ResumeHuman from '@repo/jobs/service/resume-human';
import * as ResumePlan from '@repo/jobs/service/resume-plan';
import type { TypeOf } from '@repo/sync/contract/fields';
import * as JobsModule from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

type EditInput = TypeOf<typeof Resume.editResume.input>;

function rearrangedLines(
  lines: ResumeRow['lines'],
  input: EditInput,
  siblings: ReadonlyArray<ResumeEntry> | undefined,
): ResumeRow['lines'] | string {
  const { index, text, action } = input;
  const targetIndex = input.targetIndex ?? undefined;
  const line = lines[index];
  const position = siblings?.findIndex((entry) => entry.index === index) ?? -1;
  if (!line || siblings?.[position]?.line.text !== text || input.factIds) {
    return 'The line changed or is no longer visible.';
  }

  const rearranged = [...lines];
  if (action === 'remove' && targetIndex === undefined) {
    rearranged.splice(index, 1);
    return rearranged;
  }

  const sibling = siblings?.[position + (action === 'up' ? -1 : 1)];
  const target = sibling ? lines[sibling.index] : undefined;
  if (
    action === 'remove' ||
    !sibling ||
    !target ||
    (targetIndex !== undefined && targetIndex !== sibling.index)
  ) {
    return 'Choose an adjacent visible line in this section.';
  }
  rearranged[index] = target;
  rearranged[sibling.index] = line;
  return rearranged;
}

function lineEditOf(
  lines: ResumeRow['lines'],
  input: EditInput,
  siblings: ReadonlyArray<ResumeEntry> | undefined,
  { bank, grounding, sources }: { bank: BankRecords; grounding: Grounding; sources: ResumeSources },
): ResumeLineEdit | string {
  const { index } = input;
  if ((index !== lines.length && !siblings) || typeof input.targetIndex === 'number') {
    return 'Choose a visible resume line to edit.';
  }
  if (index === lines.length && !Resume.canAddBullet(lines)) {
    return 'Remove a line before adding another bullet.';
  }
  const line = lines[index];
  const draft = {
    part: line?.part ?? 'Action',
    text: ResumeClaims.normalized(input.text),
    factIds: [...new Set(input.factIds ?? line?.factIds)],
  };
  if (draft.text === '' || (draft.factIds.length === 0 && draft.part !== 'Summary')) {
    return 'A line needs text and the facts behind it.';
  }
  const verdict = ResumeModule.judged(draft, grounding);
  if (verdict.kind === 'refused') {
    return `${verdict.reason} To add information, update the bank first.`;
  }
  const omitted = ResumePlan.omittedFactIdsOf(bank);
  const candidate = ResumeModule.editedLine(verdict, grounding);
  if (
    draft.factIds.some((factId) => omitted.has(factId)) ||
    !ResumeDocument.visibleLineGroups([candidate], sources).some((group) => group.length > 0)
  ) {
    return 'Choose facts from a visible resume role or project.';
  }
  return { index, text: draft.text, factIds: draft.factIds };
}

export const editResumeServer = Publication.serverChange(Resume.editResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const { id, index, action, expectedUpdatedAt } = input;
      if (!id.trim() || !Number.isSafeInteger(index) || index < 0) {
        return yield* refuse('invalid-value', 'Choose a visible resume line to edit.');
      }
      const current = yield* Resumes.findResume(db, organizationId, id);
      if (!current || current.state === 'writing') {
        return yield* refuse('invalid-value', 'Wait for a resume before editing it.');
      }
      if (Resumes.hasPendingLineEdit(current) || current.lines.some((line) => line.checking)) {
        return yield* refuse('invalid-value', 'Wait for the current edit to finish checking.');
      }
      if (
        typeof expectedUpdatedAt === 'string' &&
        expectedUpdatedAt !== current.updatedAt.toISOString()
      ) {
        return yield* refuse('invalid-value', 'The resume changed. Reopen the line and try again.');
      }

      const { bank, fullProfile, grounding } = yield* WriteResume.resumeGroundingOf(
        db,
        organizationId,
        id,
      );
      const sources = ResumeHuman.documentSourcesOf(bank, fullProfile);
      const siblings = ResumeDocument.visibleLineGroups(current.lines, sources).find((group) =>
        group.some((entry) => entry.index === index),
      );
      const updatedAt = Resumes.nextEditVersion(current, yield* Clock.currentTimeMillis);

      if (action) {
        const lines = rearrangedLines(current.lines, input, siblings);
        if (typeof lines === 'string') {
          return yield* refuse('invalid-value', lines);
        }
        const saved = yield* Resumes.saveResume(db, {
          ...current,
          lines,
          lineEdit: null,
          updatedAt,
        });
        return [Resumes.resumeChange(saved)];
      }

      const lineEdit = lineEditOf(current.lines, input, siblings, { bank, grounding, sources });
      if (typeof lineEdit === 'string') {
        return yield* refuse('invalid-value', lineEdit);
      }
      const saved = yield* Resumes.saveResume(db, { ...current, lineEdit, updatedAt });
      const editVersion = saved.updatedAt.toISOString();
      const outbox = yield* JobsModule.Outbox;
      yield* outbox.enqueue(
        db,
        WriteResume.writeResumes,
        { jobId: id, editVersion },
        { id: `resume-check:${organizationId}:${id}:${editVersion}`, organizationId },
      );
      return [Resumes.resumeChange(saved)];
    }),
});
