import { expect, test } from 'bun:test';

import {
  resumeDocumentOf,
  resumeSections,
  resumeText,
} from '@features/studio/components/resume-export';
import type { ResumeSources } from '@features/studio/components/resume-export';
import { resumeDocx } from '@features/studio/components/resume-export-docx';
import { resumePdf } from '@features/studio/components/resume-export-pdf';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import { emptyProfile } from '@repo/profile/contract/profile';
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

/** The sources with a side project of the owner's own, which started last. */
const withSide: ResumeSources = {
  technologies: [],
  profile: { ...emptyProfile(at), name: 'Ada Example' },
  credentials: { education: [], certifications: [] },
  tree: bankTree(
    [
      role('r-old', 'Engineer', 'Brindlewood Maps', '2018-02', '2020-12'),
      {
        ...role('r-side', 'Creator', 'Basketball', '2024-03'),
        kind: 'side',
        website: 'https://www.basketball.example',
      },
    ],
    [project('p-maps', 'r-old', 'Map tiles'), project('p-shot', 'r-side', 'Shot tracker')],
    [
      fact('f-tiles', 'p-maps', 'Moved tile rendering to a queue.'),
      fact('f-shot', 'p-shot', 'Built a shot tracker that 900 players use.'),
    ],
  ),
};

test('a side role goes under Projects with its part, link and dates, and never under Experience', async () => {
  const sideLines: Resume['lines'] = [
    { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
    { part: 'Result', text: 'Built a shot tracker that 900 players use.', factIds: ['f-shot'] },
  ];
  const sections = resumeSections(sideLines, withSide);
  expect(sections.roles.map(({ role: shown }) => shown.employer)).toEqual(['Brindlewood Maps']);
  expect(sections.projects.map(({ key, name, detail }) => [key, name, detail])).toEqual([
    ['r-side', 'Basketball', 'Creator | basketball.example | Mar 2024 – Present'],
  ]);
  const sideDocument = resumeDocumentOf(withSide.profile, sections, [], withSide.credentials);
  const text = resumeText(sideDocument);
  // With no school, certification or skill, Projects ends the resume.
  expect(text.slice(text.indexOf('PROJECTS'))).toBe(
    [
      'PROJECTS',
      'Basketball',
      'Creator | basketball.example | Mar 2024 – Present',
      '• Built a shot tracker that 900 players use.',
    ].join('\n'),
  );
  expect(text.slice(text.indexOf('EXPERIENCE'), text.indexOf('PROJECTS'))).not.toContain(
    'Basketball',
  );
  const pdf = await extractText(await getDocumentProxy(new Uint8Array(resumePdf(sideDocument))), {
    mergePages: true,
  });
  expect(pdf.text.indexOf('Creator | basketball.example')).toBeGreaterThan(
    pdf.text.indexOf('Projects'),
  );
  const body = strFromU8(
    unzipSync(resumeDocx(sideDocument))['word/document.xml'] ?? new Uint8Array(),
  );
  expect(body.indexOf('Creator | basketball.example')).toBeGreaterThan(body.indexOf('Projects'));
});

test('a bullet that cites a job fact first and a side project fact is never placed under Experience', () => {
  const mixed: Resume['lines'] = [
    { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles', 'f-shot'] },
    { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
  ];
  const sections = resumeSections(mixed, withSide);
  expect(
    sections.roles.flatMap(({ entries }) => entries.map((entry) => entry.line.factIds)),
  ).toEqual([['f-tiles']]);
  expect(sections.projects).toEqual([]);
});
