import { expect, test } from 'bun:test';

import * as ResumeClaims from '@repo/jobs/contract/resume-claims';

test('digits inside acronyms and technology names are not standalone amounts', () => {
  const sources = ['Wrote E2E tests for B2B apps on Kubernetes and Amazon S3.'];
  expect(ResumeClaims.claimProblem('Wrote B2B E2E tests on K8s and S3', sources)).toBeNull();
  expect(ResumeClaims.claimProblem('Added E2E tests', ['Added tests.'])).toContain('“E2E”');
  expect(ResumeClaims.claimProblem('Raised A$5M', ['Raised €5M from investors.'])).toContain(
    '“A$5m”',
  );
  expect(ResumeClaims.claimProblem('Raised US$5M', ['Raised €5M from investors.'])).toContain(
    '“US$5m”',
  );
  for (const amount of ['$5M', '40%', '2x', '80%', '12', '2', '3', '8']) {
    expect(ResumeClaims.claimProblem(`Improved by ${amount}`, sources)).toContain(
      `“${amount.toLowerCase()}”`,
    );
  }
});

test('slash-joined words must each be grounded unless the combination is already covered', () => {
  const sources = [
    'Built web and mobile apps in TypeScript and React.',
    'Added retry and quarantine to the deploy pipeline.',
  ];
  expect(
    ResumeClaims.claimProblem('Built web/mobile apps in TypeScript/React', sources),
  ).toBeNull();
  expect(ResumeClaims.claimProblem('Added retry/quarantine to CI/CD', sources)).toBeNull();
  expect(ResumeClaims.claimProblem('Built web/desktop apps', sources)).toContain('“web/desktop”');
  expect(ResumeClaims.claimProblem('Used retry/deduplication', sources)).toContain(
    '“retry/deduplication”',
  );
  expect(ResumeClaims.claimProblem('Used TypeScript/Angular', sources)).toContain('“Angular”');
});

test('lowercase architect and head may be verbs but titles still need a source', () => {
  const sources = ['Designed services and led the platform team.'];
  for (const line of [
    'Helped to architect the services',
    'Helped architect a new service',
    'Can architect our services',
    'Designed and architected services',
    'Will head the platform team',
  ]) {
    expect(ResumeClaims.claimProblem(line, sources)).toBeNull();
  }
  for (const [line, word] of [
    ['Systems Architect for services', 'Architect'],
    ['Cloud Architect for services', 'Architect'],
    ['Lead Architect for services', 'Architect'],
    ['Worked as an architect', 'architect'],
    ['Worked as architect for services', 'architect'],
    ['Promoted to head engineer', 'head'],
    ['Promoted to architect role', 'architect'],
    ['Moved to head platform engineering', 'head'],
    ['Served as engineer and architect across services', 'architect'],
    ['Joined as designer and architect leading services', 'architect'],
    ['Worked as designer and head coach', 'head'],
    ['Head of platform', 'Head'],
    ['Led reviews as head of platform', 'head'],
    ['Worked as a designer and architect', 'architect'],
    ['Worked as a designer and architect for the team', 'architect'],
    ['Worked as a co-founder', 'co-founder'],
  ] as const) {
    expect(ResumeClaims.claimProblem(line, sources)).toContain(`“${word}”`);
  }
});

test('nominated award credits never pass as won awards unless the sources state a win', () => {
  const nominated = [
    'Credited Software Engineer on the Sports Emmy–nominated Comet App (44th Annual Sports Emmys, Outstanding Digital Innovation).',
  ];
  for (const line of [
    'Built a Sports Emmy-winning mobile app',
    'Shipped an Emmy-winning Comet App',
    'Won the Sports Emmy for Comet App',
    'Winner of the Sports Emmy for Outstanding Digital Innovation',
  ]) {
    expect(ResumeClaims.claimProblem(line, nominated)).toBe(
      'The facts behind this line do not say this award was won.',
    );
  }
  expect(
    ResumeClaims.claimProblem(
      'Credited Software Engineer on the Sports Emmy–nominated Comet App',
      nominated,
    ),
  ).toBeNull();
  expect(
    ResumeClaims.claimProblem('Emmy-winning broadcast engine', [
      'Built an Emmy-winning broadcast engine.',
    ]),
  ).toBeNull();
});
