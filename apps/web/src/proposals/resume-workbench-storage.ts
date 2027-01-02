import { Effect, Option, Schema, Stream } from 'effect';
import { Component, Mount } from 'effect/ui';

import * as S from '@/src/proposals/resume-workbench-schema';

const UnknownRecordSchema = Schema.Record(Schema.String, Schema.Unknown);

const HistoryEnvelopeSchema = Schema.Struct({
  galleryOpen: Schema.optionalKey(Schema.Record(Schema.String, Schema.Boolean)),
  frames: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  returns: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});

type HistoryEnvelope = typeof HistoryEnvelopeSchema.Type;

function readHistoryState(): HistoryEnvelope {
  const outer = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history?.state);
  if (Option.isNone(outer)) {
    return {};
  }
  const inner = Schema.decodeUnknownOption(HistoryEnvelopeSchema)(outer.value['eggersProposalRw']);
  return Option.isSome(inner) ? inner.value : {};
}

/**
 * In-memory mirror merged with `history.state` and stamped on `hashchange`, so
 * clicking in-page section anchors (`#a`, `#b`, `#c`, `#today`) before following
 * a citation link preserves drafts and open state frames across ALL sections.
 */
let memoryEnvelope: HistoryEnvelope = readHistoryState();
let hashListenerInstalled = false;

function mergeEnvelopes(a: HistoryEnvelope, b: HistoryEnvelope): HistoryEnvelope {
  return {
    galleryOpen: { ...a.galleryOpen, ...b.galleryOpen },
    frames: { ...a.frames, ...b.frames },
    returns: { ...a.returns, ...b.returns },
  };
}

function writeEnvelope(next: HistoryEnvelope): void {
  memoryEnvelope = next;
  if (globalThis.history === undefined) {
    return;
  }
  if (!hashListenerInstalled && typeof globalThis.addEventListener === 'function') {
    hashListenerInstalled = true;
    globalThis.addEventListener('hashchange', () => {
      writeEnvelope(memoryEnvelope);
    });
  }
  const outer = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history.state);
  const base = Option.isSome(outer) ? outer.value : {};
  globalThis.history.replaceState({ ...base, eggersProposalRw: next }, '');
}

function resolveUrlReturnTarget(
  targetFrame: string,
  returnTarget: string,
  returnLine: string,
): string {
  if (returnTarget !== '') {
    return returnTarget;
  }
  if (returnLine.startsWith('candidate-')) {
    return `cite-trigger-${targetFrame}-a-cite-${returnLine.slice('candidate-'.length)}`;
  }
  if (returnLine !== '') {
    return `trigger-${returnLine}`;
  }
  return '';
}

function stripUrlReturnParams(): string {
  const params = new URLSearchParams(globalThis.location.search);
  params.delete('returnFrame');
  params.delete('returnTarget');
  params.delete('returnLine');
  const qs = params.toString();
  return `${globalThis.location.pathname}${qs === '' ? '' : `?${qs}`}${globalThis.location.hash}`;
}

function consumeUrlReturnEnvelope(current: HistoryEnvelope): HistoryEnvelope {
  if (globalThis.location === undefined || globalThis.history === undefined) {
    return current;
  }
  const params = new URLSearchParams(globalThis.location.search);
  if (params.has('evidence')) {
    return current;
  }
  const returnFrame = params.get('returnFrame') ?? '';
  const returnTarget = params.get('returnTarget') ?? '';
  const returnLine = params.get('returnLine') ?? '';
  if (returnFrame === '' && returnTarget === '' && returnLine === '') {
    return current;
  }
  const targetFrame = returnFrame === '' ? 'a-phone' : returnFrame;
  const resolvedTarget = resolveUrlReturnTarget(targetFrame, returnTarget, returnLine);
  const cleanUrl = stripUrlReturnParams();
  const dirPrefix = targetFrame.split('-')[0] ?? '';
  const needsStateDisclosure =
    (dirPrefix === 'a' || dirPrefix === 'b' || dirPrefix === 'c') &&
    targetFrame !== `${dirPrefix}-phone` &&
    targetFrame !== `${dirPrefix}-desktop`;
  const next: HistoryEnvelope = {
    ...current,
    ...(needsStateDisclosure ? { galleryOpen: { ...current.galleryOpen, [dirPrefix]: true } } : {}),
    ...(resolvedTarget === ''
      ? {}
      : { returns: { ...current.returns, [targetFrame]: resolvedTarget } }),
  };
  memoryEnvelope = next;
  const outer = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history.state);
  const base = Option.isSome(outer) ? outer.value : {};
  globalThis.history.replaceState({ ...base, eggersProposalRw: next }, '', cleanUrl);
  return next;
}

function readEnvelope(): HistoryEnvelope {
  const merged = consumeUrlReturnEnvelope(mergeEnvelopes(memoryEnvelope, readHistoryState()));
  memoryEnvelope = merged;
  return merged;
}

export function withCitationReturnParams(
  studioPath: string,
  frameKey: string,
  returnTarget: string,
): string {
  if (!URL.canParse(studioPath, 'http://proposal.local')) {
    return studioPath;
  }
  const url = new URL(studioPath, 'http://proposal.local');
  if (frameKey !== '') {
    url.searchParams.set('frame', frameKey);
  }
  if (returnTarget !== '') {
    url.searchParams.set('return', returnTarget);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function loadGalleryOpenStates(
  fallback: Readonly<globalThis.Record<string, boolean>>,
): globalThis.Record<string, boolean> {
  const env = readEnvelope();
  return env.galleryOpen ? { ...fallback, ...env.galleryOpen } : { ...fallback };
}

export function saveGalleryOpenStates(map: Readonly<globalThis.Record<string, boolean>>): void {
  const env = readEnvelope();
  writeEnvelope({ ...env, galleryOpen: { ...env.galleryOpen, ...map } });
}

export function saveFrameModel(frameKey: string, model: S.Model): void {
  const env = readEnvelope();
  writeEnvelope({
    ...env,
    frames: { ...env.frames, [frameKey]: model },
  });
}

export function loadFrameModel(frameKey: string, fallback: S.Model): S.Model {
  const env = readEnvelope();
  const returnTarget = env.returns?.[frameKey];
  if (returnTarget !== undefined) {
    const { [frameKey]: _consumed, ...restReturns } = env.returns ?? {};
    writeEnvelope({ ...env, returns: restReturns });
  }
  const rawFrame = env.frames?.[frameKey];
  if (rawFrame === undefined) {
    if (returnTarget && returnTarget !== '') {
      const editorItemId = returnTarget.startsWith('editor-')
        ? returnTarget.slice('editor-'.length)
        : fallback.selectedItemId;
      return {
        ...fallback,
        selectedItemId: editorItemId,
        focusTarget: returnTarget,
        focusSeq: Math.max(1, fallback.focusSeq + 1),
      };
    }
    return fallback;
  }
  const decoded = Schema.decodeUnknownOption(S.FrameModel)(rawFrame);
  if (Option.isNone(decoded)) {
    return fallback;
  }
  const saved = decoded.value;
  if (returnTarget && returnTarget !== '') {
    return {
      ...saved,
      focusTarget: returnTarget,
      focusSeq: Math.max(1, saved.focusSeq + 1),
    };
  }
  return {
    ...saved,
    focusTarget: '',
    focusSeq: 0,
  };
}

/**
 * Records which frame and control initiated a citation navigation on the
 * current browser history entry so Browser Back restores focus and draft state.
 */
export const citationReturnMount = Mount.make(
  'ResumeWorkbenchCitationReturn',
  { args: { frameKey: Schema.String, returnTarget: Schema.String } },
  (node: unknown, initial, changes) =>
    Effect.gen(function* () {
      if (!(node instanceof HTMLElement)) {
        return Component.noop;
      }
      let current = initial;
      const onClick = () => {
        if (current.frameKey === '') {
          return;
        }
        const env = readEnvelope();
        writeEnvelope({
          ...env,
          returns: { ...env.returns, [current.frameKey]: current.returnTarget },
        });
      };
      node.addEventListener('click', onClick);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => node.removeEventListener('click', onClick)),
      );
      yield* Stream.runForEach(changes, (next) =>
        Effect.sync(() => {
          current = next;
        }),
      );
      return Component.noop;
    }).pipe(Effect.scoped),
);
