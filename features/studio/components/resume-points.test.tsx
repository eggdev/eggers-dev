import { expect, test } from 'bun:test';

import { pointCoverageOf, pointSummaryOf } from '@features/studio/components/resume-coverage';
import { groundingFrom, resumeSections } from '@features/studio/components/resume-export';
import type { ResumeSources } from '@features/studio/components/resume-export';
import { PointsPanel } from '@features/studio/components/resume-points';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import { basisOf } from '@repo/jobs/contract/resume-grounding';
import { jobsClient } from '@repo/jobs/runtime/client';
import { emptyProfile } from '@repo/profile/contract/profile';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

/*
 * Every point of the posting against the resume, worked out on the device
 * from the rating's points and the lines that the current bank supports.
 */

const at = '2026-12-01T00:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };
const role = (id: string, employer: string, start: string, end = ''): Role => ({
  id,
  employer,
  title: 'Engineer',
  start,
  end,
  website: '',
  ...stamps,
});
const project = (id: string, roleId: string): Project => ({
  id,
  roleId,
  name: id,
  context: '',
  action: '',
  result: '',
  learning: '',
  active: false,
  ...stamps,
});
const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  ...stamps,
});

const sources: ResumeSources = {
  tree: bankTree(
    [
      role('r-old', 'Brindlewood Maps', '2018-02', '2020-12'),
      role('r-now', 'Quillfeather', '2021-03'),
    ],
    [project('p-queue', 'r-now'), project('p-maps', 'r-old')],
    [
      fact('f-backlog', 'p-queue', 'Cut the queue backlog by 40 percent in one quarter.'),
      fact('f-guide', 'p-queue', 'Wrote the on-call guide that new engineers use.'),
      fact('f-kafka', 'p-queue', 'Moved the queue to Kafka.'),
      fact('f-tiles', 'p-maps', 'Moved tile rendering to a queue.'),
    ],
  ),
  technologies: [],
  profile: emptyProfile(at),
  credentials: { education: [], certifications: [] },
};

const grounding = groundingFrom(sources);
const reworded = (part: Resume['lines'][number]['part'], text: string, factIds: Array<string>) => ({
  part,
  text,
  factIds,
  basis: basisOf(grounding.sourcesOf({ part, factIds }) ?? []),
});

/** Two quotes that show, a reworded line whose facts changed since its check, and one still checking. */
const lines: Resume['lines'] = [
  {
    part: 'Result',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
    factIds: ['f-backlog'],
  },
  { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
  { ...reworded('Action', 'Wrote an on-call guide for new engineers', ['f-guide']), basis: 'old' },
  { ...reworded('Action', 'Moved the queue to Kafka', ['f-kafka']), checking: true },
];

/** The points of a rating: F1 is f-backlog, F2 f-guide, F3 f-kafka, F4 f-tiles in the prompt's numbering. */
const pointsFit = {
  qualifications: [
    { kind: 'required', text: 'Queue work in production', status: 'found', factIds: ['f-backlog'] },
    { kind: 'preferred', text: 'Map rendering', status: 'unclear', factIds: ['f-tiles'] },
    { kind: 'required', text: 'Terraform', status: 'missing', factIds: [] },
    { kind: 'required', text: 'Led a platform team', status: 'found', factIds: ['f-removed'] },
  ],
  duties: [
    { text: 'Write on-call guides', status: 'found', factIds: ['f-guide'] },
    { text: 'Run Kafka', status: 'unclear', factIds: ['f-kafka'] },
  ],
} as const;

const pointView = (coverage: ReturnType<typeof pointCoverageOf>) =>
  coverage.items.map((item) => [
    item.kind,
    item.text,
    item.state,
    item.answers.map((answer) => [answer.index, answer.facts.map((cited) => cited.number)]),
    item.offer?.number ?? null,
  ]);

test('every point shows the lines that answer it: checked, open with a fact to add, adjacent, or backed by no fact', () => {
  const coverage = pointCoverageOf(pointsFit, resumeSections(lines, sources), sources.tree);
  expect(pointView(coverage)).toEqual([
    ['required', 'Queue work in production', 'checked', [[0, [1]]], null],
    // An adjacent point counts a line that cites its near fact only as partial.
    ['preferred', 'Map rendering', 'adjacent', [[1, [4]]], null],
    ['required', 'Terraform', 'unbacked', [], null],
    // The fact behind it is gone from the bank, so nothing backs it now.
    ['required', 'Led a platform team', 'unbacked', [], null],
    // Its line is hidden: the facts changed since the check. Its fact is offered as a line.
    ['duty', 'Write on-call guides', 'open', [], 2],
    // Its only line still waits for the check, so nothing addresses it yet.
    ['duty', 'Run Kafka', 'adjacent', [], null],
  ]);
  expect(coverage.items.find((item) => item.text === 'Run Kafka')?.projectId).toBe('p-queue');
  expect(coverage.everyBox).toBe(false);
  expect(pointSummaryOf(coverage)).toBe('1 of 6 points, 1 adjacent');
});

test('the points follow the lines after an edit: a rewritten line opens its point, and an added line checks one', () => {
  const edited = lines.with(0, {
    part: 'Result',
    text: 'Moved tile rendering to a queue.',
    factIds: ['f-tiles'],
  });
  const added = [
    ...edited,
    {
      part: 'Action',
      text: 'Wrote the on-call guide that new engineers use.',
      factIds: ['f-guide'],
    },
  ] satisfies Resume['lines'];
  const coverage = pointCoverageOf(pointsFit, resumeSections(added, sources), sources.tree);
  const states = new Map(coverage.items.map((item) => [item.text, item]));
  expect(states.get('Queue work in production')?.state).toBe('open');
  expect(states.get('Queue work in production')?.offer?.number).toBe(1);
  expect(states.get('Write on-call guides')?.state).toBe('checked');
  expect(states.get('Write on-call guides')?.answers.map((answer) => answer.index)).toEqual([4]);
});

test('every box is checked only when each point is found and answered, and a rating from before the duties reads as its qualifications', () => {
  const sections = resumeSections(lines, sources);
  const older = { qualifications: [pointsFit.qualifications[0]] };
  const coverage = pointCoverageOf(older, sections, sources.tree);
  expect(coverage.items.map((item) => [item.kind, item.state])).toEqual([['required', 'checked']]);
  expect(pointSummaryOf(coverage)).toBe('Every box checked');
  // An unclear point never checks a box, even with a line that cites its fact.
  const near = pointCoverageOf(
    { qualifications: [{ ...pointsFit.qualifications[0], status: 'unclear' }] },
    sections,
    sources.tree,
  );
  expect(near.everyBox).toBe(false);
  expect(pointSummaryOf(near)).toBe('0 of 1 points, 1 adjacent');
  // A rating with no checks has no points, and the view shows nothing.
  expect(pointCoverageOf({}, sections, sources.tree).items).toEqual([]);
});

const router: StudioRouter = {
  Link: ({ href, children }) => <a href={href}>{children}</a>,
  ExternalLink: ({ href, className, children }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  navigate: () => {},
  OnLeave: () => null,
  publicPage: '/',
  PlaceScreen: ({ children }) => <div>{children}</div>,
};

const renderPanel = (
  fit: Parameters<typeof pointCoverageOf>[0],
  add: (factId: string, text: string) => void,
  stale = false,
) =>
  renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <PointsPanel
          fit={fit}
          sections={resumeSections(lines, sources)}
          tree={sources.tree}
          stale={stale}
          add={add}
        />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

test('the Every point view shows each point with its line, adds the fact of an open one, and leads into the bank for the rest', async () => {
  const added: Array<[string, string]> = [];
  const live = await renderPanel(pointsFit, (factId, text) => added.push([factId, text]));
  try {
    const items = [...live.container.querySelectorAll('[role="listitem"]')];
    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
      'Queue work in production: Checked',
      'Map rendering: Adjacent',
      'Terraform: No fact backs this yet',
      'Led a platform team: No fact backs this yet',
      'Write on-call guides: No line yet',
      'Run Kafka: Adjacent',
    ]);
    expect(live.container.querySelector('[role="status"]')?.textContent).toBe(
      '1 of 6 points, 1 adjacent',
    );
    const [checked, adjacent, unbacked] = items;
    expect(checked?.textContent).toContain('Required');
    expect(checked?.textContent).toContain(
      '“Cut the queue backlog by 40 percent in one quarter.”F1: Cut the queue backlog',
    );
    expect(adjacent?.textContent).toContain('Your bank shows work near this, not this itself.');
    expect(adjacent?.querySelector('a')?.getAttribute('href')).toBe('/studio/bank/p-maps');
    expect(unbacked?.querySelector('a')?.getAttribute('href')).toBe('/studio/bank');
    expect(items[5]?.textContent).toContain('Responsibility');
    const add = [...live.container.querySelectorAll('[role="button"]')].find(
      (element) => element.textContent === 'Add line from fact F2',
    );
    if (!(add instanceof HTMLElement)) {
      throw new TypeError('No button "Add line from fact F2".');
    }
    await live.change(() => add.click());
    expect(added).toEqual([['f-guide', 'Wrote the on-call guide that new engineers use.']]);
  } finally {
    await live.unmount();
  }
});

test('the view says "Every box checked" when each point is found and answered, and shows nothing with no points', async () => {
  const live = await renderPanel({ qualifications: [pointsFit.qualifications[0]] }, () => {});
  try {
    expect(live.container.querySelector('[role="status"]')?.textContent).toBe('Every box checked');
    // A rating from before the duties says how to read them.
    expect(live.container.textContent).toContain('Rate the job again to read its responsibilities');
  } finally {
    await live.unmount();
  }
  const none = await renderPanel({}, () => {});
  try {
    expect(none.container.textContent).toBe('');
  } finally {
    await none.unmount();
  }
});

test('a Summary line answers no point: only a bullet that cites its fact checks it', () => {
  const summary = {
    part: 'Summary',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
    factIds: ['f-backlog'],
  } satisfies Resume['lines'][number];
  const onlySummary = [summary, ...lines.slice(1)];
  const coverage = pointCoverageOf(
    { qualifications: [pointsFit.qualifications[0]] },
    resumeSections(onlySummary, sources),
    sources.tree,
  );
  expect(coverage.items.map((item) => [item.state, item.offer?.number ?? null])).toEqual([
    ['open', 1],
  ]);
});

test('a rating of an older bank says so, and never says "Every box checked"', async () => {
  const older = { qualifications: [pointsFit.qualifications[0]] };
  expect(pointCoverageOf(older, resumeSections(lines, sources), sources.tree, true).everyBox).toBe(
    false,
  );
  const live = await renderPanel(older, () => {}, true);
  try {
    expect(live.container.querySelector('[role="alert"]')?.textContent).toBe(
      'Your bank changed since this rating. Rate again before relying on Every point.',
    );
    expect(live.container.querySelector('[role="status"]')?.textContent).toBe('1 of 1 points');
  } finally {
    await live.unmount();
  }
  // A rating with duties has read the responsibilities, so it does not ask for another.
  const current = await renderPanel(pointsFit, () => {});
  try {
    expect(current.container.querySelector('[role="alert"]')).toBeNull();
    expect(current.container.textContent).not.toContain('Rate the job again');
  } finally {
    await current.unmount();
  }
});
