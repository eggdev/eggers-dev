import { resumeLimits } from '@repo/jobs/contract/resume';
import type { ResumeLine, ResumeSnapshot, ResumeSnapshotReason } from '@repo/jobs/contract/resume';
import { resumeDocumentOf, resumeSections } from '@repo/jobs/contract/resume-document';
import type { ResumeDocument, ResumeSources } from '@repo/jobs/contract/resume-document';
import { skillsOf } from '@repo/jobs/contract/resume-skills';

/**
 * Immutable resume version helpers: append snapshots cleanly without duplicating
 * unchanged drafts, preserve applied versions under the retention cap, and project
 * a historical snapshot into a readable, exportable `ResumeDocument`.
 */

const sameLines = (a: ReadonlyArray<ResumeLine>, b: ReadonlyArray<ResumeLine>) =>
  JSON.stringify(a) === JSON.stringify(b);

function trimSnapshots(list: ReadonlyArray<ResumeSnapshot>): Array<ResumeSnapshot> {
  if (list.length <= resumeLimits.snapshots) {
    return [...list];
  }
  const applied = list.filter((item) => item.reason === 'applied');
  const others = list.filter((item) => item.reason !== 'applied');
  const keepApplied = applied.slice(-resumeLimits.snapshots);
  const room = resumeLimits.snapshots - keepApplied.length;
  const keepOthers = room > 0 ? others.slice(-room) : [];
  return [...keepApplied, ...keepOthers].toSorted((a, b) => a.version - b.version);
}

/**
 * Appends an immutable snapshot of `lines`. Empty line lists are skipped.
 * Identical line sets are deduplicated unless recording `'applied'` when no
 * existing `'applied'` snapshot matches those exact lines. Keeps at most
 * `resumeLimits.snapshots`, preserving `'applied'` snapshots first.
 */
export function appendResumeSnapshot(
  existing: ReadonlyArray<ResumeSnapshot> | null | undefined,
  candidate: {
    readonly lines: ReadonlyArray<ResumeLine>;
    readonly bankVersion: string;
    readonly reason: ResumeSnapshotReason;
    readonly savedAt: string;
  },
): Array<ResumeSnapshot> {
  const base = [...(existing ?? [])];
  if (candidate.lines.length === 0) {
    return base;
  }
  const duplicate = base.some((snap) => {
    if (!sameLines(snap.lines, candidate.lines)) {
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
  };
  return trimSnapshots([...base, created]);
}

/** Builds a grounded read-only `ResumeDocument` for displaying or exporting a saved snapshot. */
export function snapshotDocumentOf(
  snapshot: ResumeSnapshot,
  sources: ResumeSources,
  postingSkillKeys: ReadonlyArray<string> = [],
): ResumeDocument {
  const sections = resumeSections(
    snapshot.lines.filter((line) => !line.refused),
    sources,
  );
  return resumeDocumentOf(
    sources.profile,
    sections,
    skillsOf(sections, sources, postingSkillKeys),
    sources.credentials,
  );
}
