/**
 * The sample information of the app shell proposal, docs/design/proposals/app-shell.md.
 * Every person, employer and company here is invented. The content is the
 * worst case on purpose: the longest role and project names, a job title that
 * takes two lines, forty jobs, forty facts, and empty cases the owner can reach.
 */

export type Place = 'home' | 'bank' | 'jobs' | 'profile';

export const owner = { first: 'Robin', name: 'Robin Vale' };

export type Project = {
  /** The last part of the address of the project screen. */
  readonly id: string;
  readonly title: string;
  /** The four parts of the project. */
  readonly carl: {
    readonly context: string;
    readonly action: string;
    readonly result: string;
    readonly learning: string;
  };
  readonly private?: boolean;
  readonly facts: ReadonlyArray<string>;
  /** The place in `facts` of each fact that the owner marked "Private". */
  readonly privateFacts?: ReadonlyArray<number>;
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
        id: 'moving-card-payments-onto-a-queue',
        carl: {
          context:
            'Card payments called the card network directly. When the network slowed down, payments timed out and some customers paid twice.',
          action:
            'I designed a durable queue between checkout and the card network, and wrote the plan that moved each service over one at a time.',
          result:
            'Failed payments fell from 4% to 0.6% in the first quarter, and pages to the on-call engineer fell from 30 a month to 4.',
          learning:
            'A fallback path that stays on for weeks costs little, and it lets two teams move at their own pace.',
        },
        privateFacts: [4],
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
        id: 'retry-rules-for-failed-payouts',
        carl: {
          context:
            'Payouts that failed once went to a person, who retried them by hand the next morning.',
          action:
            'I designed retry rules that wait longer after each failure, and named each failure reason with the finance team.',
          result:
            'Payouts that needed a person fell by 70%, and a daily report shows the few that still fail.',
          learning:
            'Most failures are temporary. The work is to tell the temporary ones from the real ones.',
        },
        title: 'Retry rules for failed payouts',
        facts: [
          'Designed retry rules that wait longer after each failure.',
          'Payouts that needed a person fell by 70%.',
          'Added a daily report of payouts that still fail after five tries.',
          'Paired with the finance team to name each failure reason.',
        ],
      },
      {
        id: 'on-call-handbook',
        carl: {
          context:
            'New engineers waited three months before their first on-call week, because nobody had written down what each alert meant.',
          action:
            'I wrote the first handbook, with one page per alert, and started a monthly review of each incident with no blame.',
          result: 'New engineers took their first on-call week after one month, not three.',
          learning: 'A page per alert is easy to keep current. One long document is not.',
        },
        privateFacts: [0, 2],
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
        id: 'a-build-cache',
        carl: {
          context:
            '120 engineers waited about forty minutes after each push before a test ran, so they batched changes and broke the build more often.',
          action:
            'I built a shared build cache, and wrote the guide that other teams used to add their projects to it.',
          result:
            'The wait fell from 40 minutes to 6, the cache served 92% of builds, and build machines cost a third less.',
          learning: 'A fast feedback loop changes how people work more than any rule does.',
        },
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
        id: 'self-serve-test-environments',
        carl: {
          context:
            'Each product team asked the platform team for a test server, and waited days for it.',
          action:
            'I made a tool that starts a full test environment from one command, and shuts it down after a day with no use.',
          result:
            'Forty product teams used it within a year, and requests for test servers fell to almost none.',
          learning: 'A tool that cleans up after itself is the one people trust with real work.',
        },
        title: 'Self-serve test environments for forty product teams',
        facts: [
          'Made a tool that starts a full test environment from one command.',
          'Forty product teams used it within a year.',
          'Each environment shut itself down after a day with no use.',
          'Requests to the platform team for test servers fell to almost none.',
        ],
      },
      {
        id: 'internal-search-for-support',
        carl: {
          context:
            'Support staff searched tickets, guides and release notes in three places, and often missed the answer.',
          action:
            'I ran six interviews with support staff, then built one search across all three sources.',
          result: 'Support answered a ticket 25% faster after the launch.',
          learning: 'The interviews changed the plan more than the code did.',
        },
        privateFacts: [2],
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
        id: 'route-planner-for-overnight-trucks',
        carl: {
          context:
            'Each depot planned its overnight routes by hand, and the plans used more fuel than they needed to.',
          action:
            'I wrote the route planner that drivers used each night, and tested each change with drivers first.',
          result:
            'Fuel use fell by 9% across 300 trucks, and each depot got its routes in under a minute.',
          learning: 'Drivers know the roads. A change goes to them before it goes to everyone.',
        },
        title: 'Route planner for overnight trucks',
        facts: [
          'Wrote the route planner that drivers used each night.',
          'Fuel use fell by 9% across 300 trucks.',
          'Planned routes in under a minute for each depot.',
          'Learned to test a change with drivers before the full release.',
        ],
      },
      {
        id: 'offline-first-depot-forms',
        carl: {
          context:
            'Depot staff filled in delivery forms on tablets that lost records when the signal dropped.',
          action:
            'I moved the forms onto tablets that work with no signal, and trained staff at 14 depots in two weeks.',
          result: 'Lost delivery records fell from about 50 a week to none.',
          learning: 'Keep the old way working until people stop reaching for it.',
        },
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
        id: 'shipping-label-parser',
        carl: {
          context:
            'Every freight team wrote its own code to read shipping labels, and each version broke on a different carrier.',
          action:
            'I wrote an open-source library that reads the labels of the common carriers, and I keep it current.',
          result:
            'The library has 1,400 stars and 60 contributors, and most new issues get an answer within two days.',
          learning: 'A small library with a fast answer to each issue grows its own contributors.',
        },
        title: 'Open-source library for parsing shipping labels',
        facts: [
          'Wrote and keep an open-source library that reads shipping labels.',
          'The library has 1,400 stars and 60 contributors.',
          'Answer most new issues within two days.',
          'Gave a talk about it at a regional developer meetup.',
        ],
      },
      {
        id: 'weekend-database-course',
        carl: {
          context:
            'The community college had no course on databases for people who work during the week.',
          action:
            'I wrote twenty lessons and a final project, and taught the course on weekends for four terms.',
          result: '80 students finished the course over four terms.',
          learning: 'If I cannot explain an idea without its jargon, I do not understand it yet.',
        },
        privateFacts: [3],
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

/** The job titles, in the order of the fit ratings in app-shell-fit.ts. */
export const jobTitles = [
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
  title: jobTitles[index % jobTitles.length],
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

/** Each project, with the role it belongs to. */
export const projects = roles.flatMap((role) =>
  role.projects.map((project) => ({ project, role })),
);

export function projectById(id: string) {
  return projects.find((entry) => entry.project.id === id);
}
