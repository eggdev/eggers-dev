import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { StudioSource } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { GeneralResumeScreen } from '@features/studio/screens/general-resume-screen';
import { ProfileScreen } from '@features/studio/screens/profile-screen';
import { bankContract, factRecord, projectRecord } from '@repo/bank/contract/bank';
import type { Fact, Project } from '@repo/bank/contract/bank';
import { jobsContract } from '@repo/jobs/contract/jobs';
import { generalResumeId, resumeRecord, writeResume } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { emptyProfile, profileContract, profileRecord } from '@repo/profile/contract/profile';
import { upsertChange } from '@repo/sync/contract/change';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

const at = '2026-12-11T12:00:00Z';
const scope = { organizationId: 'test' };
const profile = { ...emptyProfile(at), name: 'Robin Vale' };
const stamp = { private: false, createdAt: at, updatedAt: at };
const project: Project = {
  id: 'p1',
  roleId: '',
  name: 'Payments queue',
  context: '',
  action: '',
  result: '',
  learning: '',
  ...stamp,
};
const fact: Fact = {
  id: 'f1',
  projectId: 'p1',
  text: 'Built a payments queue.',
  ...stamp,
};
const writing: Resume = {
  id: generalResumeId,
  state: 'writing',
  lines: [],
  problem: '',
  bankVersion: '',
  updatedAt: at,
};
const ready: Resume = {
  ...writing,
  state: 'ready',
  lines: [{ part: 'Action', text: fact.text, factIds: [fact.id] }],
};
const failed: Resume = { ...ready, state: 'failed', problem: 'unreadable' };

const router: StudioRouter = {
  Link: ({ href, children }) => <a href={href}>{children}</a>,
  ExternalLink: ({ href, children }) => <a href={href}>{children}</a>,
  navigate: () => {},
  OnLeave: () => null,
  publicPage: '/',
  PlaceScreen: ({ title, children, back }) => (
    <main>
      <h1>{title}</h1>
      {back ? <a href={back.href}>{back.label}</a> : null}
      {children}
    </main>
  ),
};

const contracts = [bankContract, jobsContract, profileContract];
function render(Screen: typeof ProfileScreen | typeof GeneralResumeScreen) {
  return renderLive(
    () => (
      <StudioSource studio={{ chat: null, modelSpend: null }}>
        <StudioRouterProvider router={router}>
          <Screen />
        </StudioRouterProvider>
      </StudioSource>
    ),
    poolState({
      lastSyncId: 1,
      tables: {
        [profileRecord.name]: [profile],
        [projectRecord.name]: [project],
        [factRecord.name]: [fact],
      },
    }),
    [],
    {
      records: contracts.flatMap((contract) => [...contract.records]),
      commands: contracts.flatMap((contract) => [...contract.commands]),
    },
  );
}

const buttons = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLButtonElement>('button'),
];
const pdfLink = (container: HTMLElement) => container.querySelector('a[href="/resume.pdf"]');
const upsertResume = (resume: Resume, syncId: number, transactionId: string | null = null) => [
  { syncId, transactionId, changes: [upsertChange(resumeRecord, resume, scope)] },
];

test('Profile links to the editor and its general resume status follows sync and privacy changes', async () => {
  const live = await render(ProfileScreen);
  try {
    const link = live.container.querySelector(`a[href="${studioPaths.generalResume}"]`);
    expect(link?.textContent).toBe('Open general resume');
    expect(live.container.textContent).toContain('Not written yet');
    await live.change(() => live.pool.applyDeltas(upsertResume(writing, 2)));
    expect(live.container.textContent).toContain('Writing…');
    await live.change(() => live.pool.applyDeltas(upsertResume(failed, 3)));
    expect(live.container.textContent).toContain('Failed');
    await live.change(() => live.pool.applyDeltas(upsertResume(ready, 4)));
    expect(live.container.textContent).toContain('Ready — downloadable at /resume.pdf');
    await live.change(() =>
      live.pool.applyDeltas([
        {
          syncId: 5,
          transactionId: null,
          changes: [upsertChange(factRecord, { ...fact, private: true }, scope)],
        },
      ]),
    );
    expect(live.container.textContent).toContain('No current public lines to download.');
    expect(live.container.textContent).not.toContain('Ready — downloadable');
  } finally {
    await live.unmount();
  }
});

test('the general editor writes the reserved resume, shows citations and exports, and hides a private line', async () => {
  const live = await render(GeneralResumeScreen);
  const click = (name: string) =>
    live.change(() =>
      buttons(live.container)
        .find((button) => button.textContent === name)
        ?.click(),
    );
  try {
    expect(pdfLink(live.container)).toBe(null);
    await click('Write general resume');
    const [transaction] = live.pool.unsent();
    expect(transaction).toMatchObject({
      command: writeResume.name,
      input: { id: generalResumeId },
    });
    await live.change(() => live.pool.applyDeltas(upsertResume(writing, 2, transaction?.id)));
    expect(live.container.textContent).toContain('Writing…');
    expect(pdfLink(live.container)).toBe(null);
    await live.change(() => live.pool.applyDeltas(upsertResume(ready, 3)));
    expect(pdfLink(live.container)?.textContent).toBe('Open public PDF');
    expect(live.container.querySelector('textarea')?.value).toBe(fact.text);
    await click('Facts behind this line');
    expect(live.container.querySelector('[role="group"]')?.textContent).toContain(fact.text);
    expect(buttons(live.container).map((button) => button.textContent)).toEqual(
      expect.arrayContaining([
        'Write resume again',
        'Download PDF',
        'Download DOCX',
        'Download .md',
        'Copy text',
      ]),
    );
    await click('Write resume again');
    expect(live.pool.unsent().map(({ command, input }) => ({ command, input }))).toEqual([
      { command: writeResume.name, input: expect.objectContaining({ id: generalResumeId }) },
    ]);
    await live.change(() =>
      live.pool.applyDeltas([
        {
          syncId: 4,
          transactionId: null,
          changes: [upsertChange(projectRecord, { ...project, private: true }, scope)],
        },
      ]),
    );
    expect(pdfLink(live.container)).toBe(null);
    expect(live.container.querySelector('textarea')).toBe(null);
    expect(live.container.textContent).toContain('1 line is hidden');
  } finally {
    await live.unmount();
  }
});

test('the general editor explains when a refused line is excluded from the public PDF', async () => {
  const notice = 'Refused lines stay off the public PDF until you edit or rewrite them.';
  const live = await render(GeneralResumeScreen);
  try {
    await live.change(() => live.pool.applyDeltas(upsertResume(ready, 2)));
    expect(live.container.textContent).not.toContain(notice);
    const refused: Resume = {
      ...ready,
      lines: ready.lines.map((line) => ({
        ...line,
        refused: { text: 'Led the payments team.', reason: 'The bank does not support this.' },
      })),
    };
    await live.change(() => live.pool.applyDeltas(upsertResume(refused, 3)));
    expect(live.container.textContent).toContain(notice);
    expect(pdfLink(live.container)).toBe(null);
  } finally {
    await live.unmount();
  }
});
