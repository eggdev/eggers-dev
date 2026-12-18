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
  for (const item of a) {
    if (b.has(item)) {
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

function metricMapOf(sum: GroupSummary): Map<string, string> {
  const out = new Map<string, string>();
  const clash = new Set<string>();
  const put = (key: string, digits: string) => {
    if (clash.has(key)) {
      return;
    }
    const prev = out.get(key);
    if (prev !== undefined && prev !== digits) {
      out.delete(key);
      clash.add(key);
    } else {
      out.set(key, digits);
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
  const freq = new Map<string, number>();
  for (const gid of gidIdx.keys()) {
    const sum = summaries.get(gid);
    if (!sum) {
      continue;
    }
    for (const stem of sum.all) {
      freq.set(stem, (freq.get(stem) ?? 0) + 1);
    }
  }
  const shared = (xs: Iterable<string>) => {
    const out: Array<string> = [];
    for (const stem of xs) {
      if ((freq.get(stem) ?? 0) >= 2) {
        out.push(stem);
      }
    }
    return out;
  };
  const sigPart = (xs: ReadonlySet<string>) => {
    const kept = shared(xs);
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
      ms.push(
        `${metric.digits}\u0002${metric.rel}\u0002${sortedUnique(metric.units)}\u0002${sortedUnique(metric.nouns)}\u0002${sortedUnique(shared(metric.subjects))}`,
      );
    }
    const sig = `${idxs.join(',')}\u0003${sortedUnique(shared(sum.all))}\u0003${sigPart(sum.periods)}\u0003${sigPart(sum.regions)}\u0003${sigPart(sum.tails)}\u0003${sortedUnique(ms)}`;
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

function listMetaOf(list: GidList, summaries: ReadonlyMap<number, GroupSummary>) {
  const first = summaries.get(list.ids[0] ?? -1);
  const mand = first ? metricMapOf(first) : new Map<string, string>();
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
    if (idx > 0 && mand.size > 0) {
      const cur = metricMapOf(sum);
      for (const [k, d] of mand) {
        if (cur.get(k) !== d) {
          mand.delete(k);
        }
      }
    }
  }
  return { allPer, per, allReg, reg, all, mand };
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
        [...a.mand].some(([k, d]) => b.mand.has(k) && b.mand.get(k) !== d) ||
        (hasTailBlocked(la.ids, b.all, summaries) && hasTailBlocked(lb.ids, a.all, summaries))
      ) {
        return true;
      }
    }
  }
  return false;
}
