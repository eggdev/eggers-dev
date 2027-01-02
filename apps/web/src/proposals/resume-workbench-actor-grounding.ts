import * as DateGrounding from '@/src/proposals/resume-workbench-date-grounding';

export type ResolvedActor = {
  readonly actorKey: string;
  readonly actorRaw: string;
};

const selfActor: ResolvedActor = { actorKey: 'self', actorRaw: '' };

const clauseBreakGlobalPattern =
  /(?<!\bNBA|\bBros)[.!?]+(?=\s|$)|[;()–—]|\b(?:but|so|while|because|although|though|whereas)\b/giu;
export const clauseBreakSplitPattern =
  /(?<!\bNBA|\bBros)[.!?]+(?=\s|$)|[;()–—]|\b(?:but|so|while|because|although|though|whereas)\b/iu;

const frontedPrepPattern =
  /^\s*(?:without|with|in|on|at|for|from|by|after|before|during|under|over|across|through|despite|instead\s+of|rather\s+than)\b/iu;
const actorLeadStripPattern =
  /\b(?:and|or|but|so|while|because|previously|formerly|currently|presently|now|also|then|always|often|still|just|both|either|never|not|has|have|had|did|do|does)\b/giu;
const firstPersonActorPattern = /^(?:i|we|me|us|my|our|brendan(?:\s+eggers)?)$/iu;
const negatedContrastSegmentPattern = /^\s*(?:not|never|instead\s+of|rather\s+than|without)\b/iu;
const segmentCoordSplit = /,\s*(?:and|or)\b|(?<!\d),(?!\d)|\b(?:and|or)\b/iu;
const subjectModifierBoundary =
  /(?<!-)\b(?:with|without|across|into|from|for|by|on|in|at|to|as|of|under|below|within|over|above|during|instead|via|through|between|among)\b(?!-)/iu;
const clauseConnectorGlobalPattern =
  /,\s*(?:and|or)\b|\b(?:and|or|that|which|who|where|when|after|before|until|since|if|unless|once)\b|(?<!\d),(?!\d)/giu;
const nominativeWithTailPattern = /,\s*with\s+([^,.;()]+)\s*$/iu;
const passiveAgentByPattern =
  /\bby\b\s*(?!\d)(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{4}\b)([^.,;()–—!?]+?)(?=$|[.,;()–—!?]|\b(?:across|for|in|on|at|with|without|from|into|to|under|below|within|over|above|through|during|after|before|while|so|because|but|and|or)\b)/iu;

export function singleCorpusEntityKey(corpus: string): string {
  const keys = new Set(DateGrounding.extractEntities(corpus).map((e) => e.key));
  return keys.size === 1 ? ([...keys][0] ?? '') : '';
}

export function segmentStartBefore(input: string, index: number): number {
  let start = 0;
  for (const m of input.slice(0, index).matchAll(clauseBreakGlobalPattern)) {
    start = (m.index ?? 0) + m[0].length;
  }
  return start;
}

function classifySingleSubjectSegment(
  rawSeg: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ResolvedActor | null {
  const trimmed = rawSeg.trim();
  if (trimmed === '' || frontedPrepPattern.test(trimmed)) {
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

function classifySubjectZone(
  zoneRaw: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ResolvedActor | null {
  let zone = zoneRaw.trim();
  if (zone === '') {
    return null;
  }
  if (frontedPrepPattern.test(zone)) {
    if (/,\s*$/u.test(zone) || !zone.includes(',')) {
      return null;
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
  if (resolved.length === 0) {
    return null;
  }
  return resolved.find((r) => r.actorKey !== 'self') ?? selfActor;
}

export function resolvePassiveActor(
  clauseTail: string,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ResolvedActor {
  const byMatch = passiveAgentByPattern.exec(clauseTail);
  if (!byMatch?.[1]) {
    return selfActor;
  }
  return classifySubjectZone(byMatch[1], ownerEntityKey, headRootOfSegment) ?? selfActor;
}

export function resolveActiveActor(
  sentSeg: string,
  betweenPrevVerb: string | undefined,
  prevActor: ResolvedActor | undefined,
  isParticipleIng: boolean,
  ownerEntityKey: string,
  headRootOfSegment: (seg: string) => string | undefined,
): ResolvedActor {
  if (betweenPrevVerb === undefined || prevActor === undefined) {
    if (isParticipleIng && /,\s*$/u.test(sentSeg)) {
      return selfActor;
    }
    return classifySubjectZone(sentSeg, ownerEntityKey, headRootOfSegment) ?? selfActor;
  }
  if (isParticipleIng) {
    const withMatch = nominativeWithTailPattern.exec(betweenPrevVerb);
    return withMatch?.[1]
      ? (classifySubjectZone(withMatch[1], ownerEntityKey, headRootOfSegment) ?? prevActor)
      : prevActor;
  }
  let lastConnectorEnd = -1;
  for (const m of betweenPrevVerb.matchAll(clauseConnectorGlobalPattern)) {
    lastConnectorEnd = (m.index ?? 0) + m[0].length;
  }
  if (lastConnectorEnd < 0) {
    return prevActor;
  }
  const connectorTail = betweenPrevVerb.slice(lastConnectorEnd);
  return classifySubjectZone(connectorTail, ownerEntityKey, headRootOfSegment) ?? prevActor;
}
