import type { ReactNode } from 'react';
import { createContext, use } from 'react';

/**
 * The source of the studio: the Home chat, the one place that is not real
 * yet. The app picks the source. A development build uses canned chat
 * replies, and a production build uses an empty source. The profile, the
 * knowledge bank and the jobs are real in both: their screens and the
 * sidebar read them from the object pool, not from here. So nothing here
 * may claim or link to a part of the bank or a job.
 */

export type ChatMessage = {
  readonly id: number;
  readonly from: 'you' | 'app';
  readonly text: string;
};

/** The Home chat, when it is connected. */
export type StudioChat = {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly draft: string;
  readonly setDraft: (text: string) => void;
  /** Sends a message from the owner. */
  readonly say: (text: string) => void;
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

/** The studio with no chat: the source of a production build until the Home chat is connected. */
export const emptyStudio: Studio = { chat: null };
