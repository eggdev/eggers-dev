import type { StudioMessage } from '@repo/chat/contract/chat';
import type { StudioAnswer } from '@repo/chat/contract/studio-chat';

/**
 * The Home chat in the browser: the call to `POST /studio/chat` on the
 * page's own origin. The worker routes it to the API, behind the same
 * Cloudflare Access as the studio, and the dev server proxies it. It never
 * rejects: a failure comes back with a reason for the owner.
 * `oxlint.config.ts` names this file, since it reaches the network outside
 * the sync engine.
 */

export type StudioReply = StudioAnswer | { readonly failed: string };

const unreachable = { failed: 'The studio chat could not be reached. Check the connection.' };

/** The answer in a body, when it has the shape of one. */
function answerOf(body: unknown): StudioAnswer | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const reply: unknown = Reflect.get(body, 'reply');
  const add: unknown = Reflect.get(body, 'add');
  const correct: unknown = Reflect.get(body, 'correct');
  return typeof reply === 'string' && Array.isArray(add) && Array.isArray(correct)
    ? { reply, add, correct }
    : undefined;
}

/** Sends one message, and returns the reply and the facts to add, or why none came. */
export async function askStudioChat(message: StudioMessage): Promise<StudioReply> {
  try {
    const response = await fetch('/studio/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(message),
    });
    const body: unknown = await response.json();
    const answer = response.ok ? answerOf(body) : undefined;
    if (answer) {
      return answer;
    }
    const reason: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'reason') : undefined;
    return typeof reason === 'string' ? { failed: reason } : unreachable;
  } catch {
    return unreachable;
  }
}
