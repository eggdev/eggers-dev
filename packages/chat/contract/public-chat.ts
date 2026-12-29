/**
 * The plain values of the public chat that the server and the public page
 * share: the limits of a question, the lines of the answer stream, and the
 * sentence of an answer that the bank cannot give. Nothing here imports, so
 * the page carries only these values.
 */

/** The limits of one question to the public chat, so one visitor cannot run up a long prompt. */
export const publicChatLimits = {
  /** The most characters of one question (large enough to paste a full job description). */
  question: 6000,
  /** The most characters of one earlier answer that the browser sends back. */
  answer: 2000,
  /** The most questions of one talk, the newest included. */
  questions: 10,
} as const;

/**
 * One line of the answer stream, as JSON. `text` is the next piece of the
 * answer. The stream ends with one `done` or one `failed`. `known` is false
 * when the bank does not answer the question; the page then shows the
 * contact details. `reason` says to the visitor why the answer failed.
 */
export type PublicChatEvent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'done'; readonly known: boolean }
  | { readonly type: 'failed'; readonly reason: string };

/**
 * The sentence that opens each answer that the bank cannot give. The server
 * reads it to decide `known`, and the public page shows the contact details
 * under it.
 */
export const unknownSentence = 'I have not shared that.';

/** The fit verdict emitted on the first line of a public chat fit check, or empty when none. */
export const fitVerdicts = ['strong', 'partial', 'not-a-fit', ''] as const;
export type FitVerdict = (typeof fitVerdicts)[number];

/** The filter tabs for reviewing visitor chats in Studio and MCP. */
export const visitorChatFilters = ['all', 'unanswered', 'fit-checks', 'owner'] as const;
export type VisitorChatFilter = (typeof visitorChatFilters)[number];

/** Whether a visitor chat turn finished with an answer or failed mid-stream. */
export const visitorChatStatuses = ['answered', 'failed'] as const;
export type VisitorChatStatus = (typeof visitorChatStatuses)[number];

/** The answer to a question that the bank cannot give, from its first sentence. */
export function isUnknown(answer: string): boolean {
  return answer
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .startsWith(unknownSentence.toLowerCase().slice(0, -1));
}

const fitVerdictLines: Readonly<globalThis.Record<string, Exclude<FitVerdict, ''>>> = {
  'Strong fit.': 'strong',
  'Partial fit — clarify gaps first.': 'partial',
  'Not a fit — consider passing.': 'not-a-fit',
};

/** Parses the first non-empty line of a public chat answer into a structured fit verdict. */
export function fitVerdictOf(answer: string): FitVerdict {
  const first = answer
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!first) {
    return '';
  }
  const plain = first.replaceAll(/^\*\*|\*\*$/gu, '').trim();
  return fitVerdictLines[plain] ?? '';
}
