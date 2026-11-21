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

/**
 * A project that a visitor may read about: its employer, '' for a project of
 * no employer, its four parts and its public facts.
 */
export type PublicProject = {
  readonly name: string;
  readonly employer: string;
  readonly context: string;
  readonly action: string;
  readonly result: string;
  readonly learning: string;
  readonly facts: ReadonlyArray<string>;
};

/**
 * What the owner set for search engines and link previews. An empty text
 * leaves the page to build its own: the title from the name and the headline,
 * and the description from the pitch. An empty `previewImage` means no image.
 */
type SearchAndSharing = {
  readonly title: string;
  readonly description: string;
  /** The https address of an image that the owner hosts elsewhere. */
  readonly previewImage: string;
  /** Off asks search engines not to list the page. */
  readonly showInSearch: boolean;
};

export type PublicPage = {
  readonly name: string;
  readonly first: string;
  readonly headline: string;
  readonly pitch: string;
  readonly contact: Contact;
  /** The questions that the page suggests, written from the visitor's side. */
  readonly questions: ReadonlyArray<string>;
  /**
   * The public projects and facts that the public chat answers from. It is
   * empty while the chat is not connected, so the page carries no bank that
   * it does not use.
   */
  readonly projects: ReadonlyArray<PublicProject>;
  /** The ISO time of the last edit of the profile. */
  readonly updatedAt: string;
  /** What the head of the page says to search engines and link previews. */
  readonly search: SearchAndSharing;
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
