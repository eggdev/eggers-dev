import * as PrepGroundingDirIndex from '@repo/jobs/contract/prep-grounding-dir-index';
import type { Dir, DirIndex, UnmatchedMap } from '@repo/jobs/contract/prep-grounding-dir-index';
import * as PrepGroundingDirLex from '@repo/jobs/contract/prep-grounding-dir-lex';
import type {
  DirClause,
  DirCue,
  NeutralLookup,
  NeutralState,
} from '@repo/jobs/contract/prep-grounding-dir-lex';
import * as PrepGroundingParen from '@repo/jobs/contract/prep-grounding-paren';
import * as PrepGroundingRel from '@repo/jobs/contract/prep-grounding-rel';

/** Linear-time clause-scoped directional metric grounding with coordinated-object inheritance. */

type TokFn = (text: string) => ReadonlyArray<string>;
type DirState = { dir: Dir; neg: boolean };
type ClauseCtx = { tokenize: TokFn; out: DirClause[]; neutrals?: NeutralState | undefined };
const nKeyOf = (f: string | undefined, s: ReadonlySet<string>) =>
  f ? `${f}\0${PrepGroundingDirIndex.keyOf(s)}` : '';
const isNeutralExempt = (c: DirClause, p: ReadonlyArray<string>, i: DirIndex, d: DirIndex) =>
  Boolean(c.firstTok) &&
  !c.isNonAction &&
  p.length < c.targets.size &&
  !i.byToken.has(c.firstTok ?? '') &&
  !d.byToken.has(c.firstTok ?? '');

function emitMixedCues(seg: string, cues: ReadonlyArray<DirCue>, ctx: ClauseCtx): void {
  const toks = (s: string, neg?: boolean) =>
    ctx.tokenize(neg ? s.replaceAll(PrepGroundingDirLex.negStripRe, ' ') : s);
  const afterList = cues.map((c, i) =>
    toks(seg.slice(c.end, cues[i + 1]?.start ?? seg.length), c.neg),
  );
  for (const [i, cue] of cues.entries()) {
    const after = new Set(afterList[i]);
    const nextEmpty = i + 1 < cues.length && (afterList[i + 1]?.length ?? 0) === 0;
    const prevEnd = i === 0 ? 0 : (cues[i - 1]?.end ?? 0);
    const before =
      after.size === 0 || nextEmpty
        ? new Set(toks(seg.slice(prevEnd, cue.start), cue.neg))
        : new Set<string>();
    const targets = after.size === 0 || before.size > 0 ? before : after;
    ctx.out.push({ dir: cue.dir, ...(cue.neg ? { neg: true } : {}), targets });
  }
}

function emitHomogCues(
  seg: string,
  cues: ReadonlyArray<DirCue>,
  hasInc: boolean,
  hasNeg: boolean,
  ctx: ClauseCtx,
): boolean {
  const dir: Dir = hasInc ? 'increase' : 'decrease';
  const negProp = hasNeg ? { neg: true } : {};
  const toks = (s: string) =>
    ctx.tokenize(hasNeg ? s.replaceAll(PrepGroundingDirLex.negStripRe, ' ') : s);
  const single = cues.length === 1 ? cues[0] : undefined;
  const tail = single ? seg.slice(single.end) : '';
  if (single && PrepGroundingDirLex.orNorTestRe.test(tail)) {
    const [firstObj = '', ...restObjs] = tail.split(PrepGroundingDirLex.orNorSplitRe);
    ctx.out.push({
      dir,
      ...negProp,
      targets: new Set(toks(`${seg.slice(0, single.start)} ${firstObj}`)),
    });
    let endedInNeutral = false;
    for (const obj of restObjs) {
      if (PrepGroundingDirLex.dirCoordBreakRe.test(obj)) {
        return true;
      }
      const objToks = toks(obj);
      const targets = new Set(objToks);
      if (targets.size > 0) {
        const isAction = PrepGroundingDirLex.isCoordActionLead(obj);
        ctx.out.push({
          dir,
          ...negProp,
          targets,
          inherited: true,
          firstTok: objToks[0],
          isNonAction: PrepGroundingDirLex.nonActionLeadRe.test(obj),
          isAction,
        });
        endedInNeutral = isAction;
      }
    }
    return endedInNeutral;
  }
  const stripped = seg
    .replaceAll(PrepGroundingDirLex.increaseDirRe, ' ')
    .replaceAll(PrepGroundingDirLex.decreaseDirRe, ' ');
  ctx.out.push({ dir, ...negProp, targets: new Set(toks(stripped)) });
  return false;
}

function recordNoCueSeg(
  seg: string,
  lastDir: DirState | undefined,
  coordNeutral: boolean,
  ctx: ClauseCtx,
  isLabel: boolean,
): { lastDir: DirState | undefined; inNeutral: boolean } {
  const body = seg.replace(PrepGroundingDirLex.leadOrNorRe, '');
  if (lastDir !== undefined && !PrepGroundingDirLex.dirCoordBreakRe.test(body)) {
    const toks = ctx.tokenize(body);
    const targets = new Set(toks);
    const isAction = !isLabel && PrepGroundingDirLex.isCoordActionLead(body);
    if (targets.size > 0) {
      ctx.out.push({
        dir: lastDir.dir,
        ...(lastDir.neg ? { neg: true } : {}),
        targets,
        inherited: true,
        firstTok: toks[0],
        isNonAction: isLabel || PrepGroundingDirLex.nonActionLeadRe.test(body),
        isAction,
      });
    }
    return { lastDir: isAction ? undefined : lastDir, inNeutral: isAction };
  }
  if (body.trim() === '') {
    return { lastDir, inNeutral: coordNeutral };
  }
  const neutral = isLabel ? undefined : PrepGroundingDirLex.classifyNeutralSeg(body, coordNeutral);
  if (!neutral) {
    if (ctx.neutrals) {
      PrepGroundingDirLex.addTokens(ctx.neutrals.otherSourceTokens, ctx.tokenize(body));
    }
    return { lastDir: undefined, inNeutral: false };
  }
  const toks = ctx.tokenize(neutral.normSeg);
  const targets = new Set(toks);
  if (toks[0] && targets.size > 0 && ctx.neutrals) {
    PrepGroundingDirLex.recordNeutral(
      neutral.isNegNeutral ? ctx.neutrals.negNeutralKeys : ctx.neutrals.neutralKeys,
      neutral.isNegNeutral ? ctx.neutrals.negNeutralTargets : ctx.neutrals.neutralTargets,
      ctx.neutrals.otherSourceTokens,
      nKeyOf(toks[0], targets),
      toks[0],
      targets,
    );
  }
  return { lastDir: undefined, inNeutral: true };
}

const emitSegCues = (
  seg: string,
  cues: ReadonlyArray<DirCue>,
  ctx: ClauseCtx,
): DirState | undefined => {
  const hasInc = cues.some((c) => c.dir === 'increase');
  const hasDec = cues.some((c) => c.dir === 'decrease');
  const hasNeg = cues.some((c) => c.neg);
  if (hasInc === hasDec || (hasNeg && cues.some((c) => !c.neg))) {
    emitMixedCues(seg, cues, ctx);
  } else if (emitHomogCues(seg, cues, hasInc, hasNeg, ctx)) {
    return undefined;
  }
  const last = cues.at(-1);
  return last ? { dir: last.dir, neg: Boolean(last.neg) } : undefined;
};

function dirClausesOf(
  texts: ReadonlyArray<string>,
  tokenize: TokFn,
  neutrals?: NeutralState,
): ReadonlyArray<DirClause> {
  const out: DirClause[] = [];
  const ctx: ClauseCtx = { tokenize, out, neutrals };
  for (const text of texts) {
    const parts = PrepGroundingDirLex.rejoinBoundSoParts(
      PrepGroundingParen.splitDelimKeepingAdverbialYet(
        PrepGroundingRel.stripListBullets(text),
        PrepGroundingDirLex.metricClauseSplitGlobalRe,
      ),
    );
    const labelTails = PrepGroundingDirIndex.computeMetricLabelTails(parts);
    let lastDir: DirState | undefined;
    let inNeutral = false;
    for (let p = 0; p < parts.length; p += 2) {
      const seg = parts[p] ?? '';
      const sep = p > 0 ? (parts[p - 1] ?? '').trim() : '';
      const coordCont = sep !== '' && PrepGroundingDirLex.dirCoordDelimRe.test(sep);
      if (sep !== '' && !coordCont) {
        lastDir = undefined;
        inNeutral = false;
      }
      const prevNeg = Boolean(
        lastDir?.neg && coordCont && (sep === ',' || sep === 'or' || sep === 'nor'),
      );
      const rawCues = PrepGroundingDirLex.cuesInSegment(seg);
      const negSpans =
        rawCues.length > 0 && /\d/u.test(seg)
          ? PrepGroundingDirIndex.negatedCopulaBoundSpans(seg)
          : [];
      const cues = PrepGroundingDirLex.classifyCues(seg, rawCues, negSpans, prevNeg);
      if (cues.length === 0) {
        if (rawCues.length > 0) {
          lastDir = undefined;
          inNeutral = false;
        } else {
          ({ lastDir, inNeutral } = recordNoCueSeg(
            seg,
            lastDir,
            inNeutral && coordCont,
            ctx,
            PrepGroundingDirIndex.hasInlineMetricLabel(seg) || labelTails[p] === 1,
          ));
        }
        continue;
      }
      lastDir = emitSegCues(seg, cues, ctx);
      inNeutral = false;
    }
  }
  return out;
}

type IndexPair = readonly [DirIndex, DirIndex];
function hasOppConflict(
  dir: Dir,
  inh: boolean | undefined,
  proj: ReadonlyArray<string>,
  pair: IndexPair,
  cache: UnmatchedMap,
): boolean {
  const [same, opp] = dir === 'increase' ? pair : [pair[1], pair[0]];
  const bestSame = PrepGroundingDirIndex.bestOverlapOf(proj, same);
  if (!inh && bestSame === 0) {
    return true;
  }
  if (!opp.hasAny) {
    return false;
  }
  const bestOpp = PrepGroundingDirIndex.bestOverlapOf(proj, opp);
  return (
    (inh ? bestOpp > bestSame : bestOpp >= bestSame) ||
    PrepGroundingDirIndex.isSmuggledFrom(
      proj,
      same,
      opp,
      dir === 'increase' ? 'decrease' : 'increase',
      cache,
    )
  );
}

function applyInherited(
  srcs: ReadonlyArray<DirClause>,
  pair: IndexPair,
  neutralKeys: Set<string>,
  neutralTargets: Map<string, Set<string>>,
  otherSourceTokens: Set<string>,
): void {
  if (srcs.length === 0) {
    return;
  }
  const [inc, dec] = pair;
  const preCache: UnmatchedMap = new Map();
  const accepted: DirClause[] = [];
  for (const src of srcs) {
    if (src.isAction) {
      PrepGroundingDirLex.recordNeutral(
        neutralKeys,
        neutralTargets,
        otherSourceTokens,
        nKeyOf(src.firstTok, src.targets),
        src.firstTok,
        src.targets,
      );
      continue;
    }
    const proj = PrepGroundingDirIndex.projOf(src.targets, inc, dec);
    if (proj.length > 0 && hasOppConflict(src.dir, true, proj, pair, preCache)) {
      if (isNeutralExempt(src, proj, inc, dec)) {
        PrepGroundingDirLex.recordNeutral(
          neutralKeys,
          neutralTargets,
          otherSourceTokens,
          nKeyOf(src.firstTok, src.targets),
          src.firstTok,
          src.targets,
        );
      }
    } else {
      accepted.push(src);
    }
  }
  if (accepted.length > 0) {
    for (const idx of pair) {
      idx.overlapCache.clear();
      idx.freqCache.clear();
    }
    for (const src of accepted) {
      PrepGroundingDirIndex.addClauseToIndex(src.dir === 'increase' ? inc : dec, src.targets);
    }
  }
}

function indexSourceClauses(sources: ReadonlyArray<string>, tokenize: TokFn) {
  const pos: IndexPair = [PrepGroundingDirIndex.makeIndex(), PrepGroundingDirIndex.makeIndex()];
  const neg: IndexPair = [PrepGroundingDirIndex.makeIndex(), PrepGroundingDirIndex.makeIndex()];
  const neutrals = PrepGroundingDirLex.makeNeutralState();
  const [posInh, negInh]: [DirClause[], DirClause[]] = [[], []];
  for (const src of dirClausesOf(sources, tokenize, neutrals)) {
    if (src.inherited) {
      (src.neg ? negInh : posInh).push(src);
    } else {
      const pair = src.neg ? neg : pos;
      PrepGroundingDirIndex.addClauseToIndex(
        src.dir === 'increase' ? pair[0] : pair[1],
        src.targets,
      );
    }
  }
  applyInherited(
    posInh,
    pos,
    neutrals.neutralKeys,
    neutrals.neutralTargets,
    neutrals.otherSourceTokens,
  );
  applyInherited(
    negInh,
    neg,
    neutrals.negNeutralKeys,
    neutrals.negNeutralTargets,
    neutrals.otherSourceTokens,
  );
  return { pos, neg, neutrals };
}

function isCandConflict(
  cand: DirClause,
  pair: IndexPair,
  lookup: NeutralLookup,
  cache: UnmatchedMap,
  checked: Set<string>,
): boolean {
  const [inc, dec] = pair;
  const same = cand.dir === 'increase' ? inc : dec;
  const proj = cand.targets.size === 0 ? [] : PrepGroundingDirIndex.projOf(cand.targets, inc, dec);
  if (proj.length === 0) {
    return PrepGroundingDirLex.isZeroProjConflict(cand, same.hasAny, lookup);
  }
  if (
    cand.inherited &&
    isNeutralExempt(cand, proj, inc, dec) &&
    lookup.keys.has(nKeyOf(cand.firstTok, cand.targets))
  ) {
    return false;
  }
  const memoKey = `${cand.neg ? 'n' : 'p'}\0${cand.dir}\0${cand.inherited ? '1' : '0'}\0${proj.join('\0')}`;
  if (checked.has(memoKey)) {
    return false;
  }
  const conflict = hasOppConflict(cand.dir, cand.inherited, proj, pair, cache);
  if (!conflict) {
    checked.add(memoKey);
  }
  return conflict;
}

/** Whether `candidate` binds a direction to an unsupported, swapped, or smuggled target. */
export function hasDirectionConflict(
  candidate: string,
  sources: ReadonlyArray<string>,
  tokenize: TokFn,
): boolean {
  const candClauses = dirClausesOf([candidate], tokenize);
  if (candClauses.length === 0) {
    return false;
  }
  const { pos, neg, neutrals } = indexSourceClauses(sources, tokenize);
  const posLookup = PrepGroundingDirLex.neutralLookupOf(neutrals, false);
  const negLookup = PrepGroundingDirLex.neutralLookupOf(neutrals, true);
  const [posCache, negCache, checked] = [new Map(), new Map(), new Set<string>()];
  return candClauses.some((c) =>
    isCandConflict(
      c,
      c.neg ? neg : pos,
      c.neg ? negLookup : posLookup,
      c.neg ? negCache : posCache,
      checked,
    ),
  );
}
