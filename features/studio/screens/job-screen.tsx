import { AgentFooter } from '@features/studio/components/agent-footer';
import { SavedField, SaveStatus, useSaving } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { FitPanel } from '@features/studio/components/fit-parts';
import { InterviewPrepPanel } from '@features/studio/components/interview-prep-panel';
import {
  ApplicationPanel,
  NotesField,
  PostingDetails,
} from '@features/studio/components/job-application';
import { JobApplyGuideCard } from '@features/studio/components/job-apply-guide';
import { ContactsPanel } from '@features/studio/components/job-contacts';
import { StageSelect, dayLabel, jobLine } from '@features/studio/components/job-parts';
import {
  EmptyState,
  SectionTitle,
  detailColumn,
  externalLink,
} from '@features/studio/components/parts';
import { PromptAlertCard } from '@features/studio/components/prompt-alert-card';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { WatchFromJob } from '@features/studio/components/watching-parts';
import { studioPaths } from '@features/studio/gate';
import { ResumeScreen } from '@features/studio/screens/resume-screen';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Text } from '@repo/design-system/ui/text';
import { mayFocusField } from '@repo/design-system/ui/text-field';
import { isWebAddress, problemSentences } from '@repo/jobs/contract/boards';
import { deleteJob, editJob, jobsLimits } from '@repo/jobs/contract/jobs';
import type { Job } from '@repo/jobs/contract/jobs';
import { allJobAlertsOf } from '@repo/jobs/contract/prompt-guard';
import { useFit, useJobs } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId } from 'react';
import { View } from 'react-native';

const back = { label: 'Jobs', href: studioPaths.jobs } as const;

/** Why a link cannot be kept, as a sentence, or undefined. */
const linkProblem = (text: string) =>
  text.trim() === '' || isWebAddress(text)
    ? undefined
    : 'Paste the whole link, starting with https://.';

/** Where a job came from, in words. */
function sourceLine(job: Job): string {
  const found = dayLabel(job.foundAt);
  switch (job.foundBy || job.source) {
    case 'pull': {
      return `Found by the hourly pull on ${found}.`;
    }
    case 'catalog': {
      return `Found in the board catalog on ${found}.`;
    }
    case 'hn': {
      return `Found in the Hacker News “Who is hiring?” thread on ${found}.`;
    }
    case 'x': {
      return `Found in a hiring post on X on ${found}.`;
    }
    default: {
      return `Added by you on ${found}.`;
    }
  }
}

/** The fields of a job the owner added. Each one saves itself, as in the bank. */
function OwnFields({ job, track }: { readonly job: Job; readonly track: (id: string) => void }) {
  const edit = useCommand(editJob);
  const save = (change: Partial<Pick<Job, 'company' | 'title' | 'place' | 'url' | 'posting'>>) =>
    track(edit({ id: job.id, ...change }));
  return (
    <FormSection title="Job">
      <SavedField
        label="Title"
        value={job.title}
        save={(title) => save({ title })}
        maxLength={jobsLimits.title}
        autoComplete="off"
        autoFocus={mayFocusField(job.title === '' && job.readState === 'failed')}
      />
      <SavedField
        label="Company"
        value={job.company}
        save={(company) => save({ company })}
        maxLength={jobsLimits.company}
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
      />
      <SavedField
        label="Place"
        hint="Such as a city, or Remote."
        value={job.place}
        save={(place) => save({ place })}
        maxLength={jobsLimits.place}
        autoComplete="off"
      />
      <SavedField
        label="Link to the posting"
        value={job.url}
        save={(url) => save({ url })}
        problemOf={linkProblem}
        maxLength={jobsLimits.link}
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <SavedField
        label="Posting"
        hint="The company's own text about the job."
        multiline
        value={job.posting}
        save={(posting) => save({ posting })}
        maxLength={jobsLimits.posting}
        autoComplete="off"
      />
    </FormSection>
  );
}

/** What the server says while it reads a posting, or why it could not. */
function ReadNote({ job }: { readonly job: Job }) {
  if (job.readState === 'reading') {
    return (
      <Text variant="caption" tone="muted" role="status">
        Reading the posting from its job board…
      </Text>
    );
  }
  if (job.readState === 'failed' && job.readProblem !== '') {
    return (
      <Text variant="caption" tone="danger" role="status" className="text-pretty">
        {`The studio could not read this posting. ${problemSentences[job.readProblem]} Type its title and text below.`}
      </Text>
    );
  }
  return null;
}

/**
 * One job: its title, company and place, what the board says about it, its
 * stage, the link to its posting, its fit rating and resume, the application,
 * its contacts and notes, and the posting as plain text. A job the owner added has fields to edit; a pulled job takes its
 * fields from its board. Delete asks first, and the posting is remembered so
 * a later pull does not add it again. The header names the company, since
 * the page shows the title in large type; with no company it says "Job".
 */
export function JobScreen({ id }: { readonly id: string }) {
  const jobs = useJobs();
  const fit = useFit(id);
  const { Link, ExternalLink, PlaceScreen, navigate } = useStudioRouter();
  const saving = useSaving();
  const remove = useCommand(deleteJob);
  const stageId = useId();
  const now = useDisplayClock();
  const job = jobs.find((item) => item.id === id);
  if (!job) {
    return (
      <PlaceScreen
        title="Job not found"
        back={back}
        scrollKey="job-missing"
        footer={<AgentFooter placeholder="Ask about your jobs…" />}
      >
        <EmptyState
          title="This job is not in your list"
          body="The link may be old, or you deleted the job. Your other jobs are in Jobs."
          action={
            <Link href={studioPaths.jobs} replace>
              <Button size="small">Open Jobs</Button>
            </Link>
          }
        />
      </PlaceScreen>
    );
  }
  const title = job.title.trim();
  // A job of a board, from the pull or the catalog, takes its fields from the board.
  const own = job.source !== 'pull';
  const posting = job.posting.trim();
  const link = webAddressOf(job.url);
  const alerts = allJobAlertsOf(job, fit);
  return (
    <PlaceScreen
      title={job.company.trim() || 'Job'}
      back={back}
      scrollKey={`job-${job.id}`}
      contentClassName={`@container ${detailColumn}`}
      footer={<AgentFooter placeholder="Ask about this job…" />}
    >
      <View className="gap-2">
        <Text variant="title" className="font-medium text-balance">
          {title || 'Untitled job'}
        </Text>
        {jobLine(job) ? (
          <Text variant="label" tone="muted" className="font-normal">
            {jobLine(job)}
          </Text>
        ) : null}
        <PostingDetails job={job} now={now} />
        <Text variant="caption" tone="muted" className="text-pretty">
          {sourceLine(job)}
          {job.listed ? '' : ' Its posting is no longer listed on the job board.'}
        </Text>
        <ReadNote job={job} />
        <WatchFromJob job={job} track={saving.track} />
      </View>
      <View className="gap-2">
        <View className="flex-row flex-wrap items-end gap-3">
          <View className="gap-1.5">
            <FieldLabel htmlFor={stageId}>Stage</FieldLabel>
            <StageSelect job={job} id={stageId} track={saving.track} />
          </View>
          {link ? (
            <ExternalLink href={link} className={externalLink}>
              Open the posting
              <Icon name="arrow-up-right" className="text-fg-muted" />
            </ExternalLink>
          ) : null}
        </View>
        <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
      </View>
      <JobApplyGuideCard job={job} track={saving.track} />
      {alerts.length > 0 ? <PromptAlertCard alerts={alerts} company={job.company} /> : null}
      {/* Jobs with posting text can get a hard stop after the first paint.
          On a phone, one reason and the two stacked actions need 260 px. */}
      <View className={posting ? 'min-h-65 gap-4 @md:min-h-48' : 'min-h-48 gap-4'}>
        <FitPanel job={job} />
      </View>
      <ResumeScreen id={job.id} />
      <InterviewPrepPanel job={job} />
      <ApplicationPanel job={job} now={now} track={saving.track} />
      <JobApplyGuideCard job={job} track={saving.track} mode="check" />
      <ContactsPanel jobId={job.id} track={saving.track} />
      <FormSection title="Notes">
        <NotesField job={job} track={saving.track} />
      </FormSection>
      {own ? <OwnFields job={job} track={saving.track} /> : null}
      {own ? null : (
        <View className="gap-3">
          <SectionTitle>Posting</SectionTitle>
          {posting ? (
            <Text variant="body" selectable className="text-pretty whitespace-pre-line">
              {posting}
            </Text>
          ) : (
            <Text variant="caption" tone="muted">
              The job board sent no text for this posting. Open the posting to read it.
            </Text>
          )}
        </View>
      )}
      <View className="mt-6 gap-3 border-t border-line pt-6">
        <InlineConfirm
          label="Delete job"
          question="Delete this job? A later pull will not add it again."
          className="self-start"
          onConfirm={() => {
            saving.track(remove({ id: job.id }));
            navigate(studioPaths.jobs);
          }}
        />
      </View>
    </PlaceScreen>
  );
}
