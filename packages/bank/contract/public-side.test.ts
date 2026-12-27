import { expect, test } from 'bun:test';

import * as PublicBank from '@repo/bank/contract/public';
import * as Fixtures from '@repo/bank/testing/public';
import * as ContractFields from '@repo/sync/contract/fields';

test('a side role goes to the side projects, apart from the work history, and a private one stays off', () => {
  const bank = PublicBank.publicBankOf(
    [
      Fixtures.role('r1', { employer: 'NBA' }),
      Fixtures.role('s1', {
        kind: 'side',
        employer: 'Basketball',
        title: 'Creator',
        website: 'https://basketball.example',
        start: '2024-03',
        legalName: 'Basketball Labs LLC',
        standardTitle: 'Founder',
        location: 'Oslo, Norway',
      }),
      Fixtures.role('s2', { kind: 'side', employer: 'Secret app', private: true }),
    ],
    [
      Fixtures.project('p1', 's1', { name: 'Shot tracker' }),
      Fixtures.project('p2', 's2'),
      Fixtures.project('p3', 'r1'),
    ],
    [Fixtures.fact('f1', 'p1', { text: 'Tracks 40 shots a minute.' }), Fixtures.fact('f2', 'p2')],
  );
  expect(bank.roles.map((item) => item.employer)).toEqual(['NBA']);
  expect(bank.sideProjects).toEqual([
    {
      employer: 'Basketball',
      website: 'https://basketball.example',
      title: 'Creator',
      start: '2024-03',
      end: '',
      projects: [
        expect.objectContaining({ name: 'Shot tracker', facts: ['Tracks 40 shots a minute.'] }),
      ],
    },
  ]);
  // A side project carries no field that only an employer has, even one the owner filled before.
  for (const word of [
    'legalName',
    'standardTitle',
    'location',
    'Basketball Labs',
    'Founder',
    'Oslo',
  ]) {
    expect(Fixtures.textOf(bank.sideProjects)).not.toContain(word);
  }
  expect(Fixtures.textOf(bank)).not.toContain('Secret app');
  expect(Fixtures.textOf(bank)).not.toContain('Fact f2');
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
  // A public bank from before side projects has none, and still matches.
  const { sideProjects: _, ...older } = bank;
  expect(ContractFields.matches(PublicBank.publicBankFields, older)).toBe(true);
});
