import type { ReactNode } from 'react';
import { createContext, use } from 'react';

/**
 * The source of the studio: the Home chat. The app gives it: the chat reads
 * and writes the bank and the jobs through the sync engine, and asks the
 * model on the server. The screens and the sidebar read the profile, the
 * bank and the jobs from the object pool, not from here.
 */

export type ChatMessage = {
  readonly id: number;
  readonly from: 'you' | 'app';
  readonly text: string;
  /** True when the message entered a third-party job listing (never replayed as owner words). */
  readonly isJobEntry?: boolean;
  /** What the reply did or found, one line each, such as each fact that it added. */
  readonly points?: ReadonlyArray<string>;
  /** `waiting` while the reply is on its way. `failed` when it says why none came. */
  readonly state?: 'waiting' | 'failed';
};

/** A canned action of Home: add a project, interview to grow the bank, add a job, or show new jobs. */
export type CannedAction = 'project' | 'job' | 'new-jobs' | 'interview';

/** The Home chat, when it is connected. */
export type StudioChat = {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly draft: string;
  readonly setDraft: (text: string) => void;
  /** Sends a message from the owner. */
  readonly say: (text: string) => void;
  /** Starts a canned action in the chat. */
  readonly act: (action: CannedAction) => void;
  /** The canned actions that run in the chat. Each other one opens its screen. */
  readonly acts: ReadonlyArray<CannedAction>;
  /** True while a reply is on its way: the next message waits for it. */
  readonly busy: boolean;
};

export type PromptAlertJobSummary = {
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly count: number;
};

export type Studio = {
  /** The Home chat, or null while the studio chat is not connected. */
  readonly chat: StudioChat | null;
  /** This month's model spend, or null until the server says. */
  readonly modelSpend: ModelSpendView | null;
  /** Active jobs with prompt-injection alerts, reported directly to the owner on Home. */
  readonly promptAlertJobs?: ReadonlyArray<PromptAlertJobSummary>;
};

/** This month's model spend as the studio shows it. */
export type ModelSpendView = {
  /** The owner's line, such as "Model spend this month: $1.23 of $10". */
  readonly line: string;
  /** Why a model call cannot run, with the day it resets, while the month has spent its budget. */
  readonly usedUp: string | null;
};

const StudioContext = createContext<Studio | null>(null);

/** Gives each screen of the studio the same source, so a message sent from Jobs shows on Home. */
export function StudioSource({
  studio,
  children,
}: {
  readonly studio: Studio;
  readonly children: ReactNode;
}) {
  return <StudioContext value={studio}>{children}</StudioContext>;
}

export function useStudio(): Studio {
  const studio = use(StudioContext);
  if (!studio) {
    throw new Error('Render the studio screens inside StudioSource.');
  }
  return studio;
}

/**
 * Why a model call cannot run while this month's budget is spent, or null.
 * Outside `StudioSource`, as in a test of one panel, it is null.
 */
export const useBudgetUsedUp = (): string | null => use(StudioContext)?.modelSpend?.usedUp ?? null;
