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
  expect(isSoftwareRole('SWE II', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior SWE', '')).toBe(true);
  expect(isSoftwareRole('Software Engineer, Customer Platform', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior Software Engineer, Audio Platform', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineer, Manufacturing Systems', 'Engineering')).toBe(true);
});

test('excludes sales, support, recruiting, design, and physical engineering roles', () => {
  expect(isSoftwareRole('Support Engineer', 'Support')).toBe(false);
  expect(isSoftwareRole('Solutions Engineer', 'Sales')).toBe(false);
  expect(isSoftwareRole('Sales Engineer', 'Revenue')).toBe(false);
  expect(isSoftwareRole('Software Sales Account Executive', 'Sales')).toBe(false);
  expect(isSoftwareRole('Software Engineering Recruiter', 'People')).toBe(false);
  expect(isSoftwareRole('Mechanical Engineering Manager', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Engineering Manager, Mechanical', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Audio Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manufacturing Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Designer', 'Design')).toBe(false);
  expect(isSoftwareRole('Mechanical Engineer', 'Hardware')).toBe(false);
  expect(isSoftwareRole('Senior Engineer', 'Customer Support')).toBe(false);
  expect(isSoftwareRole('Account Executive', 'Engineering')).toBe(false);
  expect(isSoftwareRole('', 'Engineering')).toBe(false);
});
