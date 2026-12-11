import { publicBankRecordsOf } from '@repo/bank/contract/public';
import type { BankRecords } from '@repo/bank/contract/public';
import { bankTree, bankVersionOf } from '@repo/bank/contract/tree';
import type { PublicResume } from '@repo/jobs/contract/public-resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { resumeDocumentOf, resumeSections } from '@repo/jobs/contract/resume-document';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import { skillsOf } from '@repo/jobs/contract/resume-skills';
import { publicProfileOf } from '@repo/profile/contract/checks';
import type { PublicProfile } from '@repo/profile/contract/checks';
import type { Profile } from '@repo/profile/contract/profile';

export function publicResumeSourcesOf(
  records: BankRecords,
  profile: Profile | undefined,
): ResumeSources & { readonly profile: PublicProfile | undefined; readonly bankVersion: string } {
  const bank = publicBankRecordsOf(records);
  return {
    bankVersion: bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies),
    tree: bankTree(bank.roles, bank.projects, bank.facts),
    technologies: bank.technologies,
    credentials: bank,
    profile: profile ? publicProfileOf(profile) : undefined,
  };
}

/** Recheck the lines against the current public sources before any text leaves the studio. */
export function publicResumeSectionsOf(
  resume: Pick<Resume, 'state' | 'lines'> | undefined,
  sources: ReturnType<typeof publicResumeSourcesOf>,
) {
  if (resume?.state !== 'ready' || !sources.profile?.name) {
    return null;
  }
  const sections = resumeSections(
    resume.lines.filter((line) => !line.refused),
    sources,
  );
  return sections.summary.length + sections.roles.length + sections.projects.length > 0
    ? sections
    : null;
}

export function publicResumeOf(
  resume: Pick<Resume, 'state' | 'lines'> | undefined,
  sources: ReturnType<typeof publicResumeSourcesOf>,
): PublicResume | null {
  const sections = publicResumeSectionsOf(resume, sources);
  if (!sections) {
    return null;
  }
  const document = resumeDocumentOf(
    sources.profile,
    sections,
    skillsOf(sections, sources, []),
    sources.credentials,
  );
  return {
    name: document.name,
    contact: document.contact,
    summary: document.summary,
    experience: document.experience.map(({ title, detail, bullets: lines }) => ({
      title,
      detail,
      bullets: lines,
    })),
    projects: document.projects.map(({ name, detail, bullets: lines }) => ({
      name,
      detail,
      bullets: lines,
    })),
    education: document.education.map(({ school, detail }) => ({ school, detail })),
    certifications: document.certifications,
    skills: document.skills.map(({ label, names }) => ({ label, names })),
  };
}
