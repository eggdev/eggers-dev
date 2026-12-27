import { expect, test } from 'bun:test';

import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as HardStops from '@repo/jobs/service/hard-stops';
import type { StopJob } from '@repo/jobs/service/hard-stops';

const job = (fields: Partial<StopJob>): StopJob => ({
  title: 'Platform Engineer',
  place: '',
  posting: '',
  workplace: '',
  pay: '',
  ...fields,
});

const prefs = (fields: Partial<PreferenceLists>): PreferenceLists => ({
  ...Preferences.noPreferences,
  ...fields,
});

const kinds = (stops: ReadonlyArray<{ kind: string }>) => stops.map((stop) => stop.kind);

test('with no hard stops set, no posting is a stop', () => {
  const onSite = job({
    workplace: 'On-site',
    place: 'Paris',
    pay: '40,000 USD a year',
    posting: 'We cannot sponsor visas. You must be authorized to work in Canada.',
  });
  expect(HardStops.hardStopsOf(onSite, Preferences.noPreferences)).toEqual([]);
});

test("the board's workplace comes first, then the place, then the posting's words", () => {
  expect(
    HardStops.workplaceOfJob(job({ workplace: 'Remote', posting: 'This role is on-site.' })),
  ).toBe('Remote');
  expect(HardStops.workplaceOfJob(job({ place: 'Oslo (Hybrid)' }))).toBe('Hybrid');
  expect(
    HardStops.workplaceOfJob(job({ posting: 'This role is fully on-site in our Paris office.' })),
  ).toBe('On-site');
  expect(HardStops.workplaceOfJob(job({ posting: 'This is not a remote role.' }))).toBe('On-site');
  // Both words and no "hybrid": the posting does not say for sure, so it is silent.
  expect(
    HardStops.workplaceOfJob(job({ posting: 'Remote first. Visit us on-site twice a year.' })),
  ).toBe('');
  // On-site interviews say nothing about the job.
  expect(HardStops.workplaceOfJob(job({ posting: 'We hold on-site interviews.' }))).toBe('');
});

test('an on-site job outside the owner places stops, with the place in the reason', () => {
  const stops = HardStops.hardStopsOf(
    job({ place: 'Paris', posting: 'This role is on-site in our Paris office.' }),
    prefs({ places: ['Oslo'] }),
  );
  expect(stops).toEqual([
    { kind: 'place', text: 'This job is on-site in Paris, which is not one of your places.' },
  ]);
  expect(
    HardStops.hardStopsOf(
      job({ place: 'Oslo, Norway', workplace: 'On-site' }),
      prefs({ places: ['Oslo'] }),
    ),
  ).toEqual([]);
  expect(
    HardStops.hardStopsOf(
      job({ place: 'New York City (3 days on-site)', workplace: 'Hybrid' }),
      prefs({ places: ['New York, NY'], workplaces: ['Remote', 'Hybrid'] }),
    ),
  ).toEqual([]);
  // A job with no place is silent about where it is.
  expect(HardStops.hardStopsOf(job({ workplace: 'On-site' }), prefs({ places: ['Oslo'] }))).toEqual(
    [],
  );
});

test('a kind of workplace the owner does not take stops', () => {
  const stops = HardStops.hardStopsOf(
    job({ workplace: 'On-site', place: 'Oslo' }),
    prefs({ workplaces: ['Remote', 'Hybrid'], places: ['Oslo'] }),
  );
  expect(stops).toEqual([
    { kind: 'workplace', text: 'This job is on-site, and you take only remote and hybrid jobs.' },
  ]);
  expect(HardStops.hardStopsOf(job({}), prefs({ workplaces: ['Remote'] }))).toEqual([]);
});

test('a remote job open only in other countries stops, and one that names a covered country does not', () => {
  const owner = prefs({ authorizedIn: ['USA'] });
  expect(
    HardStops.hardStopsOf(job({ workplace: 'Remote', place: 'Remote - Canada' }), owner),
  ).toEqual([
    {
      kind: 'place',
      text: 'This remote job is open in Canada, and you can work in United States.',
    },
  ]);
  expect(
    HardStops.hardStopsOf(job({ workplace: 'Remote', place: 'Remote (US or Canada)' }), owner),
  ).toEqual([]);
  // "us" in lower case is a word, not a country.
  expect(
    HardStops.hardStopsOf(job({ workplace: 'Remote', place: 'Remote, join us' }), owner),
  ).toEqual([]);
});

test('a stated right to work elsewhere stops, quoting the posting; the EU counts any member', () => {
  const posting =
    'About us. You must be authorized to work in the United Kingdom. We are a small team.';
  const stops = HardStops.hardStopsOf(job({ posting }), prefs({ authorizedIn: ['Germany'] }));
  expect(stops).toEqual([
    {
      kind: 'authorization',
      text: 'The posting asks for the right to work in United Kingdom, and you can work in Germany: “You must be authorized to work in the United Kingdom.”',
    },
  ]);
  expect(
    HardStops.hardStopsOf(
      job({ posting: 'Candidates must have the right to work in the EU.' }),
      prefs({ authorizedIn: ['Germany'] }),
    ),
  ).toEqual([]);
  expect(HardStops.hardStopsOf(job({ posting }), prefs({ authorizedIn: ['UK'] }))).toEqual([]);
});

test('a posting that does not sponsor stops only an owner who needs a sponsor', () => {
  for (const posting of [
    'We are unable to sponsor visas for this role.',
    'No visa sponsorship is available.',
    'Sponsorship is not available.',
    'You must be able to work without sponsorship now or in the future.',
    'This role is not eligible for visa sponsorship.',
  ]) {
    expect(
      kinds(HardStops.hardStopsOf(job({ posting }), prefs({ needsSponsorship: true }))),
    ).toEqual(['sponsorship']);
    expect(HardStops.hardStopsOf(job({ posting }), Preferences.noPreferences)).toEqual([]);
  }
  for (const posting of ['We sponsor visas.', 'Visa sponsorship available.', 'We work with us.']) {
    expect(HardStops.hardStopsOf(job({ posting }), prefs({ needsSponsorship: true }))).toEqual([]);
  }
});

test('pay whose top is below the floor stops, from the board field first, then the text', () => {
  const floor = prefs({ payFloor: 150_000, payCurrency: 'USD' });
  expect(HardStops.hardStopsOf(job({ pay: '110,000–130,000 USD a year' }), floor)).toEqual([
    {
      kind: 'pay',
      text: 'The pay tops out at 130,000 USD a year, below your floor of 150,000 USD.',
    },
  ]);
  expect(HardStops.hardStopsOf(job({ pay: '140,000–180,000 USD a year' }), floor)).toEqual([]);
  // M-suffixed upper bounds in structured pay fields (e.g. NOK 900k–1.1M) count as 1,100,000.
  const nokFloor = prefs({ payFloor: 1_000_000, payCurrency: 'NOK' });
  expect(HardStops.hardStopsOf(job({ pay: 'NOK 900k–1.1M' }), nokFloor)).toEqual([]);
  expect(
    kinds(
      HardStops.hardStopsOf(
        job({ pay: 'NOK 900k–1.1M' }),
        prefs({ payFloor: 1_200_000, payCurrency: 'NOK' }),
      ),
    ),
  ).toEqual(['pay']);
  expect(
    kinds(
      HardStops.hardStopsOf(
        job({ posting: 'The base salary range is $95,000 - $120,000.' }),
        floor,
      ),
    ),
  ).toEqual(['pay']);
  expect(
    kinds(HardStops.hardStopsOf(job({ posting: 'Pay: 100k–120k USD per year.' }), floor)),
  ).toEqual(['pay']);
  // A second, higher band keeps the job.
  expect(
    HardStops.hardStopsOf(
      job({ posting: 'Range: $100,000 - $130,000 in Ohio, $150,000 - $190,000 in NYC.' }),
      floor,
    ),
  ).toEqual([]);
});

test('pay the rule cannot compare for sure is never a stop', () => {
  const floor = prefs({ payFloor: 150_000, payCurrency: 'USD' });
  for (const fields of [
    { pay: '80,000–90,000 EUR a year' },
    { pay: '50–60 USD an hour' },
    { posting: 'We raised $40M in funding.' },
    { posting: 'A $10,000 signing bonus.' },
    { posting: 'A $5,000 learning budget, and $2,000 for your desk.' },
    { posting: 'Pay is $45 - $60 per hour.' },
    { posting: 'Salary: competitive.' },
  ]) {
    expect(HardStops.hardStopsOf(job(fields), floor)).toEqual([]);
  }
});

test('a job can fail more than one stop, and each says why', () => {
  const stops = HardStops.hardStopsOf(
    job({
      workplace: 'On-site',
      place: 'Toronto',
      pay: '90,000–100,000 CAD a year',
      posting: 'We cannot sponsor visas. You must be legally entitled to work in Canada.',
    }),
    prefs({
      places: ['Oslo'],
      authorizedIn: ['Norway'],
      needsSponsorship: true,
      payFloor: 120_000,
      payCurrency: 'CAD',
    }),
  );
  expect(kinds(stops)).toEqual(['place', 'authorization', 'sponsorship', 'pay']);
});
