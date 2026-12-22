import { expect, test } from 'bun:test';

import * as ResumeCoverage from '@features/studio/model/resume-coverage';
import { resumeDocx } from '@features/studio/model/resume-export-docx';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import * as Tree from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';
import * as ResumeSkills from '@repo/jobs/contract/resume-skills';
import * as Profile from '@repo/profile/contract/profile';
import { strFromU8, unzipSync } from 'fflate';
import { extractText, getDocumentProxy } from 'unpdf';

const at = '2026-11-30T00:00:00.000Z';
const role = (id: string, title: string, employer: string, start: string, end = ''): Role => ({
  id,
  employer,
  title,
  start,
  end,
  website: '',
  private: false,
  createdAt: at,
  updatedAt: at,
});
const project = (id: string, roleId: string, name: string): Project => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  active: false,
  private: false,
  createdAt: at,
  updatedAt: at,
});
const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  private: false,
  createdAt: at,
  updatedAt: at,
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

const school = (
  id: string,
  name: string,
  degree: string,
  field: string,
  start: string,
  end: string,
): Education => ({
  id,
  school: name,
  degree,
  field,
  start,
  end,
  honors: '',
  private: id === 'e-uni',
  createdAt: at,
  updatedAt: at,
});
const certification = (id: string, name: string, issuer: string, year: string): Certification => ({
  id,
  name,
  issuer,
  year,
  expires: '',
  link: '',
  private: false,
  createdAt: at,
  updatedAt: at,
});

const sources: ResumeSources = {
  tree: Tree.bankTree(
    [
      role('r-old', 'Engineer', 'Brindlewood Maps', '2018-02', '2020-12'),
      {
        ...role('r-now', 'Platform Engineer', 'Quillfeather Systems', '2021-03'),
        standardTitle: 'Senior Software Engineer',
        legalName: 'Quillfeather Systems, Inc.',
        location: 'Oslo, Norway',
      },
    ],
    [
      project('p-queue', 'r-now', 'Payments queue'),
      project('p-maps', 'r-old', 'Map tiles'),
      project('p-talk', '', 'Conference talk'),
    ],
    [
      fact('f-backlog', 'p-queue', 'Cut the queue backlog by 40 percent in one quarter.'),
      fact('f-guide', 'p-queue', 'Wrote the on-call guide that new engineers use.'),
      fact('f-kafka', 'p-queue', 'Moved the queue to Kafka.'),
      fact('f-tiles', 'p-maps', 'Moved tile rendering to a queue.'),
      fact('f-talk', 'p-talk', 'Spoke about queues at a regional conference.'),
    ],
  ),
  technologies: [
    chip('p-queue', 'postgresql', 'PostgreSQL'),
    chip('p-queue', 'kafka', 'Kafka'),
    chip('p-maps', 'go', 'Go'),
    chip('p-unused', 'rust', 'Rust'),
  ],
  profile: {
    ...Profile.emptyProfile(at),
    name: 'Ada Example',
    headline: 'Platform engineer',
    pitch: 'I keep queues fast.',
    email: 'ada@example.com',
    phone: '+47 555 0100',
    place: 'Oslo, Norway',
    links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/ada-example' }],
  },
  credentials: {
    education: [
      school('e-uni', 'Fernwick University', 'BSc', 'Computer Science', '2014-09', '2018-06'),
      school('e-blank', ' ', '', 'Physics', '', ''),
    ],
    certifications: [
      certification('c-old', 'Kafka Developer', '', '2021'),
      certification('c-new', 'Cloud Architect', 'Cloudco', '2023'),
    ],
  },
};

const grounding = ResumeDocument.groundingFrom(sources);
/** A reworded line, stored with the hash of its sources as the server stores it. */
const reworded = (part: Resume['lines'][number]['part'], text: string, factIds: string[]) => ({
  part,
  text,
  factIds,
  basis: ResumeGrounding.basisOf(grounding.sourcesOf({ part, factIds }) ?? []),
});

const lines: Resume['lines'] = [
  reworded('Summary', 'Platform engineer who keeps queues fast', []),
  { part: 'Learning', text: 'Spoke about queues at a regional conference.', factIds: ['f-talk'] },
  reworded('Result', 'Reduced the queue backlog 40% in one quarter on PostgreSQL', ['f-backlog']),
  { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
  { part: 'Action', text: 'Spoke about queues at a regional conference.', factIds: ['f-talk'] },
  { ...reworded('Action', 'Wrote an on-call guide for new engineers', ['f-guide']), basis: 'old' },
  { part: 'Result', text: 'Cut the queue backlog by 90 percent', factIds: ['f-backlog'] },
  { part: 'Context', text: 'Led the platform team.', factIds: ['f-removed'] },
  { ...reworded('Action', 'Moved the queue to Kafka', ['f-kafka']), checking: true },
];

test('the sections hold only supported lines: summary, then roles newest first, then projects of no employer', () => {
  const sections = ResumeDocument.resumeSections(lines, sources);
  expect(sections.summary.map((entry) => entry.line.text)).toEqual([
    'Platform engineer who keeps queues fast',
  ]);
  expect(
    sections.roles.map(({ role: shown, entries }) => [
      shown.title,
      entries.map((entry) => entry.index),
    ]),
  ).toEqual([
    ['Platform Engineer', [2]],
    ['Engineer', [3]],
  ]);
  expect(sections.projects.map(({ key, name, detail }) => [key, name, detail])).toEqual([
    ['p-talk', 'Conference talk', ''],
  ]);
});

test('skills are the confirmed technologies behind the bullets, the posting’s first', () => {
  const sections = ResumeDocument.resumeSections(lines, sources);
  expect(
    ResumeSkills.skillsOf(sections, sources, ['go', 'kafka']).map((skill) => skill.name),
  ).toEqual(['Go', 'Kafka', 'PostgreSQL']);
});

const document = ResumeDocument.resumeDocumentOf(
  sources.profile,
  ResumeDocument.resumeSections(lines, sources),
  ResumeSkills.skillsOf(ResumeDocument.resumeSections(lines, sources), sources, ['go']),
  sources.credentials,
);

test('the plain text has the header in the body and the standard headings, with each role’s standard title, legal name, place and dates, then the schools and certifications', () => {
  expect(ResumeDocument.resumeText(document)).toBe(
    [
      'Ada Example',
      'ada@example.com | +47 555 0100 | Oslo, Norway | linkedin.com/in/ada-example',
      '',
      'SUMMARY',
      'Platform engineer who keeps queues fast',
      '',
      'EXPERIENCE',
      'Senior Software Engineer (Platform Engineer)',
      'Quillfeather Systems, Inc. | Oslo, Norway | Mar 2021 – Present',
      '• Reduced the queue backlog 40% in one quarter on PostgreSQL',
      '',
      'Engineer',
      'Brindlewood Maps | Feb 2018 – Dec 2020',
      '• Moved tile rendering to a queue.',
      '',
      'PROJECTS',
      'Conference talk',
      '• Spoke about queues at a regional conference.',
      '',
      'EDUCATION',
      'Fernwick University',
      'BSc, Computer Science | Sep 2014 – Jun 2018',
      '',
      'CERTIFICATIONS',
      'Cloud Architect | Cloudco | 2023',
      'Kafka Developer | 2021',
      '',
      'SKILLS',
      'Languages: Go',
      'Data & Platforms: PostgreSQL',
      'Cloud & Tools: Kafka',
    ].join('\n'),
  );
});

test('the file name is First-Last-Resume-Company', () => {
  expect(ResumeFormat.resumeFileName('Ada Example', 'Fernwick Maps, Inc.', 'pdf')).toBe(
    'Ada-Example-Resume-Fernwick-Maps-Inc.pdf',
  );
  expect(ResumeFormat.resumeFileName('Zoë  Ó Brien', '', 'docx')).toBe('Zoe-O-Brien-Resume.docx');
});

test('the PDF is selectable text in reading order, with the headings, standard fonts and no image', async () => {
  const bytes = resumePdf(document);
  expect(bytes.length).toBeLessThan(50_000);
  const raw = new TextDecoder('latin1').decode(bytes);
  expect(raw).toContain('/BaseFont /Helvetica');
  expect(raw).not.toMatch(/\/Image|\/XObject|\/Annots/u);
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), {
    mergePages: true,
  });
  const order = [
    'Ada Example',
    'linkedin.com/in/ada-example',
    'Summary',
    'Platform engineer who keeps queues fast',
    'Experience',
    'Senior Software Engineer (Platform Engineer)',
    'Quillfeather Systems, Inc. | Oslo, Norway | Mar 2021 – Present',
    'Reduced the queue backlog 40% in one quarter on PostgreSQL',
    'Engineer',
    'Moved tile rendering to a queue.',
    'Projects',
    'Conference talk',
    'Education',
    'Fernwick University',
    'BSc, Computer Science | Sep 2014 – Jun 2018',
    'Certifications',
    'Cloud Architect | Cloudco | 2023',
    'Kafka Developer | 2021',
    'Skills',
    'Languages: Go',
    'Data & Platforms: PostgreSQL',
    'Cloud & Tools: Kafka',
  ];
  let from = 0;
  for (const part of order) {
    const found = text.indexOf(part, from);
    expect(found, `"${part}" after position ${String(from)} in: ${text}`).toBeGreaterThanOrEqual(
      from,
    );
    from = found + part.length;
  }
});

test('a long resume breaks onto a second page and keeps every line', async () => {
  const long = {
    ...document,
    experience: [
      {
        title: 'Platform Engineer',
        detail: 'Quillfeather Systems',
        bullets: globalThis.Array.from(
          { length: 60 },
          (_, n) => `Bullet ${String(n + 1)} of the long list`,
        ),
      },
    ],
  };
  const pdf = await getDocumentProxy(new Uint8Array(resumePdf(long)));
  expect(pdf.numPages).toBe(2);
  const { text } = await extractText(pdf, { mergePages: true });
  expect(text).toContain('Bullet 1 of the long list');
  expect(text).toContain('Bullet 60 of the long list');
});

test('the DOCX has the same structure: heading styles, real list bullets, no table, header or footer', () => {
  const files = unzipSync(resumeDocx(document));
  expect(Object.keys(files).toSorted()).toEqual([
    '[Content_Types].xml',
    '_rels/.rels',
    'docProps/core.xml',
    'word/_rels/document.xml.rels',
    'word/document.xml',
    'word/numbering.xml',
    'word/styles.xml',
  ]);
  const body = strFromU8(files['word/document.xml'] ?? new Uint8Array());
  expect(body).not.toMatch(/<w:tbl|headerReference|footerReference|<w:drawing|<w:txbxContent/u);
  const paragraphs = [...body.matchAll(/<w:p>(.*?)<\/w:p>/gu)].map(([, inner = '']) => ({
    text: [...inner.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/gu)].map(([, t]) => t).join(''),
    heading: inner.includes('w:val="Heading1"'),
    bullet: inner.includes('<w:numPr>'),
  }));
  expect(paragraphs.filter((p) => p.heading).map((p) => p.text)).toEqual([
    'Summary',
    'Experience',
    'Projects',
    'Education',
    'Certifications',
    'Skills',
  ]);
  expect(paragraphs.filter((p) => p.bullet).map((p) => p.text)).toEqual([
    'Reduced the queue backlog 40% in one quarter on PostgreSQL',
    'Moved tile rendering to a queue.',
    'Spoke about queues at a regional conference.',
  ]);
  expect(paragraphs[0]?.text).toBe('Ada Example');
  const texts = paragraphs.map((p) => p.text);
  expect(texts.slice(texts.indexOf('Education'), texts.indexOf('Skills'))).toEqual([
    'Education',
    'Fernwick University',
    'BSc, Computer Science | Sep 2014 – Jun 2018',
    'Certifications',
    'Cloud Architect | Cloudco | 2023',
    'Kafka Developer | 2021',
  ]);
});

test('coverage scores found 1, unclear 0.5 and missing 0, offers a bank fact for a missing item and never for a gap', () => {
  const sections = ResumeDocument.resumeSections(lines, sources);
  const skills = ResumeSkills.skillsOf(sections, sources, []);
  const { items, score } = ResumeCoverage.coverageOf(
    {
      technologies: [
        { key: 'postgresql', name: 'PostgreSQL', count: 1, projectIds: ['p-queue'] },
        { key: 'kafka', name: 'Kafka', count: 1, projectIds: ['p-queue'] },
        { key: 'go', name: 'Go', count: 1, projectIds: ['p-maps'] },
        { key: 'rust', name: 'Rust', count: 0, projectIds: [] },
      ],
      strengths: [{ text: 'Has written on-call guides', factIds: ['f-guide'] }],
      gaps: ['The posting asks for Terraform. The bank names none.'],
    },
    sections,
    skills,
    sources.tree,
  );
  expect(items.map((item) => [item.label, item.status, item.offer?.number ?? null])).toEqual([
    ['PostgreSQL', 'found', null],
    ['Kafka', 'unclear', 3],
    ['Go', 'unclear', null],
    ['Rust', 'missing', null],
    ['Has written on-call guides', 'missing', 2],
    ['The posting asks for Terraform. The bank names none.', 'missing', null],
  ]);
  expect(items.find((item) => item.label === 'Rust')?.kind).toBe('gap');
  expect(score).toBeCloseTo(2 / 6);
});

const resumeOf = (id: string, count: number) => ({ id, lines: lines.slice(0, count) });

test('a resume for another posting at the same company is named, whatever the case or suffix', () => {
  const first = { id: 'a', company: 'Fernwick Maps' };
  const jobs = [first, { id: 'b', company: 'fernwick maps, Inc.' }, { id: 'c', company: 'Other' }];
  const named = ResumeCoverage.sameCompanyResumes(first, jobs, [
    resumeOf('b', 2),
    resumeOf('c', 1),
  ]);
  expect(named.map((other) => other.id)).toEqual(['b']);
  expect(ResumeCoverage.sameCompanyResumes(first, jobs, [resumeOf('b', 0)])).toEqual([]);
});

test('multi-entry and line-broken summaries collapse into one continuous paragraph across text, PDF, and DOCX exports', async () => {
  const multiLines: Resume['lines'] = [
    reworded('Summary', 'Platform engineer\nwho keeps queues fast.', []),
    reworded('Summary', 'I keep queues fast.', []),
    ...lines.slice(1),
  ];
  const multiDoc = ResumeDocument.resumeDocumentOf(
    sources.profile,
    ResumeDocument.resumeSections(multiLines, sources),
    [],
    sources.credentials,
  );
  expect(multiDoc.summary).toEqual([
    'Platform engineer who keeps queues fast. I keep queues fast.',
  ]);

  const legacyDoc = {
    ...multiDoc,
    summary: ['Platform engineer\nwho keeps queues fast.', 'I keep queues fast.'],
  };
  const plain = ResumeDocument.resumeText(legacyDoc);
  expect(plain).toContain(
    'SUMMARY\nPlatform engineer who keeps queues fast. I keep queues fast.\n\nEXPERIENCE',
  );

  const docxFiles = unzipSync(resumeDocx(legacyDoc));
  const body = strFromU8(docxFiles['word/document.xml'] ?? new Uint8Array());
  const paragraphs = [...body.matchAll(/<w:p>(.*?)<\/w:p>/gu)].map(([, inner = '']) =>
    [...inner.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/gu)].map(([, t]) => t).join(''),
  );
  const summaryAt = paragraphs.indexOf('Summary');
  expect(paragraphs.slice(summaryAt + 1, paragraphs.indexOf('Experience'))).toEqual([
    'Platform engineer who keeps queues fast. I keep queues fast.',
  ]);

  const { text: pdfText } = await extractText(
    await getDocumentProxy(new Uint8Array(resumePdf(legacyDoc))),
    { mergePages: true },
  );
  expect(pdfText).toContain('Platform engineer who keeps queues fast. I keep queues fast.');
});
