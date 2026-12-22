import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/job-add-screen';

const emptyDraft = { url: '', title: '', company: '', place: '', posting: '' };

test('reads a supported board posting without typed fields', () => {
  const result = Screen.manualJobInput({ ...emptyDraft, url: ' jobs.ashbyhq.com/fernwick/maps ' });
  expect(result.problem).toBe('');
  expect(result.input).toMatchObject({ read: true, url: 'https://jobs.ashbyhq.com/fernwick/maps' });
});

test('preserves typed fields for an unsupported URL', () => {
  const result = Screen.manualJobInput({
    ...emptyDraft,
    url: 'https://careers.example.org/jobs/1',
    title: ' Engineer ',
    place: ' Oslo ',
  });
  expect(result.problem).toBe('');
  expect(result.input).toMatchObject({ read: false, title: 'Engineer', place: 'Oslo' });
});

test('rejects a bad address and a blank manual posting', () => {
  expect(Screen.manualJobInput({ ...emptyDraft, url: 'not a web address' }).problem).toContain(
    'whole link',
  );
  expect(Screen.manualJobInput(emptyDraft).problem).toContain('title or the company');
});
