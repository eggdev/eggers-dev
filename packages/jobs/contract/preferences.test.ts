import { expect, test } from 'bun:test';

import * as Places from '@repo/jobs/contract/places';
import * as Preferences from '@repo/jobs/contract/preferences';

const job = {
  title: 'Senior Platform Engineer',
  place: 'Oslo, Norway',
  company: 'Fernwick',
  remote: false,
};

test('with no preferences, every posting suits', () => {
  expect(Preferences.suits(job, Preferences.noPreferences)).toBe(true);
});

test('a title word matches as a whole word in any case, and any one of them is enough', () => {
  expect(Preferences.suits(job, { ...Preferences.noPreferences, titleWords: ['platform'] })).toBe(
    true,
  );
  expect(
    Preferences.suits(job, { ...Preferences.noPreferences, titleWords: ['designer', 'ENGINEER'] }),
  ).toBe(true);
  expect(
    Preferences.suits(job, { ...Preferences.noPreferences, titleWords: ['engineering'] }),
  ).toBe(false);
  expect(Preferences.suits(job, { ...Preferences.noPreferences, titleWords: ['plat'] })).toBe(
    false,
  );
});

test('a phrase matches its words in order, and symbols in a word count', () => {
  expect(Places.containsPhrase('Senior  platform engineer', 'platform engineer')).toBe(true);
  expect(Places.containsPhrase('Engineer, platform', 'platform engineer')).toBe(false);
  expect(Places.containsPhrase('C++ developer', 'c++')).toBe(true);
  expect(Places.containsPhrase('JavaScript developer', 'java')).toBe(false);
  expect(Places.containsPhrase('Lead (.NET)', '.net')).toBe(true);
});

test('a word that rules a title out wins over a title word', () => {
  const preferences = {
    ...Preferences.noPreferences,
    titleWords: ['engineer'],
    excludedWords: ['senior'],
  };
  expect(Preferences.suits(job, preferences)).toBe(false);
  expect(Preferences.suits({ ...job, title: 'Platform Engineer' }, preferences)).toBe(true);
});

test('a place matches the place of the posting, and remote counts only when the owner says so', () => {
  expect(Preferences.suits(job, { ...Preferences.noPreferences, places: ['oslo'] })).toBe(true);
  expect(Preferences.suits(job, { ...Preferences.noPreferences, places: ['Bergen'] })).toBe(false);
  const remote = { ...job, place: 'Remote, Europe' };
  expect(Preferences.suits(remote, { ...Preferences.noPreferences, places: ['Bergen'] })).toBe(
    false,
  );
  expect(
    Preferences.suits(remote, { ...Preferences.noPreferences, places: ['Bergen'], remote: true }),
  ).toBe(true);
  expect(
    Preferences.suits({ ...job, remote: true }, { ...Preferences.noPreferences, remote: true }),
  ).toBe(true);
  expect(Preferences.suits(job, { ...Preferences.noPreferences, remote: true })).toBe(false);
});

test('a company to leave out drops each of its postings, by its name in any case', () => {
  expect(Preferences.suits(job, { ...Preferences.noPreferences, leftOut: [' fernwick '] })).toBe(
    false,
  );
  expect(Preferences.suits(job, { ...Preferences.noPreferences, leftOut: ['Fern'] })).toBe(true);
});

test('a list keeps each item once, trimmed, and drops empty items', () => {
  expect(Preferences.cleanList(['  Oslo ', '', 'oslo', 'New   York'])).toEqual([
    'Oslo',
    'New York',
  ]);
});

test('stored preferences read a missing hard stop as none, and an edit changes only what it names', () => {
  const stored = {
    titleWords: ['engineer'],
    excludedWords: [],
    places: ['Oslo'],
    remote: true,
    leftOut: [],
  };
  const read = Preferences.preferenceListsOf(stored);
  expect(read).toEqual({ ...Preferences.noPreferences, ...stored });
  expect(Preferences.editedPreferences(read, { payFloor: 100_000, places: null })).toEqual({
    ...read,
    payFloor: 100_000,
  });
  expect(Preferences.preferenceListsOf(null)).toBe(Preferences.noPreferences);
});
