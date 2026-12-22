import { expect, test } from 'bun:test';

import * as ImportPlan from '@repo/bank/contract/import-plan';
import * as ImportSteps from '@repo/bank/contract/import-steps';
import * as Tree from '@repo/bank/contract/tree';
import * as ImportTesting from '@repo/bank/testing/import';

/*
 * What an import finds in the bank already: a role whose months overlap, a
 * fact said already, a project of the same name in other punctuation, and a
 * school or certification the owner has. See `import-duplicates.ts`.
 */

test('with no role of the same start, a role whose months overlap matches, and the preview says the bank keeps its months', () => {
  // The resume says 2019-03; the bank says 2019-04.
  const existing = ImportTesting.role({ start: '2019-05', end: '2022-07' });
  const tree = Tree.bankTree([existing], [], []);
  const block = ImportTesting.blockWith({
    role: { ...ImportTesting.minedBlock.role, start: '2019-03' },
  });
  const preview = ImportPlan.previewImport(block, tree, ImportTesting.onBank);
  expect(preview.role?.match).toBe(existing);
  expect(preview.role?.byOverlap).toBe(true);
  expect(preview.home).toBe(existing);
  expect(ImportPlan.defaultTicks(preview).has(ImportPlan.roleKey)).toBe(false);
  // A role held now runs to now.
  const current = ImportTesting.role({ start: '2021-06', end: '' });
  expect(
    ImportPlan.matchingRoles(Tree.bankTree([current], [], []), {
      ...ImportTesting.minedRole,
      end: '',
    }),
  ).toEqual([current]);
  // The exact start wins over an overlap.
  const exact = ImportTesting.role({ id: 'r-exact', start: '2019-04', end: '2019-12' });
  expect(
    ImportPlan.matchingRoles(Tree.bankTree([existing, exact], [], []), ImportTesting.minedRole),
  ).toEqual([exact]);
  // Another employer, or another kind, never matches by overlap.
  expect(
    ImportPlan.matchingRoles(
      Tree.bankTree([ImportTesting.role({ employer: 'Fernwick', start: '2020-01' })], [], []),
      ImportTesting.minedRole,
    ),
  ).toEqual([]);
  expect(
    ImportPlan.matchingRoles(
      Tree.bankTree([ImportTesting.role({ kind: 'side', start: '2020-01' })], [], []),
      ImportTesting.minedRole,
    ),
  ).toEqual([]);
});

test('promotions at one employer stay apart, and two overlapping roles leave the match to the owner', () => {
  const junior = ImportTesting.role({ id: 'r-junior', start: '2019-04', end: '2020-12' });
  const senior = ImportTesting.role({ id: 'r-senior', start: '2020-12', end: '2022-08' });
  const promoted = { ...ImportTesting.minedRole, start: '2021-01', end: '2022-08' };
  // The senior role, from the month the junior one ended: only the senior one overlaps.
  expect(ImportPlan.matchingRoles(Tree.bankTree([junior, senior], [], []), promoted)).toEqual([
    senior,
  ]);
  // A block role across both titles overlaps both: the preview picks none.
  const block = ImportTesting.blockWith({
    role: { ...ImportTesting.minedBlock.role, start: '2019-05', end: '2022-08' },
  });
  const preview = ImportPlan.previewImport(
    block,
    Tree.bankTree([junior, senior], [], []),
    ImportTesting.onBank,
  );
  expect(preview.role?.match).toBeUndefined();
  expect(preview.role?.ambiguous.map((item) => item.id).toSorted()).toEqual([
    'r-junior',
    'r-senior',
  ]);
  expect(preview.projects[0]?.blocked).toBe(ImportPlan.pickARole);
});

test('a fact that the bank says already, in any project and in other words, arrives unticked with the fact it repeats', () => {
  const tree = Tree.bankTree(
    [
      ImportTesting.role({}),
      ImportTesting.role({
        id: 'r-other',
        employer: 'Fernwick',
        start: '2010-01',
        end: '2012-01',
      }),
    ],
    [ImportTesting.project({ id: 'p-elsewhere', roleId: 'r-other', name: 'Courier app' })],
    [
      ImportTesting.fact({
        projectId: 'p-elsewhere',
        text: 'cut route time, from 40s to 2s!',
      }),
    ],
  );
  const preview = ImportPlan.previewImport(
    ImportTesting.blockOf(ImportTesting.mined),
    tree,
    ImportTesting.onBank,
  );
  const [first] = preview.projects[0]?.facts ?? [];
  expect(first?.same).toEqual({
    text: 'cut route time, from 40s to 2s!',
    project: 'Courier app',
    inBank: true,
  });
  const ticks = ImportPlan.defaultTicks(preview);
  expect(ticks.has('p0')).toBe(true);
  expect(ticks.has('p0.f0')).toBe(false);
  // The owner may tick it to add it anyway, and ticking the project again leaves it unticked.
  expect(ImportPlan.canTick(preview, ticks, 'p0.f0')).toBe(true);
  expect(ImportPlan.setTick(preview, ticks, 'p0.f0', true).has('p0.f0')).toBe(true);
  const again = ImportPlan.setTick(
    preview,
    ImportPlan.setTick(preview, ticks, 'p0', false),
    'p0',
    true,
  );
  expect(again.has('p0.f0')).toBe(false);
  expect(
    ImportSteps.importSteps(preview, ticks, 'base').filter((step) => step.kind === 'fact'),
  ).toEqual([]);
});

/** What the preview finds for an imported fact against a bank that holds one other fact. */
const sameOf = (bank: string, imported: string) =>
  ImportPlan.previewImport(
    ImportTesting.blockWith({ projects: [{ name: 'Costs', facts: [{ text: imported }] }] }),
    Tree.bankTree(
      [ImportTesting.role({})],
      [ImportTesting.project({ name: 'Old' })],
      [ImportTesting.fact({ text: bank })],
    ),
    ImportTesting.onBank,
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
  const tree = Tree.bankTree(
    [],
    [
      ImportTesting.project({
        id: 'agent-stats',
        roleId: '',
        name: 'Working with AI agents',
      }),
    ],
    [
      ImportTesting.fact({
        id: 'agent-stats-runs',
        projectId: 'agent-stats',
        text: statsLine,
        source: 'agent-stats',
      }),
      ImportTesting.fact({
        id: 'f-private',
        projectId: 'agent-stats',
        text: 'Kept a secret.',
        private: true,
      }),
    ],
  );
  const block = ImportTesting.blockWith({
    projects: [
      {
        name: 'New',
        facts: [{ text: 'Ran 4210 Claude Code agent runs in 2026' }, { text: 'kept a secret' }],
      },
    ],
  });
  const facts =
    ImportPlan.previewImport(block, tree, ImportTesting.onBank).projects[0]?.facts ?? [];
  expect(facts.map((item) => item.same?.project)).toEqual([
    'Working with AI agents',
    'Working with AI agents',
  ]);
});

test('a fact twice in one block goes in once: the second copy arrives unticked', () => {
  const block = ImportTesting.blockWith({
    projects: [
      { name: 'First', facts: [{ text: 'Shipped the app to 2 stores.' }] },
      {
        name: 'Second',
        facts: [{ text: 'Shipped the app to 2 stores' }, { text: 'Hired 3 people.' }],
      },
    ],
  });
  const preview = ImportPlan.previewImport(block, ImportTesting.empty, ImportTesting.onBank);
  expect(preview.projects[0]?.facts[0]?.same).toBeUndefined();
  expect(preview.projects[1]?.facts[0]?.same).toEqual({
    text: 'Shipped the app to 2 stores.',
    project: 'First',
    inBank: false,
  });
  expect(
    [...ImportPlan.defaultTicks(preview)].filter((key) => key.includes('.f')).toSorted(),
  ).toEqual(['p0.f0', 'p1.f1']);
});

test('a project whose name differs only in punctuation from one in its role is flagged', () => {
  const tree = Tree.bankTree(
    [ImportTesting.role({})],
    [ImportTesting.project({ name: 'Route-planner rewrite!' })],
    [],
  );
  const preview = ImportPlan.previewImport(
    ImportTesting.blockOf(ImportTesting.mined),
    tree,
    ImportTesting.onBank,
  );
  expect(preview.projects[0]?.exists).toBe(true);
  expect(ImportPlan.defaultTicks(preview).has('p0')).toBe(false);
  // A project of that name under another role is not in the way.
  const elsewhere = Tree.bankTree(
    [
      ImportTesting.role({}),
      ImportTesting.role({
        id: 'r-other',
        employer: 'Fernwick',
        start: '2010-01',
        end: '2012-01',
      }),
    ],
    [ImportTesting.project({ roleId: 'r-other' })],
    [],
  );
  expect(
    ImportPlan.previewImport(
      ImportTesting.blockOf(ImportTesting.mined),
      elsewhere,
      ImportTesting.onBank,
    ).projects[0]?.exists,
  ).toBe(false);
});

test('a school or certification that the bank holds arrives unticked, and the owner may tick it', () => {
  const credentials = {
    education: [ImportTesting.school({ school: 'fernwick  university.', degree: 'B.Sc' })],
    certifications: [ImportTesting.certification({ name: 'CLOUD ARCHITECT', issuer: '' })],
  };
  const held = ImportPlan.previewImport(
    ImportTesting.blockOf(ImportTesting.mined),
    ImportTesting.empty,
    ImportTesting.onBank,
    credentials,
  );
  expect(held.education[0]?.exists).toBe(true);
  expect(held.certifications[0]?.exists).toBe(true);
  const ticks = ImportPlan.defaultTicks(held);
  expect(ticks.has('e0')).toBe(false);
  expect(ticks.has('c0')).toBe(false);
  expect(ImportPlan.canTick(held, ticks, 'e0')).toBe(true);
  expect(ImportPlan.setTick(held, ticks, 'c0', true).has('c0')).toBe(true);
  // Another degree is another school; another issuer is another certification.
  const other = ImportPlan.previewImport(
    ImportTesting.blockOf(ImportTesting.mined),
    ImportTesting.empty,
    ImportTesting.onBank,
    {
      education: [ImportTesting.school({ degree: 'MSc' })],
      certifications: [ImportTesting.certification({ issuer: 'Stratus' })],
    },
  );
  expect(other.education[0]?.exists).toBe(false);
  expect(other.certifications[0]?.exists).toBe(false);
});

test('a technology the bank has already still goes on a new project', () => {
  const tree = Tree.bankTree(
    [ImportTesting.role({})],
    [ImportTesting.project({ name: 'Old work' })],
    [],
  );
  const preview = ImportPlan.previewImport(
    ImportTesting.blockOf(ImportTesting.mined),
    tree,
    ImportTesting.onBank,
  );
  expect(ImportPlan.defaultTicks(preview).has('p0.t0')).toBe(true);
});

test('a preview built again says when a fact, school or certification came into the bank', () => {
  const block = ImportTesting.blockOf(ImportTesting.mined);
  const before = ImportPlan.previewImport(block, ImportTesting.empty, ImportTesting.onBank);
  const said = Tree.bankTree([], [ImportTesting.project({ roleId: '' })], [ImportTesting.fact({})]);
  expect(
    ImportPlan.previewChanged(before, ImportPlan.previewImport(block, said, ImportTesting.onBank)),
  ).toBe(true);
  const schooled = ImportPlan.previewImport(block, ImportTesting.empty, ImportTesting.onBank, {
    education: [ImportTesting.school({})],
    certifications: [],
  });
  expect(ImportPlan.previewChanged(before, schooled)).toBe(true);
  const certified = ImportPlan.previewImport(block, ImportTesting.empty, ImportTesting.onBank, {
    education: [],
    certifications: [ImportTesting.certification({})],
  });
  expect(ImportPlan.previewChanged(before, certified)).toBe(true);
});
