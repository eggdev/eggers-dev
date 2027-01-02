import { expect, test } from 'bun:test';

import * as BankOps from '@/src/proposals/resume-workbench-bank-ops';
import * as Data from '@/src/proposals/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/resume-workbench-grounding';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';

const factOnly = (bullet: Data.SampleBullet) => bullet.factText;
const full = (bullet: Data.SampleBullet) =>
  `${bullet.factText} ${bullet.text} ${bullet.rewriteText}`;
const summaryCorpus = () =>
  [
    Data.sampleHeader.summary,
    Data.sampleHeader.summaryRewrite,
    Data.sampleHeader.summarySource.excerpt,
  ].join('. ');

/** A refusal names the unsupported claim and points back at the cited fact. */
const expectRefusal = (result: string | null) =>
  expect(result).toMatch(/is not in (Fact|Summary)/u);

const bs1 = Data.initialRoles[0]?.bullets[0] as Data.SampleBullet;
const lv1 = Data.initialRoles[1]?.bullets[0] as Data.SampleBullet;
const lv2 = Data.initialRoles[1]?.bullets[1] as Data.SampleBullet;
const nba1 = Data.initialRoles[2]?.bullets[0] as Data.SampleBullet;

test('unattested action verbs fail closed', () => {
  for (const corpus of [factOnly(bs1), full(bs1)]) {
    expectRefusal(
      validateDraftAgainstSource(
        'Builds SQLite FTS5 search',
        corpus,
        'Fact 14',
        bs1.factText,
        'bullet',
      ),
    );
  }
  for (const [draft, corpus] of [
    ['Reconciled 4 separate exports', factOnly(lv2)],
    ['Reconciled 4 separate exports', full(lv2)],
    ['Reconciling 4 separate exports', full(lv2)],
  ] as const) {
    expectRefusal(validateDraftAgainstSource(draft, corpus, 'Fact 34', lv2.factText, 'bullet'));
  }
});

test('commitDraftModel blocks unsupported claims and allows supported rewrites', () => {
  const base = S.initFrameModel({
    direction: 'a',
    initialSelectedId: undefined,
    initialRefusedDraft: undefined,
  });
  const bs1Unsupported = [
    'Builds SQLite FTS5 search',
    'SQLite FTS5 search was built',
    'TABC permits and the Texas platform were built',
    'Builds with SQLite FTS5 search',
    'Indexed monthly-permits',
    'Monthly permits were indexed',
    'Built the Texas platform across 26,400+ permits',
  ];
  const lv2Unsupported = [
    'Reconciled 4 separate exports',
    'Reconciling 4 separate exports',
    'Separate exports were reconciled',
    '4 separate exports were reconciled',
    'Separate exports and reporting were automated',
    'Reporting across 12 properties and separate exports were automated',
    'Reporting across 4 separate exports was automated',
    'Automated reporting across 4 separate exports',
    'Reporting across separate exports was automated',
    'Reporting across 12 properties and 4 separate exports was automated',
    '4 separate exports across 12 properties were replaced',
    'Replaced 12 properties',
    'Automated construction draw.',
    'Construction draw was automated.',
    'Automated lease-up.',
    'Construction draw and reporting were automated.',
    'Separate export and vendor budget reporting was automated.',
    'Automated reporting for 4 separate exports.',
    'Reporting for 4 separate exports was automated.',
    'Automated export reporting across 12 properties.',
    'Export reporting across 12 properties was automated.',
    'Automated manual reporting across 12 properties.',
    'Automated reporting across 12 export properties.',
    'Automated vendor draw reporting across 12 properties.',
    'Vendor draw reporting across 12 properties was automated.',
    'Automated construction budget reporting across 12 properties.',
    'Asset managers automated construction draw reporting across 12 properties.',
    'Construction draw reporting across 12 properties was automated by asset managers.',
    'Construction draw reporting was automated across 12 properties by asset managers.',
    'Asset managers reviewed weekly variances and automated construction draw reporting across 12 properties.',
    'Brendan and asset managers automated construction draw reporting across 12 properties.',
    '4 separate manual exports were replaced by asset managers.',
    'Across 4 separate exports, automated construction draw reporting.',
    'Across 12 properties, replaced 4 separate manual exports.',
    'Reviewed weekly variances from one live ledger.',
    'It was reconciled across 12 properties',
    'Reconciled across 12 properties',
  ];
  const lv1Unsupported = [
    'Serves as Director of Software Engineering at LV Collective.',
    'Currently served as Director of Software Engineering at LV Collective.',
  ];
  const summaryUnsupported = [
    'Lead Software Engineer at Bar Savvy and LV Collective',
    'Former Lead Software Engineer, Bar Savvy',
    'Current Director of Software Engineering, LV Collective',
  ];
  const probes = [
    ...bs1Unsupported.map((draft) => ({ itemId: bs1.id, fallback: bs1.text, draft })),
    ...lv2Unsupported.map((draft) => ({ itemId: lv2.id, fallback: lv2.text, draft })),
    ...lv1Unsupported.map((draft) => ({ itemId: lv1.id, fallback: lv1.text, draft })),
    ...summaryUnsupported.map((draft) => ({
      itemId: Data.summaryItemId,
      fallback: Data.sampleHeader.summary,
      draft,
    })),
  ];
  for (const probe of probes) {
    const model = {
      ...base,
      selectedItemId: probe.itemId,
      draftById: { [probe.itemId]: probe.draft },
    };
    const patch = M.commitDraftModel(model, probe.itemId, probe.fallback, 'test line');
    expect(patch.committedById).toBeUndefined();
    expect(patch.refusalById?.[probe.itemId]).toMatch(/not in (Fact \d+|your profile timeline)/u);
  }

  for (const supported of [
    'Reporting across 12 properties was automated.',
    '4 separate manual exports were replaced.',
    'Automated reporting for 12 properties.',
    'Reporting for 12 properties was automated.',
    'Automated construction draw reporting.',
    'Across 12 properties, automated construction draw reporting.',
    'Unified construction draw reporting, and asset managers reviewed weekly variances.',
  ]) {
    const patch = M.commitDraftModel(
      { ...base, selectedItemId: lv2.id, draftById: { [lv2.id]: supported } },
      lv2.id,
      lv2.text,
      'Fact 34 bullet',
    );
    expect(patch.refusalById?.[lv2.id]).toBeUndefined();
    expect(patch.committedById?.[lv2.id]).toBe(supported);
  }

  const servedAsDraft = 'Served as Director of Software Engineering at LV Collective.';
  const servedAsPatch = M.commitDraftModel(
    { ...base, selectedItemId: lv1.id, draftById: { [lv1.id]: servedAsDraft } },
    lv1.id,
    lv1.text,
    'Fact 31 bullet',
  );
  expect(servedAsPatch.refusalById?.[lv1.id]).toBeUndefined();
  expect(servedAsPatch.committedById?.[lv1.id]).toBe(servedAsDraft);
});

test('removing a bullet keeps focus in the edited role even when its last bullet is removed', () => {
  const siblingPatch = BankOps.confirmRemoveBulletModel(
    S.initFrameModel({
      frameKey: 'a-phone',
      direction: 'a',
      initialSelectedId: lv1.id,
      initialRefusedDraft: undefined,
    }),
    lv1.id,
  );
  expect(siblingPatch.focusTarget).toBe(`trigger-${lv2.id}`);

  const expectedByFrame: ReadonlyArray<readonly [string, 'a' | 'b' | 'c', string]> = [
    ['a-phone', 'a', 'add-bank-wbd-nba'],
    ['b-phone', 'b', 'sheet-trigger-wbd-nba'],
    ['b-desktop', 'b', 'role-heading-wbd-nba'],
    ['c-phone', 'c', 'prio-picker-wbd-nba'],
  ];
  for (const [frameKey, direction, expectedTarget] of expectedByFrame) {
    const patch = BankOps.confirmRemoveBulletModel(
      S.initFrameModel({
        frameKey,
        direction,
        initialSelectedId: nba1.id,
        initialRefusedDraft: undefined,
      }),
      nba1.id,
    );
    expect(patch.focusTarget).toBe(expectedTarget);
  }
});

test('hyphenated cadence binds to the number unit', () => {
  for (const corpus of [factOnly(bs1), full(bs1)]) {
    expectRefusal(
      validateDraftAgainstSource(
        'Indexed monthly-permits',
        corpus,
        'Fact 14',
        bs1.factText,
        'bullet',
      ),
    );
  }
});

test('title evidence is required for every employer in a conjunction', () => {
  expectRefusal(
    validateDraftAgainstSource(
      'Lead Software Engineer at Bar Savvy and LV Collective',
      summaryCorpus(),
      'Summary',
      Data.sampleHeader.summary,
      'summary',
    ),
  );
});

test('status markers bind across comma clauses', () => {
  expectRefusal(
    validateDraftAgainstSource(
      'Former Lead Software Engineer, Bar Savvy',
      summaryCorpus(),
      'Summary',
      Data.sampleHeader.summary,
      'summary',
    ),
  );
});

test('attested claims and every sample line validate against their own corpora', () => {
  expect(
    validateDraftAgainstSource(
      'Indexes 26,400+ Texas TABC permits and monthly mixed-beverage receipts with SQLite FTS5 search under 80ms.',
      factOnly(bs1),
      'Fact 14',
      bs1.factText,
      'bullet',
    ),
  ).toBeNull();
  expect(
    validateDraftAgainstSource(
      'Unified weekly lease-up, construction draw, and budget variance reporting across 12 properties, replacing 4 separate manual exports.',
      factOnly(lv2),
      'Fact 34',
      lv2.factText,
      'bullet',
    ),
  ).toBeNull();
  expect(
    validateDraftAgainstSource(
      Data.sampleHeader.summaryRewrite,
      summaryCorpus(),
      'Summary',
      Data.sampleHeader.summary,
      'summary',
    ),
  ).toBeNull();

  for (const role of Data.initialRoles) {
    for (const bullet of role.bullets) {
      const corpus = `${role.employer} ${role.title} ${bullet.projectTitle} ${full(bullet)}`;
      expect(
        validateDraftAgainstSource(
          bullet.text,
          corpus,
          `Fact ${bullet.factNumber}`,
          bullet.factText,
          'bullet',
        ),
      ).toBeNull();
      expect(
        validateDraftAgainstSource(
          bullet.rewriteText,
          corpus,
          `Fact ${bullet.factNumber}`,
          bullet.factText,
          'bullet',
        ),
      ).toBeNull();
    }
  }
});
