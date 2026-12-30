import type { AnswerEnd, AskPublicChat } from '@features/public-page/model/public-page-source';
import type {
  IntroRequestOutcome,
  IntroRequestPayload,
  SubmitIntroRequest,
} from '@features/public-page/model/public-references-screen';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';

const unreachable: AnswerEnd = {
  failed: 'The chat could not be reached. Check the connection and try again.',
};
const cutOff: AnswerEnd = { failed: 'The answer stopped before its end. Try again.' };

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

export function readAnswer(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
): Promise<AnswerEnd> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const next = async (buffer: string): Promise<AnswerEnd> => {
    const { value, done } = await reader.read();
    if (done) {
      return endIn([buffer + decoder.decode()], onText) ?? cutOff;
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

const introFallback = 'Could not send your request. Try again in a minute.';
const introUnreachable = 'Could not reach the server. Check your connection and try again.';

function introReasonOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const value: unknown = Reflect.get(body, 'reason');
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export const submitIntroductionRequest: SubmitIntroRequest = async (
  payload: IntroRequestPayload,
): Promise<IntroRequestOutcome> => {
  try {
    const response = await fetch('/public/references/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        referenceId: payload.referenceId,
        requesterName: payload.requesterName,
        requesterEmail: payload.requesterEmail,
        ...(payload.requesterCompanyRole
          ? { requesterCompanyRole: payload.requesterCompanyRole }
          : {}),
        ...(payload.contextMessage ? { contextMessage: payload.contextMessage } : {}),
      }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok && typeof body === 'object' && body !== null) {
      const id: unknown = Reflect.get(body, 'id');
      if (typeof id === 'string' && id !== '') {
        return { ok: true, id, status: 'pending' };
      }
    }
    return { ok: false, reason: introReasonOf(body) ?? introFallback };
  } catch {
    return { ok: false, reason: introUnreachable };
  }
};
