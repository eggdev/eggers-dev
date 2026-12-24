/**
 * bank-on-server: The owner adds a role with its website and its standard title, a project with a fact and a technology, and a school, and a second browser with no local data shows the same bank. A role or a project left blank is removed as the owner leaves it. The writing coach asks for what a recruiter looks for, and its list follows the owner's words.
 * State: retained
 * Contract: Role, Project, Fact
 * Actor and platform: the dev actor in the studio, then the same owner in a second browser context with no local data, web
 * Entry: a cold deep link to `/studio/bank`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 90 s
 *
 * | User action | Expected observation | Proof |
 * | --- | --- | --- |
 * | Open the empty bank | The empty state offers the first role, and axe finds no violation | text assertion, axe check, `bank-empty` screenshots |
 * | Add a role and leave it for Jobs before typing anything | The bank is empty again | text assertion |
 * | Add a role, type its website as a link with a path, and leave the field | The role links to the bare host of the site | text assertion |
 * | Read the writing coach of the role, then type a standard title | The coach asks for an industry-standard title, then the item goes | text assertions |
 * | Add a project and leave it for Jobs before typing anything | The role says it has no projects | text assertion |
 * | Add a project and a fact | The status line says "All changes saved" | text assertions |
 * | Read the writing coach of the project, then type a Result with a number in the Story tab | The coach says the Result has no number or measure, then the item goes, and the Result offers "Suggest stronger wording" | text and button assertions |
 * | Open the Technologies tab, type "next" in "Add a technology" and pick Next.js | Next.js shows as a confirmed chip with its remove | button assertion |
 * | Open "Education and certifications" from the bank, add a school and fill its school, degree, field and start | The status line says "All changes saved", and axe finds no violation | text assertion, axe check |
 * | Open the bank in a second browser context | The role, its website's host, the project and its fact count show, so the bank came from the server | text assertions, axe check |
 * | Open the project and its Technologies tab in the second context | Next.js shows as a confirmed chip | button assertion |
 * | Open "Education and certifications" in the second context | The school shows with its degree | field assertions |
 *
 * Failure condition: the second browser shows an empty bank after the first one said "All changes saved".
 * Driver: `mise exec -- bun run journey bank-on-server`
 * Evidence: the Playwright list output, the screenshots in `test-results/visual/`, and a trace and the axe report in `test-results/journeys/` on failure
 * Limits: it proves the add and the read of each kind. The unit tests of `packages/bank` prove the edits, the deletes and their cascade. The native run has one device, so it proves only the add. The dev model is off by default, so the journey does not ask for a suggestion: `packages/bank/jobs/suggest-wording.test.ts` proves the suggestion, its grounding check and its accept with a scripted model, and `features/studio/components/coach-parts.test.tsx` proves the accept on the screen.
 */
import * as Journey from '@repo/journeys/testing/journey';
import * as Steps from '@repo/journeys/testing/steps';

const employer = 'Brambleworks';
const host = 'brambleworks.example';
const project = 'A shared build cache';
const noStandardTitle = Steps.text('No industry-standard title');
const noMeasure = Steps.text('The Result has no number or measure');
const school = 'Fernwick University';
const saved = Steps.text('All changes saved');
const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';
const ownPool = 'a native run reads the bank from its own device after the deep link';

export const bankOnServer = Journey.journey('the knowledge bank is kept on the server', [
  Steps.open('/studio/bank'),
  Steps.see(Steps.text('Your knowledge bank is empty'), { within: 45_000 }),
  Steps.webOnly(Steps.accessible('bank empty'), axe),
  Steps.shot('bank-empty'),
  // A role left before typing anything is removed as the owner leaves it.
  Steps.tap(Steps.button('Add your first role')),
  Steps.see(Steps.field('Employer')),
  Steps.tap(Steps.text('Jobs')),
  Steps.see(Steps.heading('Jobs', 1)),
  Steps.webOnly(Steps.settled(), ownPool),
  Steps.open('/studio/bank'),
  Steps.see(Steps.text('Your knowledge bank is empty'), { within: 45_000 }),
  Steps.tap(Steps.button('Add your first role')),
  Steps.fill(Steps.field('Employer'), employer),
  Steps.fill(Steps.field('Website'), 'https://Brambleworks.example/about?ref=cv'),
  Steps.tap(Steps.field('Title')),
  Steps.see(Steps.text(host)),
  Steps.see(noStandardTitle),
  Steps.fill(Steps.field('Standard title'), 'Senior Software Engineer'),
  Steps.tap(Steps.field('Title')),
  Steps.gone(noStandardTitle),
  // A project left blank goes the same way, and its role stays.
  Steps.tap(Steps.button('Add a project')),
  Steps.see(Steps.field('Name')),
  Steps.tap(Steps.text('Jobs')),
  Steps.see(Steps.heading('Jobs', 1)),
  Steps.webOnly(Steps.settled(), ownPool),
  Steps.open('/studio/bank'),
  Steps.see(Steps.text('0 projects')),
  Steps.tap(Steps.text(employer)),
  Steps.see(Steps.text('No projects yet.')),
  Steps.tap(Steps.button('Add a project')),
  Steps.fill(Steps.field('Name'), project),
  Steps.tap(Steps.button('Add a fact')),
  Steps.fill(Steps.field('Fact 1'), 'The wait for a test fell from 40 minutes to 6.'),
  Steps.tap(Steps.field('Name')),
  Steps.see(saved),
  Steps.see(noMeasure),
  Steps.tap(Steps.text('Story')),
  Steps.fill(Steps.field('Result'), 'The wait for a test fell from 40 minutes to 6.'),
  Steps.tap(Steps.field('Name')),
  Steps.gone(noMeasure),
  Steps.see(Steps.button('Suggest stronger wording: Result')),
  Steps.tap(Steps.text('Technologies')),
  Steps.fill(Steps.field('Add a technology'), 'next'),
  Steps.tap(Steps.text('Next.js')),
  Steps.see(Steps.button('Remove Next.js')),
  Steps.open('/studio/bank'),
  Steps.tap(Steps.text('Education and certifications')),
  Steps.tap(Steps.button('Add a school')),
  Steps.fill(Steps.field('School'), school),
  Steps.fill(Steps.field('Degree'), 'BSc'),
  Steps.fill(Steps.field('Field of study'), 'Computer Science'),
  Steps.choose(Steps.field('Start month'), 'September'),
  Steps.fill(Steps.field('Start year'), '2014'),
  Steps.tap(Steps.field('Degree')),
  Steps.see(saved),
  Steps.webOnly(Steps.accessible('education and certifications'), axe),
  Steps.webOnly(Steps.onSecond(Steps.open('/studio/bank')), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(employer))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(host))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text(project))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.text('1 fact'))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.accessible('bank with a role')), axe),
  Steps.webOnly(Steps.onSecond(Steps.tap(Steps.text(project))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.tap(Steps.text('Technologies'))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.button('Remove Next.js'))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.open('/studio/bank/credentials')), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.fieldWith('School', school))), oneDevice),
  Steps.webOnly(Steps.onSecond(Steps.see(Steps.fieldWith('Degree', 'BSc'))), oneDevice),
]);
