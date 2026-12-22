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
