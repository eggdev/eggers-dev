import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { Resume } from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';
import * as Publication from '@repo/jobs/contract/resume-publication';
import * as Profile from '@repo/profile/contract/profile';
import { extractText, getDocumentProxy } from 'unpdf';

const stamp = '2026-12-01T00:00:00.000Z';

function orderedEmployers(
  entries: ReadonlyArray<Pick<Role, 'id' | 'employer' | 'title' | 'start' | 'end' | 'resumeRole'>>,
) {
  const roles: Role[] = entries.map((entry) => ({
    ...entry,
    website: '',
    private: false,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  const firstRoleId = roles[0]?.id ?? '';
  const projects: Project[] = [
    {
      id: 'p-1',
      roleId: firstRoleId,
      name: 'Primary project',
      context: '',
      action: '',
      result: '',
      learning: '',
      active: false,
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const facts: Fact[] = [
    {
      id: 'f-1',
      projectId: 'p-1',
      text: 'Delivered verified production release.',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const sources = Publication.publicResumeSourcesOf(
    { roles, projects, facts, technologies: [], education: [], certifications: [] },
    {
      ...Profile.emptyProfile(stamp),
      name: 'Ada Example',
      email: 'ada@example.com',
      place: 'Oslo, Norway',
    },
  );
  const lines: Resume['lines'] = [
    { part: 'Result', text: 'Delivered verified production release.', factIds: ['f-1'] },
  ];
  return ResumeDocument.resumeSections(lines, sources).roles.map(({ role }) => role.employer);
}

test('current roles lead, then latest end, then latest start regardless of the role mark', () => {
  expect(
    orderedEmployers([
      {
        id: 'r-venture',
        title: 'Co-Founder',
        employer: 'Harbor Labs',
        start: '2023-08',
        end: '',
        resumeRole: 'concurrent',
      },
      {
        id: 'r-primary',
        title: 'Director of Engineering',
        employer: 'Northstar Health',
        start: '2024-10',
        end: '2026-12',
        resumeRole: 'primary',
      },
      {
        id: 'r-prior',
        title: 'Senior Engineer',
        employer: 'Cascade Media',
        start: '2022-03',
        end: '2024-10',
      },
      {
        id: 'r-early',
        title: 'Engineer',
        employer: 'Brindlewood Maps',
        start: '2018-02',
        end: '2020-12',
        resumeRole: 'early',
      },
    ]),
  ).toEqual(['Harbor Labs', 'Northstar Health', 'Cascade Media', 'Brindlewood Maps']);

  expect(
    orderedEmployers([
      {
        id: 'r-venture',
        title: 'Advisor',
        employer: 'Harbor Labs',
        start: '2025-02',
        end: '',
        resumeRole: 'concurrent',
      },
      {
        id: 'r-primary',
        title: 'Principal Engineer',
        employer: 'Northstar Health',
        start: '2024-01',
        end: '',
        resumeRole: 'primary',
      },
    ]),
  ).toEqual(['Harbor Labs', 'Northstar Health']);

  expect(
    orderedEmployers([
      {
        id: 'r-new-concurrent',
        title: 'Advisor',
        employer: 'Kestrel Tools',
        start: '2025-01',
        end: '',
        resumeRole: 'concurrent',
      },
      {
        id: 'r-old-primary',
        title: 'Director',
        employer: 'Oldcrest Corp',
        start: '2018-01',
        end: '2020-01',
        resumeRole: 'primary',
      },
    ]),
  ).toEqual(['Kestrel Tools', 'Oldcrest Corp']);

  expect(
    orderedEmployers([
      {
        id: 'r-long-primary',
        title: 'Staff Engineer',
        employer: 'Summit Data',
        start: '2021-01',
        end: '2026-12',
        resumeRole: 'primary',
      },
      {
        id: 'r-mid',
        title: 'Lead Engineer',
        employer: 'Redwood Cloud',
        start: '2023-07',
        end: '2025-01',
      },
      {
        id: 'r-ended-concurrent',
        title: 'Founder',
        employer: 'Pinecone Studio',
        start: '2022-01',
        end: '2023-06',
        resumeRole: 'concurrent',
      },
    ]),
  ).toEqual(['Summit Data', 'Redwood Cloud', 'Pinecone Studio']);
});

const job = (id: string, start: string, end: string, resumeRole: Role['resumeRole']) => ({
  id,
  employer: id,
  title: 'Engineer',
  start,
  end,
  resumeRole: resumeRole ?? '',
});

test('publication preserves input order when dates and priority tie', () => {
  const roles = ['z', 'a'].map((id) => job(id, '2023-01', '2025-09', 'primary'));
  expect(orderedEmployers(roles)).toEqual(['z', 'a']);
  expect(orderedEmployers(roles.toReversed())).toEqual(['a', 'z']);
});

test('same-end roles use later starts before marks, and undated roles stay below dated work', () => {
  const roles = [
    job('short', '2025-01', '2025-09', 'early'),
    job('venture', '2023-01', '2025-09', 'concurrent'),
    job('primary', '2023-01', '2025-09', 'primary'),
    job('ended', '', '2025-09', ''),
    job('undated', '', '', 'primary'),
    job('current', '2020-01', '', 'early'),
    job('older', '2019-01', '2020-01', 'primary'),
    job('hidden', '2025-02', '', 'omit'),
  ];
  const expected = ['current', 'short', 'primary', 'venture', 'ended', 'older', 'undated'];
  expect(orderedEmployers(roles)).toEqual(expected);
  expect(orderedEmployers([...roles.slice(0, 7).toReversed(), ...roles.slice(7)])).toEqual(
    expected,
  );
});

test('a near-one-page resume compacts cleanly onto one ATS-safe page', async () => {
  const nearOnePage: ResumeDocument.ResumeDocument = {
    name: 'Ada Example',
    contact: ['ada@example.com', 'Oslo, Norway', 'linkedin.com/in/ada-example'],
    summary: [
      'Director of Software Engineering and full-stack systems engineer shipping web, mobile, and production workflow tools across three employers.',
    ],
    experience: [
      {
        title: 'Director of Software Engineering',
        detail: 'Northstar Systems | Remote | Oct 2024 – Dec 2026',
        bullets: [
          'Owned resident portal end to end, reaching 90% adoption across three regions and 2,000+ seats with minimal ongoing operations',
          'Led org-wide engineering enablement and governance, rolling out shared tooling across 116 seats and saving an estimated 1,700 hours in 90 days',
          'Built internal document-recall service with OAuth 2.1, PKCE, and role-based access control validated across 1,203 production test cases',
          'Co-led weekly builders committee training 20+ non-technical teammates; one team-built workflow reduced manual copy work by 80%',
        ],
      },
      {
        title: 'Co-Founder, Lead Software Engineer',
        detail: 'Harbor Labs | Remote | Aug 2023 – Present',
        bullets: [
          'Technical co-founder and primary engineer for Harbor Labs, serving 500+ active users and 3M+ processed records while coordinating three contractors',
          'Replaced legacy API routes with a schema-validated HTTP API contract across 105 importers and Redis-leased idempotent Stripe checkout',
          'Launched branching analytics assistant with latency and token budgets backed by a 7-tool server enforcing OAuth and row-level security',
        ],
      },
      {
        title: 'Senior Software Engineer',
        detail: 'Cascade Media | Remote | Mar 2022 – Oct 2024',
        bullets: [
          'Tech-led subscription checkout across five engineers and seven partner teams as the entry point to 100K+ annual plans',
          'Owned web UI and live game-state updates for the global score header supporting 1M+ daily visitors across all seasonal phases',
          'Implemented consumer-web authentication, partner SSO, and multi-token sessions supporting millions of monthly users and 50,000 partner links',
          'Credited Software Engineer on the award-nominated mobile and web relaunch recognized for digital innovation',
        ],
      },
      {
        title: 'Frontend Engineer',
        detail: 'Fernwick Digital | New York, NY | Mar 2021 – Dec 2021',
        bullets: [
          'Technical lead for an alpha product opening a new revenue line; built reusable configuration-driven application templates',
        ],
      },
      {
        title: 'Frontend Engineer',
        detail: 'Maple Logistics | Aug 2020 – Mar 2021',
        bullets: ['Migrated the new-user checkout flow to a standalone React application'],
      },
      {
        title: 'Frontend Engineer',
        detail: 'Fernwick Digital | New York, NY | Dec 2019 – Mar 2020',
        bullets: ['Raised application test coverage about 40% with React Testing Library'],
      },
      {
        title: 'Frontend Engineer',
        detail: 'Linden Commerce | Stamford, CT | Mar 2017 – Dec 2019',
        bullets: [
          'Contributed to a two-tier affiliate routing layer and declarative split engine governing 18 partner storefront flows',
        ],
      },
    ],
    projects: [],
    education: [
      {
        school: 'Cedar Technical Institute',
        detail: 'Web Development Immersive, Full-Stack Engineering | Mar 2016 – Jun 2016',
      },
      {
        school: 'Fernwick University',
        detail: "Bachelor of Arts, Computer Science, Dean's List | Aug 2009 – May 2014",
      },
    ],
    certifications: [],
    skills: [
      { label: 'Languages', names: ['TypeScript', 'JavaScript', 'Go'] },
      { label: 'Frameworks & Libraries', names: ['React', 'Next.js', 'Zod', 'Effect'] },
      { label: 'Data & Platforms', names: ['PostgreSQL', 'Redis', 'Stripe', 'Node.js'] },
      { label: 'Cloud & Tools', names: ['OAuth', 'Jest', 'GitHub Actions', 'OpenTelemetry'] },
    ],
  };
  const bytes = resumePdf(nearOnePage);
  const raw = new TextDecoder('latin1').decode(bytes);
  expect(raw).toContain('/BaseFont /Helvetica');
  expect(raw).not.toMatch(/\/Image|\/XObject|\/Annots/u);
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  expect(pdf.numPages).toBe(1);
  const { text } = await extractText(pdf, { mergePages: true });
  expect(text).toContain('Northstar Systems');
  expect(text).toContain('Linden Commerce');
  expect(text).toContain("Dean's List");
  expect(text).toContain('Cloud & Tools: OAuth, Jest, GitHub Actions, OpenTelemetry');
});

test('a multi-page PDF never strands a role header at the bottom of page 1 without its first bullet', async () => {
  let movedToPageTwo = false;
  for (const count of [34, 36, 38, 40, 42, 44]) {
    const multiPage: ResumeDocument.ResumeDocument = {
      name: 'Ada Example',
      contact: ['ada@example.com', 'Oslo, Norway'],
      summary: ['Platform engineer shipping reliable payment infrastructure across teams.'],
      projects: [],
      education: [{ school: 'Fernwick University', detail: 'BSc, Computer Science | 2014 – 2018' }],
      certifications: [],
      skills: [{ label: 'Languages', names: ['TypeScript', 'Go'] }],
      experience: [
        {
          title: 'Staff Platform Engineer',
          detail: 'Quillfeather Systems | Oslo, Norway | Mar 2021 – Present',
          bullets: globalThis.Array.from(
            { length: count },
            (_, n) =>
              `Delivered reliability milestone ${String(n + 1)} across core payment workers`,
          ),
        },
        {
          title: 'Senior Systems Engineer',
          detail: 'Brindlewood Maps | Oslo, Norway | Feb 2018 – Feb 2021',
          bullets: [
            'FIRST_BULLET_OF_SECOND_ROLE stayed paired with its role header across page breaks',
            ...globalThis.Array.from(
              { length: 24 },
              (_, n) => `Maintained mapping service milestone ${String(n + 2)} across regions`,
            ),
          ],
        },
      ],
    };
    const pdf = await getDocumentProxy(new Uint8Array(resumePdf(multiPage)));
    expect(pdf.numPages).toBe(2);
    const { text: pages } = await extractText(pdf, { mergePages: false });
    const page1 = pages[0] ?? '';
    const page2 = pages[1] ?? '';
    if (page1.includes('Senior Systems Engineer')) {
      expect(page1).toContain('FIRST_BULLET_OF_SECOND_ROLE');
    } else {
      movedToPageTwo = true;
      expect(page2).toContain('Senior Systems Engineer');
      expect(page2).toContain('Brindlewood Maps');
      expect(page2).toContain('FIRST_BULLET_OF_SECOND_ROLE');
    }
  }
  expect(movedToPageTwo).toBe(true);
});
