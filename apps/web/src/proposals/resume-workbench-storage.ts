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

function outerState() {
  const state = Schema.decodeUnknownOption(UnknownRecordSchema)(globalThis.history?.state);
  return Option.isSome(state) ? state.value : {};
}

function readHistoryState(): HistoryEnvelope {
  const decoded = Schema.decodeUnknownOption(HistoryEnvelopeSchema)(
    outerState()['eggersProposalRw'],
  );
  return Option.isSome(decoded) ? decoded.value : {};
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

function writeEnvelope(next: HistoryEnvelope, url?: URL): void {
  memoryEnvelope = next;
  if (typeof window !== 'undefined') {
    window.name = `${windowNamePrefix}${JSON.stringify(next)}`;
  }
  if (globalThis.history === undefined) {
    return;
  }
  if (!hashListenerInstalled && typeof globalThis.addEventListener === 'function') {
    hashListenerInstalled = true;
    globalThis.addEventListener('hashchange', () => {
      writeEnvelope(memoryEnvelope);
    });
  }
  globalThis.history.replaceState({ ...outerState(), eggersProposalRw: next }, '', url);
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

function fallbackTarget(frame: string, line: string): string {
  if (line.startsWith('candidate-')) {
    return `cite-trigger-${frame}-a-cite-${line.slice('candidate-'.length)}`;
  }
  return line === '' ? '' : `trigger-${line}`;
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
  const url = new URL(globalThis.location.href);
  const params = url.searchParams;
  if (params.has('evidence')) {
    return current;
  }
  const ret = params.get('ret') ?? '';
  const returnLine = params.get('returnLine') ?? '';
  if (ret === '' && returnLine === '') {
    return current;
  }
  const binding = ret === '' ? undefined : current.tokens?.[ret];
  const targetFrame = binding?.frameKey ?? 'a-phone';
  const resolvedTarget = binding?.returnTarget ?? fallbackTarget(targetFrame, returnLine);
  params.delete('ret');
  params.delete('returnLine');
  const openDir = stateDisclosureDirection(targetFrame);
  const next: HistoryEnvelope = {
    ...current,
    ...(openDir === '' ? {} : { galleryOpen: { ...current.galleryOpen, [openDir]: true } }),
    ...(resolvedTarget === ''
      ? {}
      : { returns: { ...current.returns, [targetFrame]: resolvedTarget } }),
  };
  writeEnvelope(next, url);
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
  return { ...fallback, ...readEnvelope().galleryOpen };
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
  const itemId = /(?:^editor-|-cite-edit-)(.+)$/u.exec(returnTarget)?.[1] ?? '';
  const trigger = /^trigger-(.+)$/u.exec(returnTarget)?.[1];
  const citation = /.*-cite-(.+)$/u.exec(returnTarget)?.[1];
  const roleId = findOwnerRoleId(itemId || trigger || citation || '');
  const sheetOpener = /-sheet-([a-z0-9-]+)-shelf-cite-/u.exec(returnTarget)?.[1] ?? '';
  return {
    ...baseModel,
    selectedItemId: itemId || baseModel.selectedItemId,
    activeRoleId: roleId && /^[bc]-/u.test(frameKey) ? roleId : baseModel.activeRoleId,
    openBankRoleId:
      roleId && returnTarget.includes('-a-cite-fact-') ? roleId : baseModel.openBankRoleId,
    phoneSheetRoleId:
      baseModel.phoneSheetRoleId || (returnTarget.includes('-sheet-') ? sheetOpener || roleId : ''),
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
  const raw = env.frames?.[frameKey];
  const decoded = Schema.decodeUnknownOption(S.FrameModel)(raw);
  if (raw !== undefined && Option.isNone(decoded)) {
    return fallback;
  }
  const saved = Option.isSome(decoded)
    ? { ...decoded.value, focusTarget: '', focusSeq: 0 }
    : fallback;
  return returnTarget ? revealTargetContainers(frameKey, saved, returnTarget) : saved;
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
            [token]: current,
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
