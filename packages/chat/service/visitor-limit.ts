/**
 * How many questions the public chat takes. Each answer costs a model call,
 * and anyone may ask, so two windows bound it: one for each visitor, and one
 * for all visitors together, which bounds the cost of the model. The counts
 * live in the memory of the API process: decision 0007 rules out a second
 * store. A restart forgets them, which only lets a visitor ask again.
 */
export type LimitSettings = {
  /** The most questions of one visitor in one window. */
  readonly perVisitor: number;
  readonly visitorWindowMs: number;
  /** The most questions of all visitors together in one window. */
  readonly overall: number;
  readonly overallWindowMs: number;
  /** The most visitors that the limit keeps in memory. */
  readonly visitors: number;
};

export const publicChatLimit: LimitSettings = {
  perVisitor: 10,
  visitorWindowMs: 10 * 60_000,
  overall: 120,
  overallWindowMs: 60 * 60_000,
  visitors: 10_000,
};

/** The verdict on one question: taken, or refused with the seconds until the next one may come. */
export type Verdict =
  | { readonly taken: true }
  | {
      readonly taken: false;
      readonly retryAfterSeconds: number;
      readonly who: 'visitor' | 'all';
    };

/** The times of the questions that are still inside a window, oldest first. */
const within = (times: ReadonlyArray<number>, now: number, windowMs: number) =>
  times.filter((time) => now - time < windowMs);

const secondsUntil = (oldest: number, now: number, windowMs: number) =>
  Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));

/** A sliding window of questions, for each visitor and for all of them. */
export function visitorLimit(settings: LimitSettings = publicChatLimit) {
  const visitors = new Map<string, ReadonlyArray<number>>();
  let overall: ReadonlyArray<number> = [];

  /** Forgets each visitor with no question left inside the window. */
  const prune = (now: number) => {
    for (const [visitor, times] of visitors) {
      if (within(times, now, settings.visitorWindowMs).length === 0) {
        visitors.delete(visitor);
      }
    }
  };

  return {
    /** Takes one question of `visitor` at `now`, or refuses it. */
    take(visitor: string, now: number): Verdict {
      overall = within(overall, now, settings.overallWindowMs);
      const [firstOverall] = overall;
      if (firstOverall !== undefined && overall.length >= settings.overall) {
        return {
          taken: false,
          who: 'all',
          retryAfterSeconds: secondsUntil(firstOverall, now, settings.overallWindowMs),
        };
      }
      const times = within(visitors.get(visitor) ?? [], now, settings.visitorWindowMs);
      const [firstOwn] = times;
      if (firstOwn !== undefined && times.length >= settings.perVisitor) {
        return {
          taken: false,
          who: 'visitor',
          retryAfterSeconds: secondsUntil(firstOwn, now, settings.visitorWindowMs),
        };
      }
      if (!visitors.has(visitor) && visitors.size >= settings.visitors) {
        prune(now);
        if (visitors.size >= settings.visitors) {
          return { taken: false, who: 'all', retryAfterSeconds: 60 };
        }
      }
      visitors.set(visitor, [...times, now]);
      overall = [...overall, now];
      return { taken: true };
    },
  };
}

export type VisitorLimit = ReturnType<typeof visitorLimit>;

/**
 * The visitor of a request. The server of the public page names it in
 * `x-visitor-address`, from the address that Cloudflare gives. A request
 * with none shares one window with every other such request.
 */
export function visitorOf(headers: Readonly<Record<string, string | undefined>>): string {
  return headers['x-visitor-address']?.trim() || 'unnamed';
}
