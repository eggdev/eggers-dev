import { afterAll, expect, test } from 'bun:test';

import {
  choose,
  advance,
  accessible,
  button,
  field,
  fieldWith,
  fill,
  heading,
  holds,
  onSecond,
  open,
  see,
  serverHead,
  serverText,
  submit,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';
import { defineGroup } from '@repo/sync/contract/groups';
import { record } from '@repo/sync/contract/record';
import { removeTypeFixtures, typeErrors } from '@repo/sync/testing/type-errors';

const roles = defineGroup('role');
const project = record('Project', {
  fields: { id: 'string', roleId: 'string', title: 'string' },
  groups: [roles.by('roleId')],
});

test('a builder returns the step as data, with the target it names', () => {
  expect(fill(fieldWith('Project title', 'Draft'), 'Final')).toEqual({
    do: 'fill',
    target: { kind: 'field', label: 'Project title', value: 'Draft' },
    text: 'Final',
  });
  expect(see(heading('General', 1), { within: 20_000 })).toEqual({
    do: 'see',
    target: { kind: 'heading', name: 'General', level: 1 },
    within: 20_000,
  });
  expect(submit(field('Email'))).toEqual({
    do: 'submit',
    target: { kind: 'field', label: 'Email' },
  });
  expect(choose(field('Stage'), 'Saved')).toEqual({
    do: 'choose',
    target: { kind: 'field', label: 'Stage' },
    option: 'Saved',
  });
  expect(button('Add')).toEqual({ kind: 'button', name: 'Add' });
  expect(text('Saved')).toEqual({ kind: 'text', text: 'Saved' });
});

test('advance is a clock step with the time to move, in milliseconds', () => {
  expect(advance(30_000)).toEqual({ do: 'advance', ms: 30_000 });
});

test('onSecond and webOnly add their field and leave the step as it was', () => {
  const step = open('/');
  expect(onSecond(step)).toEqual({ do: 'open', path: '/', on: 'second' });
  expect(webOnly(accessible('home'), 'axe reads a web page')).toEqual({
    do: 'accessible',
    name: 'home',
    only: 'web',
    why: 'axe reads a web page',
  });
  expect(step).toEqual({ do: 'open', path: '/' });
});

test('serverHead names the path and the head, and runs on web only with its reason', () => {
  expect(serverHead('/', { robots: 'noindex', canonical: null })).toEqual({
    do: 'server-head',
    path: '/',
    head: { robots: 'noindex', canonical: null },
    only: 'web',
    why: 'a device app has no server HTML',
  });
});

test('holds gives the model name of the record and the field it checks', () => {
  expect(holds(project, 'title', ['Draft', 'Final'])).toEqual({
    do: 'holds',
    model: 'Project',
    field: 'title',
    values: ['Draft', 'Final'],
  });
});

afterAll(removeTypeFixtures);

test('a holds field that the record lacks does not compile', async () => {
  const source = `import { defineGroup } from '@repo/sync/contract/groups';
import { record } from '@repo/sync/contract/record';
import { holds } from '@repo/journeys/testing/steps';

const roles = defineGroup('role');
const project = record('Project', {
  fields: { id: 'string', roleId: 'string', title: 'string' },
  groups: [roles.by('roleId')],
});
export const goodField = holds(project, 'title', []);
export const missingField = holds(project, 'nope', []);
`;
  const errors = await typeErrors(source);
  const lineOf = (needle: string) =>
    source.split('\n').findIndex((line) => line.includes(needle)) + 1;
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(`fixture.ts(${lineOf('missingField')},`);
});

test('serverText names the path, the texts to hold and to lack, and runs on web only', () => {
  expect(
    serverText('/public/bank', { api: true, holds: ['Shipped.'], lacks: ['Kept quiet.'] }),
  ).toEqual({
    do: 'server-text',
    path: '/public/bank',
    api: true,
    holds: ['Shipped.'],
    lacks: ['Kept quiet.'],
    only: 'web',
    why: 'a device app has no server response to read',
  });
  expect(serverText('/', { lacks: ['Kept quiet.'] })).toMatchObject({ api: false, holds: [] });
});
