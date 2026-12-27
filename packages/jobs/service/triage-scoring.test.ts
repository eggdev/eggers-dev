import { expect, test } from 'bun:test';

import * as TriageScoring from '@repo/jobs/service/triage-scoring';

test('commaPaceGroupEnd stops negation propagation at finite-verb clause boundaries', () => {
  const prefs = { targetStages: [], workPace: 'sustainable 40h week' };
  // "no 996" negates 996 (sustainable) while "6 days a week" after a finite-verb clause is positive intense (mixed => delta 0, not +1).
  const mixedFlexible = TriageScoring.directionAdjustmentsOf(
    { title: 'Engineer', posting: 'no 996, hours are flexible, 6 days a week' },
    prefs,
  );
  expect(mixedFlexible.delta).toBe(0);

  const mixedCulture = TriageScoring.directionAdjustmentsOf(
    { title: 'Engineer', posting: 'no 996, culture is great, 60 hours a week' },
    prefs,
  );
  expect(mixedCulture.delta).toBe(0);

  // Non-pace negation before a finite-verb clause must not negate a later intense-pace clause.
  const conflictAfterFiniteVerb = TriageScoring.directionAdjustmentsOf(
    { title: 'Engineer', posting: 'no travel, hours are flexible, 6 days a week' },
    prefs,
  );
  expect(conflictAfterFiniteVerb.conflict).toBe(true);
  expect(conflictAfterFiniteVerb.delta).toBe(-2);

  // True verbless comma-separated negated list stays negated.
  const negatedList = TriageScoring.directionAdjustmentsOf(
    { title: 'Engineer', posting: 'no 996, 60 hours a week, or weekends expected' },
    prefs,
  );
  expect(negatedList.conflict).toBe(false);
  expect(negatedList.delta).toBe(1);
});
