/**
 * The sample information of the app shell proposal, docs/design/proposals/app-shell.md.
 * Every person, employer and company here is invented. The content is the
 * worst case on purpose: the longest role and project names, a job title that
 * takes two lines, forty jobs, forty facts, and empty cases the owner can reach.
 */

export type Place = 'home' | 'bank' | 'jobs' | 'profile';

export const owner = { first: 'Robin', name: 'Robin Vale' };

type Project = {
  readonly title: string;
  readonly private?: boolean;
  readonly facts: ReadonlyArray<string>;
};

export type Role = {
  readonly employer: string;
  readonly title: string;
  readonly dates: string;
  readonly projects: ReadonlyArray<Project>;
};

export const roles: ReadonlyArray<Role> = [
  {
    employer: 'Quillfeather Systems',
    title: 'Staff engineer, payments platform',
    dates: '2022 to now',
    projects: [
      {
        title: 'Moving card payments onto a queue so a slow card network never drops a payment',
        facts: [
          'Led the move of card payments from direct calls onto a durable queue.',
          'Failed payments fell from 4% to 0.6% in the first quarter.',
          'Wrote the plan that let two teams move their services one at a time.',
          'Kept the old path running for six weeks as a fallback.',
          'Cut the pages to the on-call engineer from 30 a month to 4.',
        ],
      },
      {
        title: 'Retry rules for failed payouts',
        facts: [
          'Designed retry rules that wait longer after each failure.',
          'Payouts that needed a person fell by 70%.',
          'Added a daily report of payouts that still fail after five tries.',
          'Paired with the finance team to name each failure reason.',
        ],
      },
      {
        title: 'On-call handbook for the payments team',
        private: true,
        facts: [
          'Wrote the first on-call handbook, with one page per alert.',
          'New engineers took their first on-call week after one month, not three.',
          'Ran a monthly review of each incident with no blame.',
        ],
      },
    ],
  },
  {
    employer: 'Brambleworks',
    title:
      'Senior software engineer, developer platform and internal tooling for the data science group (contract, later full time)',
    dates: '2018 to 2022',
    projects: [
      {
        title:
          'A build cache that cut the time from a pushed change to a running test from forty minutes to six',
        facts: [
          'Built a shared build cache for 120 engineers.',
          'The wait from a pushed change to a running test fell from 40 minutes to 6.',
          'The cache served 92% of builds after the first month.',
          'Wrote the guide that other teams used to add their projects.',
          'Cut the monthly cost of build machines by a third.',
        ],
      },
      {
        title: 'Self-serve test environments for forty product teams',
        facts: [
          'Made a tool that starts a full test environment from one command.',
          'Forty product teams used it within a year.',
          'Each environment shut itself down after a day with no use.',
          'Requests to the platform team for test servers fell to almost none.',
        ],
      },
      {
        title: 'Internal search for the support team',
        facts: [
          'Built a search across tickets, guides and release notes.',
          'Support answered a ticket 25% faster after the launch.',
          'Ran six interviews with support staff before writing any code.',
        ],
      },
    ],
  },
  {
    employer: 'Kestrel Ridge Freight Cooperative',
    title: 'Software engineer',
    dates: '2015 to 2018',
    projects: [
      {
        title: 'Route planner for overnight trucks',
        facts: [
          'Wrote the route planner that drivers used each night.',
          'Fuel use fell by 9% across 300 trucks.',
          'Planned routes in under a minute for each depot.',
          'Learned to test a change with drivers before the full release.',
        ],
      },
      {
        title: 'Moving the depot tablets to offline-first forms',
        facts: [
          'Moved the depot forms onto tablets that work with no signal.',
          'Lost delivery records fell from about 50 a week to none.',
          'Trained staff at 14 depots in two weeks.',
          'Kept the paper form as a fallback for the first month.',
        ],
      },
    ],
  },
  {
    employer: 'No employer',
    title: 'Projects outside a role',
    dates: '',
    projects: [
      {
        title: 'Open-source library for parsing shipping labels',
        facts: [
          'Wrote and keep an open-source library that reads shipping labels.',
          'The library has 1,400 stars and 60 contributors.',
          'Answer most new issues within two days.',
          'Gave a talk about it at a regional developer meetup.',
        ],
      },
      {
        title: 'Teaching a weekend course on databases at the community college',
        facts: [
          'Taught a ten-week weekend course on databases.',
          'Wrote all twenty lessons and the final project.',
          'Taught 80 students over four terms.',
          'Learned to explain an index without the word "tree".',
        ],
      },
    ],
  },
];

export const factCount = roles
  .flatMap((role) => role.projects)
  .reduce((sum, project) => sum + project.facts.length, 0);

/** The facts added most recently, newest first, with the project each one belongs to. */
export const recentFacts: ReadonlyArray<{ text: string; project: string }> = [
  { text: roles[0].projects[0].facts[1], project: roles[0].projects[0].title },
  { text: roles[0].projects[1].facts[1], project: roles[0].projects[1].title },
  { text: roles[1].projects[0].facts[1], project: roles[1].projects[0].title },
  { text: roles[3].projects[0].facts[1], project: roles[3].projects[0].title },
];

type Recommendation = 'Apply' | 'Maybe' | 'Skip';
type Stage = 'Found' | 'Saved' | 'Applied';

export type Job = {
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly place: string;
  /** The score of the fit rating, from 1 to 10. Null until the studio rates the job. */
  readonly score: number | null;
  readonly isNew: boolean;
  readonly stage: Stage;
};

const titles = [
  'Senior staff software engineer, payments reliability and incident response platform',
  'Staff backend engineer',
  'Platform engineer, developer tools',
  'Senior software engineer, billing',
  'Engineering manager, payments',
  'Backend engineer, data pipelines',
  'Site reliability engineer',
  'Software engineer, internal tools',
];

const companies = [
  'Tidewater Labs',
  'Copperleaf Health',
  'Orchard Lane Software',
  'Saltmarsh Robotics',
  'Brightwater Grid',
  'Ironbark Insurance',
  'Fernhollow Games',
  'Larkspur Transit',
  'Pebblestone Credit Union',
  'Halcyon Freightworks',
];

const places = ['Remote', 'Remote, Europe', 'Lisbon', 'Toronto, hybrid', 'Remote, US'];
const newJobs = new Set([0, 3, 7, 12, 18, 25]);
const savedJobs = new Set([1, 4, 9]);

/** Forty jobs from the watched companies, best fit first. No job is Applied yet. */
export const jobs: ReadonlyArray<Job> = Array.from({ length: 40 }, (_, index) => ({
  id: `job-${index}`,
  title: titles[index % titles.length],
  company: companies[(index * 7) % companies.length],
  place: places[index % places.length],
  score: Math.max(2, 9 - Math.floor(index / 5)),
  isNew: newJobs.has(index),
  stage: savedJobs.has(index) ? 'Saved' : 'Found',
}));

export function recommendationOf(score: number): Recommendation {
  if (score >= 8) {
    return 'Apply';
  }
  return score >= 6 ? 'Maybe' : 'Skip';
}

/** The profile, as label and value. An empty value stays off the public page. */
export const profileRows: ReadonlyArray<readonly [label: string, value: string]> = [
  ['Name', owner.name],
  ['Headline', 'Backend engineer who makes payments boring and builds dull, reliable tools'],
  ['Email', 'robin.vale@example.com'],
  ['Phone', ''],
  ['Place', 'Lisbon, open to remote work in Europe'],
  ['Links', 'example.com/robin, code.example.com/rvale'],
  [
    'Pitch',
    'I like the parts of a product that nobody notices when they work: payments, queues, build tools. I write things down, and I leave a system easier to change than I found it.',
  ],
  ['Voice', 'Short sentences. Plain words. Numbers over adjectives. A dry joke now and then.'],
];
