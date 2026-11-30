/**
 * The plain values of the public chat that the server and the public page
 * share, such as the sentence of an answer that the bank cannot give.
 * Nothing here imports, so the page carries only these values.
 */

/**
 * The sentence that opens each answer that the bank cannot give. The server
 * reads it to decide `known`, and the public page shows the contact details
 * under it.
 */
export const unknownSentence = 'I have not shared that.';

/** The answer to a question that the bank cannot give, from its first sentence. */
export function isUnknown(answer: string): boolean {
  return answer
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .startsWith(unknownSentence.toLowerCase().slice(0, -1));
}
