import { expect, test } from 'bun:test';

import { CareerDirectionSection } from '@features/studio/components/career-direction-parts';
import { FitContext } from '@features/studio/components/fit-context-parts';
import { InterviewPrepPanel } from '@features/studio/components/interview-prep-panel';
import { PostingDetails } from '@features/studio/components/job-application';
import { JobListRow } from '@features/studio/components/job-parts';
import { ResumeSnapshots, SaveVersionButton } from '@features/studio/components/resume-snapshots';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { StudioSource } from '@features/studio/components/studio-source';
import { TriageDigestBar } from '@features/studio/components/triage-digest-bar';
import { bankContract, factRecord, projectRecord } from '@repo/bank/contract/bank';
import { interviewPrepRecord } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import { jobsContract, preferencesId, preferencesRecord } from '@repo/jobs/contract/jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { Resume } from '@repo/jobs/contract/resume';
import { triageDigestId, triageDigestRecord } from '@repo/jobs/contract/triage-digest';
import { emptyProfile, profileContract } from '@repo/profile/contract/profile';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

const at = '2026-12-16T12:00:00.000Z';

const router: StudioRouter = {
  Link: ({ href, children }) => <a href={href}>{children}</a>,
  ExternalLink: ({ href, children }) => <a href={href}>{children}</a>,
  navigate: () => {},
  OnLeave: () => null,
  publicPage: '/',
  PlaceScreen: ({ title, children }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
};

const sampleJob: Job = {
  id: 'j1',
  source: 'pull',
  foundBy: '',
  companyId: 'c1',
  company: 'Harbor Systems',
  title: 'Staff Distributed Engineer',
  place: 'Remote',
  url: 'https://boards.greenhouse.io/harbor/jobs/1',
  postingKey: 'greenhouse:harbor:1',
  posting: 'Scale distributed consensus.',
  postedAt: '2026-09-01T00:00:00.000Z',
  closesAt: '',
  workplace: 'Remote',
  employment: 'Full-time',
  department: 'Core',
  pay: '$200k',
  listed: true,
  repostCount: 2,
  readState: 'done',
  readProblem: '',
  stage: 'Interviewing',
  appliedVia: '',
  appliedAt: '',
  followUpAt: '',
  notes: '',
  promptAlerts: [],
  foundAt: at,
  updatedAt: at,
};

const sampleFit: Fit = {
  id: 'j1',
  state: 'rated',
  problem: '',
  depth: 'deep',
  confidence: 90,
  score: 9,
  recommendation: 'Apply',
  summary: 'Strong two-sided match.',
  roleProblem: 'Keep consensus latency under 50 ms.',
  hiringContext: '4 active openings (3 software) across Core (3)',
  strengths: [{ text: 'Cut latency by 40%', factIds: ['f1'] }],
  gaps: [],
  gapTypes: [],
  technologies: [],
  stops: [],
  grade: 'A',
  qualifications: [],
  duties: [],
  skills: [],
  level: 'match',
  bankVersion: 'v1',
  requestedAt: at,
  ratedAt: at,
};

const contracts = [bankContract, jobsContract, profileContract];

test('CareerDirectionSection, FitContext, Ghost signals, ResumeSnapshots, InterviewPrepPanel, and TriageDigestBar render cleanly', async () => {
  const prep: InterviewPrep = {
    id: 'j1',
    state: 'ready',
    problem: '',
    roleProblems: [{ problem: 'Eliminate consensus tail spikes', evidence: 'Core backlog.' }],
    questions: [
      {
        question: 'How did you optimize tail latency?',
        answer: 'Cut tail p99 by 40% via pipelining.',
        factIds: ['f1'],
        gap: '',
      },
      {
        question: 'Describe your Raft failover testing.',
        answer: '',
        factIds: [],
        gap: 'No fault-injection Raft test recorded yet.',
      },
    ],
    hiringManagerNote: 'Cut tail p99 by 40% on our storage bus.',
    hiringManagerFactIds: ['f1'],
    bankVersion: 'v1',
    updatedAt: at,
  };
  const resume: Resume = {
    id: 'j1',
    state: 'ready',
    problem: '',
    lines: [{ part: 'Result', text: 'Cut tail p99 by 40% via pipelining.', factIds: ['f1'] }],
    snapshots: [
      {
        version: 1,
        reason: 'applied',
        savedAt: at,
        bankVersion: 'v1',
        lines: [{ part: 'Result', text: 'Cut tail p99 by 40% via pipelining.', factIds: ['f1'] }],
      },
    ],
    bankVersion: 'v1',
    updatedAt: at,
  };
  const state = poolState({
    lastSyncId: 1,
    tables: {
      [preferencesRecord.name]: [
        {
          id: preferencesId,
          ...noPreferences,
          targetProblems: 'Distributed systems',
          targetStages: ['early'],
          priorities: ['work', 'balance'],
          updatedAt: at,
        },
      ],
      [projectRecord.name]: [
        {
          id: 'p1',
          roleId: '',
          name: 'Storage Bus',
          context: '',
          action: '',
          result: '',
          learning: '',
          private: false,
          createdAt: at,
          updatedAt: at,
        },
      ],
      [factRecord.name]: [
        {
          id: 'f1',
          projectId: 'p1',
          text: 'Cut tail p99 by 40% via pipelining.',
          private: false,
          createdAt: at,
          updatedAt: at,
        },
      ],
      [interviewPrepRecord.name]: [prep],
      [triageDigestRecord.name]: [
        {
          id: triageDigestId,
          windowHours: 24,
          screenedCount: 12,
          keptCount: 4,
          rejectedCount: 7,
          spamCount: 1,
          closestRejected: [
            {
              postingKey: 'greenhouse:acme:9',
              company: 'Acme',
              title: 'Near Miss Engineer',
              url: 'https://boards.greenhouse.io/acme/jobs/9',
              score: 5,
              confidence: 70,
              screenedAt: at,
            },
          ],
          updatedAt: at,
        },
      ],
    },
  });

  const live = await renderLive(
    () => (
      <StudioSource studio={{ chat: null, modelSpend: null }}>
        <StudioRouterProvider router={router}>
          <CareerDirectionSection track={() => {}} />
          <FitContext fit={sampleFit} />
          <JobListRow job={sampleJob} fit={sampleFit} now={Date.UTC(2026, 11, 16)} />
          <PostingDetails job={sampleJob} now={Date.UTC(2026, 11, 16)} />
          <SaveVersionButton resume={resume} />
          <ResumeSnapshots
            snapshots={resume.snapshots}
            sources={{
              tree: {
                roles: [
                  {
                    role: {
                      id: 'r1',
                      employer: 'Quill Systems',
                      legalName: '',
                      title: 'Staff Engineer',
                      standardTitle: '',
                      location: '',
                      start: '2022-01',
                      end: '',
                      resumeRole: 'primary',
                      private: false,
                      website: '',
                      createdAt: at,
                      updatedAt: at,
                    },
                    projects: [
                      {
                        project: {
                          id: 'p1',
                          roleId: 'r1',
                          name: 'Core Bus',
                          context: '',
                          action: '',
                          result: '',
                          learning: '',
                          teamSize: '',
                          partners: '',
                          reach: '',
                          private: false,
                          createdAt: at,
                          updatedAt: at,
                        },
                        facts: [
                          {
                            id: 'f1',
                            projectId: 'p1',
                            text: 'Cut tail p99 by 40% via pipelining.',
                            private: false,
                            createdAt: at,
                            updatedAt: at,
                          },
                        ],
                      },
                    ],
                  },
                ],
                outside: [],
              },
              technologies: [],
              profile: emptyProfile(at),
              credentials: { education: [], certifications: [] },
            }}
            postingKeys={[]}
            company="Harbor"
          />
          <InterviewPrepPanel job={sampleJob} />
          <TriageDigestBar />
        </StudioRouterProvider>
      </StudioSource>
    ),
    state,
    [],
    {
      records: contracts.flatMap((contract) => [...contract.records]),
      commands: contracts.flatMap((contract) => [...contract.commands]),
    },
  );

  try {
    const html = live.container.innerHTML;
    expect(html).toContain('Problems you want to work on');
    expect(html).toContain('Keep consensus latency under 50 ms.');
    expect(html).toContain('4 active openings (3 software) across Core (3)');
    expect(html).toContain('Reposted');
    expect(html).toContain('Save version');
    expect(html).toContain('Saved versions (1)');
    expect(html).toContain('Eliminate consensus tail spikes');
    expect(html).toContain('How did you optimize tail latency?');
    expect(html).toContain('Bank gap: No fault-injection Raft test recorded yet.');
    expect(html).toContain('Cut tail p99 by 40% on our storage bus.');
    expect(html).toContain('Last 24h triage: 12 screened · 4 kept · 7 filtered · 1 blocked spam');

    const reviewBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Review 1 closest filtered'),
    );
    expect(reviewBtn).toBeDefined();
    await live.change(() => {
      reviewBtn?.click();
    });
    expect(live.container.innerHTML).toContain('Near Miss Engineer');
    expect(live.container.innerHTML).toContain('Add to Jobs');

    const versionsBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Saved versions (1)'),
    );
    expect(versionsBtn).toBeDefined();
    await live.change(() => {
      versionsBtn?.click();
    });
    const viewVersionBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('View version'),
    );
    expect(viewVersionBtn).toBeDefined();
    await live.change(() => {
      viewVersionBtn?.click();
    });
    expect(live.container.innerHTML).toContain('Hide version');
    expect(live.container.innerHTML).toContain('Quill Systems');
    expect(live.container.innerHTML).toContain('• Cut tail p99 by 40% via pipelining.');
  } finally {
    await live.unmount();
  }
});
