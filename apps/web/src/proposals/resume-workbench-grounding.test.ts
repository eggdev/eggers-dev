import { expect, test } from 'bun:test';

import * as Data from '@/src/proposals/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/resume-workbench-grounding';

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
      `${lv2.factText} ${lv2.rewriteText}`,
      'Fact 34',
      lv2.factText,
      'bullet',
    ),
  );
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
