/**
 * The shape of the answer of the Home chat, which the server and the studio
 * share. It holds types only, so it adds no code to a screen. The limits of
 * a message are in `contract/chat.ts`, beside the route.
 */

/** A fact that the reply adds to a project. `projectId` names a project the bank holds. */
type NewFact = {
  readonly projectId: string;
  readonly projectName: string;
  readonly text: string;
};

/** A fact that the reply corrects. `factId` names a fact the bank holds. */
type CorrectedFact = {
  readonly factId: string;
  readonly projectName: string;
  /** The text of the fact before the correction, so the studio can show both. */
  readonly before: string;
  readonly text: string;
};

/**
 * The answer of the Home chat: the reply, and the facts that the studio adds
 * or corrects. The server only reads: the studio runs the commands of the
 * bank, so each write goes through the sync engine as the owner.
 */
export type StudioAnswer = {
  readonly reply: string;
  readonly add: ReadonlyArray<NewFact>;
  readonly correct: ReadonlyArray<CorrectedFact>;
  /** The job of a pasted posting, by the title and the company that it states, or null. */
  readonly job: { readonly title: string; readonly company: string } | null;
};
