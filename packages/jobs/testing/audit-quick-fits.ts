/**
 * Read-only spot-check audit comparing legacy quick fit scores (8-9 / Apply)
 * against honest quick scoring and deep required-qualification caps.
 *
 * Usage:
 *   mise exec -- bun packages/jobs/testing/audit-quick-fits.ts --fixture
 *   mise exec -- bun packages/jobs/testing/audit-quick-fits.ts --db <sqlite-file> [--limit 30]
 */
import { Database } from 'bun:sqlite';

import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';
import * as Qualifications from '@repo/jobs/service/qualifications';
import * as Triage from '@repo/jobs/service/triage';
import * as QuickAudit from '@repo/jobs/testing/quick-fit-audit';
import type { AuditSamplePosting } from '@repo/jobs/testing/quick-fit-audit';
import type { DecisionResult } from '@repo/model/service/decision-model';

const stamp = '2026-12-01T00:00:00.000Z';

export function buildFixtureBank(): BankRecords {
  const roles: Role[] = [
    {
      id: 'role-staff',
      kind: 'job',
      employer: 'Quillfeather Systems',
      title: 'Principal Frontend Engineer',
      start: '2016-06',
      end: '',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const projects: Project[] = [
    {
      id: 'p-web',
      roleId: 'role-staff',
      name: 'Studio Web Platform',
      context: 'Unified web app.',
      action: 'Led React and TypeScript architecture.',
      result: 'Cut page load by 42%.',
      learning: '',
      active: true,
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'p-query',
      roleId: 'role-staff',
      name: 'Client Data Layer',
      context: 'High-churn forms.',
      action: 'Built TanStack Query caching and Playwright e2e suite.',
      result: 'Reduced failed requests by 65%.',
      learning: '',
      active: true,
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'p-mono',
      roleId: 'role-staff',
      name: 'Build Monorepo',
      context: 'Slow frontend CI.',
      action: 'Adopted Turborepo across React and TypeScript packages.',
      result: 'Cut CI times by 55%.',
      learning: '',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const facts: Fact[] = [
    {
      id: 'f-ts-1',
      projectId: 'p-web',
      text: 'Architected the React and TypeScript web platform serving 450,000 monthly users.',
      tier: 'architecture',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'f-ts-2',
      projectId: 'p-query',
      text: 'Cut client render latency by 42% across TypeScript and React views using TanStack Query.',
      tier: 'impact',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'f-pw-1',
      projectId: 'p-query',
      text: 'Built Playwright end-to-end test suite covering 140 critical user flows.',
      tier: 'implementation',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'f-turbo-1',
      projectId: 'p-mono',
      text: 'Shipped Turborepo monorepo pipeline for 18 React and TypeScript packages.',
      tier: 'implementation',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    // Incidental Python mentions across 3 projects without proficiency evidence.
    {
      id: 'f-py-1',
      projectId: 'p-web',
      text: 'Wrote a one-off Python helper script to export CSV tables.',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'f-py-2',
      projectId: 'p-query',
      text: 'Interfaced with Python analytics jobs owned by another team.',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'f-py-3',
      projectId: 'p-mono',
      text: 'Used basic Python scripting for a minor release checklist.',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const tech = (projectId: string, key: string, name: string): ProjectTechnology => ({
    id: `${projectId}:${key}`,
    projectId,
    key,
    name,
    status: 'confirmed',
    source: 'owner',
    evidence: '',
    createdAt: stamp,
    updatedAt: stamp,
  });
  return {
    roles,
    projects,
    facts,
    technologies: [
      tech('p-web', 'typescript', 'TypeScript'),
      tech('p-query', 'typescript', 'TypeScript'),
      tech('p-mono', 'typescript', 'TypeScript'),
      tech('p-web', 'react', 'React'),
      tech('p-query', 'react', 'React'),
      tech('p-mono', 'react', 'React'),
      tech('p-query', 'playwright', 'Playwright'),
      tech('p-query', 'tanstackquery', 'TanStack Query'),
      tech('p-mono', 'turborepo', 'Turborepo'),
      tech('p-web', 'python', 'Python'),
      tech('p-query', 'python', 'Python'),
      tech('p-mono', 'python', 'Python'),
    ],
  };
}

export function buildFixtureSamples(): ReadonlyArray<AuditSamplePosting> {
  return [
    {
      id: 'sample-principal-python-datadog',
      company: 'Kestrel Health',
      title: 'Principal Software Engineer',
      alignment: 0.95,
      confidence: 0.94,
      posting: [
        'Requirements:',
        '- 12+ years of distributed systems experience',
        '- Strong proficiency in Python',
        '- Production Datadog monitoring and load-testing experience',
      ].join('\n'),
    },
    {
      id: 'sample-staff-frontend-react-ts',
      company: 'Kestrel Health',
      title: 'Staff Frontend Engineer',
      alignment: 0.96,
      confidence: 0.95,
      posting: [
        'Requirements:',
        '- Deep expertise in TypeScript and React',
        '- Experience with Playwright, TanStack Query, and Turborepo',
        'Nice to have:',
        '- Experience with Storybook',
      ].join('\n'),
    },
    {
      id: 'sample-principal-go-k8s',
      company: 'Ottermile Payroll',
      title: 'Principal Software Engineer',
      alignment: 0.94,
      confidence: 0.93,
      posting: [
        'Requirements:',
        '- 10+ years of backend engineering experience',
        '- Strong proficiency in Go and Kubernetes',
        '- Production PostgreSQL and Kafka pipelines',
      ].join('\n'),
    },
    {
      id: 'sample-principal-cloud-rust',
      company: 'Bramble Cloud',
      title: 'Principal Infrastructure Engineer',
      alignment: 0.91,
      confidence: 0.9,
      posting: [
        'Requirements:',
        '- Deep Rust and C++ systems experience',
        '- Linux kernel networking and Terraform automation',
      ].join('\n'),
    },
    {
      id: 'sample-backend-java-spring',
      company: 'Cinder Risk',
      title: 'Senior Backend Engineer',
      alignment: 0.93,
      confidence: 0.91,
      posting: [
        'Requirements:',
        '- Strong Java and Kafka experience',
        '- Production AWS and Datadog observability',
      ].join('\n'),
    },
    {
      id: 'sample-staff-fullstack-react-ts',
      company: 'Northstar Studio',
      title: 'Staff Software Engineer',
      alignment: 0.95,
      confidence: 0.93,
      posting: [
        'Requirements:',
        '- Strong TypeScript and React expertise',
        '- Playwright testing and Turborepo monorepo experience',
      ].join('\n'),
    },
    {
      id: 'sample-senior-swe-generic',
      company: 'Fernwick Legal',
      title: 'Senior Software Engineer',
      alignment: 0.92,
      confidence: 0.9,
      posting: 'Build product capabilities across our legal workflows and customer applications.',
    },
    {
      id: 'sample-senior-python-django',
      company: 'Loomway Commerce',
      title: 'Senior Software Engineer',
      alignment: 0.91,
      confidence: 0.89,
      posting: [
        'Requirements:',
        '- Strong Python and Django proficiency',
        '- PostgreSQL and Redis in production',
      ].join('\n'),
    },
    ...globalThis.Array.from({ length: 19 }, (_, index): AuditSamplePosting => {
      const variants = [
        {
          company: `Helixway ${index + 1}`,
          title: 'Senior Backend Engineer',
          posting: 'Requirements:\n- Strong Go and PostgreSQL experience\n- Production Kubernetes',
        },
        {
          company: `Alderbrook ${index + 1}`,
          title: 'Staff Platform Engineer',
          posting: 'Requirements:\n- Strong Python and Terraform experience\n- Datadog alerting',
        },
        {
          company: `Vespera ${index + 1}`,
          title: 'Senior Frontend Engineer',
          posting:
            'Requirements:\n- Strong TypeScript and React experience\n- Production GraphQL APIs',
        },
        {
          company: `Marigold ${index + 1}`,
          title: 'Software Engineer',
          posting: 'Work on customer-facing services with TypeScript and Python.',
        },
      ] as const;
      const pick = variants[index % variants.length] ?? variants[0];
      return {
        id: `sample-batch-${index + 1}`,
        company: pick.company,
        title: pick.title,
        alignment: 0.88 + (index % 8) * 0.01,
        confidence: 0.86 + (index % 8) * 0.01,
        posting: pick.posting,
      };
    }),
  ];
}

const validFactTiers = ['', 'impact', 'architecture', 'implementation', 'ops'] as const;
const validTechStatuses = ['confirmed', 'suggested', 'dismissed'] as const;
type SqlRecord = globalThis.Record<string, unknown>;
type QuickAuditSqlRow = {
  id: string;
  company: string;
  title: string;
  posting: string;
  score: number;
  recommendation: string;
  confidence: number;
};

function readDbAudit(dbPath: string, limit: number) {
  using db = new Database(dbPath, { readonly: true });
  const roles = db
    .query<SqlRecord, []>(
      'SELECT id, kind, employer, title, start, end, private, created_at, updated_at FROM bank_roles',
    )
    .all();
  const projects = db
    .query<SqlRecord, []>(
      'SELECT id, role_id, name, context, action, result, learning, active, private, created_at, updated_at FROM bank_projects',
    )
    .all();
  const facts = db
    .query<SqlRecord, []>(
      'SELECT id, project_id, text, tier, private, created_at, updated_at FROM bank_facts',
    )
    .all();
  const techs = db
    .query<SqlRecord, []>(
      'SELECT id, project_id, key, name, status, source, evidence, created_at, updated_at FROM bank_technologies',
    )
    .all();
  const bank: BankRecords = {
    roles: roles.map((r) => ({
      id: String(r['id']),
      kind: r['kind'] === 'side' ? 'side' : 'job',
      employer: String(r['employer'] ?? ''),
      title: String(r['title'] ?? ''),
      start: String(r['start'] ?? ''),
      end: String(r['end'] ?? ''),
      private: Boolean(r['private']),
      createdAt: String(r['created_at'] ?? stamp),
      updatedAt: String(r['updated_at'] ?? stamp),
    })),
    projects: projects.map((p) => ({
      id: String(p['id']),
      roleId: String(p['role_id'] ?? ''),
      name: String(p['name'] ?? ''),
      context: String(p['context'] ?? ''),
      action: String(p['action'] ?? ''),
      result: String(p['result'] ?? ''),
      learning: String(p['learning'] ?? ''),
      active: Boolean(p['active']),
      private: Boolean(p['private']),
      createdAt: String(p['created_at'] ?? stamp),
      updatedAt: String(p['updated_at'] ?? stamp),
    })),
    facts: facts.map((f): Fact => ({
      id: String(f['id']),
      projectId: String(f['project_id'] ?? ''),
      text: String(f['text'] ?? ''),
      tier: validFactTiers.find((t) => t === f['tier']) ?? '',
      private: Boolean(f['private']),
      createdAt: String(f['created_at'] ?? stamp),
      updatedAt: String(f['updated_at'] ?? stamp),
    })),
    technologies: techs.map((t): ProjectTechnology => ({
      id: String(t['id']),
      projectId: String(t['project_id'] ?? ''),
      key: String(t['key'] ?? ''),
      name: String(t['name'] ?? ''),
      status: validTechStatuses.find((s) => s === t['status']) ?? 'confirmed',
      source: t['source'] === 'found' ? 'found' : 'owner',
      evidence: String(t['evidence'] ?? ''),
      createdAt: String(t['created_at'] ?? stamp),
      updatedAt: String(t['updated_at'] ?? stamp),
    })),
  };

  const rows = db
    .query<QuickAuditSqlRow, [number]>(
      `SELECT j.id, j.company, j.title, j.posting, f.score, f.recommendation, f.confidence
       FROM jobs_jobs j JOIN jobs_fits f ON f.organization_id = j.organization_id AND f.id = j.id
       WHERE f.state = 'rated' AND f.depth = 'quick'
       ORDER BY j.found_at DESC LIMIT ?`,
    )
    .all(limit);

  const at = new Date();
  const targets = new Set<Triage.JobFamily>(['software_engineering']);
  const summary = rows.map((row) => {
    const conf = Math.min(1, Math.max(0.5, (row.confidence || 90) / 100));
    const decision: DecisionResult = {
      model: 'audit',
      usage: { inputTokens: 0, outputTokens: 0 },
      answers: {
        job_family: {
          type: 'choice',
          choice: 'software_engineering',
          probabilities: { software_engineering: conf, other: 1 - conf },
          confidence: conf,
          answerConfidence: conf,
        },
      },
    };
    const verdict = Triage.evaluateTriage(decision, targets, row, bank, at);
    const techMatch = FitTechnologies.technologyMatchOf(
      Technologies.findTechnologies(FitTechnologies.postingTextsOf(row)),
      bank,
    );
    const evidence = FitTechnologies.technologyEvidenceOf(techMatch, bank, at);
    return {
      id: row.id,
      company: row.company,
      title: row.title,
      oldScore: row.score,
      oldRec: row.recommendation,
      newScore: verdict.score,
      newRec: verdict.recommendation,
      qualCap: Qualifications.scoreCapOf(verdict.qualifications),
      missingTechs: evidence.filter((e) => e.level === 'missing').map((e) => e.name),
    };
  });

  const oldHigh = summary.filter((item) => item.oldScore >= 8);
  console.log(
    JSON.stringify(
      {
        sampledQuickJobs: summary.length,
        oldHigh89: oldHigh.length,
        oldHighDropped: oldHigh.filter((item) => item.newScore < item.oldScore).length,
        oldHighCappedByMissingRequired: oldHigh.filter((item) => item.qualCap < 10).length,
        oldApplyDowngraded: summary.filter(
          (item) => item.oldRec === 'Apply' && item.newRec !== 'Apply',
        ).length,
        rows: summary,
      },
      null,
      2,
    ),
  );
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dbIndex = args.indexOf('--db');
  if (dbIndex !== -1 && args[dbIndex + 1]) {
    const limitIndex = args.indexOf('--limit');
    const limit = limitIndex === -1 ? 30 : Math.max(1, Number(args[limitIndex + 1] ?? 30));
    readDbAudit(args[dbIndex + 1] ?? '', limit);
  } else {
    const report = QuickAudit.auditQuickFitSample(
      buildFixtureSamples(),
      buildFixtureBank(),
      new Date('2026-12-27T12:00:00.000Z'),
    );
    console.log(
      [
        `Quick-fit audit fixture (${report.total} quick-rated postings):`,
        `  Legacy 8-9 scores:                 ${report.legacyHighCount}/${report.total}`,
        `  Legacy Apply verdicts:             ${report.legacyApplyCount}/${report.total}`,
        `  Legacy 8-9s dropping score:        ${report.highScoreDroppedCount}/${report.legacyHighCount}`,
        `  Legacy 8-9s capped by missing req: ${report.highCappedByMissingRequiredCount}/${report.legacyHighCount}`,
        `  Legacy Apply downgraded:           ${report.applyDowngradedCount}/${report.legacyApplyCount}`,
        `  Genuine deep-stack 8/10 kept high: ${report.newHighCount}/${report.total}`,
        '',
        ...report.rows
          .slice(0, 8)
          .map(
            (row) =>
              `  ${row.company} — ${row.title}: ${row.legacyScore} ${row.legacyRecommendation} -> ${row.newScore} ${row.newRecommendation} (cap=${row.qualCap}, reqFound=${row.requiredFound}/${row.requiredTotal}, reqMissing=${row.requiredMissing}, mentionOnly=[${row.mentionOnlyTechs.join(',')}], missing=[${row.missingTechs.join(',')}])`,
          ),
      ].join('\n'),
    );
  }
}
