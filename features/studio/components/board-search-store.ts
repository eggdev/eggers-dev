export type BoardSearchSnapshot<T> = {
  readonly status: 'idle' | 'loading' | 'ready' | 'failed';
  readonly data: T | null;
  readonly key: string;
  readonly dataKey: string;
  readonly dataVersion: string;
};

type BoardSearchRunner<T> = (signal: AbortSignal) => Promise<T>;

export type BoardSearchStore<T> = {
  readonly getSnapshot: () => BoardSearchSnapshot<T>;
  readonly subscribe: (
    key: string,
    enabled: boolean,
    run: BoardSearchRunner<T> | undefined,
    listener: () => void,
    version?: string,
  ) => () => void;
  readonly refresh: () => void;
  readonly abort: () => void;
};

/**
 * External store bridging `useSyncExternalStore` to parameterized Studio HTTP queries.
 * Handles request cancellation on parameter changes or unmount, tracks `dataKey` separately from
 * the active query `key` to guard against stale-data races, preserves prior data while
 * refreshing to avoid flicker, and requires zero `useEffect`.
 */
export function createBoardSearchStore<T>(): BoardSearchStore<T> {
  let snapshot: BoardSearchSnapshot<T> = {
    status: 'idle',
    data: null,
    key: '',
    dataKey: '',
    dataVersion: '',
  };
  let activeController: AbortController | null = null;
  let lastEnabled = false;
  let lastKey = '';
  let lastVersion = '';
  let lastRun: BoardSearchRunner<T> | undefined;
  let loadedKey = '';
  let loadedVersion = '';
  let requestedKey = '';
  let requestedVersion = '';
  let requestSeq = 0;
  const listeners = new Set<() => void>();

  function notify() {
    for (const listener of listeners) {
      listener();
    }
  }

  function abortActive() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  function settleIdle() {
    abortActive();
    requestSeq += 1;
    requestedKey = loadedKey;
    requestedVersion = loadedVersion;
    if (snapshot.status === 'loading') {
      snapshot = {
        status: snapshot.data ? 'ready' : 'idle',
        data: snapshot.data,
        key: snapshot.key,
        dataKey: snapshot.dataKey,
        dataVersion: snapshot.dataVersion,
      };
      notify();
    }
  }

  async function executeRequest(
    key: string,
    version: string,
    seq: number,
    controller: AbortController,
    run: BoardSearchRunner<T>,
  ) {
    await Promise.resolve();
    if (controller.signal.aborted || seq !== requestSeq) {
      return;
    }
    try {
      const data = await run(controller.signal);
      if (controller.signal.aborted || seq !== requestSeq) {
        return;
      }
      if (activeController === controller) {
        activeController = null;
      }
      loadedKey = key;
      loadedVersion = version;
      snapshot = { status: 'ready', data, key, dataKey: key, dataVersion: version };
      notify();
    } catch {
      if (controller.signal.aborted || seq !== requestSeq) {
        return;
      }
      if (activeController === controller) {
        activeController = null;
      }
      snapshot = {
        status: 'failed',
        data: snapshot.data,
        key,
        dataKey: snapshot.dataKey,
        dataVersion: snapshot.dataVersion,
      };
      notify();
    }
  }

  function start(key: string, version: string, run: BoardSearchRunner<T>) {
    abortActive();
    requestSeq += 1;
    const seq = requestSeq;
    const controller = new AbortController();
    activeController = controller;
    requestedKey = key;
    requestedVersion = version;
    snapshot = {
      status: 'loading',
      data: snapshot.data,
      key,
      dataKey: snapshot.dataKey,
      dataVersion: snapshot.dataVersion,
    };
    notify();
    void executeRequest(key, version, seq, controller, run);
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (key, enabled, run, listener, version = '') => {
      listeners.add(listener);
      lastKey = key;
      lastVersion = version;
      lastEnabled = enabled;
      lastRun = run;

      if (!enabled || !run) {
        settleIdle();
      } else if (
        requestedKey !== key ||
        requestedVersion !== version ||
        snapshot.status === 'idle' ||
        (snapshot.status !== 'failed' &&
          (loadedKey !== key || loadedVersion !== version) &&
          snapshot.status !== 'loading')
      ) {
        start(key, version, run);
      }

      return () => {
        listeners.delete(listener);
        queueMicrotask(() => {
          if (listeners.size === 0) {
            settleIdle();
          }
        });
      };
    },
    refresh: () => {
      loadedKey = '';
      loadedVersion = '';
      requestedKey = '';
      requestedVersion = '';
      if (lastEnabled && lastRun) {
        start(lastKey, lastVersion, lastRun);
      }
    },
    abort: settleIdle,
  };
}
