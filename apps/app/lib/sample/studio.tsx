import { StudioSource } from '@features/studio/components/studio-source';
import type {
  CannedAction,
  ChatMessage,
  Job,
  Studio,
} from '@features/studio/components/studio-source';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { factCount, jobs, owner, profile, roles } from '@/lib/sample/data';
import { fitOf, resumeOf } from '@/lib/sample/fit';

/**
 * The sample source of the studio in a development build: the sample
 * information, the canned replies of the Home chat, the canned actions and
 * the question for you. The replies are fixed text. They show what each
 * action starts, not a model. A production build never loads this file.
 */

type Flow = 'context' | 'action' | 'result' | 'learning' | 'job' | 'end-date' | null;
type Fact = { text: string; project: string };

const cannedActions: ReadonlyArray<CannedAction> = ['Add a project', 'Add a job', 'Show new jobs'];

const current = roles[0].employer;

const firstMessages: ReadonlyArray<ChatMessage> = [
  {
    id: 0,
    from: 'you',
    text: 'At Quillfeather I moved card payments onto a queue. Failed payments fell from 4% to 0.6%.',
  },
  {
    id: 1,
    from: 'app',
    text: `I added 2 facts to the project "${roles[0].projects[0].title}": you led the move, and failed payments fell from 4% to 0.6%.`,
  },
];

const question = {
  text: `Your role at ${current} has no end date. Do you still work there?`,
  answers: ['Yes, I still work there', 'Add an end date'],
  // The question follows the first talk, so new replies come after it.
  after: firstMessages.length,
};

const prompts: Record<'context' | 'action' | 'result' | 'learning', string> = {
  context:
    'Let us add a project in four parts. First, the Context: what was the situation, and why did the work matter?',
  action: 'Next, the Action: what did you do yourself?',
  result: 'Next, the Result: what changed? A number helps.',
  learning: 'Last, the Learning: what did you take from the work?',
};

const nextStep = { context: 'action', action: 'result', result: 'learning' } as const;

/** The first words of the Context, as the name of the new project. */
const nameFrom = (text: string) => {
  const words = text.split(/\s+/u);
  return words.length > 8 ? `${words.slice(0, 8).join(' ')}…` : text;
};

/**
 * The sample studio. `say` adds a message from the owner and the studio's
 * reply. A canned action starts its flow, and the next messages answer it
 * step by step.
 */
function useSampleStudio(): Studio {
  const [messages, setMessages] = useState<ReadonlyArray<ChatMessage>>(firstMessages);
  const [draft, setDraft] = useState('');
  const [flow, setFlow] = useState<Flow>(null);
  const [parts, setParts] = useState<ReadonlyArray<string>>([]);
  const [questionOpen, setQuestionOpen] = useState(true);
  const [added, setAdded] = useState<ReadonlyArray<Fact>>([]);
  const [addedJobs, setAddedJobs] = useState<ReadonlyArray<Job>>([]);

  const allJobs = [...addedJobs, ...jobs];
  const post = (you: string, reply: string, newJobs?: boolean) =>
    setMessages((list) => [
      ...list,
      { id: list.length, from: 'you', text: you },
      { id: list.length + 1, from: 'app', text: reply, newJobs },
    ]);

  const reply = (text: string) => {
    if (flow === 'context' || flow === 'action' || flow === 'result') {
      setParts([...parts, text]);
      setFlow(nextStep[flow]);
      return prompts[nextStep[flow]];
    }
    if (flow === 'learning') {
      const title = nameFrom(parts[0] ?? text);
      setAdded([...[...parts, text].map((part) => ({ text: part, project: title })), ...added]);
      setParts([]);
      setFlow(null);
      return `I saved the project "${title}" with its four parts, and added 4 facts to the knowledge bank.`;
    }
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
    if (flow === 'end-date') {
      setFlow(null);
      return `I set the end of your role at ${current} to ${text}.`;
    }
    setAdded([{ text, project: `Your role at ${current}` }, ...added]);
    return `I added 1 fact to the knowledge bank, under your role at ${current}. Open the bank to move it to a project.`;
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
    if (action === 'Add a project') {
      setParts([]);
      setFlow('context');
      post(action, prompts.context);
    } else if (action === 'Add a job') {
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
    if (choice === question.answers[0]) {
      post(
        'Yes, I still work there.',
        `Thanks. Your role at ${current} stays open, with no end date.`,
      );
    } else {
      setFlow('end-date');
      post('Add an end date.', `When did you leave ${current}? A month and a year is enough.`);
    }
  };

  return {
    owner: owner.name,
    profile,
    roles,
    added,
    factTotal: factCount + added.length,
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
