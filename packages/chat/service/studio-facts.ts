import type { Fact, Project } from '@repo/bank/contract/bank';
import { bankLimits } from '@repo/bank/contract/limits';
import {
  contentStemsOf,
  groundedInOwner,
  hasProperOrMarkedLeak,
} from '@repo/chat/service/studio-interview';

/**
 * Grounding checks for studio chat fact additions and corrections so model
 * replies cannot fabricate company/project entities, leak job-posting words,
 * or rewrite existing bank facts during the automatic interview opener.
 */

const factTextOf = (text: string) => {
  const one = text.replaceAll(/\s+/gu, ' ').trim();
  return one !== '' && one.length <= bankLimits.fact ? one : undefined;
};

const unaryMinusRe =
  /(?:^|[^\p{L}\p{N})%−–—-])(?:[-−][$€£¥]?|−\s+[$€£¥]?|[$€£¥][-−]|(?:negative|minus)\s+[$€£¥]?)$/iu;

function numbersIn(text: string): ReadonlyArray<string> {
  return [...text.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map((match) => {
    const num = match[0].replaceAll(',', '');
    return unaryMinusRe.test(text.slice(0, match.index)) ? `-${num}` : num;
  });
}

/** Whether each number of a fact stands in one of the texts that may back it. */
export const backed = (fact: string, sources: ReadonlyArray<string>) => {
  const known = new Set(sources.flatMap(numbersIn));
  return numbersIn(fact).every((number) => known.has(number));
};

function hasUntrustedStem(
  text: string,
  untrustedStems: ReadonlySet<string>,
  allowedStems: ReadonlySet<string>,
  extraAllowed: ReadonlyArray<string>,
): boolean {
  const extra = new Set(extraAllowed.flatMap(contentStemsOf));
  return contentStemsOf(text).some(
    (token) => untrustedStems.has(token) && !allowedStems.has(token) && !extra.has(token),
  );
}

export type FactCheckContext = {
  readonly projectOf: ReadonlyMap<string, Project>;
  readonly factOf: ReadonlyMap<string, { readonly fact: Fact; readonly projectName: string }>;
  readonly ownerSaid: ReadonlyArray<string>;
  readonly ownerText: string;
  readonly saidStems: ReadonlySet<string>;
  readonly untrustedStems: ReadonlySet<string>;
  readonly seen: Set<string>;
};

/** Validates proposed new bank facts against owner provenance and untrusted posting terms. */
export function checkedAdditions(
  ctx: FactCheckContext,
  items: ReadonlyArray<{ readonly project: string; readonly text: string }>,
) {
  if (ctx.ownerSaid.length === 0) {
    return [];
  }
  return items.flatMap((item) => {
    const project = ctx.projectOf.get(item.project.replaceAll(/[[\]]/gu, '').trim());
    const text = factTextOf(item.text);
    const key = `${project?.id}:${text?.toLowerCase()}`;
    if (!project || !text || ctx.seen.has(key) || !backed(text, ctx.ownerSaid)) {
      return [];
    }
    if (
      hasProperOrMarkedLeak(text, `${ctx.ownerText}\n${project.name}`) ||
      hasUntrustedStem(text, ctx.untrustedStems, ctx.saidStems, [project.name])
    ) {
      return [];
    }
    const touchesOwner = contentStemsOf(text).some((stem) => ctx.saidStems.has(stem));
    if (!touchesOwner || !groundedInOwner(text, [project.name, ...ctx.ownerSaid], backed)) {
      return [];
    }
    ctx.seen.add(key);
    return [{ projectId: project.id, projectName: project.name.trim() || 'untitled', text }];
  });
}

/** Validates proposed edits to existing bank facts against owner speech and prior fact text. */
export function checkedCorrections(
  ctx: FactCheckContext,
  items: ReadonlyArray<{ readonly fact: string; readonly text: string }>,
) {
  if (ctx.ownerSaid.length === 0) {
    return [];
  }
  return items.flatMap((item) => {
    const found = ctx.factOf.get(item.fact.replaceAll(/[[\]]/gu, '').trim());
    const text = factTextOf(item.text);
    const before = found?.fact.text.trim() ?? '';
    const sources = [before, ...ctx.ownerSaid];
    if (
      !found ||
      !text ||
      text === before ||
      ctx.seen.has(found.fact.id) ||
      !backed(text, sources)
    ) {
      return [];
    }
    if (
      hasProperOrMarkedLeak(text, `${ctx.ownerText}\n${found.projectName}\n${before}`) ||
      hasUntrustedStem(text, ctx.untrustedStems, ctx.saidStems, [found.projectName, before])
    ) {
      return [];
    }
    const touchesOwner = contentStemsOf(`${text} ${before} ${found.projectName}`).some((s) =>
      ctx.saidStems.has(s),
    );
    if (!touchesOwner || !groundedInOwner(text, sources, backed)) {
      return [];
    }
    ctx.seen.add(found.fact.id);
    return [{ factId: found.fact.id, projectName: found.projectName, before, text }];
  });
}
