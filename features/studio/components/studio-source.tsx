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
  /** What the reply did or found, one line each, such as each fact that it added. */
  readonly points?: ReadonlyArray<string>;
  /** `waiting` while the reply is on its way. `failed` when it says why none came. */
  readonly state?: 'waiting' | 'failed';
};

/** A canned action of Home: add a project in four parts, add a job, or show the new jobs. */
export type CannedAction = 'project' | 'job' | 'new-jobs';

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

export type Studio = {
  /** The Home chat, or null while the studio chat is not connected. */
  readonly chat: StudioChat | null;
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
