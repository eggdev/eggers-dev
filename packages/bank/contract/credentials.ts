import * as Limits from '@repo/bank/contract/limits';
import * as ContractCommand from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as ContractFields from '@repo/sync/contract/fields';
import * as ContractRecord from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/*
 * The owner's schools and certifications: two records beside the tree of
 * roles, projects and facts, with their commands. `bankContract` in
 * `bank.ts` lists them.
 */

const educationFields = {
  school: ContractFields.text({ max: Limits.bankLimits.school }),
  degree: ContractFields.text({ max: Limits.bankLimits.degree }),
  field: ContractFields.text({ max: Limits.bankLimits.degree }),
  start: Limits.monthText,
  end: Limits.monthText,
  honors: ContractFields.text({ max: Limits.bankLimits.honors }),
};

/**
 * A school: the structured education of an applicant tracking system, as
 * Greenhouse keeps it: the school, the degree, the field of study, and the
 * start and end month and year. `honors` is optional, such as "Cum laude".
 * A private one stays off the public page.
 */
export const educationRecord = ContractRecord.record('Education', {
  fields: {
    id: 'string',
    ...educationFields,
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Education = RowOf<typeof educationRecord>;

const certificationFields = {
  name: ContractFields.text({ max: Limits.bankLimits.certification }),
  issuer: ContractFields.text({ max: Limits.bankLimits.issuer }),
  year: Limits.yearText,
  expires: Limits.monthText,
  link: ContractFields.text({ max: Limits.bankLimits.website }),
};

/**
 * A certification: its name, who issued it, the year the owner earned it,
 * the month it expires or '' for none, and a link that proves it, as a
 * whole `https://` link or ''. A private one stays off the public page.
 */
export const certificationRecord = ContractRecord.record('Certification', {
  fields: {
    id: 'string',
    ...certificationFields,
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Certification = RowOf<typeof certificationRecord>;

/**
 * Adds a school. A field left out starts empty. See `addMark` for `private`.
 * The server refuses a month that is not one, or an end before the start.
 */
export const addEducation = ContractCommand.command('bank/add-education', {
  input: {
    id: 'new-id',
    school: ContractFields.optional(educationFields.school),
    degree: ContractFields.optional(educationFields.degree),
    field: ContractFields.optional(educationFields.field),
    start: ContractFields.optional(Limits.monthText),
    end: ContractFields.optional(Limits.monthText),
    honors: ContractFields.optional(educationFields.honors),
    ...Limits.addMark,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a school that the input names. A field left out keeps its value. */
export const editEducation = ContractCommand.command('bank/edit-education', {
  input: {
    id: 'string',
    school: ContractFields.optional(educationFields.school),
    degree: ContractFields.optional(educationFields.degree),
    field: ContractFields.optional(educationFields.field),
    start: ContractFields.optional(Limits.monthText),
    end: ContractFields.optional(Limits.monthText),
    honors: ContractFields.optional(educationFields.honors),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a school. One that is gone already stays gone. */
export const deleteEducation = ContractCommand.command('bank/delete-education', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Adds a certification. A field left out starts empty. See `addMark` for
 * `private`. The server refuses a
 * year or a month that is not one, and a link that is not a web address.
 */
export const addCertification = ContractCommand.command('bank/add-certification', {
  input: {
    id: 'new-id',
    name: ContractFields.optional(certificationFields.name),
    issuer: ContractFields.optional(certificationFields.issuer),
    year: ContractFields.optional(Limits.yearText),
    expires: ContractFields.optional(Limits.monthText),
    link: ContractFields.optional(certificationFields.link),
    ...Limits.addMark,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a certification that the input names. A field left out keeps its value. */
export const editCertification = ContractCommand.command('bank/edit-certification', {
  input: {
    id: 'string',
    name: ContractFields.optional(certificationFields.name),
    issuer: ContractFields.optional(certificationFields.issuer),
    year: ContractFields.optional(Limits.yearText),
    expires: ContractFields.optional(Limits.monthText),
    link: ContractFields.optional(certificationFields.link),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a certification. One that is gone already stays gone. */
export const deleteCertification = ContractCommand.command('bank/delete-certification', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});
