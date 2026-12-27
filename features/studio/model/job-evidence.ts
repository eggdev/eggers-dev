import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Interview from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import * as Grounding from '@repo/jobs/contract/interview-prep-grounding';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as Alerts from '@repo/jobs/contract/prompt-guard';

export type BankEvidenceInput = {
  readonly roles: ReadonlyArray<Role>;
  readonly projects: ReadonlyArray<Project>;
  readonly facts: ReadonlyArray<Fact>;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
};

export type CitedEvidence = {
  readonly id: string;
  readonly projectId: string;
  readonly text: string;
  readonly kind: 'fact' | 'learning';
};

export type CitedStrength = {
  readonly text: string;
  readonly cited: ReadonlyArray<Fact>;
};

export type PrepGrounding = {
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
  readonly bank: Grounding.PrepGroundBank;
  readonly missingTechs: ReadonlyArray<string>;
  readonly avoidTerms: ReadonlyArray<string>;
  readonly postingSources: ReadonlyArray<string>;
};

const fitProblemSentences: Readonly<globalThis.Record<Exclude<FitProblem, ''>, string>> = {
  'not-connected': "The studio's model is not connected.",
  'empty-bank': 'Your knowledge bank holds no facts yet.',
  'no-posting': 'This job has no posting text.',
  refused: 'The model declined to rate this job.',
  'too-long': 'The rating ran too long to finish.',
  busy: 'The model is busy right now.',
  'no-answer': 'The model did not answer.',
  'key-refused': "The model refused the studio's key.",
  rejected: 'The model could not take this request.',
  unreadable: 'The model sent an answer the studio cannot read.',
};

export function fitProblemText(problem: Exclude<FitProblem, ''>): string {
  return fitProblemSentences[problem];
}

/** Extracts flat roles, projects, and facts arrays from a synced `BankTree`. */
export function bankRecordsFromTree(
  tree: Tree.BankTree,
  technologies: ReadonlyArray<ProjectTechnology>,
): BankEvidenceInput {
  const roles = tree.roles.map((node) => node.role);
  const nodes = Tree.projectsIn(tree);
  return {
    roles,
    projects: nodes.map((node) => node.project),
    facts: nodes.flatMap((node) => node.facts),
    technologies,
  };
}

/** Keeps only fit strengths backed by at least one live non-empty bank fact. */
export function citedStrengths(fit: Fit, facts: ReadonlyArray<Fact>): ReadonlyArray<CitedStrength> {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  return fit.strengths.flatMap((strength) => {
    const cited = strength.factIds.flatMap((id) => {
      const fact = byId.get(id);
      return fact && fact.text.trim() !== '' ? [fact] : [];
    });
    return cited.length > 0 ? [{ text: strength.text, cited }] : [];
  });
}

function buildEvidenceMap(
  facts: ReadonlyArray<Fact>,
  projects: ReadonlyArray<Project>,
): ReadonlyMap<string, CitedEvidence> {
  const evidenceMap = new Map<string, CitedEvidence>();
  for (const fact of facts) {
    if (fact.text.trim() !== '') {
      evidenceMap.set(fact.id, {
        id: fact.id,
        projectId: fact.projectId,
        text: fact.text,
        kind: 'fact',
      });
    }
  }
  for (const project of projects) {
    const learning = project.learning.trim();
    if (learning !== '') {
      const id = `learning:${project.id}`;
      evidenceMap.set(id, { id, projectId: project.id, text: learning, kind: 'learning' });
    }
  }
  return evidenceMap;
}

export function prepGroundingOf(job: Job, fit: Fit | null, bank: BankEvidenceInput): PrepGrounding {
  const alerts = Alerts.unboundedJobFitAlerts(job, fit ?? undefined);
  const scrubbed = Alerts.scrubListingWithAlerts(job, alerts);
  return {
    evidenceMap: buildEvidenceMap(bank.facts, bank.projects),
    bank: Grounding.prepGroundBankOf(bank),
    missingTechs: (fit?.technologies ?? [])
      .filter((tech) => tech.count === 0)
      .map((tech) => tech.name),
    avoidTerms: Alerts.allAvoidTermsOf(alerts),
    postingSources: [scrubbed.title, scrubbed.company, scrubbed.posting, fit?.hiringContext ?? ''],
  };
}

export function isRoleProblemSupported(
  item: { readonly problem: string; readonly evidence: string },
  grounding: PrepGrounding,
): boolean {
  return Grounding.isGroundedRoleProblem({
    problem: item.problem,
    evidence: item.evidence,
    postingSources: grounding.postingSources,
    avoidTerms: grounding.avoidTerms,
  });
}

export function supportStateOf(
  text: string,
  factIds: ReadonlyArray<string>,
  storedBasis: string,
  grounding: PrepGrounding,
): 'supported' | 'removed' | 'changed' {
  if (factIds.length === 0 || !factIds.every((id) => grounding.evidenceMap.has(id))) {
    return 'removed';
  }
  if (storedBasis !== '' && Grounding.evidenceBasisOf(factIds, grounding.bank) !== storedBasis) {
    return 'changed';
  }
  return Grounding.isGroundedPrepText({
    text,
    factIds,
    bank: grounding.bank,
    avoidTerms: grounding.avoidTerms,
    missingTechs: grounding.missingTechs,
  })
    ? 'supported'
    : 'changed';
}

export function isPrepStalled(prep: InterviewPrep | null, now: number): boolean {
  if (!prep || prep.state !== 'writing' || now === 0) {
    return false;
  }
  const updatedMs = Date.parse(prep.updatedAt);
  return (
    Number.isFinite(updatedMs) && now - updatedMs >= Interview.interviewPrepLimits.stoppedAfterMs
  );
}

export function prepButtonLabel(flagged: boolean, hasPrep: boolean): string {
  if (flagged) {
    return hasPrep ? 'Regenerate around alert' : 'Prepare around alert';
  }
  return hasPrep ? 'Regenerate interview prep' : 'Prepare for interview';
}

function bankVersionForFit(bank: BankEvidenceInput): string {
  return Tree.bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
}

export function bankHasEvidence(bank: BankEvidenceInput): boolean {
  return buildEvidenceMap(bank.facts, bank.projects).size > 0;
}

const fitBasisLabels: Readonly<globalThis.Record<string, string>> = {
  'job-family': 'job family',
  'technology-evidence': 'technology evidence',
  'preliminary-qualifications': 'preliminary qualifications',
  'full-qualifications': 'full qualifications',
  'cited-strengths': 'cited strengths',
  skills: 'skills',
  level: 'level',
};

function fitCheckNote(checked: FitChecks.FitCheckedSummary): string {
  const names = checked.basis.map((item) => fitBasisLabels[item] ?? item).join(', ');
  if (checked.depth === 'quick') {
    if (checked.qualificationChecks === 'none') {
      return 'Checked job family only. Qualifications, strengths, and grade are not verified yet. Run deep analysis before applying.';
    }
    if (checked.requiredMissing > 0) {
      return `Checked ${names} (${checked.requiredMissing} required missing). Score and recommendation stay capped until deep analysis runs.`;
    }
    const reqTotal = checked.requiredFound + checked.requiredUnclear;
    if (reqTotal === 0) {
      return `Checked ${names} (${checked.qualificationsChecked} preferred only). Run deep analysis for full qualification checks and grade.`;
    }
    return `Checked ${names} (${checked.requiredFound} of ${reqTotal} required preliminarily matched). Run deep analysis for full qualification checks and grade.`;
  }
  return names ? `Deep analysis checked ${names}.` : '';
}

export function fitStatusLines(fit: Fit | null, bank: BankEvidenceInput) {
  const stops = fit?.stops ?? [];
  const stopped = stops.length > 0;
  const rated = fit?.state === 'rated' && !stopped;
  const hasFacts = bank.facts.some((fact) => fact.text.trim() !== '');
  const checked = rated ? FitChecks.checkedSummaryOf(fit) : null;
  let summary: ReadonlyArray<string | false | null | undefined> = [];
  if (rated) {
    summary =
      fit.depth === 'quick'
        ? [
            fit.recommendation,
            `Quick screen ${fit.score}/10`,
            fit.confidence ? `${fit.confidence}% confidence` : '',
          ]
        : [fit.recommendation, `${fit.score}/10`, fit.grade && `Grade ${fit.grade}`];
  }
  return {
    stops,
    stopped,
    rated,
    summary,
    checkNote: checked ? fitCheckNote(checked) : '',
    stale: rated && hasFacts && fit.bankVersion !== bankVersionForFit(bank),
  };
}
