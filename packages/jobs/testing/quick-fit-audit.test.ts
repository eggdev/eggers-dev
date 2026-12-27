import { expect, test } from 'bun:test';

import * as AuditFixture from '@repo/jobs/testing/audit-quick-fits';
import * as QuickAudit from '@repo/jobs/testing/quick-fit-audit';

const at = new Date('2026-12-27T12:00:00.000Z');

test('auditQuickFitSample quantifies inflated legacy 8-9/Apply quick scores vs honest capped rules', () => {
  const report = QuickAudit.auditQuickFitSample(
    AuditFixture.buildFixtureSamples(),
    AuditFixture.buildFixtureBank(),
    at,
  );
  expect(report.total).toBe(27);
  expect(report.legacyHighCount).toBe(21);
  expect(report.legacyApplyCount).toBe(24);
  // Every single legacy 8-9 quick score drops score, and every legacy quick Apply downgrades.
  expect(report.applyDowngradedCount).toBe(24);
  expect(report.highScoreDroppedCount).toBe(21);
  expect(report.highCappedByMissingRequiredCount).toBe(14);
  // Only genuinely deep React/TypeScript matches stay high at 8/10.
  expect(report.newHighCount).toBe(2);

  const principal = report.rows.find((row) => row.id === 'sample-principal-python-datadog');
  expect(principal).toMatchObject({
    legacyScore: 9,
    legacyRecommendation: 'Apply',
    newScore: 4,
    newRecommendation: 'Skip',
    qualCap: 4,
    requiredMissing: 2,
    mentionOnlyTechs: ['Python'],
    missingTechs: ['Datadog'],
  });

  const frontend = report.rows.find((row) => row.id === 'sample-staff-frontend-react-ts');
  expect(frontend).toMatchObject({
    legacyScore: 9,
    legacyRecommendation: 'Apply',
    newScore: 8,
    newRecommendation: 'Maybe',
    qualCap: 10,
    requiredFound: 2,
    requiredMissing: 0,
  });
});
