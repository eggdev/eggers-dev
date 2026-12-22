import { expect, test } from 'bun:test';

import * as ImportRoute from '@repo/bank/contract/import-route';

test('parseGithubRepo accepts owner/repo slugs and GitHub URLs', () => {
  expect(ImportRoute.parseGithubRepo('eggdev/eggers-dev')).toEqual({
    owner: 'eggdev',
    repo: 'eggers-dev',
  });
  expect(ImportRoute.parseGithubRepo('https://github.com/eggdev/eggers-dev')).toEqual({
    owner: 'eggdev',
    repo: 'eggers-dev',
  });
  expect(ImportRoute.parseGithubRepo('https://github.com/eggdev/eggers-dev.git')).toEqual({
    owner: 'eggdev',
    repo: 'eggers-dev',
  });
  expect(
    ImportRoute.parseGithubRepo('https://www.github.com/eggdev/eggers-dev/tree/main/packages'),
  ).toEqual({
    owner: 'eggdev',
    repo: 'eggers-dev',
  });
  expect(ImportRoute.parseGithubRepo('github.com/blockmen-group/bar-savvy-web/')).toEqual({
    owner: 'blockmen-group',
    repo: 'bar-savvy-web',
  });
});

test('parseGithubRepo rejects non-GitHub hosts, credentials, traversal and malformed slugs', () => {
  for (const bad of [
    '',
    '   ',
    'eggdev',
    'eggdev/eggers-dev/extra',
    'https://gitlab.com/eggdev/eggers-dev',
    'https://user:pass@github.com/eggdev/eggers-dev',
    'https://evil.example/github.com/eggdev/eggers-dev',
    'eggdev/..',
    'eggdev/.',
    '-badowner/repo',
    'owner/repo with space',
    'ftp://github.com/eggdev/eggers-dev',
  ]) {
    expect(ImportRoute.parseGithubRepo(bad)).toBeUndefined();
  }
});
