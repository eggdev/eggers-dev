import { bankLimits, monthText, yearText } from '@repo/bank/contract/limits';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { optional, text } from '@repo/sync/contract/fields';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/*
 * The owner's schools and certifications: two records beside the tree of
 * roles, projects and facts, with their commands. `bankContract` in
 * `bank.ts` lists them.
 */

const educationFields = {
  school: text({ max: bankLimits.school }),
  degree: text({ max: bankLimits.degree }),
  field: text({ max: bankLimits.degree }),
  start: monthText,
  end: monthText,
  honors: text({ max: bankLimits.honors }),
};

/**
 * A school: the structured education of an applicant tracking system, as
 * Greenhouse keeps it: the school, the degree, the field of study, and the
 * start and end month and year. `honors` is optional, such as "Cum laude".
 * A private one stays off the public page.
 */
export const educationRecord = record('Education', {
  fields: {
    id: 'string',
    ...educationFields,
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Education = RowOf<typeof educationRecord>;

const certificationFields = {
  name: text({ max: bankLimits.certification }),
  issuer: text({ max: bankLimits.issuer }),
  year: yearText,
  expires: monthText,
  link: text({ max: bankLimits.website }),
};

/**
 * A certification: its name, who issued it, the year the owner earned it,
 * the month it expires or '' for none, and a link that proves it, as a
 * whole `https://` link or ''. A private one stays off the public page.
 */
export const certificationRecord = record('Certification', {
  fields: {
    id: 'string',
    ...certificationFields,
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Certification = RowOf<typeof certificationRecord>;

/**
 * Adds a school. A field left out starts empty. `private` true writes it
 * "Private" in the same transaction; left out, it starts public. The server refuses a month
 * that is not one, or an end before the start.
 */
export const addEducation = command('bank/add-education', {
  input: {
    id: 'new-id',
    school: optional(educationFields.school),
    degree: optional(educationFields.degree),
    field: optional(educationFields.field),
    start: optional(monthText),
    end: optional(monthText),
    honors: optional(educationFields.honors),
    private: optional('boolean'),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a school that the input names. A field left out keeps its value. */
export const editEducation = command('bank/edit-education', {
  input: {
    id: 'string',
    school: optional(educationFields.school),
    degree: optional(educationFields.degree),
    field: optional(educationFields.field),
    start: optional(monthText),
    end: optional(monthText),
    honors: optional(educationFields.honors),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a school. One that is gone already stays gone. */
export const deleteEducation = command('bank/delete-education', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Adds a certification. A field left out starts empty. `private` true writes
 * it "Private" in the same transaction; left out, it starts public. The server refuses a
 * year or a month that is not one, and a link that is not a web address.
 */
export const addCertification = command('bank/add-certification', {
  input: {
    id: 'new-id',
    name: optional(certificationFields.name),
    issuer: optional(certificationFields.issuer),
    year: optional(yearText),
    expires: optional(monthText),
    link: optional(certificationFields.link),
    private: optional('boolean'),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a certification that the input names. A field left out keeps its value. */
export const editCertification = command('bank/edit-certification', {
  input: {
    id: 'string',
    name: optional(certificationFields.name),
    issuer: optional(certificationFields.issuer),
    year: optional(yearText),
    expires: optional(monthText),
    link: optional(certificationFields.link),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a certification. One that is gone already stays gone. */
export const deleteCertification = command('bank/delete-certification', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});
