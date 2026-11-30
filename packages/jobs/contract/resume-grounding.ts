import { resumeLimits } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';

/** A passage cannot turn 1999 into 99, or a word into a different word. */
function passageIn(fact: string, text: string): boolean {
  const known = new Set(fact.match(/[+-]?\d+(?:[.,]\d+)*/gu));
  if ((text.match(/[+-]?\d+(?:[.,]\d+)*/gu) ?? []).some((number) => !known.has(number))) {
    return false;
  }
  let at = fact.indexOf(text);
  while (at >= 0) {
    const before = fact[at - 1] ?? '';
    const after = fact[at + text.length] ?? '';
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) {
      return true;
    }
    at = fact.indexOf(text, at + 1);
  }
  return false;
}

/** Extractive grounding also rejects invented names and dates, not only numbers. */
export function groundedLine(
  line: Resume['lines'][number],
  facts: ReadonlyMap<string, string>,
): boolean {
  return (
    line.text.trim().length > 0 &&
    line.text.length <= resumeLimits.line &&
    line.factIds.length > 0 &&
    line.factIds.every((id) => facts.has(id)) &&
    line.factIds.some((id) => passageIn(facts.get(id) ?? '', line.text.trim()))
  );
}
