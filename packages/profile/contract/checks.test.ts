import { expect, test } from 'bun:test';

import {
  editProblem,
  fieldProblem,
  linkProblem,
  previewImageAddress,
  publicProfileOf,
  webAddress,
} from '@repo/profile/contract/checks';
import { emptyProfile, profileRecord, searchSettingsOf } from '@repo/profile/contract/profile';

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

test('the preview image takes an https web address only, and adds https when the scheme is left out', () => {
  expect(fieldProblem('previewImage', 'https://example.com/robin.jpg')).toBeUndefined();
  expect(previewImageAddress('example.com/robin.jpg')).toBe('https://example.com/robin.jpg');
  expect(fieldProblem('previewImage', 'http://example.com/robin.jpg')).toBe(
    'Use an address that starts with https://.',
  );
  expect(previewImageAddress('http://example.com/robin.jpg')).toBeUndefined();
  expect(fieldProblem('previewImage', 'a photo of me')).toContain('web address of an image');
  expect(fieldProblem('previewImage', 'ftp://example.com/robin.jpg')).toContain(
    'web address of an image',
  );
  expect(fieldProblem('previewImage', '')).toBeUndefined();
});

test('the search title and the search description are optional, with their own limits', () => {
  expect(editProblem({ searchTitle: '', searchDescription: '' })).toBeUndefined();
  expect(editProblem({ searchTitle: 'x'.repeat(120) })).toBeUndefined();
  expect(editProblem({ searchTitle: 'x'.repeat(121) })).toBe('Use at most 120 characters.');
  expect(editProblem({ searchDescription: 'x'.repeat(321) })).toBe('Use at most 320 characters.');
  expect(editProblem({ previewImage: 'http://example.com/a.png' })).toContain('https://');
  expect(editProblem({ showInSearch: false })).toBeUndefined();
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
    howIWork: '  Write tests first so edge cases stay boring.  ',
    voice: 'Short sentences, no jargon.',
    email: 'robin.vale@example.com',
    phone: 'not a number',
    links: [
      { label: '', url: 'example.com/robin/' },
      { label: 'Code', url: 'https://code.example.com/rvale' },
      { label: 'Broken', url: 'not a link' },
    ],
    searchTitle: ' Robin Vale, payments engineer ',
    searchDescription: 'Payments that never drop.',
    previewImage: 'images.example.com/robin.png',
    showInSearch: false,
  };
  const shown = publicProfileOf(profile);
  expect(shown).toEqual({
    name: 'Robin Vale',
    headline: 'Backend engineer',
    pitch: 'I make payments boring.',
    howIWork: 'Write tests first so edge cases stay boring.',
    email: 'robin.vale@example.com',
    phone: '',
    place: '',
    links: [
      { label: 'example.com/robin', url: 'https://example.com/robin/' },
      { label: 'Code', url: 'https://code.example.com/rvale' },
    ],
    searchTitle: 'Robin Vale, payments engineer',
    searchDescription: 'Payments that never drop.',
    previewImage: 'https://images.example.com/robin.png',
    showInSearch: false,
    updatedAt: at,
  });
  expect(JSON.stringify(shown)).not.toContain('jargon');
  expect(Object.keys(shown)).not.toContain('voice');
});

test('the public form leaves out a preview image that is not an https address', () => {
  const profile = { ...emptyProfile(at), previewImage: 'http://images.example.com/robin.png' };
  expect(publicProfileOf(profile).previewImage).toBe('');
  expect(publicProfileOf(emptyProfile(at)).showInSearch).toBe(true);
});

test('a profile saved before the search and howIWork fields still fits, and reads with defaults', () => {
  const {
    howIWork: _how,
    searchTitle: _title,
    searchDescription: _description,
    previewImage: _image,
    showInSearch: _shown,
    ...older
  } = emptyProfile(at);
  expect(profileRecord.is({ ...older, name: 'Robin Vale' })).toBe(true);
  expect(searchSettingsOf({ ...older, name: 'Robin Vale' })).toEqual({
    searchTitle: '',
    searchDescription: '',
    previewImage: '',
    showInSearch: true,
  });
  expect(publicProfileOf({ ...older, name: 'Robin Vale' })).toMatchObject({
    showInSearch: true,
    howIWork: '',
  });
});

test('howIWork enforces the profile limit', () => {
  expect(editProblem({ howIWork: 'x'.repeat(220) })).toBeUndefined();
  expect(editProblem({ howIWork: 'x'.repeat(221) })).toBe('Use at most 220 characters.');
});
