import { expect, test } from 'bun:test';

import {
  canTick,
  defaultTicks,
  matchingRoles,
  pickARole,
  previewChanged,
  previewImport,
  roleKey,
  setTick,
} from '@repo/bank/contract/import-plan';
import { importSteps } from '@repo/bank/contract/import-steps';
import { bankTree } from '@repo/bank/contract/tree';
import {
  blockOf,
  blockWith,
  certification,
  empty,
  fact,
  mined,
  minedBlock,
  minedRole,
  onBank,
  project,
  role,
  school,
} from '@repo/bank/testing/import';

/*
 * What an import finds in the bank already: a role whose months overlap, a
 * fact said already, a project of the same name in other punctuation, and a
 * school or certification the owner has. See `import-duplicates.ts`.
 */

test('with no role of the same start, a role whose months overlap matches, and the preview says the bank keeps its months', () => {
  // The resume says 2019-03; the bank says 2019-04.
  const existing = role({ start: '2019-05', end: '2022-07' });
  const tree = bankTree([existing], [], []);
  const block = blockWith({ role: { ...minedBlock.role, start: '2019-03' } });
  const preview = previewImport(block, tree, onBank);
  expect(preview.role?.match).toBe(existing);
  expect(preview.role?.byOverlap).toBe(true);
  expect(preview.home).toBe(existing);
  expect(defaultTicks(preview).has(roleKey)).toBe(false);
  // A role held now runs to now.
  const current = role({ start: '2021-06', end: '' });
  expect(matchingRoles(bankTree([current], [], []), { ...minedRole, end: '' })).toEqual([current]);
  // The exact start wins over an overlap.
  const exact = role({ id: 'r-exact', start: '2019-04', end: '2019-12' });
  expect(matchingRoles(bankTree([existing, exact], [], []), minedRole)).toEqual([exact]);
  // Another employer, or another kind, never matches by overlap.
  expect(
    matchingRoles(bankTree([role({ employer: 'Fernwick', start: '2020-01' })], [], []), minedRole),
  ).toEqual([]);
  expect(
    matchingRoles(bankTree([role({ kind: 'side', start: '2020-01' })], [], []), minedRole),
  ).toEqual([]);
});

test('promotions at one employer stay apart, and two overlapping roles leave the match to the owner', () => {
  const junior = role({ id: 'r-junior', start: '2019-04', end: '2020-12' });
  const senior = role({ id: 'r-senior', start: '2020-12', end: '2022-08' });
  const promoted = { ...minedRole, start: '2021-01', end: '2022-08' };
  // The senior role, from the month the junior one ended: only the senior one overlaps.
  expect(matchingRoles(bankTree([junior, senior], [], []), promoted)).toEqual([senior]);
  // A block role across both titles overlaps both: the preview picks none.
  const block = blockWith({
    role: { ...minedBlock.role, start: '2019-05', end: '2022-08' },
  });
  const preview = previewImport(block, bankTree([junior, senior], [], []), onBank);
  expect(preview.role?.match).toBeUndefined();
  expect(preview.role?.ambiguous.map((item) => item.id).toSorted()).toEqual([
    'r-junior',
    'r-senior',
  ]);
  expect(preview.projects[0]?.blocked).toBe(pickARole);
});

test('a fact that the bank says already, in any project and in other words, arrives unticked with the fact it repeats', () => {
  const tree = bankTree(
    [
      role({}),
      role({
        id: 'r-other',
        employer: 'Fernwick',
        start: '2010-01',
        end: '2012-01',
      }),
    ],
    [project({ id: 'p-elsewhere', roleId: 'r-other', name: 'Courier app' })],
    [
      fact({
        projectId: 'p-elsewhere',
        text: 'cut route time, from 40s to 2s!',
      }),
    ],
  );
  const preview = previewImport(blockOf(mined), tree, onBank);
  const [first] = preview.projects[0]?.facts ?? [];
  expect(first?.same).toEqual({
    text: 'cut route time, from 40s to 2s!',
    project: 'Courier app',
    inBank: true,
  });
  const ticks = defaultTicks(preview);
  expect(ticks.has('p0')).toBe(true);
  expect(ticks.has('p0.f0')).toBe(false);
  // The owner may tick it to add it anyway, and ticking the project again leaves it unticked.
  expect(canTick(preview, ticks, 'p0.f0')).toBe(true);
  expect(setTick(preview, ticks, 'p0.f0', true).has('p0.f0')).toBe(true);
  const again = setTick(preview, setTick(preview, ticks, 'p0', false), 'p0', true);
  expect(again.has('p0.f0')).toBe(false);
  expect(importSteps(preview, ticks, 'base').filter((step) => step.kind === 'fact')).toEqual([]);
});

/** What the preview finds for an imported fact against a bank that holds one other fact. */
const sameOf = (bank: string, imported: string) =>
  previewImport(
    blockWith({ projects: [{ name: 'Costs', facts: [{ text: imported }] }] }),
    bankTree([role({})], [project({ name: 'Old' })], [fact({ text: bank })]),
    onBank,
  ).projects[0]?.facts[0]?.same;

test('facts that differ in a number, or in words that matter, are not the same', () => {
  expect(
    sameOf('Cut cloud costs 30% in a year.', 'Cut cloud costs 40% in a year.'),
  ).toBeUndefined();
  expect(sameOf('Cut cloud costs 30% in a year.', 'Cut cloud costs in a year.')).toBeUndefined();
  expect(
    sameOf('Built the billing service in Go.', 'Built the search service in Go.'),
  ).toBeUndefined();
  // A long fact that holds a short one says more, so both stay.
  expect(
    sameOf(
      'Mentored four engineers.',
      'Mentored four engineers through their promotion to senior.',
    ),
  ).toBeUndefined();
  // Near words with the same numbers are the same. 1,000 and 1000 are one number.
  expect(
    sameOf(
      'Cut p95 API latency from 800 ms to 200 ms by adding a Redis cache.',
      'Reduced p95 API latency from 800ms to 200ms by adding Redis caching',
    )?.inBank,
  ).toBe(true);
  expect(sameOf('Served 1,000 shops.', 'served 1000 shops')?.inBank).toBe(true);
});

test('a private fact and an agent stats fact count as in the bank, as does one of no employer', () => {
  const statsLine = 'Ran 4,210 Claude Code agent runs in 2026.';
  const tree = bankTree(
    [],
    [
      project({
        id: 'agent-stats',
        roleId: '',
        name: 'Working with AI agents',
      }),
    ],
    [
      fact({
        id: 'agent-stats-runs',
        projectId: 'agent-stats',
        text: statsLine,
        source: 'agent-stats',
      }),
      fact({
        id: 'f-private',
        projectId: 'agent-stats',
        text: 'Kept a secret.',
        private: true,
      }),
    ],
  );
  const block = blockWith({
    projects: [
      {
        name: 'New',
        facts: [{ text: 'Ran 4210 Claude Code agent runs in 2026' }, { text: 'kept a secret' }],
      },
    ],
  });
  const facts = previewImport(block, tree, onBank).projects[0]?.facts ?? [];
  expect(facts.map((item) => item.same?.project)).toEqual([
    'Working with AI agents',
    'Working with AI agents',
  ]);
});

test('a fact twice in one block goes in once: the second copy arrives unticked', () => {
  const block = blockWith({
    projects: [
      { name: 'First', facts: [{ text: 'Shipped the app to 2 stores.' }] },
      {
        name: 'Second',
        facts: [{ text: 'Shipped the app to 2 stores' }, { text: 'Hired 3 people.' }],
      },
    ],
  });
  const preview = previewImport(block, empty, onBank);
  expect(preview.projects[0]?.facts[0]?.same).toBeUndefined();
  expect(preview.projects[1]?.facts[0]?.same).toEqual({
    text: 'Shipped the app to 2 stores.',
    project: 'First',
    inBank: false,
  });
  expect([...defaultTicks(preview)].filter((key) => key.includes('.f')).toSorted()).toEqual([
    'p0.f0',
    'p1.f1',
  ]);
});

test('a project whose name differs only in punctuation from one in its role is flagged', () => {
  const tree = bankTree([role({})], [project({ name: 'Route-planner rewrite!' })], []);
  const preview = previewImport(blockOf(mined), tree, onBank);
  expect(preview.projects[0]?.exists).toBe(true);
  expect(defaultTicks(preview).has('p0')).toBe(false);
  // A project of that name under another role is not in the way.
  const elsewhere = bankTree(
    [
      role({}),
      role({
        id: 'r-other',
        employer: 'Fernwick',
        start: '2010-01',
        end: '2012-01',
      }),
    ],
    [project({ roleId: 'r-other' })],
    [],
  );
  expect(previewImport(blockOf(mined), elsewhere, onBank).projects[0]?.exists).toBe(false);
});

test('a school or certification that the bank holds arrives unticked, and the owner may tick it', () => {
  const credentials = {
    education: [school({ school: 'fernwick  university.', degree: 'B.Sc' })],
    certifications: [certification({ name: 'CLOUD ARCHITECT', issuer: '' })],
  };
  const held = previewImport(blockOf(mined), empty, onBank, credentials);
  expect(held.education[0]?.exists).toBe(true);
  expect(held.certifications[0]?.exists).toBe(true);
  const ticks = defaultTicks(held);
  expect(ticks.has('e0')).toBe(false);
  expect(ticks.has('c0')).toBe(false);
  expect(canTick(held, ticks, 'e0')).toBe(true);
  expect(setTick(held, ticks, 'c0', true).has('c0')).toBe(true);
  // Another degree is another school; another issuer is another certification.
  const other = previewImport(blockOf(mined), empty, onBank, {
    education: [school({ degree: 'MSc' })],
    certifications: [certification({ issuer: 'Stratus' })],
  });
  expect(other.education[0]?.exists).toBe(false);
  expect(other.certifications[0]?.exists).toBe(false);
});

test('a technology the bank has already still goes on a new project', () => {
  const tree = bankTree([role({})], [project({ name: 'Old work' })], []);
  const preview = previewImport(blockOf(mined), tree, onBank);
  expect(defaultTicks(preview).has('p0.t0')).toBe(true);
});

test('a preview built again says when a fact, school or certification came into the bank', () => {
  const block = blockOf(mined);
  const before = previewImport(block, empty, onBank);
  const said = bankTree([], [project({ roleId: '' })], [fact({})]);
  expect(previewChanged(before, previewImport(block, said, onBank))).toBe(true);
  const schooled = previewImport(block, empty, onBank, {
    education: [school({})],
    certifications: [],
  });
  expect(previewChanged(before, schooled)).toBe(true);
  const certified = previewImport(block, empty, onBank, {
    education: [],
    certifications: [certification({})],
  });
  expect(previewChanged(before, certified)).toBe(true);
});
