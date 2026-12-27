import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RoutesServer from '@repo/jobs/runtime/routes.server';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import type * as Jobs from '@repo/jobs/testing/jobs';
import { Clock, Duration, Effect, Layer } from 'effect';
import { HttpServerRequest } from 'effect/http';

const liveClock = Effect.runSync(Clock.Clock);

/** Safely extracts a string `reason` property from an unknown Effect failure value. */
export function reasonOf(error: unknown): string {
  return error !== null && typeof error === 'object' && 'reason' in error
    ? String(error.reason ?? '')
    : '';
}

/** Creates an externally resolvable Promise signal for coordinating async tests. */
export function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

/** Wraps fake JobBoards to pause the first `readBoard` call for `boardName` until `release` resolves. */
export function pauseFirstBoardRead(
  boards: ReturnType<typeof Jobs.fakeBoards>,
  boardName: string,
  paused: { readonly resolve: () => void },
  release: { readonly promise: Promise<void> },
): typeof boards & { readonly layer: Layer.Layer<JobBoards2.JobBoards> } {
  let hits = 0;
  return {
    ...boards,
    layer: Layer.unwrap(
      Effect.gen(function* () {
        const inner = yield* JobBoards2.JobBoards;
        return Layer.succeed(JobBoards2.JobBoards)({
          readBoard: (board, keep) => {
            if (board.name === boardName) {
              hits += 1;
              if (hits === 1) {
                paused.resolve();
                return Effect.promise(() => release.promise).pipe(
                  Effect.andThen(inner.readBoard(board, keep)),
                );
              }
            }
            return inner.readBoard(board, keep);
          },
          readPosting: inner.readPosting,
        });
      }).pipe(Effect.provide(boards.layer)),
    ),
  };
}

/** Manual clock with instant sleep, full sleep advance, or 1s-only sleep advance. */
export function makeManualClock(
  startMs: number,
  options?: { readonly sleepMode?: 'instant' | 'advance' | 'advance-1s' },
) {
  let nowMs = startMs;
  const mode = options?.sleepMode ?? 'instant';
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    monotonicTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    sleep: (d) => {
      if (mode === 'instant') {
        return Effect.void;
      }
      const ms = Duration.toMillis(d);
      if (mode === 'advance-1s') {
        return ms === 1000
          ? Effect.sync(() => {
              nowMs += 1000;
            })
          : liveClock.sleep(d);
      }
      if (ms === 30_000) {
        return liveClock.sleep(d);
      }
      return Effect.sync(() => {
        nowMs += Math.max(0, ms);
      });
    },
  };
  return {
    clock,
    nowMs: () => nowMs,
    set: (ms: number) => {
      nowMs = ms;
    },
    advance: (ms: number) => {
      nowMs += ms;
    },
    elapsed: () => Math.round((nowMs - startMs) / 1000),
    elapsedSec: () => Math.round((nowMs - startMs) / 1000),
  };
}

/** Virtual-timer clock supporting separate monotonic/wall time and optional frozen clocks. */
export function makeMonoWallClock(startMs: number, freezeWall = false, freezeMono = false) {
  let monoMs = startMs;
  let wallMs = startMs;
  const timers: { at: number; wake: () => void; cancelled: boolean }[] = [];
  const wallNs = () => BigInt(wallMs) * 1_000_000n;
  const monoNs = () => BigInt(freezeMono ? startMs : monoMs) * 1_000_000n;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => wallMs,
    currentTimeMillis: Effect.sync(() => wallMs),
    currentTimeNanosUnsafe: wallNs,
    currentTimeNanos: Effect.sync(wallNs),
    monotonicTimeNanosUnsafe: monoNs,
    monotonicTimeNanos: Effect.sync(monoNs),
    sleep: (d) => {
      const ms = Duration.toMillis(d);
      if (ms === 30_000) {
        return liveClock.sleep(d);
      }
      if (ms <= 0) {
        return Effect.void;
      }
      return Effect.callback<null>((resume) => {
        const entry = {
          at: monoMs + ms,
          wake: () => resume(Effect.succeed(null)),
          cancelled: false,
        };
        timers.push(entry);
        return Effect.sync(() => {
          entry.cancelled = true;
        });
      }).pipe(Effect.asVoid);
    },
  };
  const stepNext = () => {
    const active = timers.filter((t) => !t.cancelled).toSorted((a, b) => a.at - b.at);
    if (active.length === 0) {
      return false;
    }
    const nextMono = Math.max(monoMs, active[0]?.at ?? monoMs);
    if (!freezeWall) {
      wallMs += nextMono - monoMs;
    }
    monoMs = nextMono;
    for (const timer of timers.splice(0)) {
      if (!timer.cancelled && timer.at <= monoMs) {
        timer.cancelled = true;
        timer.wake();
      } else if (!timer.cancelled) {
        timers.push(timer);
      }
    }
    return true;
  };
  return {
    clock,
    now: () => wallMs,
    monoMs: () => monoMs,
    wallMs: () => wallMs,
    shiftWall: (ms: number) => (wallMs += ms),
    stepNext,
  };
}

/** Yields one macrotask tick so forked fibers reach their next sleep or suspension point. */
export const flushMacro = () =>
  Effect.promise(
    () =>
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 0);
      }),
  );

/** Drives virtual timers forward until `isDone()` returns true or no timers remain. */
export function driveMono<E = never, R = never>(
  mw: ReturnType<typeof makeMonoWallClock>,
  isDone: () => boolean,
  onTick?: () => Effect.Effect<void, E, R>,
) {
  return Effect.gen(function* () {
    while (!isDone()) {
      yield* flushMacro();
      if (onTick) {
        yield* onTick();
      }
      if (isDone() || !mw.stepNext()) {
        break;
      }
    }
  });
}

/** Forks `effect` and records the virtual monotonic timestamp at which it finishes. */
export function forkTimed<A, E, R>(
  mw: ReturnType<typeof makeMonoWallClock>,
  effect: Effect.Effect<A, E, R>,
) {
  let doneAt: number | undefined;
  return Effect.forkChild(
    effect.pipe(
      Effect.ensuring(
        Effect.sync(() => {
          doneAt = mw.monoMs();
        }),
      ),
    ),
  ).pipe(Effect.map((fiber) => ({ fiber, doneAt: () => doneAt })));
}

/** Checks that every consecutive pair of timestamps is separated by at least 1,000 ms. */
export const gapsAtLeast1s = (times: ReadonlyArray<number>) =>
  times.slice(1).every((t, i) => t - (times[i] ?? 0) >= 1000);

/** Calls the openings route handler directly for one board URL. */
export const openBoard = (url: string) => {
  const req = new Request(`http://api.test/openings?url=${encodeURIComponent(url)}`);
  return RoutesServer.readBoardOpeningsRoute.handle(HttpServerRequest.fromWeb(req));
};

/** Executes `pullBoards` as a scheduled job run with the given `jobId`. */
export const runPull = (jobId: string) =>
  PullBoards.pullBoards.execute(
    { companyId: '' },
    {
      jobId,
      organizationId: null,
      attempt: 1,
      commit: () => Effect.die(new Error('pullBoards commits through commitAsSystem.')),
    },
  );
