import { expect, test } from 'bun:test';

import type { Role } from '@repo/bank/contract/bank';
import * as Level from '@repo/jobs/service/level';

const now = new Date(Date.UTC(2026, 11, 1));

const role = (title: string, start = '2019-03', end = ''): Role => ({
  id: title,
  employer: 'Quillfeather Systems',
  title,
  start,
  end,
  website: '',
  private: false,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
});

test('a posting a level above the bank is "under", with the posting years and the bank title', () => {
  const check = Level.levelCheckOf(
    { title: 'Staff Engineer, Maps', posting: 'You have 8+ years of backend experience.' },
    [role('Senior Engineer'), role('Engineer', '2016-01', '2019-02')],
    now,
  );
  expect(check).toEqual({
    verdict: 'under',
    gap: 'The posting asks for a Staff level with 8+ years of experience, and your highest title in the bank is Senior Engineer. Show work at that level, or aim a level lower.',
  });
});

test('a posting two levels below is "over", and one level below matches', () => {
  expect(
    Level.levelCheckOf({ title: 'Junior Developer', posting: '' }, [role('Staff Engineer')], now)
      .verdict,
  ).toBe('over');
  expect(
    Level.levelCheckOf({ title: 'Senior Engineer', posting: '' }, [role('Staff Engineer')], now)
      .verdict,
  ).toBe('match');
});

test('with no level in the titles, the years decide, and the reason names the first month', () => {
  const check = Level.levelCheckOf(
    { title: 'Software Engineer', posting: 'At least 10 years of experience building systems.' },
    [role('Software Engineer', '2022-06')],
    now,
  );
  expect(check.verdict).toBe('under');
  expect(check.gap).toContain('your roles in the bank start in 2022-06');
});

test('scope words raise a posting with no title level to Staff', () => {
  expect(
    Level.levelCheckOf(
      { title: 'Software Engineer', posting: 'You will set technical direction across teams.' },
      [role('Senior Software Engineer')],
      now,
    ).verdict,
  ).toBe('under');
});

test('no verdict when the posting or the bank names no level', () => {
  expect(
    Level.levelCheckOf({ title: 'Engineer', posting: 'Build maps.' }, [role('Engineer')], now),
  ).toEqual({
    verdict: '',
    gap: '',
  });
  expect(Level.levelCheckOf({ title: 'Senior Engineer', posting: '' }, [], now).verdict).toBe('');
});

test('a title no role of the bank resembles is a missing title; a developer resembles an engineer', () => {
  const roles = [role('Senior Software Engineer')];
  expect(Level.titleGapOf({ title: 'Product Designer, Growth' }, roles)).toBe(
    'No role in the bank has a title like Product Designer. A parser matches titles, so a recruiter may not find you for it.',
  );
  expect(Level.titleGapOf({ title: 'Backend Developer' }, roles)).toBe('');
  expect(Level.titleGapOf({ title: 'Product Designer' }, [])).toBe('');
  // Hyphenated titles keep their role words rather than splitting on unspaced ASCII '-'.
  expect(Level.titleGapOf({ title: 'Mid-Level Product Designer' }, roles)).toContain(
    'Mid-Level Product Designer',
  );
  expect(Level.titleGapOf({ title: 'Front-End Product Designer' }, roles)).toContain(
    'Front-End Product Designer',
  );
  expect(Level.titleGapOf({ title: 'Co-Founder' }, roles)).toContain('Co-Founder');
  expect(Level.titleGapOf({ title: 'Senior Software Engineer - Payments' }, roles)).toBe('');
});

test('the studio gaps come typed: the missing title, then the mismatched experience', () => {
  expect(
    Level.studioGapsOf({ title: 'Principal Designer', posting: '' }, [role('Engineer II')], now),
  ).toEqual({
    level: 'under',
    gaps: [
      {
        type: 'title',
        text: 'No role in the bank has a title like Principal Designer. A parser matches titles, so a recruiter may not find you for it.',
      },
      {
        type: 'experience',
        text: 'The posting asks for a Principal level, and your highest title in the bank is Engineer II. Show work at that level, or aim a level lower.',
      },
    ],
  });
});

test('a side role counts for no level, no years and no title', () => {
  const side: Role = { ...role('Principal Creator', '2005-01'), id: 'side', kind: 'side' };
  // Only the job's title gives the level: the side role's "Principal" does not.
  expect(
    Level.levelCheckOf(
      { title: 'Staff Engineer', posting: '' },
      [role('Senior Engineer'), side],
      now,
    ),
  ).toMatchObject({ verdict: 'under' });
  // With no titled job, the years start at the first job, not at the side role's 2005.
  expect(
    Level.levelCheckOf(
      { title: 'Developer', posting: 'You have 10+ years of experience.' },
      [role('Coder', '2019-03'), side],
      now,
    ).gap,
  ).toBe(
    'The posting asks for a Staff level with 10+ years of experience, and your roles in the bank start in 2019-03. Show work at that level, or aim a level lower.',
  );
  // A bank of side roles only says no level, and no title gap.
  expect(Level.studioGapsOf({ title: 'Product Designer', posting: '' }, [side], now)).toEqual({
    level: '',
    gaps: [],
  });
  // A side role's title never stands in for a job title.
  const designer: Role = { ...role('Product Designer'), id: 'side-2', kind: 'side' };
  expect(
    Level.titleGapOf({ title: 'Product Designer' }, [role('Software Engineer'), designer]),
  ).toBe(
    'No role in the bank has a title like Product Designer. A parser matches titles, so a recruiter may not find you for it.',
  );
});
