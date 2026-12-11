import { extraOpenings, makeOpening } from '@/lib/proposals/companies-portal-jobs-more';
import { sampleNow, withinWindow } from '@/lib/proposals/companies-portal-types';
import type {
  PortalFilter,
  SampleCompany,
  SampleOpening,
} from '@/lib/proposals/companies-portal-types';

const primaryOpenings: ReadonlyArray<SampleOpening> = [
  makeOpening([
    'lin-fullstack',
    'linear',
    'Senior / Staff Fullstack Engineer',
    'Product Engineering',
    'fullstack',
    'Remote (US / EU)',
    'Remote',
    0.75,
    '$190,000–$240,000 USD',
    'https://jobs.ashbyhq.com/linear/lin-fullstack',
    ['TypeScript', 'React', 'Node.js', 'SQLite'],
    [9, 'Apply'],
  ]),
  makeOpening([
    'lin-sync',
    'linear',
    'Staff Sync Engine & Client Performance Engineer',
    'Core Infrastructure',
    'platform',
    'Remote (US)',
    'Remote',
    14,
    '$205,000–$250,000 USD',
    'https://jobs.ashbyhq.com/linear/lin-sync',
    ['TypeScript', 'React', 'IndexedDB', 'GraphQL'],
    [9, 'Apply', true, 'Saved'],
  ]),
  makeOpening([
    'ant-claude-web',
    'anthropic',
    'Software Engineer, Claude Product & Agent Surfaces',
    'Product Engineering',
    'fullstack',
    'San Francisco, CA',
    'Hybrid',
    2,
    '$300,000–$420,000 USD',
    'https://job-boards.greenhouse.io/anthropic/jobs/ant-claude-web',
    ['TypeScript', 'React', 'Next.js', 'Python'],
    [9, 'Apply'],
  ]),
  makeOpening([
    'ant-eval',
    'anthropic',
    'Full Stack Engineer, Applied AI Evaluation Tooling',
    'Applied AI',
    'ai',
    'San Francisco, CA / NYC',
    'Hybrid',
    8,
    '$290,000–$385,000 USD',
    'https://job-boards.greenhouse.io/anthropic/jobs/ant-eval',
    ['TypeScript', 'Python', 'PostgreSQL', 'LLM Evals'],
    [9, 'Apply', true, 'Applied'],
  ]),
  makeOpening([
    'str-billing',
    'stripe',
    'Staff Full Stack Engineer, Billing & Metered APIs',
    'Revenue & Financial Infra',
    'fullstack',
    'South San Francisco / Remote (US)',
    'Remote',
    3,
    '$225,000–$315,000 USD',
    'https://stripe.com/jobs/listing/str-billing',
    ['TypeScript', 'React', 'PostgreSQL', 'Stripe'],
    [8, 'Apply'],
  ]),
  makeOpening([
    'str-devex',
    'stripe',
    'Senior Backend Engineer, API & MCP Tooling',
    'Developer Platform',
    'backend',
    'Seattle, WA / Remote (US)',
    'Remote',
    18,
    '$210,000–$285,000 USD',
    'https://stripe.com/jobs/listing/str-devex',
    ['TypeScript', 'Node.js', 'REST APIs'],
    [8, 'Apply'],
  ]),
  makeOpening([
    'ver-next',
    'vercel',
    'Senior Product Engineer, Next.js & AI SDK Studio',
    'DX & Frameworks',
    'fullstack',
    'Remote (US)',
    'Remote',
    5,
    '$195,000–$255,000 USD',
    'https://vercel.com/careers/ver-next',
    ['TypeScript', 'React', 'Next.js', 'Tailwind CSS'],
    [9, 'Apply'],
  ]),
  makeOpening([
    'ver-edge',
    'vercel',
    'Staff Platform Engineer, Build Pipelines',
    'Compute & Builds',
    'platform',
    'San Francisco / Remote',
    'Remote',
    48,
    '$210,000–$265,000 USD',
    'https://vercel.com/careers/ver-edge',
    ['TypeScript', 'Turborepo', 'Cloudflare'],
    [8, 'Apply'],
  ]),
  makeOpening([
    'sup-studio',
    'supabase',
    'Full Stack Engineer, Studio & Postgres Workflows',
    'Product',
    'fullstack',
    'Remote (Global)',
    'Remote',
    6,
    '$180,000–$230,000 USD',
    'https://jobs.ashbyhq.com/supabase/sup-studio',
    ['TypeScript', 'React', 'Next.js', 'PostgreSQL'],
    [9, 'Apply'],
  ]),
  makeOpening([
    'sup-realtime',
    'supabase',
    'Senior Backend Engineer, Realtime Sync Engine',
    'Database Platform',
    'backend',
    'Remote (Global)',
    'Remote',
    72,
    '$185,000–$235,000 USD',
    'https://jobs.ashbyhq.com/supabase/sup-realtime',
    ['PostgreSQL', 'WebSockets', 'SQL'],
    [8, 'Apply'],
  ]),
  makeOpening([
    'abn-agent',
    'abnormal-ai',
    'Senior Software Engineer, AI Investigation Workbench',
    'AI Platform',
    'ai',
    'Remote (US)',
    'Remote',
    6,
    '$185,000–$235,000 USD',
    'https://job-boards.greenhouse.io/abnormalsecurity/jobs/abn-agent',
    ['TypeScript', 'React', 'Python'],
    [7, 'Maybe'],
  ]),
  makeOpening([
    'abr-clinical',
    'abridge',
    'Senior Fullstack Engineer, Clinician Desktop & Mobile',
    'Product Engineering',
    'fullstack',
    'New York / Remote (US)',
    'Hybrid',
    9,
    '$190,000–$245,000 USD',
    'https://jobs.ashbyhq.com/abridge/abr-clinical',
    ['TypeScript', 'React', 'React Native'],
    [8, 'Apply'],
  ]),
  makeOpening([
    'onepass-ext',
    'onepassword',
    'Senior Software Engineer, Browser & Auth Extensions',
    'Core Client',
    'frontend',
    'Remote (US / Canada)',
    'Remote',
    24,
    '$165,000–$215,000 USD',
    'https://jobs.lever.co/1password/onepass-ext',
    ['TypeScript', 'React', 'OAuth'],
    [8, 'Apply'],
  ]),
];

export const sampleOpenings: ReadonlyArray<SampleOpening> = [...primaryOpenings, ...extraOpenings];

export function companyOpeningsOf(companyId: string): ReadonlyArray<SampleOpening> {
  return sampleOpenings.filter((opening) => opening.companyId === companyId);
}

export function matchingOpenings(
  openings: ReadonlyArray<SampleOpening>,
  companiesById: ReadonlyMap<string, SampleCompany>,
  filter: PortalFilter,
  watchedIds: ReadonlySet<string>,
  companyFilterId: string,
): ReadonlyArray<SampleOpening> {
  const words = filter.query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return openings
    .filter((opening) => {
      const company = companiesById.get(opening.companyId);
      if (!company) {
        return false;
      }
      if (companyFilterId && company.id !== companyFilterId) {
        return false;
      }
      if (filter.watchedOnly && !watchedIds.has(company.id)) {
        return false;
      }
      if (filter.size && company.sizeBand !== filter.size) {
        return false;
      }
      if (filter.track && opening.track !== filter.track) {
        return false;
      }
      if (filter.workplace && opening.workplace !== filter.workplace) {
        return false;
      }
      if (filter.posted && !withinWindow(opening.postedAt, filter.posted, sampleNow)) {
        return false;
      }
      if (words.length > 0) {
        const haystack = [
          opening.title,
          opening.department,
          opening.place,
          company.name,
          company.sector,
          ...opening.matchedTech,
        ]
          .join(' ')
          .toLowerCase();
        return words.every((word) => haystack.includes(word));
      }
      return true;
    })
    .toSorted((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
}
