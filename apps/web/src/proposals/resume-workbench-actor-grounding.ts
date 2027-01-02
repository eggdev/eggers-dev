import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';

export type ResolvedActor = {
  readonly actorKey: string;
  readonly actorRaw: string;
};

const selfActor: ResolvedActor = { actorKey: 'self', actorRaw: '' };
const selfActorList: ReadonlyArray<ResolvedActor> = [selfActor];

const inlineQualifierPattern = /\(([^()]*)\)|\s+[–—]\s+([^–—.!?;]+?)\s+[–—](?=\s|[.,;!?]|$)/gu;
const dateOnlyParenPattern =
  /^(?:from\s+|since\s+|in\s+|during\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+)?\d{4}(?:\s*(?:[–—-]|to|through|until)\s*(?:present|(?:[a-z]+\s+)?\d{4}))?$/iu;

const clauseBreakGlobalPattern =
  /(?<!\bKFM|\bBros)[.!?]+(?=\s|$)|[;–—]|\b(?:but|so|while|because|although|though|whereas)\b/giu;
export const clauseBreakSplitPattern =
  /(?<!\bKFM|\bBros)[.!?]+(?=\s|$)|[;–—]|\b(?:but|so|while|because|although|though|whereas)\b/iu;

const frontedPrepPattern =
  /^\s*(?:without|with|in|on|at|for|from|by|after|before|during|under|over|across|through|despite|instead\s+of|rather\s+than)\b/iu;
const softClauseSplit = /,\s*(?:and|or)\b|,|\b(?:and|or)\b/giu;
const actorLeadStripPattern =
  /\b(?:and|or|but|so|while|because|with|by|previously|formerly|currently|presently|now|also|then|always|often|still|just|both|either|never|not|has|have|had|did|do|does)\b/giu;
const firstPersonActorPattern = /^(?:i|we|me|us|my|our|mina(?:\s+reed)?)$/iu;
const negatedContrastSegmentPattern = /^\s*(?:not|never|instead\s+of|rather\s+than|without)\b/iu;
const segmentCoordSplit = /,\s*(?:and|or)\b|(?<!\d),(?!\d)|\b(?:and|or)\b/iu;
const subjectModifierBoundary =
  /(?<!-)\b(?:with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|through|between|among)\b(?!-)/iu;
const clauseConnectorGlobalPattern =
  /,\s*(?:and|or)\b|\b(?:and|or|that|which|who|where|when|after|before|until|since|if|unless|once)\b|(?<!\d),(?!\d)/giu;
const nominativeWithTailPattern = /,\s*with\s+([^,.;]+)\s*$/iu;

export function maskInlineQualifiers(input: string): string {
  return input.replaceAll(inlineQualifierPattern, (m) => ' '.repeat(m.length));
}

export function singleCorpusEntityKey(corpus: string): string {
  const keys = new Set(DateGrounding.extractEntities(corpus).map((e) => e.key));
  return keys.size === 1 ? ([...keys][0] ?? '') : '';
}

export function segmentStartBefore(input: string, index: number): number {
  const masked = maskInlineQualifiers(input.slice(0, index));
  let start = 0;
  for (const m of masked.matchAll(clauseBreakGlobalPattern)) {
    start = (m.index ?? 0) + m[0].length;
  }
  return start;
}

export function clausePrefixBeforeVerb(
  input: string,
  vStart: number,
  clauseVerbSource: string,
): string {
  const clauseVerbTest = new RegExp(`\\b(?:${clauseVerbSource})\\b`, 'iu');
  const segStart = segmentStartBefore(input, vStart);
  const sentSeg = maskInlineQualifiers(input.slice(segStart, vStart));
  let start = 0;
  for (const m of sentSeg.matchAll(softClauseSplit)) {
    const idx = m.index ?? 0;
    const left = sentSeg.slice(start, idx);
    if (clauseVerbTest.test(left) || (m[0].startsWith(',') && frontedPrepPattern.test(left))) {
      start = idx + m[0].length;
    }
  }
  return sentSeg.slice(start);
}

function classifySingleSubjectSegment(
  rawSeg: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
  allowPrepLead = false,
): ResolvedActor | null {
  const trimmed = rawSeg.trim();
  if (trimmed === '' || (!allowPrepLead && frontedPrepPattern.test(trimmed))) {
    return null;
  }
  const cleaned = trimmed.replaceAll(actorLeadStripPattern, ' ').replaceAll(/\s+/gu, ' ').trim();
  if (cleaned === '') {
    return null;
  }
  const headChunk = (cleaned.split(subjectModifierBoundary)[0] ?? '').trim();
  if (headChunk === '' || firstPersonActorPattern.test(headChunk)) {
    return selfActor;
  }
  const ents = DateGrounding.extractEntities(headChunk);
  if (ownerEntityKey !== '' && ents.length === 1 && ents[0]?.key === ownerEntityKey) {
    const rest = headChunk.replace(ents[0].raw, ' ');
    if (headRootOfSegment(rest) === undefined) {
      return selfActor;
    }
  }
  const head = headRootOfSegment(headChunk);
  return head === undefined ? null : { actorKey: `actor:${head}`, actorRaw: headChunk };
}

function collectQualifierActors(
  zoneRaw: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ReadonlyArray<ResolvedActor> {
  const extras: ResolvedActor[] = [];
  for (const m of zoneRaw.matchAll(inlineQualifierPattern)) {
    const inner = (m[1] ?? m[2] ?? '').trim();
    if (inner === '' || dateOnlyParenPattern.test(inner)) {
      continue;
    }
    for (const seg of inner.split(segmentCoordSplit)) {
      const actor = classifySingleSubjectSegment(seg, ownerEntityKey, headRootOfSegment, true);
      if (actor !== null && actor.actorKey !== 'self') {
        extras.push(actor);
      }
    }
  }
  return extras;
}

function classifySubjectZone(
  zoneRaw: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ReadonlyArray<ResolvedActor> | null {
  const qualifierActors = collectQualifierActors(zoneRaw, ownerEntityKey, headRootOfSegment);
  let zone = maskInlineQualifiers(zoneRaw).trim();
  if (zone === '') {
    return qualifierActors.length > 0 ? qualifierActors : null;
  }
  if (frontedPrepPattern.test(zone)) {
    if (/,\s*$/u.test(zone) || !zone.includes(',')) {
      return qualifierActors.length > 0 ? qualifierActors : null;
    }
    zone = zone.slice(zone.lastIndexOf(',') + 1).trim();
  }
  const rawSegments = zone
    .split(segmentCoordSplit)
    .map((s) => s.trim())
    .filter((s) => s !== '');
  const positiveSegments = rawSegments.filter((s) => !negatedContrastSegmentPattern.test(s));
  const candidates = positiveSegments.length > 0 ? positiveSegments : rawSegments;
  const resolved: ResolvedActor[] = [];
  for (const seg of candidates) {
    const item = classifySingleSubjectSegment(seg, ownerEntityKey, headRootOfSegment);
    if (item !== null) {
      resolved.push(item);
    }
  }
  const combined = [...resolved, ...qualifierActors];
  return combined.length === 0 ? null : combined;
}

export function resolvePassiveActors(
  clauseTail: string,
  clauseVerbSource: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ReadonlyArray<ResolvedActor> {
  const passiveAgentByPattern = new RegExp(
    `\\bby\\b\\s*(?!\\d)(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\s+\\d{4}\\b)([^.;–—!?]+?)(?=$|[.;–—!?]|\\b(?:across|for|in|on|at|with|without|from|into|to|under|below|within|over|above|through|during|after|before|while|so|because|but)\\b|(?:,\\s*)?\\b(?:and|or)\\s+(?=(?:was|were|is|are|be|been|being|has|have|had|${clauseVerbSource})\\b))`,
    'iu',
  );
  // Find the clause boundary without splitting a qualifier. Resolve the original
  // text so an actor inside the qualifier must also be supported by the fact.
  const byMatch = passiveAgentByPattern.exec(maskInlineQualifiers(clauseTail));
  if (!byMatch?.[1]) {
    return selfActorList;
  }
  const end = byMatch.index + byMatch[0].length;
  const agent = clauseTail.slice(end - byMatch[1].length, end);
  return classifySubjectZone(agent, ownerEntityKey, headRootOfSegment) ?? selfActorList;
}

export function resolveActiveActors(
  sentSeg: string,
  betweenPrevVerb: string | undefined,
  prevActors: ReadonlyArray<ResolvedActor> | undefined,
  isParticipleIng: boolean,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ReadonlyArray<ResolvedActor> {
  if (betweenPrevVerb === undefined || prevActors === undefined) {
    const stripped = sentSeg.replaceAll(inlineQualifierPattern, ' ');
    if (isParticipleIng && /,\s*$/u.test(stripped)) {
      return selfActorList;
    }
    return classifySubjectZone(sentSeg, ownerEntityKey, headRootOfSegment) ?? selfActorList;
  }
  if (isParticipleIng) {
    const withMatch = nominativeWithTailPattern.exec(betweenPrevVerb);
    return withMatch?.[1]
      ? (classifySubjectZone(withMatch[1], ownerEntityKey, headRootOfSegment) ?? prevActors)
      : prevActors;
  }
  const maskedBetween = maskInlineQualifiers(betweenPrevVerb);
  let lastConnectorEnd = -1;
  for (const m of maskedBetween.matchAll(clauseConnectorGlobalPattern)) {
    lastConnectorEnd = (m.index ?? 0) + m[0].length;
  }
  if (lastConnectorEnd < 0) {
    return prevActors;
  }
  const connectorTail = betweenPrevVerb.slice(lastConnectorEnd);
  return classifySubjectZone(connectorTail, ownerEntityKey, headRootOfSegment) ?? prevActors;
}
