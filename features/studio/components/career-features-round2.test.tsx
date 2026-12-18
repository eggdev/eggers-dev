import { expect, test } from 'bun:test';

import { InterviewPrepPanel } from '@features/studio/components/interview-prep-panel';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { StudioSource } from '@features/studio/components/studio-source';
import { TriageDigestBar } from '@features/studio/components/triage-digest-bar';
import { editProjectLocal } from '@repo/bank/commands/bank';
import { bankContract, editProject, factRecord, projectRecord } from '@repo/bank/contract/bank';
import { interviewPrepRecord } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import { addJob, jobsContract } from '@repo/jobs/contract/jobs';
import type { Job } from '@repo/jobs/contract/jobs';
import { triageDigestId, triageDigestRecord } from '@repo/jobs/contract/triage-digest';
import { profileContract } from '@repo/profile/contract/profile';
import { localChange } from '@repo/sync/contract/command';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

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

const contracts = [bankContract, jobsContract, profileContract];

const sampleJob: Job = {
  id: 'j1',
  source: 'typed',
  foundBy: '',
  companyId: '',
  company: 'Harbor Systems',
  title: 'Router Engineer',
  place: 'Remote',
  url: '',
  postingKey: '',
  posting: 'Operate packet routers.',
  postedAt: '',
  closesAt: '',
  workplace: 'Remote',
  employment: '',
  department: '',
  pay: '',
  listed: true,
  repostCount: 0,
  readState: 'done',
  readProblem: '',
  stage: 'Interviewing',
  appliedVia: '',
  appliedAt: '',
  followUpAt: '',
  notes: '',
  promptAlerts: [],
  foundAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-18T10:00:00.000Z',
};

test('InterviewPrepPanel hides answers, hiring-manager note, and Copy note when cited facts are deleted, keeps live Learning citations, and recovers 1h stalled writing runs', async () => {
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const prep: InterviewPrep = {
    id: 'j1',
    state: 'writing',
    problem: '',
    roleProblems: [{ problem: 'Operate packet routers', evidence: 'Operate packet routers.' }],
    questions: [
      {
        question: 'How did you reduce latency?',
        answer: 'Deleted metric: cut 99 ms.',
        factIds: ['f-deleted'],
        gap: '',
      },
      {
        question: 'What lock lesson did you learn?',
        answer: 'Avoid batching 50000 writes in one lock.',
        factIds: ['learning:p1'],
        gap: '',
      },
    ],
    hiringManagerNote: 'Unsupported secret note to hide.',
    hiringManagerFactIds: ['f-deleted'],
    bankVersion: 'v1',
    updatedAt: hourAgo,
  };

  const capturedAdds: Array<{
    readonly screenedKey?: string | null;
    readonly company?: string | null;
  }> = [];
  const captureAdd = localChange(addJob, (_draft, input) => {
    capturedAdds.push({ screenedKey: input.screenedKey, company: input.company });
  });

  const state = poolState({
    lastSyncId: 1,
    tables: {
      [projectRecord.name]: [
        {
          id: 'p1',
          roleId: 'r1',
          name: 'Edge Router',
          context: '',
          action: '',
          result: '',
          learning: 'Avoid batching 50000 writes in one lock.',
          private: false,
          createdAt: hourAgo,
          updatedAt: hourAgo,
        },
      ],
      [factRecord.name]: [],
      [interviewPrepRecord.name]: [prep],
      [triageDigestRecord.name]: [
        {
          id: triageDigestId,
          windowHours: 24,
          screenedCount: 2,
          keptCount: 0,
          rejectedCount: 2,
          spamCount: 0,
          closestRejected: [
            {
              postingKey: 'hn:999',
              company: 'Indie Co',
              title: 'Systems Engineer',
              url: '',
              score: 6,
              confidence: 75,
              screenedAt: hourAgo,
            },
          ],
          updatedAt: hourAgo,
        },
      ],
    },
  });

  const live = await renderLive(
    () => (
      <StudioSource studio={{ chat: null, modelSpend: null }}>
        <StudioRouterProvider router={router}>
          <InterviewPrepPanel job={sampleJob} />
          <TriageDigestBar />
        </StudioRouterProvider>
      </StudioSource>
    ),
    state,
    [captureAdd, editProjectLocal],
    {
      records: contracts.flatMap((c) => [...c.records]),
      commands: contracts.flatMap((c) => [...c.commands]),
    },
  );

  try {
    const html = live.container.innerHTML;
    // P1-6: deleted evidence hides unsupported answer, note, and Copy/Share note buttons
    expect(html).not.toContain('Deleted metric: cut 99 ms.');
    expect(html).not.toContain('Unsupported secret note to hide.');
    expect(html).not.toContain('Copy note');
    expect(html).not.toContain('Share note');
    expect(html).toContain('Cited bank evidence was removed.');

    // P2-6 UI: live Learning citation renders cleanly with lesson link
    expect(html).toContain('Avoid batching 50000 writes in one lock.');
    expect(html).toContain('Open lesson in bank');

    // P2-3: 1-hour-old writing row shows stalled status and enabled regenerate button
    expect(html).toContain('stalled after 5 minutes');
    const regenBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Regenerate interview prep'),
    );
    expect(regenBtn).toBeDefined();
    expect(regenBtn?.disabled).toBe(false);

    // P2-4 UI: promoting from TriageDigestBar sends screenedKey: 'hn:999'
    const reviewBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Review 1 closest filtered'),
    );
    await live.change(() => {
      reviewBtn?.click();
    });
    const addBtn = [...live.container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Add to Jobs'),
    );
    expect(addBtn).toBeDefined();
    await live.change(() => {
      addBtn?.click();
    });
    expect(capturedAdds).toEqual([{ screenedKey: 'hn:999', company: 'Indie Co' }]);

    // Clearing project.learning hides the learning-backed answer cleanly
    await live.change(() => {
      live.pool.run(editProject, {
        id: 'p1',
        name: 'Edge Router',
        context: '',
        action: '',
        result: '',
        learning: '',
      });
    });
    expect(live.container.innerHTML).not.toContain('Avoid batching 50000 writes in one lock.');
  } finally {
    await live.unmount();
  }
});
