import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { Fact, Project, ProjectTechnology } from '@repo/bank/contract/bank';

/**
 * How high a fact sits in a career story, and the clusters of facts that one
 * resume bullet may state. `resume-plan.ts` reads both. Nothing here calls a
 * model, so the same bank always gives the same clusters in the same order.
 * See docs/contributing/architecture/owner-gets-a-resume.md#the-plan.
 */

/** The owner's tier of a fact, as a score: an outcome first, running it last. */
const tierScores = { impact: 40, architecture: 30, implementation: 20, ops: 10 } as const;

/** Where an unmarked fact starts: near a build, until the bank's own signals move it. */
const unmarkedBase = 15;

/**
 * Commit-log detail that reads as trivia on a resume: a local benchmark, a
 * PR number, a release note, a date range of a few deploys, a line count, a
 * tool file. Each one lowers an unmarked fact.
 */
/** Local micro-benchmark phrasing (never production latency that mentions "local edge servers"). */
const localMicroBenchmark =
  /\blocal\b(?:\s+\S+){0,3}\s+(?:benchmark|regression|timing|profile)|\b(?:warm|micro)\s+benchmark\b/iu;

const trivia = [
  localMicroBenchmark,
  /\bPR #?\d/iu,
  /first released in v|\bv\d+\.\d+\.\d+\b/iu,
  /\bbetween (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/iu,
  /\b\d+\s+lines\b|lines (?:removed|added|deleted)/iu,
  /\.nvmrc|\bDockerfiles?\b/iu,
  /\bNode\s+\d+\s+to\s+(?:Node\s+)?\d+\b/iu,
  /patch releases?/iu,
  /false pass/iu,
  /fake cursor/iu,
  /\b\d+\s+merged commits\b/iu,
  /every \d+ seconds/iu,
  /\b\d[\d,]*\s*MB\s+heap\b/iu,
  /\b\d+\s+(?:pytest|jest|unit)\s+tests?\b/iu,
];

/** Local micro-benchmarks do not qualify for the percentage performance bonus. */
const localBenchmark = /benchmark|\blocal\b(?:\s+\S+){0,3}\s+(?:regression|timing|profile)/iu;

/** Words of ownership and leadership, which lift an unmarked fact (never bare "users"). */
const leading =
  /\b(?:led|tech-led|owned|launched|founded|co-?founded|architected|mentored|hired|managed|directed|grew|scaled|drove|coordinated|trained|primary technical resource|primary technical owner|end to end|from the ground up)\b/iu;
/** Quantified business, user, org, or adoption scale: "$10K", "1M+ daily users", "116 seats", "90% adoption", "40% coverage". */
const businessScale =
  /\$\s?\d|\b\d+(?:\.\d+)?\s?(?:k|m|b|million|billion)\+?\b|\b\d+\+?\s*(?:daily|monthly|annual|registered|active|users?|customers?|subscribers?|subscriptions?|beds?|seats?|staff|engineers?|contractors?|developers?|teams?|properties|rows)\b|\b(?:hundreds|thousands|millions?)\s+(?:of\b|dau\b|mau\b|wau\b)|\b\d+(?:\.\d+)?%\s*(?:adoption|monthly|weekly|coverage)\b|\b(?:coverage|adoption)\s+(?:about\s+)?\d+(?:\.\d+)?%|\b(?:revenue|profit)\b/iu;
/** Percentage speedup/improvement outside local micro-benchmarks. */
const perfPercent = /\b\d+(?:\.\d+)?%\s*(?:reduction|increase|faster|improvement)\b/iu;
/** Quantified revenue or profit outcome lifted outside the tier clamp so flagship business results lead their tier. */
const revenueOutcome = /\$\s?\d|\b(?:revenue|profit|recurring)\b/iu;

/** The score of one fact: its tier when the owner marked one, else the bank's own signals. Trivia always demotes outside the tier clamp. */
export function altitudeOf(fact: Fact, project?: Project): number {
  const { text } = fact;
  let signals = 0;
  signals += (project?.reach ?? '').trim() ? 3 : 0;
  signals += (project?.teamSize ?? '').trim() ? 2 : 0;
  signals += (project?.partners ?? '').trim() ? 1 : 0;
  signals += fact.source === 'owner' ? 1 : 0;
  signals += leading.test(text) ? 3 : 0;
  signals +=
    businessScale.test(text) || (!localBenchmark.test(text) && perfPercent.test(text)) ? 5 : 0;
  signals += /\p{N}/u.test(text) ? 1 : 0;
  const triviaHits = trivia.filter((pattern) => pattern.test(text)).length;
  const tier = fact.tier ?? '';
  if (tier === '') {
    return unmarkedBase + signals - triviaHits * 12;
  }
  const revenueLift = tier === 'impact' && revenueOutcome.test(text) ? 2 : 0;
  return tierScores[tier] + Math.max(-3, Math.min(3, signals)) / 2 + revenueLift - triviaHits * 4;
}

/** Domain words that name the same kind of work across roles, for the cross-role topic check. */
const domainTopics: ReadonlyArray<readonly [string, RegExp]> = [
  [
    'design-system',
    /design system|component librar|reusable (?:\w+ )?components|atomic component|storybook/iu,
  ],
  ['ab-testing', /\ba\/b test|\bab test|experiment/iu],
  ['ci-cd', /ci\/cd|continuous (?:integration|deploy|delivery)|github actions|jenkins|pipeline/iu],
  ['auth', /\bauth\w*|\blog-?in\b|\bsso\b|oauth|sign[- ]in/iu],
  ['mcp', /\bmcp\b|model context protocol/iu],
  ['checkout', /checkout|payments?\b|subscriptions?\b|billing/iu],
  ['testing', /test coverage|coverage threshold|test fixtures|mock service worker/iu],
];

/** The topics of a text and a project's technologies: domain topics, then `tech:` keys. */
function topicsOf(
  texts: ReadonlyArray<string>,
  technologyKeys: ReadonlyArray<string>,
): ReadonlySet<string> {
  const text = texts.join('\n');
  return new Set([
    ...domainTopics.flatMap(([topic, pattern]) => (pattern.test(text) ? [topic] : [])),
    ...technologyKeys.map((key) => `tech:${key}`),
  ]);
}

/**
 * The penalty of a cluster whose topics a newer role covers already: a
 * domain topic weighs 6, a technology 1, at most 3 for technologies. So an
 * older role shows a different strength rather than repeat one.
 */
export function topicPenalty(topics: ReadonlySet<string>, covered: ReadonlySet<string>): number {
  let domain = 0;
  let tech = 0;
  for (const topic of topics) {
    if (covered.has(topic)) {
      if (topic.startsWith('tech:')) {
        tech += 1;
      } else {
        domain += 6;
      }
    }
  }
  return domain + Math.min(3, tech);
}

/** Penalty when a role already chose another cluster from the same project or domain topic. */
export function sameRolePenalty(cluster: Cluster, chosenInRole: ReadonlyArray<Cluster>): number {
  let penalty = 0;
  for (const prev of chosenInRole) {
    if (prev.project === cluster.project) {
      penalty += 4;
    }
    for (const topic of cluster.topics) {
      if (!topic.startsWith('tech:') && prev.topics.has(topic)) {
        penalty += 4;
      }
    }
  }
  return Math.min(8, penalty);
}

/** Words too common to tie two facts together or prove a reworded bullet expresses a second fact. */
export const stopWords = new Set(
  'to of in on at by for and the was are be its our his her who how all can did has had not out one two any may new per via off set run get put use that this with from into over when then than their them they were have been which while about after before across using used each more most other some such only also very just make made work team teams'.split(
    ' ',
  ),
);
type WordBag = {
  /** Distinct lowercased source tokens (so "OpenSearch" or "TypeScript-based" counts as one token). */
  readonly exact: ReadonlySet<string>;
  /** CamelCase sub-parts, so "ScoreStrip" can match separate words "Score" and "Strip". */
  readonly parts: ReadonlySet<string>;
};

const contentWords = (text: string): WordBag => {
  const exact = new Set<string>();
  const parts = new Set<string>();
  for (const [raw] of text.matchAll(/\p{L}[\p{L}\p{N}-]{2,}/gu)) {
    const lower = raw.toLowerCase();
    if (stopWords.has(lower)) {
      continue;
    }
    exact.add(lower);
    const split = raw
      .replaceAll(/([a-z])([A-Z])/gu, '$1 $2')
      .toLowerCase()
      .split(' ')
      .filter((part) => part.length >= 3 && !stopWords.has(part));
    for (const part of split) {
      parts.add(part);
    }
  }
  return { exact, parts };
};

/**
 * Shared content-word count between two facts. Each source token counts at
 * most once (so sharing "OpenSearch" or "TypeScript-based" alone is 1, never
 * 2), while separate words "Score" and "Strip" both match "ScoreStrip" (2).
 */
const countMatches = (from: WordBag, against: WordBag) =>
  [...from.exact].filter((word) => against.exact.has(word) || against.parts.has(word)).length;

const shared = (a: WordBag, b: WordBag) => Math.max(countMatches(a, b), countMatches(b, a));

/** One bullet's worth of facts: 1 to 3 facts of one project, the highest first. */
export type Cluster = {
  readonly id: string;
  readonly project: Project;
  readonly facts: ReadonlyArray<Fact>;
  readonly altitude: number;
  readonly isDailyMeasure: boolean;
  readonly topics: ReadonlySet<string>;
  readonly technologies: ReadonlyArray<string>;
};

/** The most facts one bullet states, so a bullet tells one accomplishment. */
const clusterFacts = 3;

/**
 * The clusters of one project. Each fact with text sits in one cluster. A
 * fact of the agent stats stays alone, since its numbers change each day and
 * a bullet quotes it whole. Every other cluster starts from the highest fact
 * left, and takes at most two more that share at least two content words
 * with it, the most shared first. So no bullet joins unrelated work.
 */
export function clustersOf(
  project: Project,
  facts: ReadonlyArray<Fact>,
  technologies: ReadonlyArray<ProjectTechnology>,
): ReadonlyArray<Cluster> {
  const chips = technologies.filter(
    (chip) => chip.projectId === project.id && chip.status === 'confirmed',
  );
  const names = chips
    .map((chip) => chip.name)
    .toSorted((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  const keys = chips.map((chip) => chip.key).toSorted();
  const ranked = facts
    .filter((fact) => fact.text.trim() !== '')
    .map((fact) => ({ fact, altitude: altitudeOf(fact, project), words: contentWords(fact.text) }))
    .toSorted((a, b) => b.altitude - a.altitude || a.fact.id.localeCompare(b.fact.id));
  const left = new Set(ranked);
  const clusters: Cluster[] = [];
  const add = (members: ReadonlyArray<(typeof ranked)[number]>, daily: boolean) => {
    for (const member of members) {
      left.delete(member);
    }
    const [top, ...rest] = members;
    clusters.push({
      id: `${project.id}#${String(clusters.length + 1)}`,
      project,
      facts: members.map((member) => member.fact),
      altitude: (top?.altitude ?? 0) + rest.length * 0.25,
      isDailyMeasure: daily,
      topics: topicsOf([project.name, ...members.map((member) => member.fact.text)], keys),
      technologies: names,
    });
  };
  for (const item of ranked) {
    if (!left.has(item)) {
      continue;
    }
    if (AgentStats.isStatsFact(item.fact)) {
      add([item], true);
      continue;
    }
    const companions = [...left]
      .filter((other) => other !== item && !AgentStats.isStatsFact(other.fact))
      .map((other) => ({ other, count: shared(item.words, other.words) }))
      .filter(({ count }) => count >= 2)
      .toSorted((a, b) => b.count - a.count || b.other.altitude - a.other.altitude)
      .slice(0, clusterFacts - 1)
      .map(({ other }) => other)
      .toSorted((a, b) => b.altitude - a.altitude);
    add([item, ...companions], false);
  }
  return clusters;
}
