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
  expect(isSoftwareRole('Software Engineering Intern', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Intern', '')).toBe(true);
  expect(isSoftwareRole('Director of Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director of Software Engineering', '')).toBe(true);
  expect(isSoftwareRole('VP of Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Head of Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Manager', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Development Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director of Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Systems Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Test Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('QA Automation Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Intern, Audio Platform', 'Engineering')).toBe(true);
  expect(
    isSoftwareRole('Director of Software Engineering, Manufacturing Systems', 'Engineering'),
  ).toBe(true);
  expect(isSoftwareRole('Audio Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineer, Manufacturing Test Engineering', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Software Engineer, Hardware Design', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director of Software Engineering, Hardware Design', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Intern, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('(Remote) Senior Software Engineer, Audio Platform', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Remote - Senior Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineer, Customer Support', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern, Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager, Developer Experience', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director, Site Reliability Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager, Software Engineering, Hardware Design', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Director, Platform Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior Manager, Backend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Remote - Manager, Developer Experience', 'Engineering')).toBe(true);
  expect(isSoftwareRole('  Intern,   Backend   Engineer  ', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern/Software Engineering', '')).toBe(true);
  expect(isSoftwareRole('Intern-Software Engineering', '')).toBe(true);
  expect(isSoftwareRole('Co-op/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Co-op-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern/Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern/Platform Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('AI/ML Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('iOS/Android Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Frontend/Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior/Frontend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior/Frontend', '')).toBe(true);
  expect(isSoftwareRole('Staff-Backend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Staff-Backend', '')).toBe(true);
  expect(isSoftwareRole('Principal/Full Stack', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Principal/Full Stack', '')).toBe(true);
  expect(isSoftwareRole('Principal-Full-Stack', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior, Frontend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Staff - Backend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Full-Stack Engineer-Payments', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineer-Manufacturing Test Engineering', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Lead Full-Stack Developer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Lead Front-End Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Co-op', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior (Remote) Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior (L5) Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager (Developer Experience)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager (Remote), Developer Experience', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern (Summer 2027) - Backend Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern (Software Engineering) - Summer 2027', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager (Developer Experience), Remote', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Director (Site Reliability Engineering) - US', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior (Frontend) - Remote', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineer II-Manufacturing Test Engineering', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Software Engineer 3/Audio Platform', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer Internship (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer Internship (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Early Career (Backend Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Developer Experience Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Developer Advocate', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Head of Developer Experience', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Developer Tools - Senior Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('(Remote) New Grad (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Entry-Level (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027 New Grad (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer 2027 Internship (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad 2027 (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer 2027 Internship (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Fall 2027 Co-op (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027 New Grad-Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer 2027 (Software Engineer)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad 2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer Internship 2027/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Co-op 2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Entry-Level 2027/Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2026-2027 New Grad-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027 New Grad-2027 Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad 2026-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad 2026/27-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027 New Grad, 2027 Software Engineering', 'Engineering')).toBe(true);
  expect(
    isSoftwareRole('Intern-Software Engineer-Manufacturing Test Engineering', 'Engineering'),
  ).toBe(true);
  expect(isSoftwareRole('Intern, Summer 2027, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Fall-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027-New Grad-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Entry-Level 2027/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Early Career 2027/Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Rotational Program, 2027, Backend Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern, Remote, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Remote-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager/Director-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Co-op-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Summer/Fall 2027 Intern - Software Engineering', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Intern-Spring-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior Spring Boot Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Entry-Level-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Co-op-2027-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Campus Hire, Developer Experience', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Early Career, Full-Stack', 'Engineering')).toBe(true);
  expect(isSoftwareRole('New Grad, Backend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('2027-Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Remote, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager/Director, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern-Remote-US, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern Remote-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern/Co-op, Remote-US, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern, Software Engineering Remote', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Remote Intern, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Manager/Director (Software Engineering)', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Distributed Systems Engineer, Audio', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern, Remote US-Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern Remote Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern, Remote US-Hybrid UK-Software Engineering', 'Engineering')).toBe(
    true,
  );
  expect(isSoftwareRole('Senior Remote Backend', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Intern (San Francisco), Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Remote Intern', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering US Hybrid Co-op', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior (Hardware) Software Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Software Engineering Team Lead', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Team Lead, Software Engineering', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Engineering Team Lead', 'Engineering')).toBe(true);
  expect(isSoftwareRole('AI Research Scientist', 'Engineering')).toBe(true);
  expect(isSoftwareRole('AI Research Engineer', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Machine Learning Research Scientist', 'Engineering')).toBe(true);
  expect(isSoftwareRole('ML Research Scientist', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Research Scientist, Machine Learning', 'Research')).toBe(true);
  expect(isSoftwareRole('Research Scientist, Machine Learning', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Senior Research Scientist, AI', 'Research')).toBe(true);
  expect(isSoftwareRole('Research Scientist (Machine Learning)', 'Research')).toBe(true);
  expect(isSoftwareRole('Applied Scientist, Computer Vision', '')).toBe(true);
  expect(isSoftwareRole('Research Engineer, Machine Learning', 'Research')).toBe(true);
  expect(isSoftwareRole('Member of Technical Staff', '')).toBe(true);
  expect(isSoftwareRole('Product Engineer', 'Product')).toBe(true);
  expect(isSoftwareRole('Forward Deployed Engineer', '')).toBe(true);
  expect(isSoftwareRole('Research Intern, Machine Learning', 'Research')).toBe(true);
  expect(isSoftwareRole('Research Intern, Machine Learning', 'Engineering')).toBe(true);
  expect(isSoftwareRole('Machine Learning Research Intern', 'Research')).toBe(true);
  expect(isSoftwareRole('Research Fellow, AI', 'Research')).toBe(true);
  expect(isSoftwareRole('Research Lead, Machine Learning', 'Research')).toBe(true);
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
  expect(isSoftwareRole('Electrical Systems Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manufacturing Test Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manufacturing Test Automation Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Mechanical Systems Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Test Engineer, Manufacturing', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Systems Engineer, Electrical', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Engineering, Aerospace', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Engineering, Hardware Design', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Engineering Manager, Hardware', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Hardware Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Hardware Design Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Hardware Engineer, AI Systems', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Manager, AI Systems', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Engineering, Sales Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Recruiter, Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Senior Engineer, Hardware', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director, Engineering, Hardware Design', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager, Manufacturing Test Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director, Hardware Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager, Sales Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager, Product Marketing', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Developer Experience Program Manager', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Site Reliability Engineering Coordinator', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern/Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern-Electrical Systems Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director/Hardware Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director/Engineering, Hardware Design', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Recruiter/Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Manager/Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Talent Acquisition Manager/Software Engineering', 'Engineering')).toBe(
    false,
  );
  expect(isSoftwareRole('Talent Acquisition Manager-Software Engineering', 'Engineering')).toBe(
    false,
  );
  expect(isSoftwareRole('Marketing Manager/Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager-Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director/Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director-Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager/Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Operations Lead/Platform Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Operations Lead-Platform Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager-Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager-Frontend', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Engineering-Hardware Design', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Senior/Account Executive', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Staff-Mechanical Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Principal-Hardware Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director of Engineering (Hardware Design)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Senior (L5) Mechanical Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Senior (Remote) Account Executive', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern (Mechanical Engineering)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Lead Electro-Mechanical Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director II-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager II/Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager III-Frontend', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director L6/Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager 2-Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern (Mechanical Engineering) - Summer 2027', 'Engineering')).toBe(
    false,
  );
  expect(isSoftwareRole('Director (Hardware Design), Remote', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager (Backend Engineer)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Technical Writer (Developer Tools)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Technical Writer (Developer Experience)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Technical Writer, Developer Tools', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Technical Writer - Developer Experience', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Technical Writer/Developer Tools', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Senior Technical Writer (Developer Tools)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Lead, Technical Writer (Developer Tools)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('UX Researcher (Developer Experience)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Solutions Consultant (Developer Tools)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('New Grad (Mechanical Engineer)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Summer Internship (Product Designer)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Brand Strategist (Developer Tools)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Copy Editor (Developer Experience)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Developer Marketing', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Marketing (DevOps)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Talent Acquisition (SRE)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Marketing, DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Talent Acquisition, SRE', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Marketing/DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Talent Acquisition-SRE', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Customer Success (DevOps)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Brand Strategist (DevOps)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Copy Editor (SRE)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('2027 New Grad (Mechanical Engineer)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Summer 2027 Internship (Product Designer)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('2027 Finance Director-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Marketing 2027 (DevOps)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Brand Strategist 2027 (DevOps)', 'Engineering')).toBe(false);
  expect(isSoftwareRole('New Grad 2027-Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Summer Internship 2027/Mechanical Engineering', 'Engineering')).toBe(
    false,
  );
  expect(
    isSoftwareRole('Summer Internship 2027/Finance Analyst-Software Engineer', 'Engineering'),
  ).toBe(false);
  expect(
    isSoftwareRole('Summer Internship 2027, Finance Analyst-Software Engineer', 'Engineering'),
  ).toBe(false);
  expect(isSoftwareRole('New Grad 2027-Marketing Manager/Backend Engineer', 'Engineering')).toBe(
    false,
  );
  expect(
    isSoftwareRole('New Grad 2026-2027-Finance Analyst-Software Engineer', 'Engineering'),
  ).toBe(false);
  expect(isSoftwareRole('Finance Director 2027-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director-2027-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager 2027/Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager II 2027/Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director (2027)-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Brand Strategist 2027-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Copy Editor 2027/SRE', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern, Summer 2027, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern, Remote, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern-Remote-Finance Analyst-Software Engineer', 'Engineering')).toBe(
    false,
  );
  expect(isSoftwareRole('Entry-Level 2027/Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('2027-New Grad-Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Director-2027 Hardware Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Software Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Summer Internship 2027', 'Engineering')).toBe(false);
  expect(isSoftwareRole('2027', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director Remote-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Marketing Manager Hybrid US/Backend Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Finance Director Full-Time-Software Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Marketing Remote-DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern-Remote, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager/Director, Hardware Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Intern-Remote', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager/Director', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager/Director (Hardware Engineering), DevOps', 'Engineering')).toBe(
    false,
  );
  expect(
    isSoftwareRole('Intern (Mechanical Engineering), Software Engineering', 'Engineering'),
  ).toBe(false);
  expect(isSoftwareRole('New Grad (Finance Analyst), DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager/Director (Hardware Design), DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Manager/Director (Hardware Engineering)/DevOps', 'Engineering')).toBe(
    false,
  );
  expect(isSoftwareRole('Manager/Director (Hardware Design)/DevOps', 'Engineering')).toBe(false);
  expect(
    isSoftwareRole(
      'Intern (San Francisco) (Mechanical Engineering), Software Engineering',
      'Engineering',
    ),
  ).toBe(false);
  expect(isSoftwareRole('New Grad (Finance Analyst)/DevOps', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Mechanical Engineering Team Lead', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Engineering Team Lead, Hardware', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Team Lead, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('AI Research Scientist', 'Sales')).toBe(false);
  expect(isSoftwareRole('Research Scientist', 'Research')).toBe(false);
  expect(isSoftwareRole('Research Scientist, Biology', 'Research')).toBe(false);
  expect(isSoftwareRole('Research Scientist, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Research Scientist, Machine Learning', 'Sales')).toBe(false);
  expect(isSoftwareRole('Member of Technical Staff, Hardware', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Engineer, Mechanical', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Research Intern', 'Research')).toBe(false);
  expect(isSoftwareRole('Research Intern, Biology', 'Research')).toBe(false);
  expect(isSoftwareRole('Research Intern, Mechanical Engineering', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Research Intern, Machine Learning', 'Sales')).toBe(false);
  expect(isSoftwareRole('Software Support Engineer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Front-End Designer', 'Engineering')).toBe(false);
  expect(isSoftwareRole('Product Designer', 'Design')).toBe(false);
  expect(isSoftwareRole('Mechanical Engineer', 'Hardware')).toBe(false);
  expect(isSoftwareRole('Senior Engineer', 'Customer Support')).toBe(false);
  expect(isSoftwareRole('Account Executive', 'Engineering')).toBe(false);
  expect(isSoftwareRole('', 'Engineering')).toBe(false);
});
