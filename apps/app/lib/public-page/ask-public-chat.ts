import type { AnswerEnd, AskPublicChat } from '@features/public-page/components/public-page-source';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';

/**
 * The public chat in the browser. It posts the question to the chat route of
 * the page's own server, which passes it on to the API, and reads the answer
 * as lines of JSON while they stream in. It never rejects: each failure ends
 * the answer with a reason for the visitor. `oxlint.config.ts` names this
 * file, since it reaches the network outside the sync engine.
 */

const unreachable: AnswerEnd = {
  failed: 'The chat could not be reached. Check the connection and try again.',
};
const cutOff: AnswerEnd = { failed: 'The answer stopped before its end. Try again.' };

/** One line of the stream as an event, or undefined when it is not one. */
function eventOf(line: string): PublicChatEvent | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const type: unknown = Reflect.get(value, 'type');
  const text: unknown = Reflect.get(value, 'text');
  const known: unknown = Reflect.get(value, 'known');
  const reason: unknown = Reflect.get(value, 'reason');
  if (type === 'text' && typeof text === 'string') {
    return { type, text };
  }
  if (type === 'done' && typeof known === 'boolean') {
    return { type, known };
  }
  return type === 'failed' && typeof reason === 'string' ? { type, reason } : undefined;
}

/** The reason in the body of a refusal, such as a limit, or a plain one. */
async function refusalOf(response: Response): Promise<AnswerEnd> {
  try {
    const body: unknown = await response.json();
    const reason: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'reason') : undefined;
    return typeof reason === 'string' ? { failed: reason } : unreachable;
  } catch {
    return unreachable;
  }
}

/** The end of an answer in one batch of lines, or undefined when the answer goes on. */
function endIn(
  lines: ReadonlyArray<string>,
  onText: (text: string) => void,
): AnswerEnd | undefined {
  for (const line of lines) {
    const event = eventOf(line);
    if (event?.type === 'text') {
      onText(event.text);
    } else if (event?.type === 'done') {
      return { known: event.known };
    } else if (event?.type === 'failed') {
      return { failed: event.reason };
    }
  }
  return undefined;
}

/** Reads each line of the stream, hands each piece of text on, and returns how the answer ended. */
export function readAnswer(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
): Promise<AnswerEnd> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  // Each chunk waits for the one before it, so the lines arrive in order.
  const next = async (buffer: string): Promise<AnswerEnd> => {
    const { value, done } = await reader.read();
    if (done) {
      return cutOff;
    }
    const lines = (buffer + decoder.decode(value, { stream: true })).split('\n');
    const rest = lines.pop() ?? '';
    return endIn(lines, onText) ?? next(rest);
  };
  return next('');
}

export const askPublicChat: AskPublicChat = async ({ question, turns, onText }) => {
  try {
    const response = await fetch('/public/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
      body: JSON.stringify({ question, turns }),
    });
    if (!response.ok || !response.body) {
      return await refusalOf(response);
    }
    return await readAnswer(response.body, onText);
  } catch {
    return unreachable;
  }
};
