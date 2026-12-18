/**
 * Exact Layer-2 equivalence-class reduction and Layer-3 mandatory contradiction
 * pruning for claim-group compatibility checks in interview prep grounding.
 */

type MetricSig = {
  readonly digits: string;
  readonly rel: string;
  readonly units: Set<string>;
  readonly nouns: Set<string>;
  readonly subjects: Set<string>;
};

export type GroupSummary = {
  readonly id: number;
  readonly all: Set<string>;
  readonly tails: Set<string>;
  readonly periods: Set<string>;
  readonly regions: Set<string>;
  readonly metrics: Array<MetricSig>;
};

export type GidList = { readonly ids: Array<number>; readonly set: Set<number> };

export const sharesAny = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean => {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) {
    if (big.has(item)) {
      return true;
    }
  }
  return false;
};

export const sortedUnique = (xs: Iterable<string>): string =>
  [...new Set(xs)].toSorted().join('\u0001');

export const pushArr = <K, V>(map: Map<K, Array<V>>, key: K, val: V): void => {
  const arr = map.get(key);
  if (arr) {
    arr.push(val);
  } else {
    map.set(key, [val]);
  }
};

const bump = (freq: Map<string, number>, seen: Set<string>, item: string): void => {
  if (!seen.has(item)) {
    seen.add(item);
    freq.set(item, (freq.get(item) ?? 0) + 1);
  }
};

const filterShared = (xs: Iterable<string>, freq: ReadonlyMap<string, number>): Array<string> => {
  const out: Array<string> = [];
  for (const item of xs) {
    if ((freq.get(item) ?? 0) >= 2) {
      out.push(item);
    }
  }
  return out;
};

function groupMetricKeysOf(sum: GroupSummary): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const put = (key: string, digits: string) => {
    const prev = out.get(key);
    if (prev) {
      prev.add(digits);
    } else {
      out.set(key, new Set([digits]));
    }
  };
  for (const metric of sum.metrics) {
    for (const unit of metric.units) {
      for (const subj of metric.subjects) {
        put(`${metric.rel}\0${unit}\0s:${subj}`, metric.digits);
      }
      for (const noun of metric.nouns) {
        put(`${metric.rel}\0${unit}\0n:${noun}`, metric.digits);
      }
    }
  }
  return out;
}

function buildFreqs(gids: Iterable<number>, summaries: ReadonlyMap<number, GroupSummary>) {
  const freq = new Map<string, number>();
  const digitFreq = new Map<string, number>();
  const unitFreq = new Map<string, number>();
  const nounFreq = new Map<string, number>();
  for (const gid of gids) {
    const sum = summaries.get(gid);
    if (!sum) {
      continue;
    }
    for (const stem of sum.all) {
      freq.set(stem, (freq.get(stem) ?? 0) + 1);
    }
    const gDigits = new Set<string>();
    const gUnits = new Set<string>();
    const gNouns = new Set<string>();
    for (const metric of sum.metrics) {
      bump(digitFreq, gDigits, metric.digits);
      for (const u of metric.units) {
        bump(unitFreq, gUnits, u);
      }
      for (const n of metric.nouns) {
        bump(nounFreq, gNouns, n);
      }
    }
  }
  return { freq, digitFreq, unitFreq, nounFreq };
}

/** Collapses groups with identical membership and shared-stem conflict signatures to one rep each. */
export function reduceGidLists(
  gidLists: ReadonlyArray<GidList>,
  summaries: ReadonlyMap<number, GroupSummary>,
): Array<GidList> {
  const gidIdx = new Map<number, Array<number>>();
  for (const [i, list] of gidLists.entries()) {
    for (const gid of list.ids) {
      pushArr(gidIdx, gid, i);
    }
  }
  const { freq, digitFreq, unitFreq, nounFreq } = buildFreqs(gidIdx.keys(), summaries);
  const sigPart = (xs: ReadonlySet<string>) => {
    const kept = filterShared(xs, freq);
    return `${sortedUnique(kept)}:${kept.length < xs.size ? 1 : 0}`;
  };
  const seen = new Set<string>();
  const out: Array<GidList> = gidLists.map(() => ({ ids: [], set: new Set() }));
  for (const [gid, idxs] of gidIdx) {
    const sum = summaries.get(gid);
    if (!sum) {
      continue;
    }
    const ms: Array<string> = [];
    for (const metric of sum.metrics) {
      const sharedUnits = filterShared(metric.units, unitFreq);
      if (sharedUnits.length === 0) {
        continue;
      }
      const sharedSubjs = filterShared(metric.subjects, freq);
      const sharedNouns = filterShared(metric.nouns, nounFreq);
      if (sharedSubjs.length === 0 && sharedNouns.length === 0) {
        continue;
      }
      const dTag = (digitFreq.get(metric.digits) ?? 0) >= 2 ? metric.digits : '\u0004';
      ms.push(
        `${dTag}\u0002${metric.rel}\u0002${sortedUnique(sharedUnits)}\u0002${sortedUnique(sharedNouns)}\u0002${sortedUnique(sharedSubjs)}`,
      );
    }
    const sig = `${idxs.join(',')}\u0003${sortedUnique(filterShared(sum.all, freq))}\u0003${sigPart(sum.periods)}\u0003${sigPart(sum.regions)}\u0003${sigPart(sum.tails)}\u0003${sortedUnique(ms)}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      for (const i of idxs) {
        out[i]?.ids.push(gid);
        out[i]?.set.add(gid);
      }
    }
  }
  return out.toSorted((a, b) => a.ids.length - b.ids.length);
}

type ListMeta = {
  readonly allPer: boolean;
  readonly per: Set<string>;
  readonly allReg: boolean;
  readonly reg: Set<string>;
  readonly all: Set<string>;
  readonly mandDigits: Map<string, Set<string>>;
  readonly mandMulti: Set<string>;
};

function listMetaOf(list: GidList, summaries: ReadonlyMap<number, GroupSummary>): ListMeta {
  const first = summaries.get(list.ids[0] ?? -1);
  const mandDigits = new Map<string, Set<string>>();
  const mandMulti = new Set<string>();
  if (first) {
    for (const [k, ds] of groupMetricKeysOf(first)) {
      mandDigits.set(k, new Set(ds));
      if (ds.size >= 2) {
        mandMulti.add(k);
      }
    }
  }
  const per = new Set<string>();
  const reg = new Set<string>();
  const all = new Set<string>();
  let allPer = true;
  let allReg = true;
  for (const [idx, gid] of list.ids.entries()) {
    const sum = summaries.get(gid);
    if (!sum) {
      continue;
    }
    allPer &&= sum.periods.size > 0;
    allReg &&= sum.regions.size > 0;
    for (const p of sum.periods) {
      per.add(p);
    }
    for (const r of sum.regions) {
      reg.add(r);
    }
    for (const x of sum.all) {
      all.add(x);
    }
    if (idx > 0 && mandDigits.size > 0) {
      const cur = groupMetricKeysOf(sum);
      for (const [k, unionDigits] of mandDigits) {
        const curDigits = cur.get(k);
        if (curDigits) {
          if (curDigits.size < 2) {
            mandMulti.delete(k);
          }
          for (const d of curDigits) {
            unionDigits.add(d);
          }
        } else {
          mandDigits.delete(k);
          mandMulti.delete(k);
        }
      }
    }
  }
  return { allPer, per, allReg, reg, all, mandDigits, mandMulti };
}

function hasMetricListConflict(a: ListMeta, b: ListMeta): boolean {
  const [small, big] = a.mandDigits.size <= b.mandDigits.size ? [a, b] : [b, a];
  for (const [k, da] of small.mandDigits) {
    const db = big.mandDigits.get(k);
    if (!db) {
      continue;
    }
    if (a.mandMulti.has(k) || b.mandMulti.has(k) || !sharesAny(da, db)) {
      return true;
    }
  }
  return false;
}

function hasTailBlocked(
  ids: ReadonlyArray<number>,
  otherAll: ReadonlySet<string>,
  summaries: ReadonlyMap<number, GroupSummary>,
): boolean {
  for (const gid of ids) {
    const sum = summaries.get(gid);
    if (!sum) {
      return false;
    }
    let blocked = false;
    for (const tail of sum.tails) {
      if (!otherAll.has(tail)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      return false;
    }
  }
  return true;
}

/** Sound O(N*k) check for list-level period, region, metric, or tail contradictions. */
export function hasMandatoryListConflict(
  lists: ReadonlyArray<GidList>,
  summaries: ReadonlyMap<number, GroupSummary>,
): boolean {
  const metas = lists.map((list) => listMetaOf(list, summaries));
  for (let i = 0; i < lists.length; i += 1) {
    const a = metas[i];
    const la = lists[i];
    if (!a || !la) {
      continue;
    }
    for (let j = i + 1; j < lists.length; j += 1) {
      const b = metas[j];
      const lb = lists[j];
      if (!b || !lb || sharesAny(la.set, lb.set)) {
        continue;
      }
      if (
        (a.allPer && b.allPer && !sharesAny(a.per, b.per)) ||
        (a.allReg && b.allReg && !sharesAny(a.reg, b.reg)) ||
        hasMetricListConflict(a, b) ||
        (hasTailBlocked(la.ids, b.all, summaries) && hasTailBlocked(lb.ids, a.all, summaries))
      ) {
        return true;
      }
    }
  }
  return false;
}
