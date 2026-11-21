import { StudioSource } from '@features/studio/components/studio-source';
import type {
  CannedAction,
  ChatMessage,
  Job,
  Studio,
} from '@features/studio/components/studio-source';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { jobs } from '@/lib/sample/data';
import { fitOf, resumeOf } from '@/lib/sample/fit';

/**
 * The sample source of the studio in a development build: the sample jobs,
 * fit ratings and resumes, the canned replies of the Home chat, the canned
 * actions and the question for you. The replies are fixed text. They show
 * what each action starts, not a model. The knowledge bank is real, so no
 * reply here says that it added to it or names a part of it. A production
 * build never loads this file.
 */

type Flow = 'job' | null;

const cannedActions: ReadonlyArray<CannedAction> = ['Add a project', 'Add a job', 'Show new jobs'];

/** The reply to each message about the work, until the Home chat can write to the bank. */
const notConnected =
  'The studio chat cannot add to your knowledge bank yet, so nothing was saved. To keep this, open the knowledge bank and add it to a project yourself.';

const firstMessages: ReadonlyArray<ChatMessage> = [
  { id: 0, from: 'you', text: 'Show me what is new in my jobs.' },
  {
    id: 1,
    from: 'app',
    text: `${jobs.filter((job) => job.isNew).length} new jobs since yesterday, best fit first.`,
    newJobs: true,
  },
];

const savedCount = jobs.filter((job) => job.stage === 'Saved').length;

const question = {
  text: `You saved ${savedCount} jobs and have not applied to any of them. Should they stay in Saved?`,
  answers: ['Keep them in Saved', 'Not now'],
  // The question follows the first talk, so new replies come after it.
  after: firstMessages.length,
};

/**
 * The sample studio. `say` adds a message from the owner and the studio's
 * reply. "Add a job" starts its flow, and the next message answers it.
 * "Add a project" never reaches here: Home opens the knowledge bank for it.
 */
function useSampleStudio(): Studio {
  const [messages, setMessages] = useState<ReadonlyArray<ChatMessage>>(firstMessages);
  const [draft, setDraft] = useState('');
  const [flow, setFlow] = useState<Flow>(null);
  const [questionOpen, setQuestionOpen] = useState(true);
  const [addedJobs, setAddedJobs] = useState<ReadonlyArray<Job>>([]);

  const allJobs = [...addedJobs, ...jobs];
  const post = (you: string, reply: string, newJobs?: boolean) =>
    setMessages((list) => [
      ...list,
      { id: list.length, from: 'you', text: you },
      { id: list.length + 1, from: 'app', text: reply, newJobs },
    ]);

  const reply = (text: string) => {
    if (flow === 'job') {
      setAddedJobs([
        {
          id: `added-${addedJobs.length}`,
          title: text.length > 90 ? `${text.slice(0, 90)}…` : text,
          company: 'Added by you',
          place: 'Place not read yet',
          score: null,
          recommendation: null,
          isNew: true,
          stage: 'Found',
        },
        ...addedJobs,
      ]);
      setFlow(null);
      return 'I added the job to Jobs as Found. Its fit rating shows there once I have read the posting.';
    }
    return notConnected;
  };

  const say = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    post(trimmed, reply(trimmed));
    setDraft('');
  };

  const start = (action: CannedAction) => {
    if (action === 'Add a job') {
      setFlow('job');
      post(action, 'Paste a link to the posting, or the posting text.');
    } else {
      setFlow(null);
      post(
        action,
        `${allJobs.filter((job) => job.isNew).length} new jobs since yesterday, best fit first.`,
        true,
      );
    }
  };

  const answer = (choice: string) => {
    setQuestionOpen(false);
    post(
      `${choice}.`,
      choice === question.answers[0]
        ? 'They stay in Saved.'
        : 'I will not ask about them again today.',
    );
  };

  return {
    jobs: allJobs,
    fitOf,
    resumeOf,
    chat: {
      messages,
      draft,
      setDraft,
      say,
      actions: cannedActions,
      start,
      question: questionOpen ? question : null,
      answer,
    },
  };
}

/** Gives the studio screens the sample source. */
export function SampleStudioSource({ children }: { readonly children: ReactNode }) {
  return <StudioSource studio={useSampleStudio()}>{children}</StudioSource>;
}
