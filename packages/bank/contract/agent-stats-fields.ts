import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { AgentKey } from '@repo/bank/contract/agent-stats';

/*
 * The readers of one field of an agent stats document, for
 * `agent-stats-check.ts`. Each one returns the value as its type, or throws
 * `RefusedError` with the path of the field and its problem.
 */

export type Fields = Readonly<globalThis.Record<string, unknown>>;

export class RefusedError extends Error {
  override name = 'RefusedError';
}

export function refuse(path: string, problem: string): never {
  throw new RefusedError(`${path} ${problem}`);
}

export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !globalThis.Array.isArray(value);

/** The fields of an object that has exactly `keys`. */
export function object(value: unknown, path: string, keys: ReadonlyArray<string>): Fields {
  if (!isFields(value)) {
    return refuse(path, 'is not an object.');
  }
  const extra = Object.keys(value).find((key) => !keys.includes(key));
  if (extra !== undefined) {
    refuse(`${path}.${extra}`, 'is not a field of the document.');
  }
  const missing = keys.find((key) => !(key in value));
  if (missing !== undefined) {
    refuse(`${path}.${missing}`, 'is missing.');
  }
  return value;
}

/** Each item of a list of at most `most` items, read by `read` with its path. */
export function list<T>(
  value: unknown,
  path: string,
  most: number,
  read: (item: unknown, path: string) => T,
): T[] {
  if (!globalThis.Array.isArray(value)) {
    return refuse(path, 'is not a list.');
  }
  if (value.length > most) {
    refuse(path, `holds more than ${String(most)} items.`);
  }
  return value.map((item: unknown, index) => read(item, `${path}[${String(index)}]`));
}

export function count(
  value: unknown,
  path: string,
  most: number = AgentStats.agentStatsLimits.count,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > most) {
    return refuse(path, `is not a whole number from 0 to ${String(most)}.`);
  }
  return value;
}

export function amount(value: unknown, path: string, most: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > most) {
    return refuse(path, `is not a number from 0 to ${String(most)}.`);
  }
  return value;
}

export function atMost(value: number, limit: number, path: string, of: string) {
  if (value > limit) {
    refuse(path, `is more than ${of}.`);
  }
}

export const dayPattern = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;
export const monthPattern = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
export const timePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u;

function validCalendarDay(value: string): boolean {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

/** A day from `earliest` to the day of `asOf`, or '' where `empty` allows it. */
export function day(value: unknown, path: string, asOf: string, empty = false): string {
  if (empty && value === '') {
    return '';
  }
  if (
    typeof value !== 'string' ||
    !dayPattern.test(value) ||
    !validCalendarDay(value) ||
    value < AgentStats.agentStatsLimits.earliest ||
    value > asOf.slice(0, 10)
  ) {
    return refuse(path, 'is not a day as YYYY-MM-DD, on or before the day of the document.');
  }
  return value;
}

export function month(value: unknown, path: string, asOf: string): string {
  if (
    typeof value !== 'string' ||
    !monthPattern.test(value) ||
    value < AgentStats.agentStatsLimits.earliest.slice(0, 7) ||
    value > asOf.slice(0, 7)
  ) {
    return refuse(path, 'is not a month as YYYY-MM, on or before the month of the document.');
  }
  return value;
}

/** An ISO time, such as `2026-12-08T20:00:00.000Z`. */
export function time(value: unknown, path: string): string {
  if (
    typeof value !== 'string' ||
    !timePattern.test(value) ||
    !validCalendarDay(value.slice(0, 10)) ||
    Number.isNaN(Date.parse(value))
  ) {
    return refuse(path, 'is not a time such as 2026-12-08T20:00:00.000Z.');
  }
  return value;
}

/** A source's `asOf`: a time no later than the document's. */
export function sourceTime(value: unknown, path: string, asOf: string): string {
  const at = time(value, path);
  if (Date.parse(at) > Date.parse(asOf)) {
    refuse(path, "is after the document's asOf.");
  }
  return at;
}

export const isAgent = (value: unknown): value is AgentKey =>
  AgentStats.agentKeys.some((key) => key === value);

/** Reads the agent of each item, and refuses an agent named twice. */
export function agents<T extends { readonly agent: AgentKey }>(items: T[], path: string): T[] {
  const seen = new Set<AgentKey>();
  for (const [index, item] of items.entries()) {
    if (seen.has(item.agent)) {
      refuse(`${path}[${String(index)}].agent`, 'names an agent twice.');
    }
    seen.add(item.agent);
  }
  return items;
}

export function agent(value: unknown, path: string): AgentKey {
  return isAgent(value) ? value : refuse(path, `is not one of ${AgentStats.agentKeys.join(', ')}.`);
}

/** Refuses a month named twice. */
export function months<T extends { readonly month: string }>(items: T[], path: string): T[] {
  const seen = new Set<string>();
  for (const [index, item] of items.entries()) {
    if (seen.has(item.month)) {
      refuse(`${path}[${String(index)}].month`, 'names a month twice.');
    }
    seen.add(item.month);
  }
  return items;
}

export const sum = <T>(items: ReadonlyArray<T>, of: (item: T) => number) =>
  items.reduce((total, item) => total + of(item), 0);
