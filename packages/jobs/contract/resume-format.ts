/** The headings of the resume, in their order. Each export writes the same words. */
export const resumeHeadings = {
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
  skills: 'Skills',
} as const;

export type SkillGroup = { readonly label: string; readonly names: ReadonlyArray<string> };

/** A category of Skills as one plain line, which every export writes. */
export const skillLine = (group: SkillGroup) => `${group.label}: ${group.names.join(', ')}`;

/** A part of a file name: its letters and digits, words joined by "-". */
const namePart = (value: string) =>
  value
    .normalize('NFKD')
    .replaceAll(/[^a-zA-Z0-9\s-]/gu, '')
    .trim()
    .split(/[\s-]+/u)
    .filter(Boolean)
    .join('-');

/** The file name of an export, such as `Ada-Lovelace-Resume-Fernwick-Maps.pdf`. */
export function resumeFileName(name: string, company: string, extension: 'pdf' | 'docx' | 'md') {
  return `${[namePart(name), 'Resume', namePart(company)].filter(Boolean).join('-')}.${extension}`;
}
