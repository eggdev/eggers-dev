import { expect, test } from 'bun:test';

import * as BoardSummaries from '@repo/jobs/contract/board-summaries';

const now = Date.parse('2026-12-10T12:00:00Z');

test('boardSummaryKeyOf normalizes case and Lever EU flag', () => {
  expect(BoardSummaries.boardSummaryKeyOf({ provider: 'ashby', eu: false, name: 'Linear' })).toBe(
    'ashby:linear',
  );
  expect(BoardSummaries.boardSummaryKeyOf({ provider: 'lever', eu: true, name: 'Acme' })).toBe(
    'lever:eu:acme',
  );
});

test('summarizeOpenings counts active SWE roles, excludes expired postings, and captures pay and workplaces', () => {
  const summary = BoardSummaries.summarizeOpenings(
    'ashby:fernwick',
    'https://jobs.ashbyhq.com/fernwick',
    [
      {
        title: 'Senior Software Engineer',
        department: 'Engineering',
        workplace: 'Remote',
        postedAt: '2026-12-08T10:00:00Z',
        pay: '$190k–$230k',
      },
      {
        title: 'Product Designer',
        department: 'Design',
        workplace: 'Hybrid',
        postedAt: '2026-12-09T10:00:00Z',
        pay: '$160k',
      },
      {
        title: 'Closed Staff Engineer',
        department: 'Engineering',
        workplace: 'On-site',
        postedAt: '2026-12-09T12:00:00Z',
        closesAt: '2026-12-09T15:00:00Z',
      },
    ],
    '2026-12-10T12:00:00.000Z',
    now,
  );
  expect(summary).toEqual({
    id: 'ashby:fernwick',
    boardUrl: 'https://jobs.ashbyhq.com/fernwick',
    totalOpenings: 2,
    sweOpenings: 1,
    newestPostedAt: '2026-12-09T10:00:00.000Z',
    newestSweAt: '2026-12-08T10:00:00.000Z',
    workplaces: ['Remote', 'Hybrid'],
    paySummary: '$190k–$230k',
    checkedAt: '2026-12-10T12:00:00.000Z',
  });
});

test('summarizeOpenings classifies standalone role prefixes and hardware/domain qualifiers accurately', () => {
  const cases: [title: string, expectedSwe: 0 | 1][] = [
    ['Intern, Backend Engineer', 1],
    ['Manager, Developer Experience', 1],
    ['Director, Site Reliability Engineering', 1],
    ['Software Engineer, Manufacturing Test Engineering', 1],
    ['Director of Engineering, Hardware Design', 0],
    ['Director, Engineering, Hardware Design', 0],
    ['Intern/Software Engineering', 1],
    ['Intern-Software Engineering', 1],
    ['Intern/Mechanical Engineering', 0],
    ['Talent Acquisition Manager/Software Engineering', 0],
    ['Talent Acquisition Manager-Software Engineering', 0],
    ['Marketing Manager/Software Engineering', 0],
    ['Marketing Manager-Software Engineering', 0],
    ['Marketing Manager-Backend Engineer', 0],
    ['Finance Director-Software Engineer', 0],
    ['Senior/Frontend', 1],
    ['Staff-Backend', 1],
    ['Principal/Full Stack', 1],
    ['Lead Full-Stack Developer', 1],
    ['Lead Front-End Engineer', 1],
    ['Software Engineering Co-op', 1],
    ['Senior (Remote) Software Engineer', 1],
    ['Senior (L5) Backend Engineer', 1],
    ['Director of Engineering (Hardware Design)', 0],
    ['Intern (Software Engineering) - Summer 2027', 1],
    ['Manager (Developer Experience), Remote', 1],
    ['Finance Director II-Software Engineer', 0],
    ['Marketing Manager II/Backend Engineer', 0],
    ['Technical Writer (Developer Tools)', 0],
    ['Technical Writer (Developer Experience)', 0],
    ['Technical Writer, Developer Tools', 0],
    ['New Grad (Software Engineer)', 1],
    ['Summer Internship (Software Engineer)', 1],
    ['New Grad (Mechanical Engineer)', 0],
    ['Brand Strategist (Developer Tools)', 0],
    ['Product Marketing (DevOps)', 0],
    ['Talent Acquisition (SRE)', 0],
    ['Brand Strategist (DevOps)', 0],
    ['2027 New Grad (Software Engineer)', 1],
    ['Summer 2027 Internship (Software Engineer)', 1],
    ['2027 New Grad (Mechanical Engineer)', 0],
    ['Product Marketing 2027 (DevOps)', 0],
    ['New Grad 2027-Software Engineering', 1],
    ['Summer Internship 2027/Software Engineering', 1],
    ['New Grad 2027-Mechanical Engineering', 0],
    ['Summer Internship 2027/Finance Analyst-Software Engineer', 0],
    ['2027 New Grad-2027 Software Engineering', 1],
    ['New Grad 2026-2027-Software Engineering', 1],
    ['Finance Director 2027-Software Engineer', 0],
    ['Marketing Manager 2027/Backend Engineer', 0],
    ['Intern, Summer 2027, Software Engineering', 1],
    ['Intern-Fall-2027-Software Engineering', 1],
    ['2027-New Grad-Software Engineering', 1],
    ['Entry-Level 2027/Software Engineering', 1],
    ['Finance Director Remote-Software Engineer', 0],
    ['Intern-Remote, Software Engineering', 1],
    ['Manager/Director, Software Engineering', 1],
    ['Intern, Remote US-Software Engineering', 1],
    ['Intern Remote Software Engineering', 1],
    ['Manager/Director (Hardware Engineering), DevOps', 0],
    ['Manager/Director (Hardware Engineering)/DevOps', 0],
    ['Intern (San Francisco) (Mechanical Engineering), Software Engineering', 0],
    ['Software Engineering Remote Intern', 1],
    ['Software Engineering Team Lead', 1],
    ['AI Research Scientist', 1],
    ['Mechanical Engineering Team Lead', 0],
    ['Research Scientist, Machine Learning', 1],
    ['Research Scientist, Biology', 0],
    ['Member of Technical Staff', 1],
    ['Research Intern, Machine Learning', 1],
    ['Research Intern, Biology', 0],
  ];

  for (const [title, expectedSwe] of cases) {
    const summary = BoardSummaries.summarizeOpenings(
      'ashby:fernwick',
      'https://jobs.ashbyhq.com/fernwick',
      [
        {
          title,
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: '2026-12-08T10:00:00Z',
        },
      ],
      '2026-12-10T12:00:00.000Z',
      now,
    );
    expect(summary.totalOpenings).toBe(1);
    expect(summary.sweOpenings).toBe(expectedSwe);
    expect(summary.newestSweAt).toBe(expectedSwe ? '2026-12-08T10:00:00.000Z' : '');
  }
});

test('summarizeOpenings counts Research Intern, Machine Learning toward SWE openings and newestSweAt', () => {
  const summary = BoardSummaries.summarizeOpenings(
    'ashby:onepot',
    'https://jobs.ashbyhq.com/onepot',
    [
      {
        title: 'Research Scientist, Machine Learning',
        department: 'Research',
        workplace: 'Hybrid',
        postedAt: '2026-08-07T00:00:00Z',
      },
      {
        title: 'Research Intern, Machine Learning',
        department: 'Research',
        workplace: 'Hybrid',
        postedAt: '2026-11-03T03:21:18.900Z',
      },
      {
        title: 'Research Scientist, Biology',
        department: 'Research',
        workplace: 'On-site',
        postedAt: '2026-11-10T00:00:00Z',
      },
    ],
    '2026-12-10T12:00:00.000Z',
    now,
  );
  expect(summary.totalOpenings).toBe(3);
  expect(summary.sweOpenings).toBe(2);
  expect(summary.newestSweAt).toBe('2026-11-03T03:21:18.900Z');
});

test('summarizeOpenings ignores future postedAt timestamps when computing newest dates', () => {
  const summary = BoardSummaries.summarizeOpenings(
    'ashby:fernwick',
    'https://jobs.ashbyhq.com/fernwick',
    [
      {
        title: 'Backend Engineer',
        department: 'Engineering',
        workplace: 'Remote',
        postedAt: '2026-12-09T12:00:00.000Z',
      },
      {
        title: 'Future Glitch Engineer',
        department: 'Engineering',
        workplace: 'Remote',
        postedAt: '2026-12-11T12:00:00.000Z',
      },
    ],
    '2026-12-10T12:00:00.000Z',
    now,
  );
  expect(summary.totalOpenings).toBe(2);
  expect(summary.sweOpenings).toBe(2);
  expect(summary.newestPostedAt).toBe('2026-12-09T12:00:00.000Z');
  expect(summary.newestSweAt).toBe('2026-12-09T12:00:00.000Z');
});
