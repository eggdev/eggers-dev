import { expect, test } from 'bun:test';

import { resumeResumx } from '@features/studio/model/resume-export-resumx';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import * as ResumeSkills from '@repo/jobs/contract/resume-skills';
import * as Profile from '@repo/profile/contract/profile';

const at = '2026-12-10T00:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };

const role = (
  id: string,
  title: string,
  employer: string,
  start: string,
  end = '',
  extra: Partial<Role> = {},
): Role => ({
  id,
  employer,
  title,
  start,
  end,
  ...stamps,
  ...extra,
});

const project = (id: string, roleId: string, name: string): Project => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  ...stamps,
});

const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  ...stamps,
});

const chip = (projectId: string, key: string, name: string): ProjectTechnology => ({
  id: `${projectId}:${key}`,
  projectId,
  key,
  name,
  status: 'confirmed',
  source: 'owner',
  evidence: '',
  createdAt: at,
  updatedAt: at,
});

test('resumeResumx writes valid Resumx Markdown with auto-icon links, inline columns, definition-list skills, and safe escaping', () => {
  const sources: ResumeSources = {
    tree: Tree.bankTree(
      [
        role('r-now', 'Staff Engineer', 'Quillfeather Systems', '2022-03', '', {
          location: 'St. Louis, MO',
          legalName: 'Quillfeather Systems, Inc.',
        }),
        role('r-old', 'Engineer', 'Brindlewood Maps', '2019-01', '2022-02', {
          location: 'Remote',
        }),
        role('r-side', 'Creator', 'Hoops Lab', '2024-01', '', {
          kind: 'side',
          website: 'https://hoops.example/live?season=2026',
        }),
      ],
      [project('p-now', 'r-now', 'Payments'), project('p-side', 'r-side', 'Live stats')],
      [
        fact('f-1', 'p-now', 'Built A || B failover router in TypeScript for 1M+ users.'),
        fact('f-side', 'p-side', 'Published live game scoreboard with sub-second updates.'),
      ],
    ),
    technologies: [
      chip('p-now', 'typescript', 'TypeScript'),
      chip('p-now', 'postgresql', 'PostgreSQL'),
      chip('p-now', 'azure', 'Azure'),
    ],
    profile: {
      ...Profile.emptyProfile(at),
      name: 'Ada Example',
      headline: 'Staff Engineer at Quillfeather Systems building payment platforms.',
      email: 'ada@example.com',
      phone: '9149073990',
      place: 'St. Louis, MO',
      links: [
        { label: 'GitHub', url: 'https://github.com/ada' },
        { label: 'LinkedIn', url: 'linkedin.com/in/ada' },
      ],
    },
    credentials: {
      education: [
        {
          id: 'e1',
          school: 'Northbridge University',
          degree: 'B.S.',
          field: 'Computer Science',
          honors: 'Cum Laude',
          start: '2014-09',
          end: '2018-05',
          ...stamps,
        },
      ],
      certifications: [
        {
          id: 'c1',
          name: 'Azure Solutions Architect',
          issuer: 'Microsoft',
          year: '2025',
          expires: '',
          link: '',
          ...stamps,
        },
      ],
    },
  };

  const summaryDraft = {
    part: 'Summary' as const,
    text: 'Staff Engineer at Quillfeather Systems building payment platforms.',
    factIds: ['f-1'],
  };
  const summarySources = ResumeDocument.groundingFrom(sources).sourcesOf(summaryDraft);
  const lines: Resume['lines'] = [
    {
      ...summaryDraft,
      ...(summarySources ? { basis: ResumeGrounding.basisOf(summarySources) } : {}),
    },
    {
      part: 'Result',
      text: 'Built A || B failover router in TypeScript for 1M+ users.',
      factIds: ['f-1'],
    },
    {
      part: 'Action',
      text: 'Published live game scoreboard with sub-second updates.',
      factIds: ['f-side'],
    },
  ];

  const sections = ResumeDocument.resumeSections(lines, sources);
  const skills = ResumeSkills.skillsOf(sections, sources, ['typescript']);
  const doc = ResumeDocument.resumeDocumentOf(
    sources.profile,
    sections,
    skills,
    sources.credentials,
  );
  const md = resumeResumx(doc);

  // Frontmatter auto-fits short resume to 1 page.
  expect(md.startsWith('---\npages: 1\n---\n\n')).toBe(true);
  // Header uses auto-icon links while keeping "St. Louis, MO" plain text (never a fake URL).
  expect(md).toContain(
    '# Ada Example\n\n[ada@example.com](mailto:ada@example.com) | [(914) 907-3990](tel:9149073990) | St. Louis, MO | [github.com/ada](https://github.com/ada) | [linkedin.com/in/ada](https://linkedin.com/in/ada)',
  );
  // Summary paragraph.
  expect(md).toContain(
    '## Summary\n\nStaff Engineer at Quillfeather Systems building payment platforms.',
  );
  // Experience uses Resumx `||` inline columns, escapes literal `||` in bullets, and keeps zero-bullet roles without empty bullets.
  expect(md).toContain(
    '## Experience\n\n### Quillfeather Systems, Inc. || Mar 2022 – Present\n\n_Staff Engineer_ || St. Louis, MO\n\n- Built A \\|\\| B failover router in TypeScript for 1M+ users.',
  );
  expect(md).toContain('### Brindlewood Maps || Jan 2019 – Feb 2022\n\n_Engineer_ || Remote');
  expect(md).not.toContain('_Engineer_ || Remote\n\n-');
  // Projects renders side role with clickable link.
  expect(md).toContain(
    '## Projects\n\n### Hoops Lab || Jan 2024 – Present\n\n_Creator_ || [hoops.example/live?season=2026](https://hoops.example/live?season=2026)\n\n- Published live game scoreboard with sub-second updates.',
  );
  // Education and Certifications use `||` right-aligned dates.
  expect(md).toContain(
    '## Education\n\n### Northbridge University || Sep 2014 – May 2018\n\n_B.S., Computer Science, Cum Laude_',
  );
  expect(md).toContain('## Certifications\n\n### Azure Solutions Architect — Microsoft || 2025');
  // Skills use Resumx definition-list syntax (escaping `&` so entities never expand).
  expect(md).toContain(
    '## Skills\n\nLanguages\n: TypeScript\n\nData \\& Platforms\n: PostgreSQL\n\nCloud \\& Tools\n: Azure',
  );
  // File name supports `.md`.
  expect(ResumeFormat.resumeFileName('Ada Example', 'Fernwick Maps, Inc.', 'md')).toBe(
    'Ada-Example-Resume-Fernwick-Maps-Inc.md',
  );
});

test('resumeResumx selects pages: 2 for a full multi-role resume and handles standardTitle-only roles', () => {
  const manyRoles = globalThis.Array.from({ length: 6 }, (_, index) =>
    role(
      `r${String(index)}`,
      'Engineer',
      `Company ${String(index)}`,
      `20${String(20 + index)}-01`,
      '',
    ),
  );
  const md = resumeResumx({
    name: 'Ada Example',
    contact: [],
    contactItems: [],
    summary: [],
    experience: [
      ...manyRoles.map((item) => ({
        title: item.title,
        employer: item.employer,
        location: '',
        dates: 'Jan 2024 – Present',
        detail: '',
        bullets: [],
      })),
      {
        title: 'Researcher',
        employer: '',
        location: '',
        dates: 'Jan 2018 – Dec 2018',
        detail: '',
        bullets: [],
      },
    ],
    projects: [],
    education: [],
    certifications: [],
    skills: [],
  });
  expect(md.startsWith('---\npages: 2\n---\n\n')).toBe(true);
  expect(md).toContain('### Researcher || Jan 2018 – Dec 2018');
  expect(md).not.toContain('_Researcher_');
});

test('resumeResumx escapes Markdown/Resumx syntax, preserves detail-only fallbacks, encodes mailto/tel/ftp safely, and keeps year-like issuers out of dates', () => {
  const unsafeUrl = `${'java'}script:alert(1)`;
  const header = ResumeRoles.headerOf({
    ...Profile.emptyProfile(at),
    name: 'Ada Example',
    email: 'ada?ops#1@example.org',
    phone: '+1 555-0100 ext. 9',
    links: [
      { label: 'FTP', url: 'ftp://example.org/a' },
      { label: 'Port', url: 'example.org:8443/a' },
      { label: 'JS', url: unsafeUrl },
    ],
  });
  expect(header.contactItems).toEqual([
    {
      kind: 'email',
      label: 'ada?ops#1@example.org',
      href: 'mailto:ada%3Fops%231@example.org',
    },
    { kind: 'phone', label: '+1 555-0100 ext. 9', href: 'tel:+15550100' },
    { kind: 'link', label: 'ftp://example.org/a' },
    { kind: 'link', label: 'example.org:8443/a', href: 'https://example.org:8443/a' },
    { kind: 'link', label: unsafeUrl },
  ]);

  const md = resumeResumx({
    ...header,
    summary: ['Reviewed {{ template }} examples with > 95% pass rate.'],
    experience: [
      {
        title: 'Engineer',
        detail: 'Acme | Remote | 2021',
        bullets: [
          '> 95% of tasks passed',
          '# Issue triage',
          'Reviewed {{ template }} examples',
          'Handled &copy; notices and :rocket: tags',
        ],
      },
    ],
    projects: [{ name: 'Toolkit', detail: 'Creator | 2024', bullets: ['--- separator check'] }],
    education: [{ school: 'State University', detail: 'B.S. | 2018' }],
    certifications: ['Cloud Cert | 2024 Advisory Group'],
    certificationItems: [{ name: 'Cloud Cert', issuer: '2024 Advisory Group', year: '' }],
    skills: [{ label: ': System', names: ['C++', 'A || B'] }],
  });

  // Email encodes ? and #, phone drops ext. 9, host:port keeps https link, ftp/javascript stay escaped plain text.
  expect(md).toContain('[ada?ops#1@example.org](mailto:ada%3Fops%231@example.org)');
  expect(md).toContain('[+1 555-0100 ext. 9](tel:+15550100)');
  expect(md).toContain('ftp\\://example.org/a');
  expect(md).toContain('[example.org\\:8443/a](https://example.org:8443/a)');
  expect(md).not.toContain('](ftp://');
  expect(md).not.toContain('](https://ftp');
  expect(md).not.toContain(`](${'java'}script:`);
  // Markdown/Resumx syntax in owner prose is escaped verbatim.
  expect(md).toContain('- \\> 95% of tasks passed');
  expect(md).toContain('- \\# Issue triage');
  expect(md).toContain('- Reviewed \\{\\{ template \\}\\} examples');
  expect(md).toContain('- Handled \\&copy; notices and \\:rocket\\: tags');
  expect(md).toContain('- \\-\\-\\- separator check');
  expect(md).toContain('\\: System\n: C++, A \\|\\| B');
  // Detail-only fallbacks are preserved across Experience, Projects, and Education.
  expect(md).toContain('### Engineer\n\n_Acme \\| Remote \\| 2021_');
  expect(md).toContain('### Toolkit\n\n_Creator \\| 2024_');
  expect(md).toContain('### State University\n\n_B.S. \\| 2018_');
  // Structured certification keeps "2024 Advisory Group" as issuer, not a right-aligned date.
  expect(md).toContain('### Cloud Cert — 2024 Advisory Group');
  expect(md).not.toContain('|| 2024 Advisory Group');
});
