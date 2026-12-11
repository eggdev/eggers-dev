import { expect, test } from 'bun:test';

import { isSoftwareRole } from '@repo/jobs/contract/software-roles';

test('identifies genuine software, infrastructure, security, data, and ML roles', () => {
  expect(isSoftwareRole('Senior Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Staff Frontend Engineer', '')).toBe(true);
  expect(isSoftwareRole('Founding Engineer', '')).toBe(true);
  expect(isSoftwareRole('Senior Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Site Reliability Engineer', 'Platform')).toBe(true);
  expect(isSoftwareRole('Machine Learning Engineer', 'AI')).toBe(true);
  expect(isSoftwareRole('Full-Stack Developer', 'Product Engineering')).toBe(true);
  expect(isSoftwareRole('Engineering Manager', 'Core Systems')).toBe(true);
  expect(isSoftwareRole('Forward Deployed Software Engineer', 'Deployment')).toBe(true);
});

test('excludes sales, support, design, and physical engineering roles', () => {
  expect(isSoftwareRole('Support Engineer', 'Support')).toBe(false);
  expect(isSoftwareRole('Solutions Engineer', 'Sales')).toBe(false);
  expect(isSoftwareRole('Sales Engineer', 'Revenue')).toBe(false);
  expect(isSoftwareRole('Product Designer', 'Design')).toBe(false);
  expect(isSoftwareRole('Mechanical Engineer', 'Hardware')).toBe(false);
  expect(isSoftwareRole('Senior Engineer', 'Customer Support')).toBe(false);
  expect(isSoftwareRole('Account Executive', 'Engineering')).toBe(false);
  expect(isSoftwareRole('', 'Engineering')).toBe(false);
});
