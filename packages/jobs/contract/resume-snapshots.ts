import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine, ResumeSnapshot, ResumeSnapshotReason } from '@repo/jobs/contract/resume';
import * as ResumeDocument2 from '@repo/jobs/contract/resume-document';
import type { ResumeDocument, ResumeSources } from '@repo/jobs/contract/resume-document';
import * as ResumeSkills from '@repo/jobs/contract/resume-skills';

/**
 * Immutable resume version helpers: append snapshots cleanly without duplicating
 * unchanged drafts, preserve applied versions under the retention cap, and project
 * a historical snapshot into a readable, exportable `ResumeDocument`.
 */

const sameLines = (a: ReadonlyArray<ResumeLine>, b: ReadonlyArray<ResumeLine>) =>
  JSON.stringify(a) === JSON.stringify(b);

const normalizeStoredDocument = (doc: NonNullable<ResumeSnapshot['document']>): ResumeDocument => ({
  name: doc.name,
  contact: [...doc.contact],
  ...(doc.contactItems
    ? {
        contactItems: doc.contactItems.map((item) => ({
          kind: item.kind,
          label: item.label,
          ...(item.href ? { href: item.href } : {}),
        })),
      }
    : {}),
  summary: [...doc.summary],
  experience: doc.experience.map((role) => ({
    title: role.title,
    ...(typeof role.employer === 'string' ? { employer: role.employer } : {}),
    ...(typeof role.location === 'string' ? { location: role.location } : {}),
    ...(typeof role.dates === 'string' ? { dates: role.dates } : {}),
    detail: role.detail,
    bullets: [...role.bullets],
  })),
  projects: doc.projects.map((project) => ({
    name: project.name,
    ...(typeof project.part === 'string' ? { part: project.part } : {}),
    ...(typeof project.url === 'string' ? { url: project.url } : {}),
    ...(typeof project.href === 'string' ? { href: project.href } : {}),
    ...(typeof project.dates === 'string' ? { dates: project.dates } : {}),
    detail: project.detail,
    bullets: [...project.bullets],
  })),
  education: doc.education.map((school) => ({
    school: school.school,
    ...(typeof school.degree === 'string' ? { degree: school.degree } : {}),
    ...(typeof school.dates === 'string' ? { dates: school.dates } : {}),
    detail: school.detail,
  })),
  certifications: [...doc.certifications],
  ...(doc.certificationItems
    ? { certificationItems: doc.certificationItems.map((item) => ({ ...item })) }
    : {}),
  skills: doc.skills.map((group) => ({ label: group.label, names: [...group.names] })),
});

const sameDocument = (
  a: ResumeSnapshot['document'] | undefined,
  b: ResumeDocument | undefined,
): boolean => {
  if (!b) {
    return true;
  }
  if (!a) {
    return false;
  }
  return JSON.stringify(normalizeStoredDocument(a)) === JSON.stringify(b);
};

function trimSnapshots(list: ReadonlyArray<ResumeSnapshot>): ResumeSnapshot[] {
  if (list.length <= Resume.resumeLimits.snapshots) {
    return [...list];
  }
  const applied = list.filter((item) => item.reason === 'applied');
  const others = list.filter((item) => item.reason !== 'applied');
  const keepApplied = applied.slice(-Resume.resumeLimits.snapshots);
  const room = Resume.resumeLimits.snapshots - keepApplied.length;
  const keepOthers = room > 0 ? others.slice(-room) : [];
  return [...keepApplied, ...keepOthers].toSorted((a, b) => a.version - b.version);
}

/**
 * Appends an immutable snapshot of `lines`. Empty line lists are skipped.
 * Identical line sets (and identical captured documents, when provided) are deduplicated
 * unless recording `'applied'` when no existing `'applied'` snapshot matches. Keeps at most
 * `resumeLimits.snapshots`, preserving `'applied'` snapshots first.
 */
export function appendResumeSnapshot(
  existing: ReadonlyArray<ResumeSnapshot> | null | undefined,
  candidate: {
    readonly lines: ReadonlyArray<ResumeLine>;
    readonly bankVersion: string;
    readonly reason: ResumeSnapshotReason;
    readonly savedAt: string;
    readonly document?: ResumeDocument;
  },
): ResumeSnapshot[] {
  const base = [...(existing ?? [])];
  if (candidate.lines.length === 0) {
    return base;
  }
  const duplicate = base.some((snap) => {
    if (
      !sameLines(snap.lines, candidate.lines) ||
      !sameDocument(snap.document, candidate.document)
    ) {
      return false;
    }
    return candidate.reason === 'applied' ? snap.reason === 'applied' : true;
  });
  if (duplicate) {
    return base;
  }
  let maxVersion = 0;
  for (const snap of base) {
    if (snap.version > maxVersion) {
      maxVersion = snap.version;
    }
  }
  const nextVersion = maxVersion + 1;
  const created: ResumeSnapshot = {
    version: nextVersion,
    reason: candidate.reason,
    savedAt: candidate.savedAt,
    bankVersion: candidate.bankVersion,
    lines: candidate.lines.map((line) => ({ ...line, factIds: [...line.factIds] })),
    ...(candidate.document ? { document: candidate.document } : {}),
  };
  return trimSnapshots([...base, created]);
}

/** Returns the immutable captured `ResumeDocument` for a snapshot, falling back to live sources only for legacy rows. */
export function snapshotDocumentOf(
  snapshot: ResumeSnapshot,
  sources: ResumeSources,
  postingSkillKeys: ReadonlyArray<string> = [],
): ResumeDocument {
  if (snapshot.document) {
    return normalizeStoredDocument(snapshot.document);
  }
  const sections = ResumeDocument2.resumeSections(
    snapshot.lines.filter((line) => !line.refused),
    sources,
  );
  return ResumeDocument2.resumeDocumentOf(
    sources.profile,
    sections,
    ResumeSkills.skillsOf(sections, sources, postingSkillKeys),
    sources.credentials,
  );
}
