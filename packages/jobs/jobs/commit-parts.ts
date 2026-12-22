import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { StageStep } from '@repo/jobs/repo/rows-jobs';

/**
 * Size estimation, 1 MB chunking, and content-addressed commit keys so large
 * discovery writes stay safely below the 2 MiB sync event limit and never skip
 * uncommitted postings when chunk boundaries shift on retry.
 */

const commitBudget = 1_000_000;

const jobChangeOverhead = 1024;
const fitChangeOverhead = 1024;

const encoder = new TextEncoder();

const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

function fnv1aHex(input: string, seed = 14_695_981_039_346_656_037n): string {
  let hash = seed;
  const prime = 1_099_511_628_211n;
  const mask = (1n << 64n) - 1n;
  for (const byte of encoder.encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/** Content-addressed commit key for one partition, immune to boundary shifts on retry. */
export function partKeyOf(
  prefix: string,
  kind: 'add' | 'gone',
  keys: ReadonlyArray<string>,
): string {
  const encoded = JSON.stringify([...keys].toSorted());
  const hashA = fnv1aHex(encoded);
  const hashB = fnv1aHex(encoded, 1_440_662_632_977_698_155n);
  return `${prefix}:${kind}:${keys.length}:${hashA}${hashB}`;
}

/** Exact UTF-8 bytes a job change takes in the sync event log, including notes and history. */
export function sizeOfJob(fields: {
  readonly id?: string;
  readonly company?: string;
  readonly companyId?: string;
  readonly postingKey?: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
  readonly employment?: string;
  readonly department?: string;
  readonly pay?: string;
  readonly appliedVia?: string;
  readonly notes?: string;
  readonly stageHistory?: ReadonlyArray<StageStep>;
  readonly promptAlerts?: ReadonlyArray<PromptAlert> | undefined;
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
}) {
  const alerts = PromptGuard.reconcilePromptAlerts(
    fields.promptAlerts,
    {
      company: fields.company ?? '',
      title: fields.title,
      department: fields.department ?? '',
      place: fields.place,
      posting: fields.posting,
    },
    fields.stealthAlerts,
  );
  const payload = [
    fields.id ?? '',
    fields.company ?? '',
    fields.companyId ?? '',
    fields.postingKey ?? '',
    fields.title,
    fields.place,
    fields.posting,
    fields.url,
    fields.employment ?? '',
    fields.department ?? '',
    fields.pay ?? '',
    fields.appliedVia ?? '',
    fields.notes ?? '',
    fields.stageHistory ?? [],
    alerts,
  ];
  return jsonBytes(payload) + jobChangeOverhead;
}

/** Exact UTF-8 bytes a paired fit change adds to the sync event log. */
export const sizeOfFit = (fit: FitRow | undefined): number =>
  fit
    ? jsonBytes([
        fit.summary,
        fit.strengths,
        fit.gaps,
        fit.technologies,
        fit.qualifications,
        fit.skills,
        fit.stops,
        fit.gapTypes,
      ]) + fitChangeOverhead
    : 0;

/**
 * Splits `items` into parts whose UTF-8 change sizes sum to at most `budget`,
 * preserving input order. An item past the budget receives a part of its own.
 */
export function partsOf<T>(
  items: ReadonlyArray<T>,
  sizeOf: (item: T) => number,
  budget = commitBudget,
) {
  const parts: T[][] = [];
  let size = 0;
  for (const item of items) {
    const itemSize = sizeOf(item);
    const last = parts.at(-1);
    if (last && size + itemSize <= budget) {
      last.push(item);
      size += itemSize;
    } else {
      parts.push([item]);
      size = itemSize;
    }
  }
  return parts;
}
