import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import * as BankImport from '@repo/bank/contract/import';
import type { ImportBlock } from '@repo/bank/contract/import';
import type { ImportTarget } from '@repo/bank/contract/import-plan';
import * as Tree from '@repo/bank/contract/tree';

/*
 * The bank-import block of the tests: one whole block of version 1, as the
 * mining prompt writes it, a read of a block that must succeed, and the
 * records of a bank that a block is previewed against.
 */

/** A whole block of version 1, as the mining prompt writes it. */
export const minedBlock = {
  version: 1,
  source: 'quillby-routing',
  role: {
    employer: 'Quillby',
    legalName: 'Quillby, Inc.',
    website: 'https://www.Quillby.example/about',
    title: 'Member of Technical Staff',
    standardTitle: 'Senior Software Engineer',
    location: 'Oslo, Norway',
    start: '2019-04',
    end: '2022-08',
    private: false,
  },
  projects: [
    {
      name: 'Route planner rewrite',
      context: 'Couriers waited 40 seconds for a route.',
      action: 'I rewrote the planner as a Kafka consumer.',
      result: 'Routes came back in 2 seconds.',
      learning: 'I learned to measure before I tune.',
      teamSize: '4 engineers',
      partners: 'Dispatch',
      reach: '12,000 couriers',
      private: false,
      technologies: ['PostgreSQL', 'kafka'],
      facts: [
        { text: 'Cut route time from 40 s to 2 s.', private: false, tier: 'bank', question: '' },
        {
          text: 'Saved about 300 courier hours a week.',
          private: false,
          tier: 'bank+question',
          question: 'Is 300 hours a week the right number?',
        },
      ],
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
  certifications: [
    {
      name: 'Cloud Architect',
      issuer: 'Nimbus',
      year: '2021',
      expires: '',
      link: 'credly.example/badges/1',
      private: true,
    },
  ],
};

/** The block of a JSON text that must read, or the test fails. */
export function blockOf(text: string): ImportBlock {
  const read = BankImport.readImport(text);
  if (!read.ok) {
    throw new Error(read.problem);
  }
  return read.block;
}

/** The time of each record of the tests. */
const at = '2026-12-01T12:00:00.000Z';

/** A role in the bank: Quillby from 2019-04, held now. */
export const role = (fields: Partial<Role>): Role => ({
  id: 'r1',
  employer: 'Quillby',
  title: 'Engineer',
  start: '2019-04',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** A project in the bank, under the role `r1`. */
export const project = (fields: Partial<Project>): Project => ({
  id: 'p-old',
  roleId: 'r1',
  name: 'Route planner rewrite',
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** A fact in the bank, of the project `p-old`. */
export const fact = (fields: Partial<Fact>): Fact => ({
  id: 'f-old',
  projectId: 'p-old',
  text: 'Cut route time from 40 s to 2 s.',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** A school in the bank. */
export const school = (fields: Partial<Education>): Education => ({
  id: 'e-old',
  school: 'Fernwick University',
  degree: 'BSc',
  field: '',
  start: '',
  end: '',
  honors: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** A certification in the bank. */
export const certification = (fields: Partial<Certification>): Certification => ({
  id: 'c-old',
  name: 'Cloud Architect',
  issuer: 'Nimbus',
  year: '',
  expires: '',
  link: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** An import into the bank, not into one role. */
export const onBank: ImportTarget = { kind: 'bank' };
/** A bank with nothing in it. */
export const empty = Tree.bankTree([], [], []);
/** The mined block as the owner pastes it. */
export const mined = JSON.stringify(minedBlock);
/** The role of the mined block, as `readImport` reads it. */
export const minedRole = {
  ...minedBlock.role,
  kind: 'job' as const,
  website: 'https://www.quillby.example',
};

/** The mined block with its role and projects changed, read. */
export const blockWith = (fields: globalThis.Record<string, unknown>) =>
  blockOf(JSON.stringify({ ...structuredClone(minedBlock), ...fields }));
