import { expect, test } from 'bun:test';

import * as ProseSlop from '@repo/jobs/contract/prose-slop';

test('reports distinct prose problems with instructions for a rewrite', () => {
  const text =
    "Not just a queue, but a seamless pipeline — I built it, highlighting the team's work. 🚀";
  const options = { surface: 'linkedin' } satisfies { surface: ProseSlop.ProseSurface };
  const problems = ProseSlop.proseSlopProblems(text, options);
  expect(problems).toHaveLength(5);
  for (const fix of [
    'comma or period',
    '🚀',
    'State the point directly',
    'highlighting',
    'seamless',
  ]) {
    expect(problems.some((problem) => problem.includes(fix))).toBe(true);
  }
  expect(ProseSlop.proseSlopProblem(text, options)).toBe(problems[0] ?? null);
});

test.each([
  'delving',
  'METICULOUSLY',
  'game-changer',
  'game changer',
  'paradigm shift',
  'STATE-OF-THE-ART',
  'proven track record',
  'north star',
  'mission-critical',
])('replaces %s with plain language', (term) => {
  expect(ProseSlop.proseSlopProblem(term, { surface: 'linkedin' })).toContain(`Replace “${term}”`);
});

test.each([
  ['serves as a testament', 'Remove the filler'],
  ['it’s worth noting', 'Remove the filler'],
  ['I hope this helps', 'Remove the filler'],
  ['I am excited to apply', 'Remove the filler'],
  ['not only cut latency but also reduced load', 'not only … but'],
  ['that isn’t just a queue, it’s a scheduler', "isn't just … it's"],
  ['it isn’t just a queue. It’s a scheduler.', "isn't just … it's"],
  ['the question isn’t load. It’s how to recover.', "the question isn't … it's"],
  ['more than just a queue', 'Drop the “more than just” construction'],
  ['Built a scheduler, reflecting the team’s commitment', 'Cut the trailing commentary'],
  ['serves as a hub', 'Replace “serves as”'],
])('flags %s in LinkedIn copy', (text, reason) => {
  expect(ProseSlop.proseSlopProblem(text, { surface: 'linkedin' })).toContain(reason);
});

test('exempts only the exact whole source term, phrase, or pictograph', () => {
  const options = {
    surface: 'hiring-manager-note',
    sources: ['DELVE, Harness, Slope and Elevate', 'The North Star project.', '🚀'],
  } satisfies { surface: ProseSlop.ProseSurface; sources: ReadonlyArray<string> };
  expect(
    ProseSlop.proseSlopProblem('I built Delve, Harness, Slope, Elevate and North Star 🚀', options),
  ).toBeNull();
  const problems = ProseSlop.proseSlopProblems(
    'Delved into Elevated, a paradigm shift ⚡',
    options,
  );
  expect(problems).toHaveLength(4);
  expect(
    ProseSlop.proseSlopProblem('Used Elevate', { ...options, sources: ['Elevated'] }),
  ).toContain('Replace “Elevate”');
  expect(ProseSlop.proseSlopProblem('Rescoped élevate and utilized_cache', options)).toBeNull();
  expect(
    ProseSlop.proseSlopProblem('Delve — Elevate', { ...options, sources: ['Delve — Elevate'] }),
  ).toContain('comma or period');
});

test.each([
  'Responsible for',
  'Worked on',
  'Tasked with',
  'Duties included',
  'Served as',
  'Acted as',
  'Functioned as',
])('refuses the resume bullet opener %s', (opener) => {
  expect(
    ProseSlop.proseSlopProblem(`  ${opener} reviewer`, { surface: 'resume-bullet' }),
  ).toContain(opener);
});

test('keeps sourced role phrasing and applies first person rules only to resumes', () => {
  expect(
    ProseSlop.proseSlopProblem('Served as reviewer', {
      surface: 'resume-bullet',
      sources: ['Served as the release reviewer.'],
    }),
  ).toBeNull();
  for (const surface of [
    'resume-bullet',
    'resume-summary',
  ] satisfies ReadonlyArray<ProseSlop.ProseSurface>) {
    for (const text of [
      "I'm an engineer",
      'I’ve shipped an API',
      'Built my first API',
      'We built a queue',
      'I shipped it',
    ]) {
      expect(ProseSlop.proseSlopProblem(text, { surface })).toContain('first-person');
    }
    expect(
      ProseSlop.proseSlopProblem('Engineer I working on I/O at ME Labs', { surface }),
    ).toBeNull();
  }
  expect(
    ProseSlop.proseSlopProblem('Plain writing drives clear work', { surface: 'resume-summary' }),
  ).toContain('Plain writing');
  expect(ProseSlop.proseSlopProblem('I built our queue', { surface: 'prep-answer' })).toBeNull();
});

test('allows date and award en dashes, technical mechanics, and ordinary negation', () => {
  const options = { surface: 'resume-bullet' } satisfies { surface: ProseSlop.ProseSurface };
  expect(
    ProseSlop.proseSlopProblems(
      '2024–2026: Built an Emmy–nominated service, enforcing OAuth, supporting 1M+ users, and managing multi-token cookies',
      options,
    ),
  ).toEqual([]);
  expect(
    ProseSlop.proseSlopProblem('Did not expose tokens, but logged failed requests.', options),
  ).toBeNull();
  expect(
    ProseSlop.proseSlopProblem('Used feature flags. Did not just deploy.', options),
  ).toBeNull();
  expect(ProseSlop.proseSlopProblem('Added robustify and a realmish command.', options)).toBeNull();
});

test('enforces outward-voice bans on claimed soft skills, weasel claims, colon reveals, and 3-adjective padding', () => {
  expect(
    ProseSlop.proseSlopProblem('I am a low-ego engineer and great communicator.', {
      surface: 'hiring-manager-note',
    }),
  ).toContain('Do not claim “low-ego”');
  expect(
    ProseSlop.proseSlopProblem('Studies show our queue is faster.', { surface: 'linkedin' }),
  ).toContain('vague attribution');
  expect(
    ProseSlop.proseSlopProblem('The best part: it runs on one box.', {
      surface: 'hiring-manager-note',
    }),
  ).toContain('dramatic colon reveal');
  expect(
    ProseSlop.proseSlopProblem('Built a fast, reliable, and scalable checkout service', {
      surface: 'resume-bullet',
    }),
  ).toContain('3-adjective padding');
  expect(
    ProseSlop.proseSlopProblem('Bar Savvy boasts 500+ users.', { surface: 'resume-summary' }),
  ).toContain('Replace “boasts”');
  expect(
    ProseSlop.proseSlopProblem('Built a fast, reliable, and scalable checkout service', {
      surface: 'resume-bullet',
      sources: ['Built a fast, reliable, and scalable checkout service.'],
    }),
  ).toBeNull();
});
