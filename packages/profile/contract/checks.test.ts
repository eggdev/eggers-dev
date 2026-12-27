import { expect, test } from 'bun:test';

import * as Checks from '@repo/profile/contract/checks';
import * as Profile from '@repo/profile/contract/profile';

const at = '2026-11-21T12:00:00.000Z';

test('an email, a phone number and a link each say how to fix a value they do not take', () => {
  expect(Checks.fieldProblem('email', 'robin.vale@example.com')).toBeUndefined();
  expect(Checks.fieldProblem('email', 'robin.vale')).toBe(
    'Enter an email address such as name@example.com.',
  );
  expect(Checks.fieldProblem('phone', '+351 210 000 000')).toBeUndefined();
  expect(Checks.fieldProblem('phone', 'call me')).toContain('at least 7 digits');
  expect(Checks.fieldProblem('phone', '12 34')).toContain('at least 7 digits');
  expect(Checks.linkProblem({ label: 'Site', url: 'not a link' })).toBe(
    'Enter a web address such as https://example.com.',
  );
  expect(Checks.linkProblem({ label: 'Site', url: '' })).toContain('Add the web address');
});

test('an empty field and an empty link are valid: they stay off the public page', () => {
  expect(Checks.fieldProblem('email', '  ')).toBeUndefined();
  expect(Checks.fieldProblem('phone', '')).toBeUndefined();
  expect(Checks.linkProblem({ label: '', url: ' ' })).toBeUndefined();
  expect(Checks.editProblem({ name: '', email: '', links: [] })).toBeUndefined();
});

test('a web address gets https in front when the owner leaves the scheme out', () => {
  expect(Checks.webAddress('example.com/robin')).toBe('https://example.com/robin');
  expect(Checks.webAddress('http://example.com')).toBe('http://example.com');
  expect(Checks.webAddress('mailto:robin@example.com')).toBeUndefined();
  expect(Checks.webAddress('localhost')).toBeUndefined();
});

test('the preview image accepts both web schemes in any case and adds https when omitted', () => {
  expect(Checks.fieldProblem('previewImage', 'https://example.com/robin.jpg')).toBeUndefined();
  expect(Checks.previewImageAddress('example.com/robin.jpg')).toBe('https://example.com/robin.jpg');
  for (const scheme of ['HTTPS', 'Https', 'HTTP', 'http']) {
    const address = `${scheme}://example.com/robin.jpg`;
    expect(Checks.previewImageAddress(address)).toBe(address);
    expect(Checks.fieldProblem('previewImage', address)).toBeUndefined();
  }
  expect(Checks.fieldProblem('previewImage', 'a photo of me')).toContain('web address of an image');
  expect(Checks.fieldProblem('previewImage', 'ftp://example.com/robin.jpg')).toContain(
    'web address of an image',
  );
  expect(Checks.fieldProblem('previewImage', '')).toBeUndefined();
});

test('the search title and the search description are optional, with their own limits', () => {
  expect(Checks.editProblem({ searchTitle: '', searchDescription: '' })).toBeUndefined();
  expect(Checks.editProblem({ searchTitle: 'x'.repeat(120) })).toBeUndefined();
  expect(Checks.editProblem({ searchTitle: 'x'.repeat(121) })).toBe('Use at most 120 characters.');
  expect(Checks.editProblem({ searchDescription: 'x'.repeat(321) })).toBe(
    'Use at most 320 characters.',
  );
  expect(Checks.editProblem({ previewImage: 'HTTP://example.com/a.png' })).toBeUndefined();
  expect(Checks.editProblem({ showInSearch: false })).toBeUndefined();
});

test('an edit names its first problem, and a field it leaves out is not checked', () => {
  expect(Checks.editProblem({ headline: 'Engineer' })).toBeUndefined();
  expect(Checks.editProblem({ email: 'nope' })).toContain('email address');
  expect(Checks.editProblem({ links: [{ label: 'A', url: 'bad link' }] })).toContain('web address');
  expect(Checks.editProblem({ name: 'x'.repeat(121) })).toBe('Use at most 120 characters.');
});

test('the public form holds only what a visitor may see: no voice, no ID, no time', () => {
  const profile = {
    ...Profile.emptyProfile(at),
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
  const shown = Checks.publicProfileOf(profile);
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

test('the public form leaves out a preview image that is not a web address', () => {
  const profile = {
    ...Profile.emptyProfile(at),
    previewImage: 'ftp://images.example.com/robin.png',
  };
  expect(Checks.publicProfileOf(profile).previewImage).toBe('');
  expect(Checks.publicProfileOf(Profile.emptyProfile(at)).showInSearch).toBe(true);
});

test('a profile saved before the search and howIWork fields still fits, and reads with defaults', () => {
  const {
    howIWork: _how,
    searchTitle: _title,
    searchDescription: _description,
    previewImage: _image,
    showInSearch: _shown,
    ...older
  } = Profile.emptyProfile(at);
  expect(Profile.profileRecord.is({ ...older, name: 'Robin Vale' })).toBe(true);
  expect(Profile.searchSettingsOf({ ...older, name: 'Robin Vale' })).toEqual({
    searchTitle: '',
    searchDescription: '',
    previewImage: '',
    showInSearch: true,
  });
  expect(Checks.publicProfileOf({ ...older, name: 'Robin Vale' })).toMatchObject({
    showInSearch: true,
    howIWork: '',
  });
});

test('howIWork enforces the profile limit', () => {
  expect(Checks.editProblem({ howIWork: 'x'.repeat(220) })).toBeUndefined();
  expect(Checks.editProblem({ howIWork: 'x'.repeat(221) })).toBe('Use at most 220 characters.');
});
