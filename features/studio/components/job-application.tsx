import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { dayLabel } from '@features/studio/components/job-parts';
import { closesAhead, isFresh, postedLabel } from '@features/studio/components/jobs-list';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Select } from '@repo/design-system/ui/select';
import { Text } from '@repo/design-system/ui/text';
import { followUpDue } from '@repo/jobs/contract/application-summary';
import {
  applicationLimits,
  editApplication,
  followUpDays,
  howApplied,
  howAppliedLabels,
} from '@repo/jobs/contract/applications';
import type { HowApplied } from '@repo/jobs/contract/applications';
import { ghostSignalOf } from '@repo/jobs/contract/job-signals';
import type { Job } from '@repo/jobs/contract/jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId } from 'react';
import { View } from 'react-native';

/*
 * The application of one job on its screen: the posting's own details, how
 * and when the owner applied, the follow-up, and the notes. Each control
 * saves at once, as every studio form does.
 */

const pad = (value: number) => String(value).padStart(2, '0');

/** A stored time as the local day it falls on, such as "2026-12-08", or '' for none. */
export function dateText(iso: string | null | undefined): string {
  const time = Date.parse(iso ?? '');
  if (Number.isNaN(time)) {
    return '';
  }
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A typed day as a stored time at noon of that local day, or undefined when it is not a day. */
export function timeOfDate(text: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(text.trim());
  if (!match) {
    return undefined;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  return date.getMonth() === month - 1 && date.getDate() === day ? date.toISOString() : undefined;
}

/** Why a typed day cannot be saved, or undefined. An empty one clears the day. */
export function dateProblem(text: string): string | undefined {
  return text.trim() === '' || timeOfDate(text) ? undefined : 'Type a date such as 2026-12-08.';
}

/**
 * One line of what the board says about the posting: how long ago it went
 * up, its deadline to apply, the workplace, the kind of employment, the
 * team and the pay. A fresh
 * posting says so, since applying in its first 72 hours counts.
 */
export function PostingDetails({ job, now }: { readonly job: Job; readonly now: number }) {
  const posted = postedLabel(job.postedAt, now);
  const closes = closesAhead(job, now) ? `Closes ${dayLabel(job.closesAt ?? '')}` : '';
  const ghost = ghostSignalOf(job, now);
  const details = [posted, closes, job.workplace, job.employment, job.department]
    .map((part) => part?.trim() ?? '')
    .filter(Boolean);
  const pay = job.pay?.trim() ?? '';
  if (details.length === 0 && pay === '' && !ghost) {
    return null;
  }
  return (
    <View className="gap-1">
      {details.length > 0 || isFresh(job, now) ? (
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          {isFresh(job, now) ? (
            <Text variant="caption" className="font-medium">
              Fresh
            </Text>
          ) : null}
          {details.length > 0 ? (
            <Text variant="caption" tone="muted" className="text-pretty">
              {details.join(' · ')}
            </Text>
          ) : null}
        </View>
      ) : null}
      {pay ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          {`Pay: ${pay}`}
        </Text>
      ) : null}
      {ghost ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          {`${ghost.label}: ${ghost.detail}`}
        </Text>
      ) : null}
    </View>
  );
}

const wayOptions = [
  { value: '', label: howAppliedLabels[''] },
  ...howApplied.map((way) => ({ value: way, label: howAppliedLabels[way] })),
];

const isWay = (value: string): value is HowApplied | '' =>
  value === '' || howApplied.some((way) => way === value);

/**
 * The follow-up: its day, and one row under it that says whether it is due,
 * with "Mark follow-up done", or offers "Follow up in a week" when none is
 * set. The row keeps its height in each state, so nothing below it moves.
 */
function FollowUp({
  job,
  now,
  save,
}: {
  readonly job: Job;
  readonly now: number;
  readonly save: (change: {
    readonly followUpAt?: string;
    readonly followUpInDays?: number;
  }) => void;
}) {
  const due = followUpDue(job, now);
  return (
    <View className="gap-3">
      <SavedField
        label="Follow up on"
        hint="A date, such as 2026-12-08. Moving the job to Applied sets one a week later."
        value={dateText(job.followUpAt)}
        problemOf={dateProblem}
        save={(text) => save({ followUpAt: text.trim() === '' ? '' : (timeOfDate(text) ?? '') })}
        inputMode="numeric"
        autoComplete="off"
      />
      <View className="min-h-11 flex-row items-center gap-3">
        {due ? (
          <Text variant="caption" tone="danger" className="font-medium" role="status">
            Follow-up due
          </Text>
        ) : null}
        {job.followUpAt ? (
          <Button size="small" onPress={() => save({ followUpAt: '' })}>
            Mark follow-up done
          </Button>
        ) : (
          <Button size="small" onPress={() => save({ followUpInDays: followUpDays })}>
            Follow up in a week
          </Button>
        )}
      </View>
    </View>
  );
}

/**
 * How and when the owner applied, and the follow-up. It shows at every
 * stage with the same fields, so a stage change fills them in and moves
 * nothing on the page. The way to apply starts as "Not set".
 */
export function ApplicationPanel({
  job,
  now,
  track,
}: {
  readonly job: Job;
  readonly now: number;
  readonly track: (transactionId: string) => void;
}) {
  const edit = useCommand(editApplication);
  const wayId = useId();
  const save = (change: {
    readonly appliedVia?: HowApplied | '';
    readonly appliedAt?: string;
    readonly followUpAt?: string;
    readonly followUpInDays?: number;
  }) => track(edit({ id: job.id, ...change }));
  return (
    <FormSection title="Application">
      <View className="gap-1.5">
        <FieldLabel htmlFor={wayId}>How I applied</FieldLabel>
        <Text variant="caption" tone="muted" className="text-pretty">
          The Applications summary shows which way gets answers.
        </Text>
        <Select
          id={wayId}
          value={job.appliedVia ?? ''}
          options={wayOptions}
          className="self-start"
          onChange={(value) => {
            if (isWay(value)) {
              save({ appliedVia: value });
            }
          }}
        />
      </View>
      <SavedField
        label="Applied on"
        hint="A date, such as 2026-12-08. Moving the job to Applied sets it."
        value={dateText(job.appliedAt)}
        problemOf={dateProblem}
        save={(text) => save({ appliedAt: text.trim() === '' ? '' : (timeOfDate(text) ?? '') })}
        inputMode="numeric"
        autoComplete="off"
      />
      <FollowUp job={job} now={now} save={save} />
    </FormSection>
  );
}

/** The notes of a job: free text that saves itself. Every job has them, at any stage. */
export function NotesField({
  job,
  track,
}: {
  readonly job: Job;
  readonly track: (transactionId: string) => void;
}) {
  const edit = useCommand(editApplication);
  return (
    <SavedField
      label="Notes"
      hint="Anything about this job: who you spoke to, what they asked, what to say next."
      multiline
      value={job.notes ?? ''}
      save={(notes) => track(edit({ id: job.id, notes }))}
      maxLength={applicationLimits.notes}
      autoComplete="off"
    />
  );
}
