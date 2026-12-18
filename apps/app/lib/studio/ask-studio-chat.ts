import type { ModelSpendBody, StudioMessage } from '@repo/chat/contract/chat';
import { chatCareerPriorities, chatCompanyStages } from '@repo/chat/contract/studio-chat';
import type { StudioAnswer, StudioProfileUpdates } from '@repo/chat/contract/studio-chat';

/**
 * The Home chat in the browser: the call to `POST /studio/chat` on the
 * page's own origin, and the read of this month's model spend from
 * `GET /studio/chat/spend`. The worker routes it to the API, behind the same
 * Cloudflare Access as the studio, and the dev server proxies it. It never
 * rejects: a failure comes back with a reason for the owner.
 * `oxlint.config.ts` names this file, since it reaches the network outside
 * the sync engine.
 */

export type StudioReply = StudioAnswer | { readonly failed: string };

const unreachable = { failed: 'The studio chat could not be reached. Check the connection.' };

const nonEmptyText = (obj: object, key: string): string | undefined => {
  const value: unknown = Reflect.get(obj, key);
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed || undefined;
};

function enumListOf<const Values extends ReadonlyArray<string>>(
  obj: object,
  key: string,
  allowed: Values,
): Array<Values[number]> | undefined {
  const raw: unknown = Reflect.get(obj, key);
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const out: Array<Values[number]> = [];
  for (const entry of raw) {
    const matched = typeof entry === 'string' ? allowed.find((v) => v === entry) : undefined;
    if (matched && !out.includes(matched)) {
      out.push(matched);
    }
  }
  return out.length > 0 ? out : undefined;
}

function updatesOf(raw: unknown): StudioProfileUpdates | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const howIWork = nonEmptyText(raw, 'howIWork');
  const targetProblems = nonEmptyText(raw, 'targetProblems');
  const careerDirection = nonEmptyText(raw, 'careerDirection');
  const workPace = nonEmptyText(raw, 'workPace');
  const targetStages = enumListOf(raw, 'targetStages', chatCompanyStages);
  const priorities = enumListOf(raw, 'priorities', chatCareerPriorities);
  const parsed: StudioProfileUpdates = {
    ...(howIWork ? { howIWork } : {}),
    ...(targetProblems ? { targetProblems } : {}),
    ...(careerDirection ? { careerDirection } : {}),
    ...(workPace ? { workPace } : {}),
    ...(targetStages ? { targetStages } : {}),
    ...(priorities ? { priorities } : {}),
  };
  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

/** The answer in a body, when it has the shape of one. */
export function answerOf(body: unknown): StudioAnswer | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const reply: unknown = Reflect.get(body, 'reply');
  const add: unknown = Reflect.get(body, 'add');
  const correct: unknown = Reflect.get(body, 'correct');
  const job: unknown = Reflect.get(body, 'job');
  const updates = updatesOf(Reflect.get(body, 'updates'));
  const posting =
    typeof job === 'object' &&
    job !== null &&
    typeof Reflect.get(job, 'title') === 'string' &&
    typeof Reflect.get(job, 'company') === 'string'
      ? { title: String(Reflect.get(job, 'title')), company: String(Reflect.get(job, 'company')) }
      : null;
  return typeof reply === 'string' && Array.isArray(add) && Array.isArray(correct)
    ? { reply, add, correct, job: posting, ...(updates ? { updates } : {}) }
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

/** Whether the model has a key, once the server said; undefined until then. */
let connected: boolean | undefined;
const listeners = new Set<() => void>();
let asked = false;

/** Asks the server once whether the model has a key, and tells each listener. */
async function askStatus() {
  try {
    const response = await fetch('/public/chat', { headers: { accept: 'application/json' } });
    const body: unknown = await response.json();
    const value: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'connected') : undefined;
    connected = value === true;
  } catch {
    connected = false;
  }
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Subscribes to whether the model has a key, for `useSyncExternalStore`. The
 * first subscriber asks the server, once for the life of the page.
 */
export function subscribeChatStatus(listener: () => void): () => void {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    void askStatus();
  }
  return () => listeners.delete(listener);
}

/** The status that the server gave, or undefined before it answered. */
export const chatStatus = (): boolean | undefined => connected;

/** This month's model spend, once the server said; undefined until then, or when it could not. */
let spend: ModelSpendBody | undefined;
const spendListeners = new Set<() => void>();
let spendAsked = false;

/** The spend in a body, when it has the shape of one. */
function spendOf(body: unknown): ModelSpendBody | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const spentUsd: unknown = Reflect.get(body, 'spentUsd');
  const budgetUsd: unknown = Reflect.get(body, 'budgetUsd');
  const resetsOn: unknown = Reflect.get(body, 'resetsOn');
  const refused: unknown = Reflect.get(body, 'refused');
  return typeof spentUsd === 'number' &&
    typeof budgetUsd === 'number' &&
    typeof resetsOn === 'string' &&
    typeof refused === 'boolean'
    ? { spentUsd, budgetUsd, resetsOn, refused }
    : undefined;
}

/** The number of the last ask for the spend, and of the last whose answer was kept. */
const asks = { sent: 0, kept: 0 };

/**
 * Asks the server for this month's model spend, and tells each listener. A
 * failure keeps the last. An answer to an older ask than the one kept is
 * dropped, so a slow old answer never hides a newer one.
 */
export async function refreshModelSpend(): Promise<void> {
  asks.sent += 1;
  const ask = asks.sent;
  try {
    const response = await fetch('/studio/chat/spend', { headers: { accept: 'application/json' } });
    const answer = response.ok ? spendOf(await response.json()) : undefined;
    if (answer === undefined || ask < asks.kept) {
      return;
    }
    asks.kept = ask;
    spend = answer;
  } catch {
    // The line keeps its last value, or stays hidden.
    return;
  }
  for (const listener of spendListeners) {
    listener();
  }
}

const onFocus = () => {
  void refreshModelSpend();
};

/**
 * Subscribes to this month's model spend. The first subscriber asks the
 * server, and while any subscriber stays, each focus of the window asks
 * again, so the line is fresh when the owner comes back.
 */
function subscribeModelSpend(listener: () => void): () => void {
  if (spendListeners.size === 0) {
    globalThis.addEventListener('focus', onFocus);
  }
  spendListeners.add(listener);
  if (!spendAsked) {
    spendAsked = true;
    void refreshModelSpend();
  }
  return () => {
    spendListeners.delete(listener);
    if (spendListeners.size === 0) {
      globalThis.removeEventListener('focus', onFocus);
    }
  };
}

let subscribedAt:
  | { readonly runs: string; readonly subscribe: typeof subscribeModelSpend }
  | undefined;

/**
 * The subscription to the spend for one state of the studio's model runs,
 * for `useSyncExternalStore`. `runs` changes when a fit rating or a resume
 * starts or settles; React then subscribes again, and the spend is asked
 * for again, since each run holds and then settles its cost.
 */
export function subscribeModelSpendAt(runs: string): typeof subscribeModelSpend {
  if (subscribedAt?.runs !== runs) {
    const first = subscribedAt === undefined;
    subscribedAt = {
      runs,
      subscribe: (listener) => {
        const unsubscribe = subscribeModelSpend(listener);
        if (!first) {
          void refreshModelSpend();
        }
        return unsubscribe;
      },
    };
  }
  return subscribedAt.subscribe;
}

/** The spend that the server gave, or undefined before it answered. */
export const modelSpend = (): ModelSpendBody | undefined => spend;
