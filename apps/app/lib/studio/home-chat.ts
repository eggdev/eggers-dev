import type { CannedAction, ChatMessage, Studio } from '@features/studio/components/studio-source';
import { addFact, addProject, editFact } from '@repo/bank/contract/bank';
import { bankLimits } from '@repo/bank/contract/limits';
import type { RoleNode } from '@repo/bank/contract/tree';
import { useBank } from '@repo/bank/ui/use-bank';
import { studioChatLimits } from '@repo/chat/contract/chat';
import type { StudioMessage } from '@repo/chat/contract/chat';
import type { StudioAnswer } from '@repo/chat/contract/studio-chat';
import { addJob, jobsLimits } from '@repo/jobs/contract/jobs';
import { allJobAlertsOf, scanListingForInjections } from '@repo/jobs/contract/prompt-guard';
import { resumeRecord } from '@repo/jobs/contract/resume';
import { useFits, useJobs } from '@repo/jobs/ui/use-jobs';
import { useRecords, useStampedCommand } from '@repo/sync/ui/sync-provider';
import { useState, useSyncExternalStore } from 'react';

import {
  askStudioChat,
  chatStatus,
  modelSpend,
  refreshModelSpend,
  subscribeChatStatus,
  subscribeModelSpendAt,
} from '@/lib/studio/ask-studio-chat';
import { detailsOf, jobsOf, linkOf, newJobsReply, postingJob } from '@/lib/studio/home-jobs';
import { modelRunsOf, spendViewOf } from '@/lib/studio/model-spend';
import { roleLabelOf, roleNamed, whereOf } from '@/lib/studio/role-named';

/**
 * The Home chat. A message goes to the model on the server, which answers
 * from the whole bank and names the facts to add. The chat then adds them
 * with the commands of the bank, as the owner, through the sync engine, so
 * the bank screens show them at once and the server checks each one. The
 * reply lists only what the bank took. A pasted link or posting adds a job.
 * The canned actions run here: "Add a project" asks for each part in turn,
 * "Add a job" adds the pasted posting, and "Show new jobs" lists the newest
 * jobs with their fit. A message that names a job sends that job's whole
 * stored detail with it. Nothing is canned: with no model key the chat is
 * not connected.
 */

/** The parts of a project, in the order that the chat asks for them. */
const parts = ['name', 'context', 'action', 'result', 'learning'] as const;
type Part = (typeof parts)[number];

const questionOf: Record<Part, string> = {
  name: 'What is the project called?',
  context: 'Context: what was the situation, and why did it matter?',
  action: 'Action: what did you do?',
  result: 'Result: what changed? A number helps.',
  learning: 'Learning: what did you learn?',
};

/** What the next message of the owner answers. */
type Flow =
  | { readonly kind: 'talk' }
  | { readonly kind: 'project-role' }
  | { readonly kind: 'job'; readonly link: string }
  | {
      readonly kind: 'project';
      readonly role: RoleNode | null;
      readonly step: Part;
      readonly answers: Partial<Record<Part, string>>;
    };

const talk: Flow = { kind: 'talk' };

type ProjectFlow = Extract<Flow, { kind: 'project' }>;

/**
 * The next step of "Add a project" after one answer: the next part to ask
 * for, or, after Learning, the project to save in four parts.
 */
export function projectNext(
  current: ProjectFlow,
  text: string,
):
  | { readonly kind: 'ask'; readonly flow: Flow; readonly question: string }
  | { readonly kind: 'too-long'; readonly flow: Flow; readonly question: string }
  | {
      readonly kind: 'save';
      readonly flow: Flow;
      readonly project: { readonly roleId: string } & Partial<Record<Part, string>>;
    } {
  const limit = current.step === 'name' ? bankLimits.name : bankLimits.part;
  if (text.length > limit) {
    return {
      kind: 'too-long',
      flow: current,
      question: `That has ${text.length} characters, and this part takes at most ${limit}. Say it shorter.`,
    };
  }
  const answers = { ...current.answers, [current.step]: text };
  const next = parts[parts.indexOf(current.step) + 1];
  if (next) {
    return { kind: 'ask', flow: { ...current, step: next, answers }, question: questionOf[next] };
  }
  return { kind: 'save', flow: talk, project: { roleId: current.role?.role.id ?? '', ...answers } };
}

/** A word that stops a canned action. */
const stopWords = new Set(['cancel', 'stop']);

/** The earlier turns of the talk for the model: each message of the owner and the reply to it. */
export function turnsOf(messages: ReadonlyArray<ChatMessage>): StudioMessage['turns'] {
  const turns: Array<{ said: string; answer: string }> = [];
  for (const [index, message] of messages.entries()) {
    const reply = messages[index + 1];
    if (
      message.from === 'you' &&
      !message.isJobEntry &&
      scanListingForInjections({ posting: message.text }).allAlerts.length === 0 &&
      reply?.from === 'app' &&
      reply.state === undefined
    ) {
      turns.push({
        said: message.text.slice(0, studioChatLimits.message),
        answer: [reply.text, ...(reply.points ?? [])].join('\n').slice(0, studioChatLimits.message),
      });
    }
  }
  return turns.slice(-studioChatLimits.turns);
}

/** The commands that save the facts of a reply. Each gives undefined when the bank refused it. */
export type FactWriters = {
  readonly add: (fact: { readonly projectId: string; readonly text: string }) => unknown;
  readonly fix: (fact: { readonly id: string; readonly text: string }) => unknown;
};

/**
 * Saves the facts of a reply, and returns one line for each: what the bank
 * took, with the old and the new text of a correction, and what it refused.
 * The lines show only what was saved, never what the model only proposed.
 */
export function applyAnswer(answer: StudioAnswer, write: FactWriters): ReadonlyArray<string> {
  return [
    ...answer.add.map((fact) =>
      write.add({ projectId: fact.projectId, text: fact.text }) === undefined
        ? `Could not add to ${fact.projectName}: ${fact.text}`
        : `Added to ${fact.projectName}: ${fact.text}`,
    ),
    ...answer.correct.map((fact) =>
      write.fix({ id: fact.factId, text: fact.text }) === undefined
        ? `Could not correct in ${fact.projectName}: ${fact.text}`
        : `Corrected in ${fact.projectName}: "${fact.before}" is now "${fact.text}"`,
    ),
  ];
}

/** The canned actions that run in the chat. The others open their screens. */
const acts: ReadonlyArray<CannedAction> = ['project', 'job', 'new-jobs'];

/** The Home chat as the source of the studio. Its talk lasts as long as the studio stays open. */
export function useHomeChat(): Studio {
  const bank = useBank();
  const jobs = useJobs();
  const fits = useFits();
  const addOneFact = useStampedCommand(addFact);
  const fixFact = useStampedCommand(editFact);
  const saveProject = useStampedCommand(addProject);
  const saveJob = useStampedCommand(addJob);
  const [messages, setMessages] = useState<ReadonlyArray<ChatMessage>>([]);
  const [draft, setDraft] = useState('');
  const [flow, setFlow] = useState<Flow>(talk);
  // The chat opens once the server says that the model has a key. Until then the input says
  // that it is not connected, as it stays with no key, so the screen does not shift.
  const connected = useSyncExternalStore(subscribeChatStatus, chatStatus, chatStatus);
  // The line asks for the spend again when a rating or a resume starts or settles.
  const runs = modelRunsOf(fits.values(), useRecords(resumeRecord));
  const spent = useSyncExternalStore(subscribeModelSpendAt(runs), modelSpend, modelSpend);
  const busy = messages.at(-1)?.state === 'waiting';

  /** Adds messages to the end of the talk, each with the next ID. */
  const post = (...added: ReadonlyArray<Omit<ChatMessage, 'id'>>) =>
    setMessages((list) => [
      ...list,
      ...added.map((message, index) => ({ ...message, id: list.length + index })),
    ]);
  const reply = (message: Omit<ChatMessage, 'id' | 'from'>) => post({ from: 'app', ...message });

  const startProject = () => {
    if (bank.roles.length > 0) {
      setFlow({ kind: 'project-role' });
      reply({
        text: `Which role was this project in? Name the employer or the side project, or say "none". Say "cancel" to stop.`,
      });
      return;
    }
    setFlow({ kind: 'project', role: null, step: 'name', answers: {} });
    reply({ text: `${questionOf.name} Say "cancel" to stop.` });
  };

  const projectStep = (current: ProjectFlow, text: string) => {
    const step = projectNext(current, text);
    setFlow(step.flow);
    if (step.kind === 'ask' || step.kind === 'too-long') {
      reply({ text: step.question });
      return;
    }
    const saved = saveProject(step.project);
    reply(
      saved
        ? {
            text: `Saved "${step.project.name}" in four parts, ${whereOf(current.role)}. Tell me its facts, one or two at a time, and I add them.`,
          }
        : {
            text: 'The studio could not save this project. Add it in the knowledge bank.',
            state: 'failed',
          },
    );
  };

  const cannotAddJob = {
    text: 'The studio could not add this job. Use the form in Jobs.',
    state: 'failed',
  } as const;

  /** Adds the job of a pasted link, and says what happened. True when the text was a link. */
  const linkJob = (text: string): boolean => {
    const link = linkOf(text, jobs);
    if (!link) {
      return false;
    }
    setFlow(talk);
    if (link.kind === 'held') {
      reply({ text: 'This job is in your list already.' });
    } else if (link.kind === 'web') {
      setFlow({ kind: 'job', link: link.link });
      reply({
        text: 'The studio cannot read that link. Paste the text of the posting, and I add it with the link.',
      });
    } else {
      const added = saveJob({
        url: link.url,
        read: true,
        company: '',
        title: '',
        place: '',
        posting: '',
      });
      reply(
        added
          ? {
              text: `Added the job. The studio reads the posting from ${link.provider} now, and it shows in Jobs at Found.`,
            }
          : cannotAddJob,
      );
    }
    return true;
  };

  /** Adds the pasted posting of "Add a job", with the link that came before it. */
  const jobFrom = (current: Extract<Flow, { kind: 'job' }>, text: string) => {
    if (linkJob(text)) {
      return;
    }
    setFlow(talk);
    const job = postingJob(text, current.link);
    const added = job.title === '' ? undefined : saveJob(job);
    reply(
      added
        ? {
            text: `Added "${job.title}" at Found. Open it in Jobs to check the title and the company.`,
          }
        : cannotAddJob,
    );
  };

  const ask = async (text: string, earlier: ReadonlyArray<ChatMessage>) => {
    post({ from: 'app', text: '', state: 'waiting' });
    const answer = await askStudioChat({
      message: text,
      turns: turnsOf(earlier),
      jobs: jobsOf(jobs, fits),
      details: detailsOf(text, jobs, fits),
    });
    // Each reply cost something, or found the budget spent, so the spend line follows.
    void refreshModelSpend();
    if ('failed' in answer) {
      setMessages((list) => [
        ...list.slice(0, -1),
        { id: list.length - 1, from: 'app', text: answer.failed, state: 'failed' },
      ]);
      return;
    }
    const posted =
      answer.job &&
      saveJob({
        url: '',
        read: false,
        company: answer.job.company,
        title: answer.job.title,
        place: '',
        posting: text.slice(0, jobsLimits.posting),
      });
    const points = [
      ...applyAnswer(answer, { add: addOneFact, fix: fixFact }),
      ...(answer.job
        ? [
            posted
              ? `Added the job ${answer.job.title || 'with no title'} at ${answer.job.company || 'an unnamed company'} to Jobs, at Found.`
              : `Could not add the job ${answer.job.title}. Use the form in Jobs.`,
          ]
        : []),
    ];
    setMessages((list) => {
      const prev = list.at(-2);
      const tagged =
        answer.job && prev?.from === 'you'
          ? [...list.slice(0, -2), { ...prev, isJobEntry: true }]
          : list.slice(0, -1);
      return [...tagged, { id: list.length - 1, from: 'app', text: answer.reply, points }];
    });
  };

  const say = (said: string) => {
    const text = said.trim();
    if (!text || busy) {
      return;
    }
    if (text.length > studioChatLimits.message) {
      reply({
        text: `That message has ${text.length} characters, and one message takes at most ${studioChatLimits.message}. Send it in parts.`,
        state: 'failed',
      });
      return;
    }
    setDraft('');
    const earlier = messages;
    const isJobEntry = flow.kind === 'job' || linkOf(text, jobs) !== null;
    post({ from: 'you', text, ...(isJobEntry ? { isJobEntry: true } : {}) });
    if (flow.kind !== 'talk' && stopWords.has(text.toLowerCase())) {
      setFlow(talk);
      reply({ text: 'Stopped. Nothing was saved.' });
      return;
    }
    if (flow.kind === 'project-role') {
      const role = roleNamed(bank, text);
      if (role && 'ambiguous' in role) {
        reply({
          text: `More than one role has that name: ${role.ambiguous.map(roleLabelOf).join(' and ')}. Say "job" or "side project" with the name.`,
        });
        return;
      }
      if (role === undefined) {
        const employers = bank.roles.map((node) => node.role.employer.trim()).filter(Boolean);
        reply({
          text: `No role matches "${text}". Name the employer of one of your roles${employers.length > 0 ? `, such as ${employers.slice(0, 3).join(', ')}` : ''}, or say "none".`,
        });
        return;
      }
      setFlow({ kind: 'project', role, step: 'name', answers: {} });
      reply({ text: `It goes ${whereOf(role)}. ${questionOf.name}` });
      return;
    }
    if (flow.kind === 'project') {
      projectStep(flow, text);
      return;
    }
    if (flow.kind === 'job') {
      jobFrom(flow, text);
      return;
    }
    if (linkJob(text)) {
      return;
    }
    void ask(text, earlier);
  };

  const act = (action: CannedAction) => {
    if (busy) {
      return;
    }
    if (action === 'project') {
      startProject();
    } else if (action === 'job') {
      setFlow({ kind: 'job', link: '' });
      reply({ text: 'Paste the link to the posting, or the text of the posting.' });
    } else {
      setFlow(talk);
      reply(newJobsReply(jobs, fits));
    }
  };

  const promptAlertJobs = jobs.flatMap((job) => {
    if (job.stage === 'Closed') {
      return [];
    }
    const count = allJobAlertsOf(job, fits.get(job.id)).length;
    return count > 0 ? [{ id: job.id, title: job.title, company: job.company, count }] : [];
  });

  return {
    chat: connected === true ? { messages, draft, setDraft, say, act, acts, busy } : null,
    modelSpend: spendViewOf(spent),
    promptAlertJobs,
  };
}
