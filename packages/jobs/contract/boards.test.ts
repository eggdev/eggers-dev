import { expect, test } from 'bun:test';

import * as Boards from '@repo/jobs/contract/boards';

test('a link names its board on each supported provider, with or without https and a posting', () => {
  expect(Boards.boardOf('https://boards.greenhouse.io/fernwick')).toEqual({
    provider: 'greenhouse',
    name: 'fernwick',
    eu: false,
    postingId: '',
  });
  expect(Boards.boardOf('job-boards.greenhouse.io/fernwick/jobs/4012345')).toMatchObject({
    provider: 'greenhouse',
    name: 'fernwick',
    postingId: '4012345',
  });
  expect(Boards.boardOf('https://boards.greenhouse.io/embed/job_board?for=fernwick')).toMatchObject(
    {
      provider: 'greenhouse',
      name: 'fernwick',
    },
  );
  expect(
    Boards.boardOf('https://jobs.lever.co/ottermile/9f1c2a7e-0d3b-4c55-8e21-1a2b3c4d5e6f/apply'),
  ).toMatchObject({
    provider: 'lever',
    name: 'ottermile',
    postingId: '9f1c2a7e-0d3b-4c55-8e21-1a2b3c4d5e6f',
  });
  expect(Boards.boardOf('https://jobs.eu.lever.co/ottermile')).toMatchObject({
    provider: 'lever',
    eu: true,
  });
  expect(Boards.boardOf('https://jobs.ashbyhq.com/Brindle%20Labs')).toBeUndefined();
  expect(Boards.boardOf('https://www.jobs.ashbyhq.com/brindle-labs/')).toMatchObject({
    provider: 'ashby',
    name: 'brindle-labs',
    postingId: '',
  });
});

test('a link to another site, to a provider page that is not a board, or to no board is refused', () => {
  for (const link of [
    '',
    'https://example.com/careers',
    'https://greenhouse.io/fernwick',
    'https://boards.greenhouse.io/',
    'https://jobs.lever.co/../admin',
    'http://169.254.169.254/latest',
    'https://boards.greenhouse.io.evil.example/fernwick',
    'https://jobs.ashbyhq.com/a b',
  ]) {
    expect(Boards.boardOf(link)).toBeUndefined();
  }
});

test('the stored link of a board is the board page over https, and the key names the posting', () => {
  const board = Boards.boardOf('boards.greenhouse.io/Fernwick/jobs/77');
  expect(board && Boards.boardUrlOf(board)).toBe('https://job-boards.greenhouse.io/Fernwick');
  expect(board && Boards.postingKeyOf(board, '77')).toBe('greenhouse:fernwick:77');
  const eu = Boards.boardOf('jobs.eu.lever.co/ottermile');
  expect(eu && Boards.boardUrlOf(eu)).toBe('https://jobs.eu.lever.co/ottermile');
});

test('an unsupported link says which boards the studio reads', () => {
  expect(Boards.boardLinkProblem('https://example.com/jobs')).toBe(
    'This is not a job board the studio can read. Paste a link to a Greenhouse, Lever, Ashby or Workday job board.',
  );
  expect(Boards.boardLinkProblem('')).toBe('Paste the link to the job board.');
  expect(Boards.boardLinkProblem('jobs.lever.co/ottermile')).toBeUndefined();
});

test('an opening gives Jobs a readable posting on the same board and regional host', () => {
  for (const [url, id, suffix] of [
    ['https://job-boards.greenhouse.io/Fernwick', '77', '/jobs/77'],
    ['https://jobs.lever.co/fernwick', 'a-12', '/a-12'],
    ['https://jobs.eu.lever.co/fernwick', '_abc', '/_abc'],
    ['https://jobs.ashbyhq.com/Fernwick', '-abc', '/-abc'],
  ] as const) {
    const board = Boards.boardOf(url);
    if (!board) {
      throw new Error(`Unrecognized test board: ${url}`);
    }
    expect(Boards.postingUrlOf(board, id)).toBe(url + suffix);
    expect(Boards.boardOf(url + suffix)).toEqual({ ...board, postingId: id });
  }
  expect(Boards.boardOf('https://jobs.ashbyhq.com/Fernwick/..')).toBeUndefined();
});

test('each read problem has its plain sentence', () => {
  expect(Boards.problemSentences).toEqual({
    'no-answer': 'The job board did not answer.',
    gone: 'The job board link no longer exists.',
    unreadable: 'The job board sent something this studio cannot read.',
  });
});

test('a job link must be a web address', () => {
  expect(Boards.isWebAddress('https://careers.fernwick.example/jobs/12')).toBe(true);
  expect(Boards.isWebAddress(['javascript', 'alert(1)'].join(':'))).toBe(false);
  expect(Boards.isWebAddress('fernwick.example/jobs')).toBe(false);
});

test('Workday links identify the tenant, region, site and canonical posting path', () => {
  const url = 'https://brambleway.wd12.myworkdayjobs.com/ExternalCareers';
  const expected = {
    provider: 'workday',
    name: 'brambleway.wd12.ExternalCareers',
    eu: false,
  } as const;
  for (const locale of ['', '/en', '/en-US', '/fr-CA']) {
    const base = `https://BRAMBLEWAY.WD12.myworkdayjobs.com${locale}/ExternalCareers`;
    expect(Boards.boardOf(`${base}/?ref=search`)).toEqual({ ...expected, postingId: '' });
    for (const path of [
      '/job/New%20York/Developer_R42',
      '/details/Developer_R42',
      '/details/Oslo/Developer_R42',
    ]) {
      const board = Boards.boardOf(`${base}${path}?ref=search#top`);
      expect(board).toEqual({ ...expected, postingId: path });
      if (!board) {
        throw new Error('Expected a Workday board.');
      }
      expect(Boards.boardUrlOf(board)).toBe(url);
      expect(Boards.postingUrlOf(board, board.postingId)).toBe(url + path);
      expect(Boards.postingKeyOf(board, board.postingId)).toBe(`workday:${expected.name}:${path}`);
    }
  }
  expect(Boards.boardOf('brambleway.wd12.myworkdayjobs.com/IT/job/Oslo/Engineer_R1')).toMatchObject(
    {
      name: 'brambleway.wd12.IT',
      postingId: '/job/Oslo/Engineer_R1',
    },
  );
  const distinct = [
    'brambleway.wd12.myworkdayjobs.com/ExternalCareers/job/Oslo/Developer_R42',
    'brambleway.wd13.myworkdayjobs.com/ExternalCareers/job/Oslo/Developer_R42',
    'brambleway.wd12.myworkdayjobs.com/Students/job/Oslo/Developer_R42',
    'other.wd12.myworkdayjobs.com/ExternalCareers/job/Oslo/Developer_R42',
    'brambleway.wd12.myworkdayjobs.com/ExternalCareers/job/Oslo/Developer_R43',
  ].flatMap((link) => {
    const board = Boards.boardOf(link);
    return board ? [Boards.postingKeyOf(board, board.postingId)] : [];
  });
  expect(new Set(distinct).size).toBe(5);
});

test('Workday rejects untrusted hosts and malformed board or posting paths', () => {
  const host = 'https://brambleway.wd12.myworkdayjobs.com';
  for (const link of [
    'https://evil.myworkdayjobs.com.attacker.com/External',
    'https://brambleway.wd12.myworkdayjobs.com.attacker.com/External',
    'https://brambleway.myworkdayjobs.com/External',
    'https://brambleway.wd1234.myworkdayjobs.com/External',
    'https://www.brambleway.wd12.myworkdayjobs.com/External',
    'https://brambleway.wd12.myworkdayjobs.com:443/External',
    'https://user@brambleway.wd12.myworkdayjobs.com/External',
    `${host}/en-US/../External`,
    `${host}/en-US/Bad%20Site`,
    `${host}/External/job/../Role_R42`,
    `${host}/External/job/%2E%2E/Role_R42`,
    `${host}/External/job/%252E%252E/Role_R42`,
    `${host}/External/job/Oslo%2FElsewhere/Role_R42`,
    `${host}/External/job/Oslo%5CElsewhere/Role_R42`,
    `${host}/External/details/%00Role_R42`,
    `${host}/External/details/Role_%FF`,
    `${host}/External/details/${'a'.repeat(301)}`,
  ]) {
    expect(Boards.boardOf(link)).toBeUndefined();
  }
});
