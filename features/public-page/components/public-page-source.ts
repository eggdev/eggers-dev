/**
 * What the public page shows, as the loader of its route returns it. The
 * loader builds it from the owner's profile and knowledge bank, and leaves
 * out each part that the owner marked "Private". So nothing here is private.
 */

/** The contact details on the public page. A field that the owner left empty is not here. */
export type Contact = {
  readonly email?: string;
  readonly phone?: string;
  readonly place?: string;
  /** Each link: the text that the page shows, and its full web address. */
  readonly links?: ReadonlyArray<{ readonly label: string; readonly url: string }>;
};

/** A project that a visitor may read about: its role and its public facts. */
export type PublicProject = {
  readonly id: string;
  readonly title: string;
  readonly employer: string;
  readonly facts: ReadonlyArray<string>;
};

export type PublicPage = {
  readonly name: string;
  readonly first: string;
  readonly headline: string;
  readonly pitch: string;
  readonly contact: Contact;
  /** The questions that the page suggests, written from the visitor's side. */
  readonly questions: ReadonlyArray<string>;
  /** The public facts that the public chat answers from. */
  readonly projects: ReadonlyArray<PublicProject>;
  /** The ISO time of the last edit of the profile. */
  readonly updatedAt: string;
};

/** An answer of the public chat, in the owner's voice. */
export type Answer = {
  /** The first sentence of the answer. */
  readonly text: string;
  /** The facts that back the answer, as the owner wrote them. */
  readonly points: ReadonlyArray<string>;
};

/** The public chat: it answers one question from the public page alone. */
export type AskPublicChat = (question: string, page: PublicPage) => Promise<Answer>;
