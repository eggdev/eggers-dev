import { afterAll, expect, test } from 'bun:test';

import * as Steps from '@repo/journeys/testing/steps';
import * as Groups from '@repo/sync/contract/groups';
import * as ContractRecord from '@repo/sync/contract/record';
import * as TypeErrors from '@repo/sync/testing/type-errors';

const spaces = Groups.defineGroup('space');
const note = ContractRecord.record('Note', {
  fields: { id: 'string', spaceId: 'string', title: 'string' },
  groups: [spaces.by('spaceId')],
});

test('a builder returns the step as data, with the target it names', () => {
  expect(Steps.fill(Steps.fieldWith('Note title', 'Draft'), 'Final')).toEqual({
    do: 'fill',
    target: { kind: 'field', label: 'Note title', value: 'Draft' },
    text: 'Final',
  });
  expect(Steps.choose(Steps.field('Stage'), 'Applied')).toEqual({
    do: 'choose',
    target: { kind: 'field', label: 'Stage' },
    option: 'Applied',
  });
  expect(Steps.see(Steps.heading('General', 1), { within: 20_000 })).toEqual({
    do: 'see',
    target: { kind: 'heading', name: 'General', level: 1 },
    within: 20_000,
  });
  expect(Steps.submit(Steps.field('Email'))).toEqual({
    do: 'submit',
    target: { kind: 'field', label: 'Email' },
  });
  expect(Steps.button('Add')).toEqual({ kind: 'button', name: 'Add' });
  expect(Steps.link('Go home')).toEqual({ kind: 'link', name: 'Go home' });
  expect(Steps.text('Saved')).toEqual({ kind: 'text', text: 'Saved' });
});

test('advance is a clock step with the time to move, in milliseconds', () => {
  expect(Steps.advance(30_000)).toEqual({ do: 'advance', ms: 30_000 });
});

test('onSecond and webOnly add their field and leave the step as it was', () => {
  const step = Steps.open('/');
  expect(Steps.onSecond(step)).toEqual({ do: 'open', path: '/', on: 'second' });
  expect(Steps.webOnly(Steps.accessible('home'), 'axe reads a web page')).toEqual({
    do: 'accessible',
    name: 'home',
    only: 'web',
    why: 'axe reads a web page',
  });
  expect(step).toEqual({ do: 'open', path: '/' });
});

test('serverHead and serverText produce web-only server checks', () => {
  expect(Steps.serverHead('/', { status: 200, title: 'Ada' })).toEqual({
    do: 'server-head',
    path: '/',
    head: { status: 200, title: 'Ada' },
    only: 'web',
    why: 'a device app has no server HTML',
  });
  expect(Steps.serverText('/public/bank', { api: true, holds: ['ok'], lacks: ['secret'] })).toEqual(
    {
      do: 'server-text',
      path: '/public/bank',
      api: true,
      holds: ['ok'],
      lacks: ['secret'],
      only: 'web',
      why: 'a device app has no server response to read',
    },
  );
});

test('holds gives the model name of the record and the field it checks', () => {
  expect(Steps.holds(note, 'title', ['Draft', 'Final'])).toEqual({
    do: 'holds',
    model: 'Note',
    field: 'title',
    values: ['Draft', 'Final'],
  });
});

afterAll(TypeErrors.removeTypeFixtures);

test('a holds field the record lacks does not compile', async () => {
  const source = `import { defineGroup } from '@repo/sync/contract/groups';
import { record } from '@repo/sync/contract/record';
import { holds } from '@repo/journeys/testing/steps';
const spaces = defineGroup('space');
const note = record('Note', {
  fields: { id: 'string', spaceId: 'string', title: 'string' },
  groups: [spaces.by('spaceId')],
});
holds(note, 'nope', []);
`;
  const errors = await TypeErrors.typeErrors(source);
  expect(errors.length).toBeGreaterThan(0);
});
