import { expect, test } from 'bun:test';

import type { Role } from '@repo/bank/contract/bank';
import { levelCheckOf, studioGapsOf, titleGapOf } from '@repo/jobs/service/level';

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
  const check = levelCheckOf(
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
    levelCheckOf({ title: 'Junior Developer', posting: '' }, [role('Staff Engineer')], now).verdict,
  ).toBe('over');
  expect(
    levelCheckOf({ title: 'Senior Engineer', posting: '' }, [role('Staff Engineer')], now).verdict,
  ).toBe('match');
});

test('with no level in the titles, the years decide, and the reason names the first month', () => {
  const check = levelCheckOf(
    { title: 'Software Engineer', posting: 'At least 10 years of experience building systems.' },
    [role('Software Engineer', '2022-06')],
    now,
  );
  expect(check.verdict).toBe('under');
  expect(check.gap).toContain('your roles in the bank start in 2022-06');
});

test('scope words raise a posting with no title level to Staff', () => {
  expect(
    levelCheckOf(
      { title: 'Software Engineer', posting: 'You will set technical direction across teams.' },
      [role('Senior Software Engineer')],
      now,
    ).verdict,
  ).toBe('under');
});

test('no verdict when the posting or the bank names no level', () => {
  expect(
    levelCheckOf({ title: 'Engineer', posting: 'Build maps.' }, [role('Engineer')], now),
  ).toEqual({
    verdict: '',
    gap: '',
  });
  expect(levelCheckOf({ title: 'Senior Engineer', posting: '' }, [], now).verdict).toBe('');
});

test('a title no role of the bank resembles is a missing title; a developer resembles an engineer', () => {
  const roles = [role('Senior Software Engineer')];
  expect(titleGapOf({ title: 'Product Designer, Growth' }, roles)).toBe(
    'No role in the bank has a title like Product Designer. A parser matches titles, so a recruiter may not find you for it.',
  );
  expect(titleGapOf({ title: 'Backend Developer' }, roles)).toBe('');
  expect(titleGapOf({ title: 'Product Designer' }, [])).toBe('');
});

test('the studio gaps come typed: the missing title, then the mismatched experience', () => {
  expect(
    studioGapsOf({ title: 'Principal Designer', posting: '' }, [role('Engineer II')], now),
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
