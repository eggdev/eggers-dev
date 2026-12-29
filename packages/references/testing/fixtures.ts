/**
 * Invented test fixtures for references tests. Never use real people or real
 * email addresses in the public repository.
 */
export const sampleReferences = [
  {
    id: 'ref-1',
    name: 'Avery Chen',
    title: 'Co-Founder',
    employer: 'Northstar Labs',
    email: 'avery.chen@example.test',
    sortOrder: 1,
  },
  {
    id: 'ref-2',
    name: 'Jordan Patel',
    title: 'Staff Software Engineer',
    employer: 'Harbor Systems',
    email: 'jordan.patel@example.test',
    sortOrder: 2,
  },
  {
    id: 'ref-3',
    name: 'Samira Okafor',
    title: 'VP of Engineering',
    employer: 'Cedar Metrics',
    email: 'samira.okafor@example.test',
    sortOrder: 3,
  },
  {
    id: 'ref-4',
    name: 'Devon Morales',
    title: 'Web Development Manager',
    employer: 'Beacon Media',
    email: 'devon.morales@example.test',
    sortOrder: 4,
  },
] as const;
