/**
 * The fit ratings and resumes of the app shell proposal, from the sample
 * information in app-shell-data.ts. Every fact a rating points to is in the
 * sample bank. The text is fixed, as a model would write it.
 */
import { jobTitles, projectById, roles } from '@/lib/proposals/app-shell-data';
import type { Job, Project } from '@/lib/proposals/app-shell-data';

/** One strength of a fit rating, and the fact behind it. */
type Strength = {
  readonly text: string;
  readonly fact: string;
  readonly project: Project;
};

export type FitRating = {
  readonly summary: string;
  readonly strengths: ReadonlyArray<Strength>;
  readonly gaps: ReadonlyArray<string>;
};

type FitSource = {
  readonly summary: string;
  readonly strengths: ReadonlyArray<readonly [text: string, project: string, fact: number]>;
  readonly gaps: ReadonlyArray<string>;
};

/** The fit of each job title, in the order of `titles`. */
const fitSources: ReadonlyArray<FitSource> = [
  {
    summary:
      'Your payments and on-call work answers most of the posting. The gap is incident command across a whole company.',
    strengths: [
      ['Has made a payment system reliable at scale', 'moving-card-payments-onto-a-queue', 1],
      ['Has cut on-call load and trained new engineers for it', 'on-call-handbook', 1],
      ['Has designed retry rules for failed money movement', 'retry-rules-for-failed-payouts', 1],
    ],
    gaps: [
      'The posting asks for incident command across the whole company. The bank shows on-call work for one team only.',
    ],
  },
  {
    summary: 'Your backend work fits. The posting names a language that the bank does not.',
    strengths: [
      ['Has moved a critical service onto a queue', 'moving-card-payments-onto-a-queue', 0],
      ['Has built shared infrastructure for many engineers', 'a-build-cache', 0],
    ],
    gaps: ['The posting asks for five years of Go. The bank names no language.'],
  },
  {
    summary: 'Your developer platform work is close to this job.',
    strengths: [
      ['Has made builds much faster for a large team', 'a-build-cache', 1],
      [
        'Has built self-serve tools that teams adopt on their own',
        'self-serve-test-environments',
        1,
      ],
    ],
    gaps: ['The posting asks for Kubernetes operators. The bank does not mention Kubernetes.'],
  },
  {
    summary: 'Your payments work is relevant, but billing asks for invoices and tax rules.',
    strengths: [
      ['Has reduced manual work on failed payouts', 'retry-rules-for-failed-payouts', 1],
      ['Has made payments fail less often', 'moving-card-payments-onto-a-queue', 1],
    ],
    gaps: [
      'The posting asks for invoicing and tax rules. The bank holds no work on invoices.',
      'The posting asks for a finance degree or the same experience. The bank holds neither.',
    ],
  },
  {
    summary: 'You have led work across teams, but the bank holds no time as a manager.',
    strengths: [
      ['Has run incident reviews for a team', 'on-call-handbook', 2],
      ['Has planned a move across two teams', 'moving-card-payments-onto-a-queue', 2],
    ],
    gaps: [
      'The posting asks for three years of managing people. The bank holds none.',
      'The posting asks for hiring experience. The bank holds no hiring work.',
    ],
  },
  {
    summary: 'Some of your work touches data, but the posting is about large data pipelines.',
    strengths: [
      ['Has built search across several data sources', 'internal-search-for-support', 0],
      [
        'Has built a planner that runs on a fixed schedule',
        'route-planner-for-overnight-trucks',
        2,
      ],
    ],
    gaps: [
      'The posting asks for Spark. The bank does not mention it.',
      'The posting asks for streaming data at scale. The bank holds no streaming work.',
    ],
  },
  {
    summary: 'Your on-call and reliability work fits part of this job.',
    strengths: [
      ['Has written on-call guides that cut ramp-up time', 'on-call-handbook', 1],
      ['Has reduced pages to the on-call engineer', 'moving-card-payments-onto-a-queue', 4],
    ],
    gaps: ['The posting asks for a cloud certification. The bank holds none.'],
  },
  {
    summary: 'Your internal tools work fits, but the posting is mostly front-end work.',
    strengths: [
      ['Has built internal tools that many teams use', 'self-serve-test-environments', 1],
      ['Has interviewed users before building a tool', 'internal-search-for-support', 2],
    ],
    gaps: ['The posting asks for front-end work in React. The bank holds little front-end work.'],
  },
];

/** The fit rating of a job, or null while the studio has not rated it. */
export function fitOf(job: Job): FitRating | null {
  const index = jobTitles.indexOf(job.title);
  if (job.score === null || index === -1) {
    return null;
  }
  const source = fitSources[index];
  return {
    summary: source.summary,
    gaps: source.gaps,
    strengths: source.strengths.flatMap(([text, id, fact]) => {
      const entry = projectById(id);
      return entry ? [{ text, fact: entry.project.facts[fact], project: entry.project }] : [];
    }),
  };
}

/** A line of a resume, with the number of facts behind it. */
type ResumeLine = { readonly text: string; readonly facts: number };

/** The resume for a job: one block per role, with a line per project. */
export function resumeOf(job: Job) {
  const fit = fitOf(job);
  const first = new Set(fit?.strengths.map((strength) => strength.project.id));
  return roles
    .filter((role) => role.dates)
    .map((role) => ({
      employer: role.employer,
      title: role.title,
      dates: role.dates,
      lines: role.projects
        .toSorted((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)))
        .slice(0, 2)
        .map((project): ResumeLine => ({
          text: `${project.carl.action} ${project.carl.result}`,
          facts: project.facts.length,
        })),
    }));
}
