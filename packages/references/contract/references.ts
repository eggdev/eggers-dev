import * as PublicReferences from '@repo/references/contract/public-references';
import * as Sanitize from '@repo/references/contract/sanitize';
import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import * as Groups from '@repo/sync/contract/groups';
import * as SyncRecord from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/**
 * The contract of references: owner-managed work references (with private
 * email stored server-side) and queued visitor introduction requests.
 * No email is sent by this contract or package.
 */

export const referencesServerGroup = Groups.defineGroup('references-server');

const nameField = Fields.text({ max: Sanitize.referencesLimits.name });
const titleField = Fields.text({ max: Sanitize.referencesLimits.title });
const employerField = Fields.text({ max: Sanitize.referencesLimits.employer });
const emailField = Fields.text({ max: Sanitize.referencesLimits.email });
const requesterNameField = Fields.text({ max: Sanitize.referencesLimits.requesterName });
const companyRoleField = Fields.text({ max: Sanitize.referencesLimits.companyRole });
const contextMessageField = Fields.text({ max: Sanitize.referencesLimits.contextMessage });
const statusField = Fields.oneOf(...PublicReferences.introRequestStatuses);

/**
 * Work reference record owned by the organization. `email` is private to the
 * owner and never returned by any public route.
 */
export const referenceRecord = SyncRecord.record('Reference', {
  fields: {
    id: 'string',
    name: nameField,
    title: titleField,
    employer: employerField,
    email: emailField,
    sortOrder: 'integer',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Reference = RowOf<typeof referenceRecord>;

/**
 * Queued visitor introduction request. Stored server-side as `pending` until
 * reviewed and approved by the owner outside this repository.
 */
export const introductionRequestRecord = SyncRecord.record('IntroductionRequest', {
  fields: {
    id: 'string',
    referenceId: 'string',
    requesterName: requesterNameField,
    requesterEmail: emailField,
    requesterCompanyRole: companyRoleField,
    contextMessage: contextMessageField,
    status: statusField,
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [referencesServerGroup.ofScope],
});
export type IntroductionRequest = RowOf<typeof introductionRequestRecord>;

/** Adds a work reference with its private email. Owner only. */
export const addReference = Command.command('references/add-reference', {
  input: {
    id: 'new-id',
    name: nameField,
    title: titleField,
    employer: employerField,
    email: emailField,
    sortOrder: Fields.optional('integer'),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Edits a work reference. Omitted fields keep their current values. Owner only. */
export const editReference = Command.command('references/edit-reference', {
  input: {
    id: 'string',
    name: Fields.optional(nameField),
    title: Fields.optional(titleField),
    employer: Fields.optional(employerField),
    email: Fields.optional(emailField),
    sortOrder: Fields.optional('integer'),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Removes a work reference from the public list. Owner only. */
export const removeReference = Command.command('references/remove-reference', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Updates the review status of a queued introduction request. Owner only. */
export const setIntroStatus = Command.command('references/set-intro-status', {
  input: {
    id: 'string',
    status: statusField,
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Public read of work references: returns ONLY id, name, title, and employer. */
export const readPublicReferences = route('references/read-public', {
  method: 'GET',
  path: '/public/references',
  body: 'none',
  says: 'The public page reads the work references list with name, title, and employer only.',
});

/** Public submission of a visitor introduction request; queues as pending with no email sent. */
export const requestIntroduction = route('references/request-intro', {
  method: 'POST',
  path: '/public/references/request',
  body: PublicReferences.publicIntroRequestFields,
  says: 'A visitor queues a pending introduction request for one work reference.',
});

/** Owner-authenticated read of queued introduction requests and their fixed canned email drafts. */
export const queryIntroRequests = route('references/query-requests', {
  method: 'GET',
  path: '/studio/query/references/requests',
  body: 'none',
  says: 'The owner reads queued introduction requests with pre-rendered canned email drafts.',
});

export const referencesContract = Define.defineContract('references', {
  records: [referenceRecord, introductionRequestRecord],
  commands: [addReference, editReference, removeReference, setIntroStatus],
  loads: [],
  jobs: [],
  routes: [readPublicReferences, requestIntroduction, queryIntroRequests],
});
