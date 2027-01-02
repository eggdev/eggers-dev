import { expect, test } from 'bun:test';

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
const lv2 = Data.initialRoles[1]?.bullets[1] as Data.SampleBullet;

test('unattested action verbs fail closed', () => {
  expectRefusal(
    validateDraftAgainstSource(
      'Builds SQLite FTS5 search',
      factOnly(bs1),
      'Fact 14',
      bs1.factText,
      'bullet',
    ),
  );
  expectRefusal(
    validateDraftAgainstSource(
      'Builds SQLite FTS5 search',
      full(bs1),
      'Fact 14',
      bs1.factText,
      'bullet',
    ),
  );
  expectRefusal(
    validateDraftAgainstSource(
      'Reconciled 4 separate exports',
      factOnly(lv2),
      'Fact 34',
      lv2.factText,
      'bullet',
    ),
  );
  expectRefusal(
    validateDraftAgainstSource(
      'Reconciled 4 separate exports',
      full(lv2),
      'Fact 34',
      lv2.factText,
      'bullet',
    ),
  );
  expectRefusal(
    validateDraftAgainstSource(
      'Reconciling 4 separate exports',
      full(lv2),
      'Fact 34',
      lv2.factText,
      'bullet',
    ),
  );
});

test('commitDraftModel blocks every Round-23 unsupported claim against full live corpora', () => {
  const base = S.initFrameModel({
    direction: 'a',
    initialSelectedId: undefined,
    initialRefusedDraft: undefined,
  });
  const probes: ReadonlyArray<{
    readonly itemId: string;
    readonly fallback: string;
    readonly draft: string;
  }> = [
    { itemId: bs1.id, fallback: bs1.text, draft: 'Builds SQLite FTS5 search' },
    { itemId: bs1.id, fallback: bs1.text, draft: 'SQLite FTS5 search was built' },
    {
      itemId: bs1.id,
      fallback: bs1.text,
      draft: 'TABC permits and the Texas platform were built',
    },
    { itemId: bs1.id, fallback: bs1.text, draft: 'Builds with SQLite FTS5 search' },
    { itemId: bs1.id, fallback: bs1.text, draft: 'Indexed monthly-permits' },
    { itemId: bs1.id, fallback: bs1.text, draft: 'Monthly permits were indexed' },
    { itemId: lv2.id, fallback: lv2.text, draft: 'Reconciled 4 separate exports' },
    { itemId: lv2.id, fallback: lv2.text, draft: 'Reconciling 4 separate exports' },
    { itemId: lv2.id, fallback: lv2.text, draft: 'Separate exports were reconciled' },
    { itemId: lv2.id, fallback: lv2.text, draft: '4 separate exports were reconciled' },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Separate exports and reporting were automated',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Reporting across 12 properties and separate exports were automated',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Reporting across 4 separate exports was automated',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated reporting across 4 separate exports',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Reporting across separate exports was automated',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Reporting across 12 properties and 4 separate exports was automated',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: '4 separate exports across 12 properties were replaced',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Replaced 12 properties',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated construction draw.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Construction draw was automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated lease-up.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Construction draw and reporting were automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Separate export and vendor budget reporting was automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated reporting for 4 separate exports.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Reporting for 4 separate exports was automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated export reporting across 12 properties.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Export reporting across 12 properties was automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated manual reporting across 12 properties.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated reporting across 12 export properties.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated vendor draw reporting across 12 properties.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Vendor draw reporting across 12 properties was automated.',
    },
    {
      itemId: lv2.id,
      fallback: lv2.text,
      draft: 'Automated construction budget reporting across 12 properties.',
    },
    {
      itemId: bs1.id,
      fallback: bs1.text,
      draft: 'Built the Texas platform across 26,400+ permits',
    },
    { itemId: lv2.id, fallback: lv2.text, draft: 'It was reconciled across 12 properties' },
    { itemId: lv2.id, fallback: lv2.text, draft: 'Reconciled across 12 properties' },
    {
      itemId: Data.summaryItemId,
      fallback: Data.sampleHeader.summary,
      draft: 'Lead Software Engineer at Bar Savvy and LV Collective',
    },
    {
      itemId: Data.summaryItemId,
      fallback: Data.sampleHeader.summary,
      draft: 'Former Lead Software Engineer, Bar Savvy',
    },
    {
      itemId: Data.summaryItemId,
      fallback: Data.sampleHeader.summary,
      draft: 'Current Director of Software Engineering, LV Collective',
    },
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

  const supportedPassive = 'Reporting across 12 properties was automated.';
  const validPassivePatch = M.commitDraftModel(
    {
      ...base,
      selectedItemId: lv2.id,
      draftById: { [lv2.id]: supportedPassive },
    },
    lv2.id,
    lv2.text,
    'Fact 34 bullet',
  );
  expect(validPassivePatch.refusalById?.[lv2.id]).toBeUndefined();
  expect(validPassivePatch.committedById?.[lv2.id]).toBe(supportedPassive);

  const supportedReplacedPassive = '4 separate manual exports were replaced.';
  const validReplacedPatch = M.commitDraftModel(
    {
      ...base,
      selectedItemId: lv2.id,
      draftById: { [lv2.id]: supportedReplacedPassive },
    },
    lv2.id,
    lv2.text,
    'Fact 34 bullet',
  );
  expect(validReplacedPatch.refusalById?.[lv2.id]).toBeUndefined();
  expect(validReplacedPatch.committedById?.[lv2.id]).toBe(supportedReplacedPassive);

  for (const supported of [
    'Automated reporting for 12 properties.',
    'Reporting for 12 properties was automated.',
    'Automated construction draw reporting.',
  ]) {
    const patch = M.commitDraftModel(
      {
        ...base,
        selectedItemId: lv2.id,
        draftById: { [lv2.id]: supported },
      },
      lv2.id,
      lv2.text,
      'Fact 34 bullet',
    );
    expect(patch.refusalById?.[lv2.id]).toBeUndefined();
    expect(patch.committedById?.[lv2.id]).toBe(supported);
  }
});

test('hyphenated cadence binds to the number unit', () => {
  expectRefusal(
    validateDraftAgainstSource(
      'Indexed monthly-permits',
      factOnly(bs1),
      'Fact 14',
      bs1.factText,
      'bullet',
    ),
  );
  expectRefusal(
    validateDraftAgainstSource(
      'Indexed monthly-permits',
      full(bs1),
      'Fact 14',
      bs1.factText,
      'bullet',
    ),
  );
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

test('attested claims still pass', () => {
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
});

test('every sample line validates against its own corpus', () => {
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
