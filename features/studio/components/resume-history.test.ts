import { expect, test } from 'bun:test';

import { coverageOf, pointCoverageOf } from '@features/studio/components/resume-coverage';
import { resumeDocx } from '@features/studio/components/resume-export-docx';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import { catalog } from '@repo/bank/contract/catalog';
import { bankTree } from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import { resumeDocumentOf, resumeSections, resumeText } from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import { skillLine } from '@repo/jobs/contract/resume-format';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';
import { headerOf } from '@repo/jobs/contract/resume-roles';
import { skillGroupsOf, skillLimit, skillsOf } from '@repo/jobs/contract/resume-skills';
import { emptyProfile } from '@repo/profile/contract/profile';
import { strFromU8, unzipSync } from 'fflate';
import { extractText, getDocumentProxy } from 'unpdf';

/*
 * The whole work history under Experience, the resume mark of a role, and
 * the curated, grouped Skills.
 */

const at = '2026-11-30T00:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };
const role = (id: string, title: string, employer: string, start: string, end = ''): Role => ({
  id,
  employer,
  title,
  start,
  end,
  ...stamps,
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

const sources: ResumeSources = {
  tree: bankTree(
    [
      {
        ...role('r-now', 'Platform Engineer', 'Quillfeather Systems', '2021-03'),
        legalName: 'Quillfeather Systems, Inc.',
      },
      {
        ...role('r-gap', 'Software Engineer', 'Synapse Group, Inc', '2021-01', '2021-02'),
        legalName: 'Meredith Corp',
      },
      role('r-old', 'Engineer', 'Brindlewood Maps', '2018-02', '2020-12'),
      { ...role('r-pub', 'Bartender', 'The Pub', '2016-01', '2017-12'), resumeRole: 'omit' },
      role('r-blank', ' ', ' ', '', '2015-01'),
    ],
    [
      project('p-queue', 'r-now', 'Payments queue'),
      project('p-maps', 'r-old', 'Map tiles'),
      project('p-pub', 'r-pub', 'Bar'),
    ],
    [
      fact('f-kafka', 'p-queue', 'Moved the queue to Kafka.'),
      fact('f-tiles', 'p-maps', 'Moved tile rendering to a queue.'),
      fact('f-pub', 'p-pub', 'Poured drinks for a busy room.'),
    ],
  ),
  technologies: [
    chip('p-queue', 'postgresql', 'PostgreSQL'),
    chip('p-queue', 'kafka', 'Kafka'),
    chip('p-maps', 'go', 'Go'),
  ],
  profile: { ...emptyProfile(at), name: 'Ada Example' },
  credentials: { education: [], certifications: [] },
};

const lines: Resume['lines'] = [
  { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
  { part: 'Action', text: 'Poured drinks for a busy room.', factIds: ['f-pub'] },
];
const bothLines: Resume['lines'] = [
  { part: 'Action', text: 'Moved the queue to Kafka.', factIds: ['f-kafka'] },
  ...lines,
];

test('Experience keeps every job newest first, a job with no bullet as its header alone, and leaves out an omitted or blank one', () => {
  const sections = resumeSections(lines, sources);
  expect(sections.roles.map(({ role: shown, entries }) => [shown.id, entries.length])).toEqual([
    ['r-now', 0],
    ['r-gap', 0],
    ['r-old', 1],
  ]);
  const text = resumeText(resumeDocumentOf(sources.profile, sections, [], sources.credentials));
  expect(text.slice(text.indexOf('EXPERIENCE'))).toBe(
    [
      'EXPERIENCE',
      'Platform Engineer',
      'Quillfeather Systems, Inc. | Mar 2021 – Present',
      '',
      'Software Engineer',
      'Synapse Group, Inc (Meredith Corp) | Jan 2021 – Feb 2021',
      '',
      'Engineer',
      'Brindlewood Maps | Feb 2018 – Dec 2020',
      '• Moved tile rendering to a queue.',
    ].join('\n'),
  );
  expect(text).not.toContain('Poured drinks');
  expect(text).not.toContain('Bartender');
});

test('a resume with no bullet lists no job, so Experience never shows hollow', () => {
  expect(resumeSections([], sources).roles).toEqual([]);
  // The only bullet is of an omitted job, so no bullet is kept.
  expect(resumeSections(lines.slice(1), sources).roles).toEqual([]);
});

test('a job with no bullet writes no empty bullet in the PDF or the DOCX', async () => {
  const rows = resumeDocumentOf(
    sources.profile,
    resumeSections(lines, sources),
    [],
    sources.credentials,
  );
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(resumePdf(rows))), {
    mergePages: true,
  });
  expect(text).toContain('Synapse Group, Inc (Meredith Corp) | Jan 2021 – Feb 2021');
  expect(text.match(/•/gu) ?? []).toHaveLength(1);
  const body = strFromU8(unzipSync(resumeDocx(rows))['word/document.xml'] ?? new Uint8Array());
  expect(body.match(/<w:numPr>/gu) ?? []).toHaveLength(1);
  expect(body).toContain('Synapse Group, Inc (Meredith Corp) | Jan 2021 – Feb 2021');
});

test('skills leave out names the catalog lacks unless the posting asks, and group by kind', () => {
  const sections = resumeSections(bothLines, sources);
  const noisy: ResumeSources = {
    ...sources,
    technologies: [
      ...sources.technologies,
      chip('p-queue', 'fantrax', 'Fantrax'),
      chip('p-queue', 'jscookie', 'js-cookie'),
      chip('p-queue', 'balldontlie', 'BALLDONTLIE'),
      chip('p-pub', 'terraform', 'Terraform'),
    ],
  };
  const curated = skillsOf(sections, noisy, ['balldontlie']);
  expect(curated.map((skill) => skill.name)).toEqual(['BALLDONTLIE', 'Kafka', 'PostgreSQL', 'Go']);
  expect(skillGroupsOf(curated).map(skillLine)).toEqual([
    'Languages: Go',
    'Data & Platforms: PostgreSQL',
    'Cloud & Tools: BALLDONTLIE, Kafka',
  ]);
  // A technology of a project with no bullet on the resume never shows, even when the posting asks.
  expect(skillsOf(sections, noisy, ['terraform']).map((skill) => skill.key)).not.toContain(
    'terraform',
  );
});

test('skills stop at the limit, the posting’s first, each by its catalog name', () => {
  const sections = resumeSections(bothLines, sources);
  const many = catalog.slice(0, 40).map((entry) => chip('p-queue', entry.key, entry.name));
  const technologies = [...many, chip('p-queue', 'kafka', 'Apache Kafka')];
  const capped = skillsOf(sections, { ...sources, technologies }, ['go', 'kafka']);
  expect(capped).toHaveLength(skillLimit);
  expect(capped.slice(0, 2).map((skill) => skill.key)).toEqual(['go', 'kafka']);
  const groups = skillGroupsOf(capped);
  const order = ['Languages', 'Frameworks & Libraries', 'Data & Platforms', 'Cloud & Tools'];
  expect(groups.map((group) => group.label)).toEqual(
    order.filter((label) => groups.some((group) => group.label === label)),
  );
  expect(groups.flatMap((group) => group.names)).toHaveLength(skillLimit);
  expect(capped[1]?.name).toBe('Kafka');
  expect(capped.every((skill) => !skill.name.includes('('))).toBe(true);
});

const phoneOf = (phone: string) =>
  headerOf({ ...emptyProfile(at), name: 'Ada', phone }).contact.join(' | ');

test('a phone of ten plain digits prints as a US number, and any other stays as typed', () => {
  expect(phoneOf('9149073990')).toBe('(914) 907-3990');
  expect(phoneOf(' 9149073990 ')).toBe('(914) 907-3990');
  expect(phoneOf('(914) 907-3990')).toBe('(914) 907-3990');
  expect(phoneOf('+47 555 0100')).toBe('+47 555 0100');
  expect(phoneOf('+19149073990')).toBe('+19149073990');
});

test('omitted roles stay out of Summary and coverage offers, and standardTitle alone keeps a role row', () => {
  const withStandardOnly: ResumeSources = {
    ...sources,
    tree: bankTree(
      [
        ...sources.tree.roles.map((node) => node.role),
        { ...role('r-std', '', '', '2017-01', '2018-01'), standardTitle: 'Researcher' },
      ],
      sources.tree.roles.flatMap((node) => node.projects.map((item) => item.project)),
      sources.tree.roles.flatMap((node) => node.projects.flatMap((item) => item.facts)),
    ),
  };
  const sections = resumeSections(
    [{ part: 'Summary', text: 'Poured drinks for a busy room.', factIds: ['f-pub'] }, ...lines],
    withStandardOnly,
  );
  expect(sections.summary).toEqual([]);
  expect(sections.roles.map(({ role: shown }) => shown.id)).toContain('r-std');

  const cov = coverageOf(
    {
      technologies: [{ key: 'terraform', name: 'Terraform', count: 1, projectIds: ['p-pub'] }],
      strengths: [{ text: 'Ran bar service', factIds: ['f-pub'] }],
      gaps: [],
    },
    sections,
    [],
    withStandardOnly.tree,
  );
  expect(cov.items.every((item) => item.offer === null)).toBe(true);

  const pts = pointCoverageOf(
    {
      qualifications: [
        { kind: 'required', text: 'Service experience', status: 'found', factIds: ['f-pub'] },
      ],
      duties: [],
    },
    sections,
    withStandardOnly.tree,
  );
  expect(pts.items[0]?.offer).toBeNull();
});

test('skills keep confirmed technologies named in Experience bullets ahead of 24+ other chips', () => {
  const azureFact = fact(
    'f-azure',
    'p-queue',
    'Deployed services to Azure Functions through GitHub OIDC.',
  );
  const azureLine: Resume['lines'] = [
    {
      part: 'Action',
      text: azureFact.text,
      factIds: ['f-azure'],
    },
    { part: 'Result', text: 'Shipped basketball analytics side project.', factIds: ['f-side'] },
  ];
  const sideRole = { ...role('r-side', 'Hoops', 'Creator', '2024-01', ''), kind: 'side' as const };
  const sideProject = project('p-side', 'r-side', 'Hoops');
  const sideFact = fact('f-side', 'p-side', 'Shipped basketball analytics side project.');
  const extraChips = catalog
    .filter((entry) => entry.key !== 'azure' && entry.key !== 'go')
    .slice(0, 30)
    .flatMap((entry) => [
      chip('p-side', entry.key, entry.name),
      chip('p-queue', entry.key, entry.name),
    ]);
  const fullSources: ResumeSources = {
    ...sources,
    tree: bankTree(
      [...sources.tree.roles.map((node) => node.role), sideRole],
      [
        ...sources.tree.roles.flatMap((node) => node.projects.map((item) => item.project)),
        sideProject,
      ],
      [
        ...sources.tree.roles.flatMap((node) => node.projects.flatMap((item) => item.facts)),
        azureFact,
        sideFact,
      ],
    ),
    technologies: [...extraChips, chip('p-queue', 'azure', 'Azure')],
  };
  const sections = resumeSections(azureLine, fullSources);
  const curated = skillsOf(sections, fullSources, ['go']);
  expect(curated).toHaveLength(skillLimit);
  expect(curated[0]?.key).toBe('azure');
});

test('skills named in Summary rank ahead of more-used skills named only in Experience bullets', () => {
  const effectFact = fact('f-effect', 'p-queue', 'Builds reliable services with Effect APIs.');
  const reactFact = fact('f-react', 'p-queue', 'Built web views in React.');
  const summaryLines = [
    { part: 'Summary' as const, text: effectFact.text, factIds: ['f-effect'] },
    { part: 'Action' as const, text: reactFact.text, factIds: ['f-react'] },
    { part: 'Action' as const, text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
  ];
  const techSources: ResumeSources = {
    ...sources,
    tree: bankTree(
      sources.tree.roles.map((node) => node.role),
      sources.tree.roles.flatMap((node) => node.projects.map((item) => item.project)),
      [
        ...sources.tree.roles.flatMap((node) => node.projects.flatMap((item) => item.facts)),
        effectFact,
        reactFact,
      ],
    ),
    technologies: [
      chip('p-queue', 'react', 'React'),
      chip('p-maps', 'react', 'React'),
      chip('p-queue', 'effect', 'Effect'),
    ],
  };
  const sections = resumeSections(summaryLines, techSources);
  const curated = skillsOf(sections, techSources, []);
  expect(curated.map((skill) => skill.key)).toEqual(['effect', 'react']);
  expect(skillGroupsOf(curated).map(skillLine)).toEqual(['Frameworks & Libraries: Effect, React']);
});
