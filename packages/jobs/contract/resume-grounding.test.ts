import { expect, test } from 'bun:test';

import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import { findTechnologies } from '@repo/bank/contract/technologies';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
import {
  basisOf,
  groundedLine,
  groundingOf,
  quotesFact,
} from '@repo/jobs/contract/resume-grounding';

const quotes = (fact: string, text: string) => quotesFact(text, ['f'], new Map([['f', fact]]));

/** Passages that flip the meaning of their fact. No quote may store them. */
const flips = [
  ['Did not lead the migration to Kubernetes.', 'lead the migration to Kubernetes.'],
  ['Never managed more than 3 people.', 'managed more than 3 people.'],
  ['Reported to the CTO at Acme Corp.', 'CTO at Acme Corp.'],
  ['Worked as a non-technical lead.', 'technical lead.'],
  ['Tried and failed to grow revenue by 200 percent.', 'grow revenue by 200 percent.'],
] as const;

test('a quote that drops the start of its sentence and flips its meaning is no quote', () => {
  for (const [fact, text] of flips) {
    expect(quotes(fact, text)).toBe(false);
  }
});

test('a quote matches one complete sentence or the full fact, with an optional final period', () => {
  const fact = 'Led the payments team. Cut the backlog by 40 percent! It took a quarter.';
  expect(quotes(fact, 'Led the payments team.')).toBe(true);
  expect(quotes(fact, 'Led the payments team')).toBe(true);
  expect(quotes(fact, 'Cut the backlog by 40 percent!')).toBe(true);
  expect(quotes(fact, 'It took a quarter')).toBe(true);
  expect(quotes(fact, fact.slice(0, -1))).toBe(true);
  expect(quotes('Led the payments team', 'Led the payments team.')).toBe(true);
  expect(quotes(fact, 'Cut the backlog by 40 percent! It took a quarter.')).toBe(false);
  expect(quotes(fact, 'Cut the backlog')).toBe(false);
  expect(quotes('Tried and failed to grow revenue.', 'Tried and fail')).toBe(false);
});

test('a quote cannot cut a qualifier from the end of a benchmark result', () => {
  const fact = 'Reduced query time from 3.3 ms to 0.3 ms in a local warm benchmark.';
  expect(quotes(fact, 'Reduced query time from 3.3 ms to 0.3 ms')).toBe(false);
  expect(quotes(fact, 'Reduced query time from 3.3 ms to 0.3 ms.')).toBe(false);
  expect(quotes('Tuned the API for the U.S. Navy in a lab.', 'Tuned the API for the U.S.')).toBe(
    false,
  );
});

test('numbers in a quote stay whole, with their sign, range, ratio and bound', () => {
  const cases = [
    ['Shipped to 1/3 of the 30 teams.', 'Shipped to 1/3 of the 30 teams', '3 of the 30 teams.'],
    ['Growth was 10–20% a year.', 'Growth was 10–20% a year', '20% a year.'],
    ['The change was −10 percent.', 'The change was −10 percent.', '10 percent.'],
    ['Served 1 999 users.', 'Served 1 999 users.', '999 users.'],
    ['Kept errors <5% all year.', 'Kept errors <5% all year', '5% all year.'],
    ['Took 0.5 seconds.', 'Took 0.5 seconds.', '5 seconds.'],
  ] as const;
  for (const [fact, whole, cut] of cases) {
    expect(quotes(fact, whole)).toBe(true);
    expect(quotes(fact, cut)).toBe(false);
  }
  expect(quotes('Served 1 999 users.', 'Served 1')).toBe(false);
  expect(quotes('Growth was 10–20% a year.', 'Growth was 10')).toBe(false);
  expect(quotes('Grew by 40% in May.', 'Grew by 40')).toBe(false);
  expect(quotes('Led a team of 1999 people.', 'Led a team of 199')).toBe(false);
});

test('whitespace and curly quotes match on both sides', () => {
  expect(
    quotes(
      'Wrote the “on-call”\nguide that   new engineers use.',
      'Wrote the "on-call" guide that new engineers use.',
    ),
  ).toBe(true);
});

const someSources = [
  'Moved the deploy pipeline from Jenkins to GitHub Actions; deploys went from 40 minutes to 8 minutes.',
  'Cut the queue backlog by 40 percent in one quarter, saving $1.2M a year.',
  'Payments queue',
  'PostgreSQL',
  'Platform Engineer',
  'Quillfeather Systems',
  'mar 2021',
];

test('a reworded line may reorder, shorten and use the posting’s word for the same thing', () => {
  const held = [
    'Cut deploy time from 40 to 8 minutes by moving the CI/CD pipeline to GitHub Actions',
    'Reduced the queue backlog 40% in one quarter, saving $1.2 million a year',
    'Kept the payments queue on Postgres at Quillfeather Systems',
    'Since March 2021, cut the backlog by 40 percent',
    'Moved deploys off Jenkins as Platform Engineer',
  ];
  for (const line of held) {
    expect(claimProblem(line, someSources)).toBeNull();
  }
});

test('a reworded line that adds a number, name, title, date or technology is refused with the word', () => {
  const refused = [
    ['Cut the queue backlog by 60 percent', '“60%”'],
    ['Cut the queue backlog by 40x', '“40x”'],
    ['Saved $1.2B a year', '“$1.2b”'],
    ['Cut deploys by 80% for 12 teams', '“80%”'],
    ['Led the move to Kubernetes', '“Kubernetes”'],
    ['Moved the pipeline at Acme Corp', '“Acme”'],
    ['Moved the pipeline as a senior engineer', '“senior”'],
    ['Doubled deploy speed', '“Doubled”'],
    ['Cut the backlog in June 2021', '“June”'],
    ['Ran the pipeline on AWS', '“AWS”'],
    ['Ran the Kafka-based pipeline', '“Kafka”'],
  ] as const;
  for (const [line, word] of refused) {
    expect(claimProblem(line, someSources)).toContain(word);
  }
});

test('digits inside acronyms and technology names are not standalone amounts', () => {
  const sources = ['Wrote E2E tests for B2B apps on Kubernetes and Amazon S3.'];
  expect(claimProblem('Wrote B2B E2E tests on K8s and S3', sources)).toBeNull();
  expect(claimProblem('Added E2E tests', ['Added tests.'])).toContain('“E2E”');
  for (const amount of ['$5M', '40%', '2x', '80%', '12', '2', '3', '8']) {
    expect(claimProblem(`Improved by ${amount}`, sources)).toContain(`“${amount.toLowerCase()}”`);
  }
});

test('slash-joined words must each be grounded unless the combination is already covered', () => {
  const sources = [
    'Built web and mobile apps in TypeScript and React.',
    'Added retry and quarantine to the deploy pipeline.',
  ];
  expect(claimProblem('Built web/mobile apps in TypeScript/React', sources)).toBeNull();
  expect(claimProblem('Added retry/quarantine to CI/CD', sources)).toBeNull();
  expect(claimProblem('Built web/desktop apps', sources)).toContain('“web/desktop”');
  expect(claimProblem('Used retry/deduplication', sources)).toContain('“retry/deduplication”');
  expect(claimProblem('Used TypeScript/Angular', sources)).toContain('“Angular”');
});

test('lowercase architect and head may be verbs but titles still need a source', () => {
  const sources = ['Designed services and led the platform team.'];
  for (const line of [
    'Helped to architect services',
    'Helped architect services',
    'Can architect services',
    'Designed and architected services',
    'Helped design and architect services',
    'Will head the platform team',
  ]) {
    expect(claimProblem(line, sources)).toBeNull();
  }
  for (const [line, word] of [
    ['Systems Architect for services', 'Architect'],
    ['Cloud Architect for services', 'Architect'],
    ['Lead Architect for services', 'Architect'],
    ['Worked as an architect', 'architect'],
    ['Worked as architect for services', 'architect'],
    ['Head of platform', 'Head'],
    ['Led reviews as head of platform', 'head'],
    ['Worked as a designer and architect', 'architect'],
    ['Worked as a designer and architect for the team', 'architect'],
    ['Worked as a co-founder', 'co-founder'],
  ] as const) {
    expect(claimProblem(line, sources)).toContain(`“${word}”`);
  }
});

const at = '2026-11-01T00:00:00.000Z';
const role: Role = {
  id: 'r1',
  employer: 'Quillfeather Systems',
  title: 'Platform Engineer',
  start: '2021-03',
  end: '',
  website: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};
const project: Project = {
  id: 'p1',
  roleId: 'r1',
  name: 'Payments queue',
  context: 'Kubernetes was everywhere.',
  action: '',
  result: '',
  learning: '',
  active: false,
  private: false,
  createdAt: at,
  updatedAt: at,
};
const fact = (id: string, text: string): Fact => ({
  id,
  projectId: 'p1',
  text,
  private: false,
  createdAt: at,
  updatedAt: at,
});
const chip: ProjectTechnology = {
  id: 'p1:postgresql',
  projectId: 'p1',
  key: 'postgresql',
  name: 'PostgreSQL',
  status: 'confirmed',
  source: 'owner',
  evidence: '',
  createdAt: at,
  updatedAt: at,
};
const bank = {
  roles: [role],
  projects: [project],
  facts: [
    fact('f1', 'Cut the queue backlog by 40 percent.'),
    fact('f2', 'Wrote the on-call guide.'),
  ],
  technologies: [
    chip,
    { ...chip, id: 'p1:redis', key: 'redis', name: 'Redis', status: 'suggested' },
  ],
  profile: { headline: 'Platform engineer', pitch: 'I keep queues fast.' },
} as const;

test('the sources of a line are its facts, their rows and confirmed technologies, and the profile for a summary', () => {
  const { sourcesOf } = groundingOf(bank);
  const sources = sourcesOf({ part: 'Result', factIds: ['f1'] }) ?? [];
  expect(sources).toContain('Cut the queue backlog by 40 percent.');
  expect(sources).toContain('PostgreSQL');
  expect(sources).toContain('mar 2021');
  expect(sources).not.toContain('Redis');
  expect(sources.join(' ')).not.toContain('Kubernetes');
  expect(sources).not.toContain('Platform engineer');
  expect(sourcesOf({ part: 'Summary', factIds: [] })).toContain('I keep queues fast.');
  expect(sourcesOf({ part: 'Result', factIds: [] })).toBeNull();
  expect(sourcesOf({ part: 'Result', factIds: ['gone'] })).toBeNull();
});

test('server and client permutations agree on new bases and keep older checked lines grounded', () => {
  const server = {
    ...bank,
    roles: [role, { ...role, id: 'r2' }],
    projects: [project, { ...project, id: 'p2', roleId: 'r2' }],
    technologies: [
      { ...chip, id: 'p1:redis', key: 'redis', name: 'Redis' },
      { ...chip, createdAt: '2026-11-02T00:00:00.000Z' },
      { ...chip, id: 'p1:bun', key: 'bun', name: 'Bun', createdAt: '2026-11-03T00:00:00.000Z' },
    ],
  };
  const client = {
    ...server,
    roles: server.roles.toReversed(),
    projects: server.projects.toReversed(),
    facts: server.facts.toReversed(),
    technologies: server.technologies.toSorted((a, b) => a.id.localeCompare(b.id)),
  };
  const line = {
    part: 'Result',
    text: 'Reduced the PostgreSQL queue backlog by 40%',
    factIds: ['f1'],
  } as const;
  const onServer = groundingOf(server);
  const onClient = groundingOf(client);
  const sources = onServer.sourcesOf(line) ?? [];
  expect(onClient.sourcesOf(line)).toEqual(sources);
  expect(basisOf(sources.toReversed())).toBe(basisOf(sources));
  const canonical = { ...line, basis: basisOf(sources) };
  // The old hash of the fact, project, Redis, PostgreSQL, Bun, then the role fields.
  const legacy = { ...line, basis: '1qnyspb' };
  expect(canonical.basis).not.toBe(legacy.basis);
  for (const grounding of [onServer, onClient]) {
    expect(groundedLine(canonical, grounding)).toBe(true);
    expect(groundedLine(legacy, grounding)).toBe(true);
    expect(groundedLine({ ...legacy, text: 'Ran the queue on Kubernetes' }, grounding)).toBe(false);
  }
  const quote = { ...line, text: 'Cut the queue backlog by 40 percent' };
  expect(groundedLine(quote, onClient)).toBe(true);
  expect(groundedLine({ ...quote, text: 'Cut the queue backlog' }, onClient)).toBe(false);
  expect(groundedLine({ ...quote, factIds: ['f2'] }, onClient)).toBe(false);
  expect(groundedLine({ ...canonical, checking: true }, onClient)).toBe(false);
  expect(groundedLine({ ...canonical, basis: 'other' }, onClient)).toBe(false);
  const changed = groundingOf({ ...client, technologies: [chip] });
  expect(groundedLine(canonical, changed)).toBe(false);
  expect(groundedLine(legacy, changed)).toBe(false);
});

test('a role standard title, legal name and place, a project scope, and the schools and certifications count as sources', () => {
  const richer = {
    ...bank,
    roles: [
      {
        ...role,
        standardTitle: 'Senior Software Engineer',
        legalName: 'Quillfeather Systems, Inc.',
        location: 'Oslo, Norway',
      },
    ],
    projects: [
      { ...project, teamSize: '6 engineers', partners: 'Payments', reach: '2 million users' },
    ],
    education: [
      {
        id: 'e1',
        school: 'Fernwick University',
        degree: 'BSc',
        field: 'Computer Science',
        start: '2014-09',
        end: '2018-06',
        honors: '',
        private: true,
        createdAt: at,
        updatedAt: at,
      },
    ],
    certifications: [
      {
        id: 'c1',
        name: 'Cloud Architect',
        issuer: 'Cloudco',
        year: '2023',
        expires: '',
        link: '',
        private: false,
        createdAt: at,
        updatedAt: at,
      },
    ],
  };
  const { sourcesOf } = groundingOf(richer);
  const bullet = sourcesOf({ part: 'Result', factIds: ['f1'] }) ?? [];
  for (const row of [
    'Senior Software Engineer',
    'Quillfeather Systems, Inc.',
    'Oslo, Norway',
    '6 engineers',
    '2 million users',
  ]) {
    expect(bullet).toContain(row);
  }
  expect(
    claimProblem(
      'As a Senior Software Engineer with 6 engineers, cut the queue backlog by 40 percent',
      bullet,
    ),
  ).toBeNull();
  expect(
    claimProblem('As a Principal Engineer, cut the queue backlog by 40 percent', bullet),
  ).not.toBeNull();
  // A school or a certification is a source of the summary only.
  expect(bullet).not.toContain('Fernwick University');
  const summary = sourcesOf({ part: 'Summary', factIds: [] }) ?? [];
  expect(summary).toContain('Fernwick University');
  expect(summary).toContain('Cloud Architect');
  expect(
    claimProblem(
      'Platform engineer with a BSc in Computer Science from Fernwick University',
      summary,
    ),
  ).toBeNull();
  expect(
    claimProblem('Platform engineer with a PhD from Fernwick University', summary),
  ).not.toBeNull();
  // An empty field adds no source, so a line from before the fields keeps its basis.
  expect(groundingOf(bank).sourcesOf({ part: 'Result', factIds: ['f1'] })).toEqual(
    groundingOf({
      ...bank,
      roles: [{ ...role, standardTitle: '', location: '', legalName: '' }],
    }).sourcesOf({ part: 'Result', factIds: ['f1'] }),
  );
});

test('a related product is no spelling: a fact about AKS lets a line name AKS, never EKS, GKE or Kubernetes', () => {
  const aks = ['Ran production services on Azure with AKS.'];
  expect(claimProblem('Ran production services on AKS', aks)).toBeNull();
  expect(claimProblem('Ran production services on EKS', aks)).toBe(
    '“EKS” is not in the facts behind this line.',
  );
  expect(claimProblem('Ran GKE clusters on Azure', aks)).toBe(
    '“GKE” is not in the facts behind this line.',
  );
  expect(claimProblem('Ran Kubernetes on Azure', aks)).toBe(
    '“Kubernetes” is not in the facts behind this line.',
  );
  // A true spelling still counts.
  expect(claimProblem('Ran Kubernetes clusters', ['Ran K8s clusters.'])).toBeNull();
  expect(claimProblem('Tuned PostgreSQL queries', ['Tuned Postgres queries.'])).toBeNull();
  for (const [said, line, word] of [
    ['Ran search on Elasticsearch.', 'Ran search on OpenSearch', 'OpenSearch'],
    ['Ran servers on Ubuntu.', 'Ran servers on Debian', 'Debian'],
    ['Wrote scripts in Bash.', 'Wrote scripts in Zsh', 'Zsh'],
  ] as const) {
    expect(claimProblem(line, [said])).toBe(`“${word}” is not in the facts behind this line.`);
  }
  // The fit rating still reads AKS as Kubernetes, so a posting that asks for Kubernetes matches.
  expect(findTechnologies(aks).map((match) => match.key)).toEqual(['azure', 'kubernetes']);
});
