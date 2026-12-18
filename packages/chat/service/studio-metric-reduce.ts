/**
 * Exact Layer-2 equivalence-class reduction and Layer-3 mandatory contradiction
 * pruning for Studio chat claim-group compatibility checks.
 */

type ChatMetricSig = {
  readonly digits: string;
  readonly rel: string;
  readonly units: Set<string>;
  readonly nouns: Set<string>;
  readonly subjects: Set<string>;
};

export type ChatGroupSummary = {
  readonly id: number;
  readonly all: Set<string>;
  readonly tails: Set<string>;
  readonly periods: Set<string>;
  readonly regions: Set<string>;
  readonly metrics: Array<ChatMetricSig>;
};

export type ChatGidList = { readonly ids: Array<number>; readonly set: Set<number> };

export const chatSharesAny = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean => {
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

function chatMetricMapOf(sum: ChatGroupSummary): Map<string, string> {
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

/** Collapses chat groups with identical membership and shared-stem conflict signatures to one rep each. */
export function reduceChatGidLists(
  gidLists: ReadonlyArray<ChatGidList>,
  summaries: ReadonlyMap<number, ChatGroupSummary>,
): Array<ChatGidList> {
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
  const out: Array<ChatGidList> = gidLists.map(() => ({ ids: [], set: new Set() }));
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

function chatListMetaOf(list: ChatGidList, summaries: ReadonlyMap<number, ChatGroupSummary>) {
  const first = summaries.get(list.ids[0] ?? -1);
  const mand = first ? chatMetricMapOf(first) : new Map<string, string>();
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
      const cur = chatMetricMapOf(sum);
      for (const [k, d] of mand) {
        if (cur.get(k) !== d) {
          mand.delete(k);
        }
      }
    }
  }
  return { allPer, per, allReg, reg, all, mand };
}

function hasChatTailBlocked(
  ids: ReadonlyArray<number>,
  otherAll: ReadonlySet<string>,
  summaries: ReadonlyMap<number, ChatGroupSummary>,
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

/** Sound O(N*k) check for chat list-level period, region, metric, or tail contradictions. */
export function hasMandatoryChatListConflict(
  lists: ReadonlyArray<ChatGidList>,
  summaries: ReadonlyMap<number, ChatGroupSummary>,
): boolean {
  const metas = lists.map((list) => chatListMetaOf(list, summaries));
  for (let i = 0; i < lists.length; i += 1) {
    const a = metas[i];
    const la = lists[i];
    if (!a || !la) {
      continue;
    }
    for (let j = i + 1; j < lists.length; j += 1) {
      const b = metas[j];
      const lb = lists[j];
      if (!b || !lb || chatSharesAny(la.set, lb.set)) {
        continue;
      }
      if (
        (a.allPer && b.allPer && !chatSharesAny(a.per, b.per)) ||
        (a.allReg && b.allReg && !chatSharesAny(a.reg, b.reg)) ||
        [...a.mand].some(([k, d]) => b.mand.has(k) && b.mand.get(k) !== d) ||
        (hasChatTailBlocked(la.ids, b.all, summaries) &&
          hasChatTailBlocked(lb.ids, a.all, summaries))
      ) {
        return true;
      }
    }
  }
  return false;
}
