import { expect, test } from 'bun:test';

import * as BankOps from '@/src/proposals/testing/resume-workbench-bank-ops';
import * as Data from '@/src/proposals/testing/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/testing/resume-workbench-grounding';
import * as M from '@/src/proposals/testing/resume-workbench-model';
import * as S from '@/src/proposals/testing/resume-workbench-schema';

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
const kfm1 = Data.initialRoles[2]?.bullets[0] as Data.SampleBullet;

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
    'Former Lead Software Engineer at Birch Signal.',
    'Previously served as Lead Software Engineer at Birch Signal.',
    'Builds SQLite FTS5 search',
    'SQLite FTS5 search was built',
    'Marina permits and the Oregon platform were built',
    'Builds with SQLite FTS5 search',
    'Indexed monthly-permits',
    'Monthly permits were indexed',
    'Built the Oregon platform across 18,600+ permits',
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
    'Mina and asset managers automated construction draw reporting across 12 properties.',
    '4 separate manual exports were replaced by asset managers.',
    'Asset managers (Lumen Vale) automated construction draw reporting across 12 properties.',
    'Asset managers — Lumen Vale — automated construction draw reporting across 12 properties.',
    'Construction draw reporting was automated by Lumen Vale and asset managers.',
    'Construction draw reporting was automated by Lumen Vale (asset managers).',
    'Construction draw reporting was automated by Lumen Vale — asset managers —.',
    'Construction draw reporting across 12 properties was automated by Lumen Vale – asset managers –.',
    'Lumen Vale — asset managers — automated construction draw reporting.',
    'Lumen Vale (asset managers) automated construction draw reporting.',
    'Construction draw reporting was automated by asset managers and Lumen Vale.',
    'Construction draw reporting was automated by Lumen Vale and by asset managers.',
    'Across 4 separate exports, automated construction draw reporting.',
    'Across 12 properties, replaced 4 separate manual exports.',
    'Reviewed weekly variances from one live ledger.',
    'It was reconciled across 12 properties',
    'Reconciled across 12 properties',
  ];
  const lv1Unsupported = [
    'Current Director of Software Engineering at Lumen Vale.',
    'Currently serving as Director of Software Engineering at Lumen Vale.',
    'Serves as Director of Software Engineering at Lumen Vale.',
    'Currently served as Director of Software Engineering at Lumen Vale.',
  ];
  const summaryUnsupported = [
    'Lead Software Engineer at Birch Signal and Lumen Vale',
    'Former Lead Software Engineer, Birch Signal',
    'Current Director of Software Engineering, Lumen Vale',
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
    'Lumen Vale automated construction draw reporting across 12 properties.',
    'Construction draw reporting was automated by Lumen Vale.',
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

  for (const draft of [
    'Served as Director of Software Engineering at Lumen Vale.',
    'Previously served as Director of Software Engineering at Lumen Vale.',
    'Former Director of Software Engineering at Lumen Vale.',
    'Former Director of Software Engineering, Lumen Vale.',
    'Director of Software Engineering at Lumen Vale (Jul 2024 – Sep 2026).',
  ]) {
    const patch = M.commitDraftModel(
      { ...base, selectedItemId: lv1.id, draftById: { [lv1.id]: draft } },
      lv1.id,
      lv1.text,
      'Fact 31 bullet',
    );
    expect(patch.refusalById?.[lv1.id]).toBeUndefined();
    expect(patch.committedById?.[lv1.id]).toBe(draft);
  }
});

test('timeline markers describe roles in the summary and in each job', () => {
  const model = S.initFrameModel({
    direction: 'b',
    initialSelectedId: undefined,
    initialRefusedDraft: undefined,
  });
  for (const [itemId, fallback, title] of [
    [
      Data.summaryItemId,
      Data.sampleHeader.summary,
      'Director of Software Engineering at Lumen Vale',
    ],
    [kfm1.id, kfm1.text, 'Senior Software Engineer at Kitefern Bros. Media'],
  ] as const) {
    for (const marker of ['Previously served as', 'Served as', 'Former']) {
      const draft = `${marker} ${title}.`;
      const patch = M.commitDraftModel(
        { ...model, selectedItemId: itemId, draftById: { [itemId]: draft } },
        itemId,
        fallback,
        'role',
      );
      expect(patch.refusalById?.[itemId]).toBeUndefined();
      expect(patch.committedById?.[itemId]).toBe(draft);
    }
  }
});

test('an unsupported action without an object is quoted only once', () => {
  const refusal = validateDraftAgainstSource('Automated.', full(lv2), 'Fact 34', lv2.factText);
  expect(refusal).toContain('“Automated” is not in Fact 34');
});

test('saving every sample fact and rewrite uses the same role timeline as the editor', () => {
  const model = S.initFrameModel({
    direction: 'b',
    initialSelectedId: undefined,
    initialRefusedDraft: undefined,
  });
  for (const role of Data.initialRoles) {
    for (const bullet of role.bullets) {
      for (const draft of [bullet.factText, bullet.text, bullet.rewriteText]) {
        const patch = M.commitDraftModel(
          { ...model, selectedItemId: bullet.id, draftById: { [bullet.id]: draft } },
          bullet.id,
          bullet.text,
          'Original or suggested line',
        );
        expect(patch.committedById?.[bullet.id]).toBe(draft);
      }
    }
  }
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
    ['a-phone', 'a', 'add-bank-kitefern'],
    ['b-phone', 'b', 'sheet-trigger-kitefern'],
    ['b-desktop', 'b', 'role-heading-kitefern'],
    ['c-phone', 'c', 'prio-picker-kitefern'],
  ];
  for (const [frameKey, direction, expectedTarget] of expectedByFrame) {
    const patch = BankOps.confirmRemoveBulletModel(
      S.initFrameModel({
        frameKey,
        direction,
        initialSelectedId: kfm1.id,
        initialRefusedDraft: undefined,
      }),
      kfm1.id,
    );
    expect(patch.focusTarget).toBe(expectedTarget);
  }
});

test('a strict latency bound accepts equivalent wording and rejects a changed limit', () => {
  const source = factOnly(bs1);
  const check = (bound: string) =>
    validateDraftAgainstSource(source.replace('under 90ms', bound), source, 'Fact 14', source);
  for (const bound of ['sub-90ms', '<90ms', 'below 90ms']) {
    expect(check(bound)).toBeNull();
  }
  for (const bound of ['<=90ms', 'within 90ms', '90ms', 'above 90ms', 'under 9ms']) {
    expect(check(bound)).toContain(`“${bound}” is not in Fact 14`);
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
      'Lead Software Engineer at Birch Signal and Lumen Vale',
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
      'Former Lead Software Engineer, Birch Signal',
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
      'Indexes 18,600+ Oregon marina permits and monthly mooring fees with SQLite FTS5 search under 90ms.',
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
