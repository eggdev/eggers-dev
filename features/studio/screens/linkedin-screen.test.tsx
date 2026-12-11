import { expect, mock, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { StudioSource } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { LinkedInScreen } from '@features/studio/screens/linkedin-screen';
import { ProfileScreen } from '@features/studio/screens/profile-screen';
import {
  bankContract,
  factRecord,
  projectRecord,
  roleRecord,
  technologyRecord,
} from '@repo/bank/contract/bank';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import { jobsContract } from '@repo/jobs/contract/jobs';
import {
  editLinkedIn,
  linkedinId,
  linkedinRecord,
  writeLinkedIn,
} from '@repo/jobs/contract/linkedin';
import {
  linkedInBankOf,
  linkedInBankVersion,
  linkedInProfileOf,
} from '@repo/jobs/contract/linkedin-sources';
import { emptyProfile, profileContract, profileRecord } from '@repo/profile/contract/profile';
import { upsertChange } from '@repo/sync/contract/change';
import type { RowOf } from '@repo/sync/contract/record';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';
import type { Change } from '@repo/sync/types/protocol';

const at = '2026-12-10T12:00:00.000Z';
const scope = { organizationId: 'test' };
const stamp = { private: false, createdAt: at, updatedAt: at };
const profile = {
  ...emptyProfile(at),
  name: 'Robin Vale',
  headline: 'Platform Engineer',
  pitch: 'I build queues.',
};
const role: Role = {
  ...stamp,
  id: 'r1',
  employer: 'Quillfeather',
  title: 'Platform Engineer',
  website: '',
  start: '2024-01',
  end: '',
};
const side: Role = { ...role, id: 'r2', kind: 'side', employer: 'Pocket Ledger', title: 'Creator' };
const project: Project = {
  ...stamp,
  id: 'p1',
  roleId: role.id,
  name: 'Payments queue',
  context: '',
  action: '',
  result: '',
  learning: '',
};
const sideProject = { ...project, id: 'p2', roleId: side.id, name: side.employer };
const privateProject = { ...project, id: 'p3', private: true };
const fact: Fact = {
  ...stamp,
  id: 'f1',
  projectId: project.id,
  text: 'Built a payments queue in Go.',
};
const sideFact: Fact = {
  ...stamp,
  id: 'f2',
  projectId: sideProject.id,
  text: 'Built a ledger in Go.',
};
const tech = (
  name: string,
  projectId: string,
  status: ProjectTechnology['status'] = 'confirmed',
): ProjectTechnology => ({
  id: `${projectId}:${name}`,
  projectId,
  name,
  key: name.toLowerCase(),
  status,
  source: 'owner',
  evidence: '',
  createdAt: at,
  updatedAt: at,
});
const technologies = [
  tech('Go', project.id),
  tech('Go', sideProject.id),
  tech('Docker', project.id),
  tech('Rust', privateProject.id),
  tech('Swift', project.id, 'suggested'),
];
const bank = {
  roles: [role, side],
  projects: [project, sideProject, privateProject],
  facts: [fact, sideFact],
  technologies,
  education: [],
  certifications: [],
};
const writing: RowOf<typeof linkedinRecord> = {
  id: linkedinId,
  updatedAt: at,
  bankVersion: '',
  state: 'writing',
  problem: '',
  headline: '',
  about: '',
  entries: [],
};
const ready: typeof writing = {
  ...writing,
  state: 'ready',
  bankVersion: linkedInBankVersion(linkedInBankOf(bank), linkedInProfileOf(profile)),
  headline: profile.headline,
  about: profile.pitch,
  entries: [
    { roleId: role.id, text: fact.text, factIds: [fact.id] },
    { roleId: side.id, text: sideFact.text, factIds: [sideFact.id] },
  ],
};
const failed: typeof writing = { ...writing, state: 'failed', problem: 'not-connected' };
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
const render = (Screen: typeof LinkedInScreen | typeof ProfileScreen, record?: typeof writing) =>
  renderLive(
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
        [roleRecord.name]: bank.roles,
        [projectRecord.name]: bank.projects,
        [factRecord.name]: bank.facts,
        [technologyRecord.name]: bank.technologies,
        [linkedinRecord.name]: record ? [record] : [],
      },
    }),
    [],
    {
      records: contracts.flatMap(({ records }) => [...records]),
      commands: contracts.flatMap(({ commands }) => [...commands]),
    },
  );

const delta = (syncId: number, change: Change, transactionId: string | null = null) => [
  { syncId, transactionId, changes: [change] },
];
const changeOf = (copy: typeof writing) => upsertChange(linkedinRecord, copy, scope);
function button(container: HTMLElement, label: string) {
  const control = [...container.querySelectorAll('button')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent) === label,
  );
  if (!(control instanceof HTMLButtonElement)) {
    throw new Error(`No button named ${label}`);
  }
  return control;
}
function enter(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!set) {
    throw new Error('Could not set textbox value.');
  }
  set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
}

test('Profile links to LinkedIn and shows empty, writing, failed, ready and stale states', async () => {
  const live = await render(ProfileScreen);
  try {
    const section = live.container.querySelector('[role="region"][aria-label="LinkedIn"]');
    expect(section?.querySelector(`a[href="${studioPaths.linkedin}"]`)?.textContent).toBe(
      'Open LinkedIn copy',
    );
    const status = () => section?.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe('Not written yet');
    const states = [
      [writing, 'Writing…'],
      [failed, 'Failed'],
      [ready, 'Ready'],
    ] as const;
    for (const [index, [row, label]] of states.entries()) {
      await live.change(() => live.pool.applyDeltas(delta(index + 2, changeOf(row))));
      expect(status()).toBe(label);
    }
    await live.change(() =>
      live.pool.applyDeltas(
        delta(5, upsertChange(factRecord, { ...fact, text: 'Built a queue in Go.' }, scope)),
      ),
    );
    expect(status()).toBe('Ready — bank changed since this was written');
  } finally {
    await live.unmount();
  }
});

test('the editor requests a write, exposes failure, and copies each kind of saved text and confirmed skills', async () => {
  const live = await render(LinkedInScreen);
  const clipboard = mock((_text: string) => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: clipboard },
  });
  const click = (label: string) => live.change(() => button(live.container, label).click());
  try {
    expect(live.container.textContent).toContain('Not written yet');
    await click('Write LinkedIn copy');
    const [request] = live.pool.unsent();
    expect(request).toMatchObject({ command: writeLinkedIn.name });
    await live.change(() => live.pool.applyDeltas(delta(2, changeOf(writing), request?.id)));
    expect(live.container.textContent).toContain('Writing…');
    await live.change(() => live.pool.applyDeltas(delta(3, changeOf(failed))));
    expect(live.container.querySelector('[role="alert"]')?.textContent).toContain('not connected');
    await live.change(() => live.pool.applyDeltas(delta(4, changeOf(ready))));
    const screen = live.container.textContent;
    for (const text of [
      'Experience',
      'Projects',
      'January 2024',
      'Go · Docker',
      '17 / 220',
      '15 / 2,600',
      '29 / 2,000',
    ]) {
      expect(screen).toContain(text);
    }
    expect(screen).not.toContain('Rust');
    expect(screen).not.toContain('Swift');
    await click('Copy Headline');
    await click('Copy About');
    await click('Copy Description for Quillfeather');
    await click('Copy Description for Pocket Ledger');
    await click('Copy skills');
    await click('Copy all');
    expect(clipboard.mock.calls.map(([value]) => value)).toEqual([
      ready.headline,
      ready.about,
      fact.text,
      sideFact.text,
      'Go\nDocker',
      `${ready.headline}\n\n${ready.about}\n\nExperience\n\nPlatform Engineer · Quillfeather · January 2024 – Present\n${fact.text}\n\nProjects\n\nCreator · Pocket Ledger · January 2024 – Present\n${sideFact.text}\n\nTop skills\nGo\nDocker`,
    ]);
    await live.change(() =>
      live.pool.applyDeltas(delta(5, upsertChange(factRecord, { ...fact, private: true }, scope))),
    );
    expect(live.container.textContent).toContain('A source is no longer public or available');
    expect(live.container.querySelector('textarea')).toBeNull();
    expect(live.container.querySelector('[aria-label="Copy all"]')).toBeNull();
  } finally {
    await live.unmount();
  }
});

test('inline headline edits check the draft and save through the server command', async () => {
  const live = await render(LinkedInScreen, ready);
  try {
    const headline = live.container.querySelector('input');
    if (!headline) {
      throw new Error('Headline field is missing.');
    }
    // React loaded before Happy DOM and installed its legacy input-event fallback.
    Object.assign(headline, { attachEvent: () => {}, detachEvent: () => {} });
    await live.change(() => headline.focus());
    await live.change(() => enter(headline, 'Principal Engineer'));
    await live.change(() => headline.blur());
    expect(live.container.textContent).toContain('“Principal” is not in the facts');
    expect(live.pool.unsent()).toEqual([]);
    const fixed = 'Platform Engineer at Quillfeather';
    await live.change(() => headline.focus());
    await live.change(() => enter(headline, fixed));
    await live.change(() => headline.blur());
    const [request] = live.pool.unsent();
    expect(request).toMatchObject({
      command: editLinkedIn.name,
      input: { section: 'headline', text: fixed },
    });
    await live.change(() =>
      live.pool.applyDeltas(delta(2, changeOf({ ...ready, headline: fixed }), request?.id)),
    );
    expect(headline.value).toBe(fixed);
    expect(live.container.textContent).toContain('All changes saved');
  } finally {
    await live.unmount();
  }
});
