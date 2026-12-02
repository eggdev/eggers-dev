import { AgentFooter } from '@features/studio/components/agent-footer';
import { FormSection } from '@features/studio/components/bank-parts';
import { detailColumn, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { TextField, mayFocusField } from '@repo/design-system/ui/text-field';
import {
  boardOf,
  isWebAddress,
  postingKeyOf,
  providerNames,
  supportedBoards,
} from '@repo/jobs/contract/boards';
import { addJob, jobsLimits } from '@repo/jobs/contract/jobs';
import type { Job } from '@repo/jobs/contract/jobs';
import { useJobs } from '@repo/jobs/ui/use-jobs';
import { useStampedCommand } from '@repo/sync/ui/sync-provider';
import { useRef, useState } from 'react';
import type { TextInput } from 'react-native';

const back = { label: 'Jobs', href: studioPaths.jobs } as const;

type Typed = {
  readonly link: string;
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
};

const empty: Typed = {
  link: '',
  company: '',
  title: '',
  place: '',
  posting: '',
};

/** What the link means for the form: the server reads it, or the form keeps the typed fields. */
function linkNote(link: string): {
  readonly read: boolean;
  readonly note: string;
} {
  const text = link.trim();
  if (text === '') {
    return { read: false, note: '' };
  }
  const board = boardOf(text);
  if (board && board.postingId !== '') {
    return {
      read: true,
      note: `The studio reads this posting from ${providerNames[board.provider]}. The fields below are optional; what you type there stays.`,
    };
  }
  if (board) {
    return {
      read: false,
      note: 'This link opens a whole job board. To watch it, add it on the watching screen. For one job, paste the link to its posting.',
    };
  }
  return {
    read: false,
    note: `The studio cannot read this link, so it keeps the fields you type and the link. It reads postings on ${supportedBoards}.`,
  };
}

/** Why the form cannot add the job yet, by field. An empty object means it can. */
type Problems = { readonly link?: string; readonly title?: string };

function problemsOf(typed: Typed, jobs: ReadonlyArray<Job>): Problems {
  const link = typed.link.trim();
  const board = boardOf(link);
  const read = board !== undefined && board.postingId !== '';
  const key = read ? postingKeyOf(board, board.postingId) : '';
  const held = key !== '' && jobs.some((job) => job.postingKey === key || job.url === link);
  let linkProblem: string | undefined;
  if (link !== '' && !read && !isWebAddress(link)) {
    linkProblem = 'Paste the whole link, starting with https://.';
  } else if (held) {
    linkProblem = 'This job is in your list already.';
  }
  return {
    link: linkProblem,
    title:
      !read && typed.title.trim() === '' && typed.company.trim() === ''
        ? 'Type the title or the company of the job.'
        : undefined,
  };
}

/**
 * Adds a job by hand. With a link to a posting on a supported board, the
 * server reads the posting. With any other link, or none, the job holds the
 * fields the owner types. "Add job" is the one primary action, and opens
 * the new job. Enter in a field adds it too, and Cmd+Enter or Ctrl+Enter in
 * the posting text. An error shows after a press of "Add job", next to its
 * field, which takes the focus; it goes as soon as the field is fixed.
 */
export function JobAddScreen() {
  const jobs = useJobs();
  const { PlaceScreen, navigate } = useStudioRouter();
  const add = useStampedCommand(addJob);
  const [typed, setTyped] = useState<Typed>(empty);
  // The fields whose error a press of "Add job" showed. Each one hides once it is fixed.
  const [flagged, setFlagged] = useState<{
    readonly [field in keyof Problems]?: boolean;
  }>({});
  const linkField = useRef<TextInput>(null);
  const titleField = useRef<TextInput>(null);
  const once = useOnePress();
  const { read, note } = linkNote(typed.link);
  const problems = problemsOf(typed, jobs);
  const errors: Problems = {
    link: flagged.link ? problems.link : undefined,
    title: flagged.title ? problems.title : undefined,
  };
  const set = (field: keyof Typed) => (text: string) => setTyped({ ...typed, [field]: text });
  const submit = () => {
    if (problems.link || problems.title) {
      setFlagged({
        link: problems.link !== undefined,
        title: problems.title !== undefined,
      });
      (problems.link ? linkField : titleField).current?.focus();
      return;
    }
    once(() => {
      const link = typed.link.trim();
      const added = add({
        url: read ? `https://${link.replace(/^https?:\/\//iu, '')}` : link,
        read,
        company: typed.company.trim(),
        title: typed.title.trim(),
        place: typed.place.trim(),
        posting: typed.posting.trim(),
      });
      if (added) {
        setTyped(empty);
        setFlagged({});
        navigate(studioPaths.job(added.id));
      }
    });
  };
  return (
    <PlaceScreen
      title="Add a job"
      back={back}
      scrollKey="job-add"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        {`Paste the link to a posting on ${supportedBoards}, and the studio reads it. For any other job, type what you know. It starts at Found.`}
      </Text>
      <FormSection title="Posting">
        <TextField
          ref={linkField}
          label="Link to the posting"
          value={typed.link}
          error={errors.link}
          onChangeText={set('link')}
          onSubmit={submit}
          maxLength={jobsLimits.link}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          autoFocus={mayFocusField(true)}
        />
        {/* The note keeps its space, so the fields under it do not move as it changes. */}
        <Text
          variant="caption"
          tone="muted"
          role="status"
          aria-live="polite"
          className="-mt-3 min-h-18 text-pretty desktop:min-h-10"
        >
          {note || 'With no link, type at least the title or the company.'}
        </Text>
        <TextField
          ref={titleField}
          label="Title"
          value={typed.title}
          error={errors.title}
          onChangeText={set('title')}
          onSubmit={submit}
          maxLength={jobsLimits.title}
          autoComplete="off"
        />
        <TextField
          label="Company"
          value={typed.company}
          onChangeText={set('company')}
          onSubmit={submit}
          maxLength={jobsLimits.company}
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
        />
        <TextField
          label="Place"
          hint="Such as a city, or Remote."
          value={typed.place}
          onChangeText={set('place')}
          onSubmit={submit}
          maxLength={jobsLimits.place}
          autoComplete="off"
        />
        <TextField
          label="Posting text"
          hint="The company's own text about the job. Leave it empty for a posting the studio reads."
          multiline
          value={typed.posting}
          onChangeText={set('posting')}
          onSubmit={submit}
          maxLength={jobsLimits.posting}
          autoComplete="off"
        />
      </FormSection>
      <Button variant="primary" className="self-start" onPress={submit}>
        Add job
      </Button>
    </PlaceScreen>
  );
}
