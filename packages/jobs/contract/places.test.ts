import { expect, test } from 'bun:test';

import * as Places from '@repo/jobs/contract/places';

test('New York, NY matches New York City, NYC, boroughs, full state name, and attendance notes', () => {
  const preferred = ['New York, NY', 'White Plains, NY', 'Austin, TX'];
  for (const posting of [
    'New York, NY',
    'New York City',
    'New York City (3 days on-site)',
    'New York City Office',
    'NYC',
    'Hybrid - NYC',
    'New York, New York',
    'New York, United States',
    'New York',
    'Brooklyn, NY',
    'Manhattan',
    'New York Metro Area',
    'San Francisco, CA; New York, NY',
    'San Francisco, CA / NYC',
    'London, UK | New York City (Hybrid)',
    'Austin, TX',
    'Austin, Texas',
    'Austin, Texas, United States',
    'Austin HQ',
    'Austin',
    'ATX',
    'White Plains',
    'White Plains, New York',
  ]) {
    expect(Places.matchesAnyPlace(posting, preferred), posting).toBe(true);
  }
});

test('bare cities keep the bare name and canonical state, with other states excluded', () => {
  expect(Places.placeSearchTerms('Austin')).toContain('austin');
  expect(Places.placeSearchTerms('Austin')).toContain('austin, tx');
  expect(Places.placeSearchTerms('Seattle')).toContain('seattle, wa');
  expect(Places.placeSearchTerms('Austin, TX')).not.toContain('austin');
  expect(Places.placeStateExclusions('Austin')).toContain('austin, mn');
  expect(Places.placeStateExclusions('Austin')).toContain('austin, minnesota');
  expect(Places.placeStateExclusions('Austin')).not.toContain('austin, tx');
  expect(Places.placeStateExclusions('Austin, TX')).toEqual([]);
});

test('US evidence is whole-word: country codes do not match inside other words', () => {
  const patterns = Places.usPlacePatterns();
  expect(patterns).toContain('us');
  expect(patterns).toContain('united states');
  expect(patterns).not.toContain(', ca');
  expect(patterns).not.toContain('ca%');
  // The patterns are padded whole-word tokens matched against normalized
  // places, so "Canada" (contains "ca") evidences nothing.
  const matches = (place: string) =>
    patterns.some((token) =>
      ` ${place.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${token} `),
    );
  for (const place of ['Remote, Canada', 'Remote, India', 'Remote, Paris', 'Remote, Montreal']) {
    expect(matches(place), place).toBe(false);
  }
  for (const place of [
    'US - Remote',
    'US Remote',
    'Remote (US)',
    'Remote, US',
    'Remote, USA',
    'Remote in the United States',
  ]) {
    expect(matches(place), place).toBe(true);
  }
});

test('conflicting states and unrelated cities never match', () => {
  const preferred = ['New York, NY', 'White Plains, NY', 'Austin, TX'];
  for (const posting of [
    'Albany, NY',
    'Buffalo, NY',
    'New York, NJ',
    'Austin, MN',
    'San Francisco, CA',
    'London, UK',
    'Paris',
  ]) {
    expect(Places.matchesAnyPlace(posting, preferred), posting).toBe(false);
  }
  expect(Places.matchesPlace('Oslo, Norway', 'Oslo')).toBe(true);
  expect(Places.matchesPlace('Washington, WA', 'Washington, DC')).toBe(false);
  expect(Places.matchesPlace('Washington, D.C.', 'Washington, DC')).toBe(true);
});
