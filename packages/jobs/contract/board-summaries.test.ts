import { expect, test } from 'bun:test';

import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';

const now = Date.parse('2026-12-10T12:00:00Z');

test('boardSummaryKeyOf normalizes case and Lever EU flag', () => {
  expect(boardSummaryKeyOf({ provider: 'ashby', eu: false, name: 'Linear' })).toBe('ashby:linear');
  expect(boardSummaryKeyOf({ provider: 'lever', eu: true, name: 'Acme' })).toBe('lever:eu:acme');
});

test('summarizeOpenings counts active SWE roles, excludes expired postings, and captures pay and workplaces', () => {
  const summary = summarizeOpenings(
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
  const cases = [
    {
      title: 'Intern, Backend Engineer',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Manager, Developer Experience',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Director, Site Reliability Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Software Engineer, Manufacturing Test Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Director of Engineering, Hardware Design',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Director, Engineering, Hardware Design',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Intern/Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Intern-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Intern/Mechanical Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Talent Acquisition Manager/Software Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Talent Acquisition Manager-Software Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Marketing Manager/Software Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Marketing Manager-Software Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Marketing Manager-Backend Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Finance Director-Software Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Senior/Frontend',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Staff-Backend',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Principal/Full Stack',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Lead Full-Stack Developer',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Lead Front-End Engineer',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Software Engineering Co-op',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Senior (Remote) Software Engineer',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Senior (L5) Backend Engineer',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Director of Engineering (Hardware Design)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Intern (Software Engineering) - Summer 2027',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Manager (Developer Experience), Remote',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Finance Director II-Software Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Marketing Manager II/Backend Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Technical Writer (Developer Tools)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Technical Writer (Developer Experience)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Technical Writer, Developer Tools',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'New Grad (Software Engineer)',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Summer Internship (Software Engineer)',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'New Grad (Mechanical Engineer)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Brand Strategist (Developer Tools)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Product Marketing (DevOps)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Talent Acquisition (SRE)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Brand Strategist (DevOps)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: '2027 New Grad (Software Engineer)',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Summer 2027 Internship (Software Engineer)',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: '2027 New Grad (Mechanical Engineer)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Product Marketing 2027 (DevOps)',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'New Grad 2027-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Summer Internship 2027/Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'New Grad 2027-Mechanical Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Summer Internship 2027/Finance Analyst-Software Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: '2027 New Grad-2027 Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'New Grad 2026-2027-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Finance Director 2027-Software Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Marketing Manager 2027/Backend Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Intern, Summer 2027, Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Intern-Fall-2027-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: '2027-New Grad-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Entry-Level 2027/Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Finance Director Remote-Software Engineer',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Intern-Remote, Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Manager/Director, Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Intern, Remote US-Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Intern Remote Software Engineering',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
    {
      title: 'Manager/Director (Hardware Engineering), DevOps',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Manager/Director (Hardware Engineering)/DevOps',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Intern (San Francisco) (Mechanical Engineering), Software Engineering',
      expectedSwe: 0,
      expectedNewestSweAt: '',
    },
    {
      title: 'Software Engineering Remote Intern',
      expectedSwe: 1,
      expectedNewestSweAt: '2026-12-08T10:00:00.000Z',
    },
  ];

  for (const item of cases) {
    const summary = summarizeOpenings(
      'ashby:fernwick',
      'https://jobs.ashbyhq.com/fernwick',
      [
        {
          title: item.title,
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: '2026-12-08T10:00:00Z',
        },
      ],
      '2026-12-10T12:00:00.000Z',
      now,
    );
    expect(summary.totalOpenings).toBe(1);
    expect(summary.sweOpenings).toBe(item.expectedSwe);
    expect(summary.newestSweAt).toBe(item.expectedNewestSweAt);
  }
});
