/**
 * bank-on-server: The owner adds a role with its website and its standard title, a project with a fact and a technology, and a school, and a second browser with no local data shows the same bank. A role or a project left blank is removed as the owner leaves it. The writing coach asks for what a recruiter looks for, and its list follows the owner's words.
 * State: retained
 * Contract: docs/contributing/architecture/owner-keeps-the-bank.md
 * Actor and platform: the dev actor in the studio, then the same owner in a second browser context with no local data, web
 * Entry: a cold deep link to `/studio/bank`
 * Prerequisites: the dev servers, from `mise exec -- bun run dev`
 * Isolation and cleanup: each run gets an organization of its own through the development identity. Delete `.data/` to drop them all.
 * Budget: 60 s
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
import { journey } from '@repo/journeys/testing/journey';
import {
  accessible,
  button,
  choose,
  field,
  fieldWith,
  fill,
  gone,
  heading,
  onSecond,
  open,
  see,
  settled,
  shot,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';

const employer = 'Brambleworks';
const host = 'brambleworks.example';
const project = 'A shared build cache';
const noStandardTitle = text('No industry-standard title');
const noMeasure = text('The Result has no number or measure');
const school = 'Fernwick University';
const saved = text('All changes saved');
const axe = 'axe reads a web page';
const oneDevice = 'a native run has one device';
const ownPool = 'a native run reads the bank from its own device after the deep link';

export const bankOnServer = journey('the knowledge bank is kept on the server', [
  open('/studio/bank'),
  see(text('Your knowledge bank is empty')),
  webOnly(accessible('bank empty'), axe),
  shot('bank-empty'),
  // A role left before typing anything is removed as the owner leaves it.
  tap(button('Add your first role')),
  see(field('Employer')),
  tap(text('Jobs')),
  see(heading('Jobs', 1)),
  webOnly(settled(), ownPool),
  open('/studio/bank'),
  see(text('Your knowledge bank is empty')),
  tap(button('Add your first role')),
  fill(field('Employer'), employer),
  fill(field('Website'), 'https://Brambleworks.example/about?ref=cv'),
  tap(field('Title')),
  see(text(host)),
  see(noStandardTitle),
  fill(field('Standard title'), 'Senior Software Engineer'),
  tap(field('Title')),
  gone(noStandardTitle),
  // A project left blank goes the same way, and its role stays.
  tap(button('Add a project')),
  see(field('Name')),
  tap(text('Jobs')),
  see(heading('Jobs', 1)),
  webOnly(settled(), ownPool),
  open('/studio/bank'),
  see(text('No projects yet')),
  tap(text(employer)),
  tap(button('Add a project')),
  fill(field('Name'), project),
  tap(button('Add a fact')),
  fill(field('Fact 1'), 'The wait for a test fell from 40 minutes to 6.'),
  tap(field('Name')),
  see(saved),
  see(noMeasure),
  tap(text('Story')),
  fill(field('Result'), 'The wait for a test fell from 40 minutes to 6.'),
  tap(field('Name')),
  gone(noMeasure),
  see(button('Suggest stronger wording: Result')),
  tap(text('Technologies')),
  fill(field('Add a technology'), 'next'),
  tap(text('Next.js')),
  see(button('Remove Next.js')),
  open('/studio/bank'),
  tap(text('Education and certifications')),
  tap(button('Add a school')),
  fill(field('School'), school),
  fill(field('Degree'), 'BSc'),
  fill(field('Field of study'), 'Computer Science'),
  choose(field('Start month'), 'September'),
  fill(field('Start year'), '2014'),
  tap(field('Degree')),
  see(saved),
  webOnly(accessible('education and certifications'), axe),
  webOnly(onSecond(open('/studio/bank')), oneDevice),
  webOnly(onSecond(see(text(employer))), oneDevice),
  webOnly(onSecond(see(text(host))), oneDevice),
  webOnly(onSecond(see(text(project))), oneDevice),
  webOnly(onSecond(see(text('1 fact'))), oneDevice),
  webOnly(onSecond(accessible('bank with a role')), axe),
  webOnly(onSecond(tap(text(project))), oneDevice),
  webOnly(onSecond(tap(text('Technologies'))), oneDevice),
  webOnly(onSecond(see(button('Remove Next.js'))), oneDevice),
  webOnly(onSecond(open('/studio/bank/credentials')), oneDevice),
  webOnly(onSecond(see(fieldWith('School', school))), oneDevice),
  webOnly(onSecond(see(fieldWith('Degree', 'BSc'))), oneDevice),
]);
