import { expect, test } from 'bun:test';

import {
  editProblem,
  fieldProblem,
  linkProblem,
  publicProfileOf,
  webAddress,
} from '@repo/profile/contract/checks';
import { emptyProfile } from '@repo/profile/contract/profile';

const at = '2026-11-21T12:00:00.000Z';

test('an email, a phone number and a link each say how to fix a value they do not take', () => {
  expect(fieldProblem('email', 'robin.vale@example.com')).toBeUndefined();
  expect(fieldProblem('email', 'robin.vale')).toBe(
    'Enter an email address such as name@example.com.',
  );
  expect(fieldProblem('phone', '+351 210 000 000')).toBeUndefined();
  expect(fieldProblem('phone', 'call me')).toContain('at least 7 digits');
  expect(fieldProblem('phone', '12 34')).toContain('at least 7 digits');
  expect(linkProblem({ label: 'Site', url: 'not a link' })).toBe(
    'Enter a web address such as https://example.com.',
  );
  expect(linkProblem({ label: 'Site', url: '' })).toContain('Add the web address');
});

test('an empty field and an empty link are valid: they stay off the public page', () => {
  expect(fieldProblem('email', '  ')).toBeUndefined();
  expect(fieldProblem('phone', '')).toBeUndefined();
  expect(linkProblem({ label: '', url: ' ' })).toBeUndefined();
  expect(editProblem({ name: '', email: '', links: [] })).toBeUndefined();
});

test('a web address gets https in front when the owner leaves the scheme out', () => {
  expect(webAddress('example.com/robin')).toBe('https://example.com/robin');
  expect(webAddress('http://example.com')).toBe('http://example.com');
  expect(webAddress('mailto:robin@example.com')).toBeUndefined();
  expect(webAddress('localhost')).toBeUndefined();
});

test('an edit names its first problem, and a field it leaves out is not checked', () => {
  expect(editProblem({ headline: 'Engineer' })).toBeUndefined();
  expect(editProblem({ email: 'nope' })).toContain('email address');
  expect(editProblem({ links: [{ label: 'A', url: 'bad link' }] })).toContain('web address');
  expect(editProblem({ name: 'x'.repeat(121) })).toBe('Use at most 120 characters.');
});

test('the public form holds only what a visitor may see: no voice, no ID, no time', () => {
  const profile = {
    ...emptyProfile(at),
    name: '  Robin Vale ',
    headline: 'Backend engineer',
    pitch: 'I make payments boring.',
    voice: 'Short sentences, no jargon.',
    email: 'robin.vale@example.com',
    phone: 'not a number',
    links: [
      { label: '', url: 'example.com/robin/' },
      { label: 'Code', url: 'https://code.example.com/rvale' },
      { label: 'Broken', url: 'not a link' },
    ],
  };
  const shown = publicProfileOf(profile);
  expect(shown).toEqual({
    name: 'Robin Vale',
    headline: 'Backend engineer',
    pitch: 'I make payments boring.',
    email: 'robin.vale@example.com',
    phone: '',
    place: '',
    links: [
      { label: 'example.com/robin', url: 'https://example.com/robin/' },
      { label: 'Code', url: 'https://code.example.com/rvale' },
    ],
    updatedAt: at,
  });
  expect(JSON.stringify(shown)).not.toContain('jargon');
  expect(Object.keys(shown)).not.toContain('voice');
});
