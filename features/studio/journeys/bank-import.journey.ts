/**
 * bank-import: The owner pastes a bank-import block that an agent mined from an old repository, fixes the role the check refused, adds the role with its projects, facts, technologies and school word for word, then imports a second block into that role, where a project of the same name and a fact the bank holds already arrive unticked, and a third block whose role is a side project, which lands in the bank's group of side projects.
 * State: retained
 * Contract: docs/contributing/architecture/owner-imports-work.md
 * Actor and platform: the dev actor in the studio, web
 * Entry: a cold deep link to `/studio/bank`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 60 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open "Import" from the bank, paste a fenced block whose role ends at "confirm", and press Check | The role shows its problem, its projects cannot be ticked, and Add counts only the school | text and button assertions |
 * | Paste the block with the end month, and press Check | The preview ticks the role, both projects, their facts for the bank and their technologies, and shows the question of the fact that waits on it; axe finds no violation | text, button and axe assertions, `bank-import-preview` screenshots |
 * | Press "Add 1 role, 2 projects, 3 facts, 2 technologies, 1 school" | The role opens with the report of what was added, and lists both projects by name | heading and text assertions |
 * | Open the first project | Its facts are the pasted sentences word for word, in order, and the unticked fact is not there | field assertions |
 * | On the role, open "Import", paste a block with a project of the same name and a new one, and press Check | The preview says the block's role is left out, and flags the project that exists and the fact the bank holds, unticked | text and button assertions |
 * | Press "Add 1 project, 1 fact" | The role lists the new project, and the existing one once | text assertions |
 * | On the bank, press "Add a side project" in the empty group of side projects | A new side project opens with Name and Your part, and no Legal name | heading and field assertions |
 * | From the bank, open "Import", paste a block whose role has `"kind": "side"`, press Check, then Add | The side project opens with its Name, Your part and its whole link with its path and query, and no field that only an employer has | heading and field assertions |
 * | Open the bank | The side project and its project show under the heading "Side projects", after the role | heading and text assertions |
 *
 * Failure condition: a refused role lets its projects through, a sentence reaches the bank changed, a fact that waits on its question arrives ticked, a project of the same name or a fact the bank holds is added without the owner ticking it, or a side project lands as a job.
 * Driver: `mise exec -- bun run journey bank-import`
 * Evidence: the Playwright list output, the screenshots in `test-results/visual/`, and a trace and the axe report in `test-results/journeys/` on failure
 * Limits: each rule of the check, the match of a role in the bank and the order of the records on the server are proven by `packages/bank/contract/import.test.ts`, `packages/bank/contract/import-plan.test.ts` and `packages/bank/commands/import-commands.test.ts`. A refusal by the server in the middle of an Add cannot be staged against the dev servers, so the report of what was not added is proven by its run in `import-plan.test.ts` only.
 */
import { factRecord } from '@repo/bank/contract/bank';
import { journey } from '@repo/journeys/testing/journey';
import {
  accessible,
  button,
  field,
  fieldWith,
  holds,
  fill,
  gone,
  heading,
  open,
  see,
  shot,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const employer = 'Larkspur Freight';
const planner = 'Dispatch planner rewrite';
const offline = 'Courier app offline mode';
const billing = 'Billing export';
const facts = [
  'Cut route planning from 40 seconds to 2.',
  'Moved 3 million jobs a day onto the new queue.',
];
const question = 'Saved about 300 courier hours a week.';
const axe = 'axe reads a web page';
const ownPool = 'a native run has no pool read; the fields above show the facts';

/** The block as the mining prompt writes it, fenced, with the end of its role. */
const mined = (end: string) => `I read the repository. Here is the block.

\`\`\`bank-import
${JSON.stringify(
  {
    version: 1,
    source: 'larkspur-dispatch',
    role: {
      employer,
      legalName: 'Larkspur Freight AS',
      website: 'larkspur.example',
      title: 'Backend Engineer',
      standardTitle: 'Senior Software Engineer',
      location: 'Oslo, Norway',
      start: '2019-04',
      end,
      private: false,
    },
    projects: [
      {
        name: planner,
        context: 'Couriers waited 40 seconds for each route.',
        action: 'I rewrote the planner as a Kafka consumer.',
        result: 'Routes came back in 2 seconds.',
        learning: 'I learned to measure before I tune.',
        teamSize: '4 engineers',
        partners: 'Dispatch',
        reach: '12,000 couriers',
        private: false,
        technologies: ['PostgreSQL', 'Kafka'],
        facts: [
          { text: facts[0], private: false, tier: 'bank', question: '' },
          { text: facts[1], private: false, tier: 'bank', question: '' },
          {
            text: question,
            private: false,
            tier: 'bank+question',
            question: 'Is 300 hours a week the right number?',
          },
        ],
      },
      {
        name: offline,
        context: 'The app stopped when the network dropped.',
        action: 'I queued each scan on the phone.',
        result: 'Couriers kept working through 2-hour outages.',
        learning: '',
        technologies: [],
        facts: [{ text: 'No scan was lost in the 2023 outage.', private: false, tier: 'bank' }],
      },
    ],
    education: [
      {
        school: 'Fernwick University',
        degree: 'BSc',
        field: 'Computer Science',
        start: '2014-09',
        end: '2018-06',
        honors: '',
        private: false,
      },
    ],
  },
  null,
  2,
)}
\`\`\``;

/** A second block, for the role: its role is left out, and one project is in the role already. */
const second = JSON.stringify({
  version: 1,
  source: 'larkspur-billing',
  role: { employer: 'Someone Else', start: '2001-01' },
  projects: [
    { name: 'dispatch planner REWRITE', facts: [{ text: 'A second copy.' }] },
    {
      name: billing,
      facts: [
        { text: 'Finance closed the month 3 days sooner.' },
        { text: 'cut route planning from 40 seconds to 2' },
      ],
    },
  ],
});

const sideName = 'Hoopline';
const sideProject = 'Shot chart';

/** A third block, for the bank: its role is a side project of the owner's own. */
const side = JSON.stringify({
  version: 1,
  source: 'hoopline-app',
  role: {
    kind: 'side',
    employer: sideName,
    title: 'Creator',
    website: 'hoopline.example/app?id=7',
    start: '2024-03',
  },
  projects: [{ name: sideProject, facts: [{ text: 'Charts 40 shots a minute.' }] }],
});

export const bankImport = journey('the owner imports mined work word for word', [
  open('/studio/bank'),
  tap(text('Import')),
  see(heading('Import work')),
  fill(field('Bank-import block'), mined('confirm')),
  tap(button('Check')),
  see(
    text(
      'The end is "confirm". Put in the month you left, as YYYY-MM, or leave it empty if you still work there.',
    ),
  ),
  see(button('Add 1 school')),
  fill(field('Bank-import block'), mined('2022-08')),
  see(text('The text changed. Check it again.')),
  tap(button('Check')),
  see(text(`Question: Is 300 hours a week the right number?`)),
  see(button('Add 1 role, 2 projects, 3 facts, 2 technologies, 1 school')),
  webOnly(accessible('bank import preview'), axe),
  shot('bank-import-preview'),
  tap(button('Add 1 role, 2 projects, 3 facts, 2 technologies, 1 school')),
  see(heading(employer, 1)),
  see(text('Imported from larkspur-dispatch')),
  see(text('Added 1 role, 2 projects, 3 facts, 2 technologies, 1 school.')),
  see(text(planner)),
  see(text(offline)),
  tap(text(planner)),
  tap(text('Facts')),
  see(field('Fact 2')),
  see(text(facts[0] ?? '')),
  see(text(facts[1] ?? '')),
  gone(field('Fact 3')),
  webOnly(holds(factRecord, 'text', [...facts, 'No scan was lost in the 2023 outage.']), ownPool),
  open('/studio/bank'),
  tap(text(employer)),
  see(heading(employer, 1)),
  tap(text('Import')),
  see(heading(`Import into ${employer}`)),
  fill(field('Bank-import block'), second),
  tap(button('Check')),
  see(text('The role in this block is left out. Its projects go to this role.')),
  see(text('A project with this name exists. Tick it to add it anyway.')),
  see(text(`Already in your bank: “${facts[0] ?? ''}” (${planner})`)),
  tap(button('Add 1 project, 1 fact')),
  see(heading(employer, 1)),
  see(text('Imported from larkspur-billing')),
  see(text('Added 1 project, 1 fact.')),
  see(text(billing)),
  see(text(planner)),
  gone(text('dispatch planner REWRITE')),
  open('/studio/bank'),
  see(text('None yet. Add your own work, such as an app you built.')),
  tap(button('Add a side project')),
  see(heading('New side project', 1)),
  see(field('Name')),
  see(field('Your part')),
  gone(field('Legal name')),
  open('/studio/bank'),
  tap(text('Import')),
  see(heading('Import work')),
  fill(field('Bank-import block'), side),
  tap(button('Check')),
  tap(button('Add 1 role, 1 project, 1 fact')),
  see(heading(sideName, 1)),
  see(text('Imported from hoopline-app')),
  see(text('Added 1 role, 1 project, 1 fact.')),
  see(fieldWith('Name', sideName)),
  see(fieldWith('Your part', 'Creator')),
  see(fieldWith('Website', 'https://hoopline.example/app?id=7')),
  gone(field('Legal name')),
  gone(field('Standard title')),
  see(text(sideProject)),
  open('/studio/bank'),
  see(heading('Side projects', 2)),
  see(heading(sideName, 3)),
  see(text(sideProject)),
  see(heading(employer, 2)),
]);
