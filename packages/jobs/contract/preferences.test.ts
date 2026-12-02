import { expect, test } from 'bun:test';

import {
  cleanList,
  editedPreferences,
  holdsPhrase,
  noPreferences,
  preferenceListsOf,
  suits,
} from '@repo/jobs/contract/preferences';

const job = {
  title: 'Senior Platform Engineer',
  place: 'Oslo, Norway',
  company: 'Fernwick',
  remote: false,
};

test('with no preferences, every posting suits', () => {
  expect(suits(job, noPreferences)).toBe(true);
});

test('a title word matches as a whole word in any case, and any one of them is enough', () => {
  expect(suits(job, { ...noPreferences, titleWords: ['platform'] })).toBe(true);
  expect(suits(job, { ...noPreferences, titleWords: ['designer', 'ENGINEER'] })).toBe(true);
  expect(suits(job, { ...noPreferences, titleWords: ['engineering'] })).toBe(false);
  expect(suits(job, { ...noPreferences, titleWords: ['plat'] })).toBe(false);
});

test('a phrase matches its words in order, and symbols in a word count', () => {
  expect(holdsPhrase('Senior  platform engineer', 'platform engineer')).toBe(true);
  expect(holdsPhrase('Engineer, platform', 'platform engineer')).toBe(false);
  expect(holdsPhrase('C++ developer', 'c++')).toBe(true);
  expect(holdsPhrase('JavaScript developer', 'java')).toBe(false);
  expect(holdsPhrase('Lead (.NET)', '.net')).toBe(true);
});

test('a word that rules a title out wins over a title word', () => {
  const preferences = { ...noPreferences, titleWords: ['engineer'], excludedWords: ['senior'] };
  expect(suits(job, preferences)).toBe(false);
  expect(suits({ ...job, title: 'Platform Engineer' }, preferences)).toBe(true);
});

test('a place matches the place of the posting, and remote counts only when the owner says so', () => {
  expect(suits(job, { ...noPreferences, places: ['oslo'] })).toBe(true);
  expect(suits(job, { ...noPreferences, places: ['Bergen'] })).toBe(false);
  const remote = { ...job, place: 'Remote, Europe' };
  expect(suits(remote, { ...noPreferences, places: ['Bergen'] })).toBe(false);
  expect(suits(remote, { ...noPreferences, places: ['Bergen'], remote: true })).toBe(true);
  expect(suits({ ...job, remote: true }, { ...noPreferences, remote: true })).toBe(true);
  expect(suits(job, { ...noPreferences, remote: true })).toBe(false);
});

test('a company to leave out drops each of its postings, by its name in any case', () => {
  expect(suits(job, { ...noPreferences, leftOut: [' fernwick '] })).toBe(false);
  expect(suits(job, { ...noPreferences, leftOut: ['Fern'] })).toBe(true);
});

test('a list keeps each item once, trimmed, and drops empty items', () => {
  expect(cleanList(['  Oslo ', '', 'oslo', 'New   York'])).toEqual(['Oslo', 'New York']);
});

test('stored preferences read a missing hard stop as none, and an edit changes only what it names', () => {
  const stored = {
    titleWords: ['engineer'],
    excludedWords: [],
    places: ['Oslo'],
    remote: true,
    leftOut: [],
  };
  const read = preferenceListsOf(stored);
  expect(read).toEqual({ ...noPreferences, ...stored });
  expect(editedPreferences(read, { payFloor: 100_000, places: null })).toEqual({
    ...read,
    payFloor: 100_000,
  });
  expect(preferenceListsOf(null)).toBe(noPreferences);
});
