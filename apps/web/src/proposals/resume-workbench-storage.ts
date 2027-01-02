import { Effect, Option, Schema, Stream } from 'effect';
import { Component, Mount } from 'effect/ui';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as S from '@/src/proposals/resume-workbench-schema';

const UnknownRecordSchema = Schema.Record(Schema.String, Schema.Unknown);
const windowNamePrefix = 'eggersProposalRw:';

const ReturnBindingSchema = Schema.Struct({
  frameKey: Schema.String,
  returnTarget: Schema.String,
});

const HistoryEnvelopeSchema = Schema.Struct({
  galleryOpen: Schema.optionalKey(Schema.Record(Schema.String, Schema.Boolean)),
  frames: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  returns: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  tokens: Schema.optionalKey(Schema.Record(Schema.String, ReturnBindingSchema)),
});

const HistoryEnvelopeFromJson = Schema.fromJsonString(HistoryEnvelopeSchema);

type HistoryEnvelope = typeof HistoryEnvelopeSchema.Type;

function readWindowNameEnvelope(): HistoryEnvelope {
  if (typeof window === 'undefined' || typeof window.name !== 'string') {
    return {};
  }
  if (!window.name.startsWith(windowNamePrefix)) {
    return {};
  }
  const raw = window.name.slice(windowNamePrefix.length);
  const decoded = Schema.decodeUnknownOption(HistoryEnvelopeFromJson)(raw);
  return Option.isSome(decoded) ? decoded.value : {};
}

function writeWindowNameEnvelope(next: HistoryEnvelope): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.name = `${windowNamePrefix}${JSON.stringify(next)}`;
}

function readHistoryState(): HistoryEnvelope {
  const outer = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history?.state);
  if (Option.isNone(outer)) {
    return {};
  }
  const inner = Schema.decodeUnknownOption(HistoryEnvelopeSchema)(outer.value['eggersProposalRw']);
  return Option.isSome(inner) ? inner.value : {};
}

function mergeEnvelopes(a: HistoryEnvelope, b: HistoryEnvelope): HistoryEnvelope {
  return {
    galleryOpen: { ...a.galleryOpen, ...b.galleryOpen },
    frames: { ...a.frames, ...b.frames },
    returns: { ...a.returns, ...b.returns },
    tokens: { ...a.tokens, ...b.tokens },
  };
}

/**
 * Tab-local envelope persisted in `window.name` and mirrored into `history.state`,
 * so unsaved drafts never appear in citation or fallback URLs while surviving
 * in-page anchors, evidence fragment changes, and Browser Back within the tab.
 */
let memoryEnvelope: HistoryEnvelope = mergeEnvelopes(readWindowNameEnvelope(), readHistoryState());
let hashListenerInstalled = false;

function writeEnvelope(next: HistoryEnvelope): void {
  memoryEnvelope = next;
  writeWindowNameEnvelope(next);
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

function opaqueReturnToken(frameKey: string, returnTarget: string): string {
  let hash = 2_166_136_261;
  const input = `${frameKey}|${returnTarget}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.codePointAt(i) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return `r-${(hash >>> 0).toString(16).padStart(8, '0')}`;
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
  params.delete('ret');
  params.delete('returnLine');
  const qs = params.toString();
  return `${globalThis.location.pathname}${qs === '' ? '' : `?${qs}`}${globalThis.location.hash}`;
}

function stateDisclosureDirection(targetFrame: string): string {
  const dirPrefix = targetFrame.split('-')[0] ?? '';
  const isProposed = dirPrefix === 'a' || dirPrefix === 'b' || dirPrefix === 'c';
  const isStateFrame =
    targetFrame !== `${dirPrefix}-phone` && targetFrame !== `${dirPrefix}-desktop`;
  return isProposed && isStateFrame ? dirPrefix : '';
}

function consumeUrlReturnEnvelope(current: HistoryEnvelope): HistoryEnvelope {
  if (globalThis.location === undefined || globalThis.history === undefined) {
    return current;
  }
  const params = new URLSearchParams(globalThis.location.search);
  if (params.has('evidence')) {
    return current;
  }
  const ret = params.get('ret') ?? '';
  const returnLine = params.get('returnLine') ?? '';
  if (ret === '' && returnLine === '') {
    return current;
  }
  const binding = ret === '' ? undefined : current.tokens?.[ret];
  const targetFrame = binding ? binding.frameKey : 'a-phone';
  const resolvedTarget = binding
    ? binding.returnTarget
    : resolveUrlReturnTarget(targetFrame, '', returnLine);
  const cleanUrl = stripUrlReturnParams();
  const openDir = stateDisclosureDirection(targetFrame);
  const next: HistoryEnvelope = {
    ...current,
    ...(openDir === '' ? {} : { galleryOpen: { ...current.galleryOpen, [openDir]: true } }),
    ...(resolvedTarget === ''
      ? {}
      : { returns: { ...current.returns, [targetFrame]: resolvedTarget } }),
  };
  memoryEnvelope = next;
  writeWindowNameEnvelope(next);
  const outer = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history.state);
  const base = Option.isSome(outer) ? outer.value : {};
  globalThis.history.replaceState({ ...base, eggersProposalRw: next }, '', cleanUrl);
  return next;
}

function readEnvelope(): HistoryEnvelope {
  const combined = mergeEnvelopes(
    mergeEnvelopes(readWindowNameEnvelope(), memoryEnvelope),
    readHistoryState(),
  );
  const merged = consumeUrlReturnEnvelope(combined);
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
  if (frameKey !== '' && returnTarget !== '') {
    url.searchParams.set('ret', opaqueReturnToken(frameKey, returnTarget));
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

function findOwnerRoleId(token: string): string {
  for (const role of Data.initialRoles) {
    if (
      role.bullets.some(
        (b) => b.id === token || `added-${b.factId}` === token || b.factId === token,
      ) ||
      role.unusedFacts.some((f) => f.id === token || `added-${f.id}` === token)
    ) {
      return role.id;
    }
  }
  return '';
}

function revealTargetContainers(
  frameKey: string,
  baseModel: S.Model,
  returnTarget: string,
): S.Model {
  let itemId = '';
  if (returnTarget.startsWith('editor-')) {
    itemId = returnTarget.slice('editor-'.length);
  } else if (returnTarget.includes('-cite-edit-')) {
    itemId = returnTarget.split('-cite-edit-')[1] ?? '';
  }
  const triggerItem = returnTarget.startsWith('trigger-')
    ? returnTarget.slice('trigger-'.length)
    : '';
  const citeSuffix = returnTarget.includes('-cite-')
    ? (returnTarget.split('-cite-').at(-1) ?? '')
    : '';
  const roleId = findOwnerRoleId(itemId || triggerItem || citeSuffix);
  const sheetOpener = /-sheet-([a-z0-9-]+)-shelf-cite-/u.exec(returnTarget)?.[1] ?? '';
  const nextSelected = itemId === '' ? baseModel.selectedItemId : itemId;
  const nextActiveRole =
    roleId !== '' && (frameKey.startsWith('c-') || frameKey.startsWith('b-'))
      ? roleId
      : baseModel.activeRoleId;
  const nextBankRole =
    roleId !== '' && returnTarget.includes('-a-cite-fact-') ? roleId : baseModel.openBankRoleId;
  let nextPhoneSheet = baseModel.phoneSheetRoleId;
  if (nextPhoneSheet === '' && returnTarget.includes('-sheet-')) {
    nextPhoneSheet = sheetOpener === '' ? roleId : sheetOpener;
  }
  return {
    ...baseModel,
    selectedItemId: nextSelected,
    activeRoleId: nextActiveRole,
    openBankRoleId: nextBankRole,
    phoneSheetRoleId: nextPhoneSheet,
    focusTarget: returnTarget,
    focusSeq: Math.max(1, baseModel.focusSeq + 1),
  };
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
      return revealTargetContainers(frameKey, fallback, returnTarget);
    }
    return fallback;
  }
  const decoded = Schema.decodeUnknownOption(S.FrameModel)(rawFrame);
  if (Option.isNone(decoded)) {
    return fallback;
  }
  const saved = decoded.value;
  if (returnTarget && returnTarget !== '') {
    return revealTargetContainers(frameKey, saved, returnTarget);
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
        const token = opaqueReturnToken(current.frameKey, current.returnTarget);
        const env = readEnvelope();
        writeEnvelope({
          ...env,
          returns: { ...env.returns, [current.frameKey]: current.returnTarget },
          tokens: {
            ...env.tokens,
            [token]: { frameKey: current.frameKey, returnTarget: current.returnTarget },
          },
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
