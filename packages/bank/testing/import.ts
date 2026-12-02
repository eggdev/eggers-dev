import { readImport } from '@repo/bank/contract/import';
import type { ImportBlock } from '@repo/bank/contract/import';

/*
 * The bank-import block of the tests: one whole block of version 1, as the
 * mining prompt writes it, and a read of a block that must succeed.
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
  const read = readImport(text);
  if (!read.ok) {
    throw new Error(read.problem);
  }
  return read.block;
}
