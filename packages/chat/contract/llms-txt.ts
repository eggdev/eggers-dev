import type { PublicBank, PublicBankProject, PublicBankRole } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

const clean = (value: string) => value.trim().replaceAll(/\s+/gu, ' ');

function formatRange(start: string, end: string): string {
  if (!start && !end) {
    return '';
  }
  return `${start || 'unknown'}–${end || 'present'}`;
}

function projectMarkdown(project: PublicBankProject, level: '###' | '####' = '###'): string[] {
  const title = clean(project.name) || 'Untitled project';
  const techs = (project.technologies ?? []).map(clean).filter(Boolean);
  const details = [
    project.active ? 'Actively maintained.' : '',
    project.teamSize ? `Team: ${clean(project.teamSize)}.` : '',
    project.reach ? `Scale: ${clean(project.reach)}.` : '',
    project.context ? clean(project.context) : '',
    project.action ? clean(project.action) : '',
    project.result ? clean(project.result) : '',
    project.learning ? `Lesson: ${clean(project.learning)}` : '',
  ].filter(Boolean);
  const facts = project.facts.map(clean).filter(Boolean);
  return [
    `${level} ${title}`,
    ...(techs.length > 0 ? [`Technologies: ${techs.join(', ')}`] : []),
    ...(details.length > 0 ? [details.join(' ')] : []),
    ...facts.map((fact) => `- ${fact}`),
    '',
  ];
}

function contactSection(profile: PublicProfile, origin: string | null): string[] {
  const items = [
    profile.place ? `- Location: ${clean(profile.place)}` : '',
    profile.email ? `- Email: ${clean(profile.email)}` : '',
    ...profile.links.map((link) => `- ${clean(link.label)}: ${clean(link.url)}`),
    origin ? `- Website: ${origin}/` : '',
    origin ? `- Resume (PDF): ${origin}/resume.pdf` : '',
  ].filter(Boolean);
  return items.length > 0 ? ['', '## Contact', '', ...items] : [];
}

function roleLines(role: PublicBankRole): string[] {
  const range = formatRange(role.start, role.end);
  const heading = [
    clean(role.title) || 'Role',
    role.employer ? `at ${clean(role.employer)}` : '',
    range ? `(${range})` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    `### ${heading}`,
    ...(role.location ? [`Location: ${clean(role.location)}`] : []),
    ...(role.website ? [`Website: ${clean(role.website)}`] : []),
    '',
    ...role.projects.flatMap((project) => projectMarkdown(project, '####')),
  ];
}

function sideSection(bank: PublicBank): string[] {
  const sides = bank.sideProjects ?? [];
  if (sides.length === 0) {
    return [];
  }
  const lines = ['## Side Projects', ''];
  for (const side of sides) {
    const range = formatRange(side.start, side.end);
    const header = [
      clean(side.employer) || 'Side project',
      side.title ? `— ${clean(side.title)}` : '',
      range ? `(${range})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    lines.push(`### ${header}`);
    if (side.website) {
      lines.push(`Website: ${clean(side.website)}`);
    }
    lines.push('', ...side.projects.flatMap((project) => projectMarkdown(project, '####')));
  }
  return lines;
}

function credentialsSection(bank: PublicBank): string[] {
  const lines: string[] = [];
  const education = bank.education ?? [];
  if (education.length > 0) {
    lines.push('## Education', '');
    for (const item of education) {
      const study = [clean(item.degree), clean(item.field)].filter(Boolean).join(', ');
      const label = [clean(item.school), study, formatRange(item.start, item.end)]
        .filter(Boolean)
        .join(' · ');
      lines.push(`- ${label}${item.honors ? ` (${clean(item.honors)})` : ''}`);
    }
    lines.push('');
  }
  const certifications = bank.certifications ?? [];
  if (certifications.length > 0) {
    lines.push('## Certifications', '');
    for (const item of certifications) {
      lines.push(
        `- ${[clean(item.name), clean(item.issuer), clean(item.year)].filter(Boolean).join(' · ')}`,
      );
    }
    lines.push('');
  }
  return lines;
}

/**
 * Generates a read-only `/llms.txt` Markdown summary strictly from the
 * public profile and `PublicBank` projection. Never reads or emits private rows.
 */
export function publicLlmsTxtOf(
  profile: PublicProfile,
  bank: PublicBank,
  origin: string | null,
): string {
  const headline = clean(profile.headline);
  const pitch = clean(profile.pitch);
  const lines: string[] = [
    `# ${clean(profile.name)}`,
    ...(headline ? ['', `> ${headline}`] : []),
    ...(pitch ? ['', pitch] : []),
    ...contactSection(profile, origin),
    ...(bank.roles.length > 0 ? ['', '## Experience', '', ...bank.roles.flatMap(roleLines)] : []),
    ...sideSection(bank),
    ...(bank.projects.length > 0
      ? [
          '## Independent Projects',
          '',
          ...bank.projects.flatMap((project) => projectMarkdown(project)),
        ]
      : []),
    ...credentialsSection(bank),
  ];
  return `${lines.join('\n').trim()}\n`;
}
