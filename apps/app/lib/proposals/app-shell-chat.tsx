import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { View } from 'react-native';

import {
  factCount,
  jobs,
  recentFacts,
  recommendationOf,
  roles,
} from '@/lib/proposals/app-shell-data';
import type { Job, Place } from '@/lib/proposals/app-shell-data';

/**
 * The Home chat of the app shell proposal, shared by each direction: the
 * canned replies of the studio, the canned actions and the question for you.
 * The replies are fixed text. They show what each action starts, not a model.
 */

type Action = 'Add a project' | 'Add a job' | 'Show new jobs';

export const cannedActions: ReadonlyArray<{ label: Action; detail: string }> = [
  { label: 'Add a project', detail: 'The studio asks for Context, Action, Result and Learning.' },
  { label: 'Add a job', detail: 'Paste a link or a posting, and the studio rates your fit.' },
  { label: 'Show new jobs', detail: 'The newest jobs from your watched companies, with scores.' },
];

type Message = { id: number; from: 'you' | 'app'; text: string; newJobs?: boolean };
type Flow = 'context' | 'action' | 'result' | 'learning' | 'job' | 'end-date' | null;
type Fact = { text: string; project: string };

const current = roles[0].employer;

const firstMessages: ReadonlyArray<Message> = [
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
 * The state of the Home chat. `say` adds a message from the owner and the
 * studio's reply. A canned action starts its flow, and the next messages
 * answer it step by step.
 */
export function useStudio({ seeded }: { readonly seeded: boolean }) {
  const [messages, setMessages] = useState<ReadonlyArray<Message>>(seeded ? firstMessages : []);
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

  const answer = (text: string) => {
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
    post(trimmed, answer(trimmed));
    setDraft('');
  };

  const start = (action: Action) => {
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

  const reply = (choice: 'still-there' | 'end-date') => {
    setQuestionOpen(false);
    if (choice === 'still-there') {
      post(
        'Yes, I still work there.',
        `Thanks. Your role at ${current} stays open, with no end date.`,
      );
    } else {
      setFlow('end-date');
      post('Add an end date.', `When did you leave ${current}? A month and a year is enough.`);
    }
  };

  /** Starts an empty chat. What the studio added to the information stays. */
  const clear = () => {
    setMessages([]);
    setFlow(null);
    setParts([]);
  };

  return {
    clear,
    messages,
    draft,
    setDraft,
    say,
    send: () => say(draft),
    start,
    reply,
    questionOpen,
    jobs: allJobs,
    newJobs: allJobs.filter((job) => job.isNew),
    added,
    recent: [...added, ...recentFacts],
    factTotal: factCount + added.length,
  };
}

export type Studio = ReturnType<typeof useStudio>;

/** The counts that sit beside each place in a menu. */
export function countsOf(studio: Studio): Partial<Record<Place, string>> {
  return { bank: String(studio.factTotal), jobs: `${studio.newJobs.length} new` };
}

/** The score and recommendation of a job, or the state before the studio rates it. */
export function Fit({ job }: { readonly job: Job }) {
  if (job.score === null) {
    return (
      <Text variant="caption" tone="subtle" className="shrink-0">
        Not rated yet
      </Text>
    );
  }
  return (
    <View className="w-14 shrink-0 items-end">
      <Text variant="label" className="font-semibold tabular-nums">
        {job.score}
      </Text>
      <Text variant="caption" tone="muted">
        {recommendationOf(job.score)}
      </Text>
    </View>
  );
}

/** The question for you, with its two answers. */
export function Question({
  studio,
  onAnswer,
  className,
}: {
  readonly studio: Studio;
  readonly onAnswer?: () => void;
  readonly className?: string;
}) {
  const answer = (choice: 'still-there' | 'end-date') => {
    studio.reply(choice);
    onAnswer?.();
  };
  if (!studio.questionOpen) {
    return null;
  }
  return (
    <ChatMessage from="question" name="Question for you" className={className}>
      <Text>Your role at {current} has no end date. Do you still work there?</Text>
      <View className="flex-row flex-wrap gap-2">
        <Button size="small" onPress={() => answer('still-there')}>
          Yes, I still work there
        </Button>
        <Button size="small" onPress={() => answer('end-date')}>
          Add an end date
        </Button>
      </View>
    </ChatMessage>
  );
}

/** The newest jobs, inside the reply to "Show new jobs". */
function NewJobs({
  studio,
  onOpen,
}: {
  readonly studio: Studio;
  readonly onOpen?: (place: Place) => void;
}) {
  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-surface border border-line bg-surface">
        {studio.newJobs.map((job, index) => (
          <View
            key={job.id}
            className={cn(
              'flex-row items-center gap-3 px-3 py-2',
              index > 0 && 'border-t border-line',
            )}
          >
            <View className="min-w-0 flex-1">
              <Text variant="label" numberOfLines={2}>
                {job.title}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {job.company}
              </Text>
            </View>
            <Fit job={job} />
          </View>
        ))}
      </View>
      {onOpen ? (
        <Button size="small" className="self-start" onPress={() => onOpen('jobs')}>
          Open Jobs
        </Button>
      ) : null}
    </View>
  );
}

/** The messages of the Home chat. The question for you follows them when `withQuestion` is set. */
export function Thread({
  studio,
  onOpen,
  withQuestion = false,
}: {
  readonly studio: Studio;
  readonly onOpen?: (place: Place) => void;
  readonly withQuestion?: boolean;
}) {
  return (
    <View role="log" aria-label="Home chat" className="gap-5">
      {studio.messages.map((message) => (
        <ChatMessage
          key={message.id}
          from={message.from}
          name={message.from === 'app' ? 'Studio' : undefined}
        >
          {message.newJobs ? (
            <>
              <Text>{message.text}</Text>
              <NewJobs studio={studio} onOpen={onOpen} />
            </>
          ) : (
            message.text
          )}
        </ChatMessage>
      ))}
      {withQuestion ? <Question studio={studio} /> : null}
    </View>
  );
}

/** The canned actions as a row of small pills. */
export function ActionChips({
  studio,
  onStart,
  className,
}: {
  readonly studio: Studio;
  readonly onStart?: () => void;
  readonly className?: string;
}) {
  return (
    <View
      role="group"
      aria-label="Canned actions"
      className={cn('flex-row flex-wrap gap-2', className)}
    >
      {cannedActions.map((action) => (
        <Button
          key={action.label}
          size="small"
          className="rounded-pill"
          onPress={() => {
            studio.start(action.label);
            onStart?.();
          }}
        >
          {action.label}
        </Button>
      ))}
    </View>
  );
}

/** The Home chat input. `onSend` runs before the studio reads the line, and returns true to take it. */
export function StudioInput({
  studio,
  placeholder = 'Tell the studio about your work',
  onSend,
  autoFocus,
  className,
}: {
  readonly studio: Studio;
  readonly placeholder?: string;
  /** Set where the input replaces one that the owner was typing into, so the focus stays. */
  readonly autoFocus?: boolean;
  readonly onSend?: (text: string) => boolean;
  readonly className?: string;
}) {
  return (
    <ChatInput
      label="Message the studio"
      placeholder={placeholder}
      value={studio.draft}
      onChangeText={(text) => studio.setDraft(text)}
      onSend={() => {
        if (onSend?.(studio.draft.trim()) === true) {
          studio.setDraft('');
          return;
        }
        studio.send();
      }}
      autoComplete="off"
      autoFocus={autoFocus}
      className={className}
    />
  );
}
