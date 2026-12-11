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
  /** Whether the public chat answers. It is false while the model has no key: the page then hides the chat. */
  readonly chat: boolean;
  /** Whether the public PDF has a resume to show. */
  readonly resume: boolean;
  /** The ISO time of the last edit of the profile. */
  readonly updatedAt: string;
  /** What the head of the page says to search engines and link previews. */
  readonly search: SearchAndSharing;
};

/** One earlier turn of the talk: the visitor's question and the answer it got. */
export type ChatTurn = { readonly question: string; readonly answer: string };

/**
 * How an answer ended: `known` is false when the bank does not answer the
 * question, and the page then shows the contact details. `failed` says to
 * the visitor why no answer came.
 */
export type AnswerEnd = { readonly known: boolean } | { readonly failed: string };

/**
 * The public chat: it sends one question with the earlier turns, calls
 * `onText` with each piece of the answer as it streams in, and resolves with
 * how the answer ended. It never rejects.
 */
export type AskPublicChat = (ask: {
  readonly question: string;
  readonly turns: ReadonlyArray<ChatTurn>;
  readonly onText: (text: string) => void;
}) => Promise<AnswerEnd>;
