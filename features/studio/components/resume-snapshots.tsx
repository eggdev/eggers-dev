import { dayLabel } from '@features/studio/components/job-parts';
import { CredentialSections, ResumeExport } from '@features/studio/components/resume-parts';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { saveResumeSnapshot } from '@repo/jobs/contract/resume';
import type { Resume, ResumeSnapshot, ResumeSnapshotReason } from '@repo/jobs/contract/resume';
import type { ResumeSources } from '@repo/jobs/contract/resume-document';
import { resumeHeadings, skillLine } from '@repo/jobs/contract/resume-format';
import { snapshotDocumentOf } from '@repo/jobs/contract/resume-snapshots';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

const reasonLabels: Record<ResumeSnapshotReason, string> = {
  applied: 'Applied',
  manual: 'Saved',
  rewrite: 'Before rewrite',
};

/** Manual snapshot action alongside resume exports. */
export function SaveVersionButton({ resume }: { readonly resume: Resume }) {
  const save = usePendingCommand(saveResumeSnapshot);
  const disabled = save.pending || resume.state === 'writing' || resume.lines.length === 0;
  return (
    <View className="gap-1.5">
      <Button
        size="small"
        variant="quiet"
        className="self-start"
        disabled={disabled}
        aria-busy={save.pending || undefined}
        onPress={() => save.run({ id: resume.id })}
      >
        {save.pending ? 'Saving version…' : 'Save version'}
      </Button>
      {save.refused ? (
        <Text role="alert" variant="caption" tone="danger">
          {save.refused.reason}
        </Text>
      ) : null}
    </View>
  );
}

function SnapshotDetail({
  snapshot,
  sources,
  postingKeys,
  company,
}: {
  readonly snapshot: ResumeSnapshot;
  readonly sources: ResumeSources;
  readonly postingKeys: ReadonlyArray<string>;
  readonly company: string;
}) {
  const doc = snapshotDocumentOf(snapshot, sources, postingKeys);
  const headerLine = [doc.name, ...doc.contact].filter(Boolean).join(' · ');
  return (
    <View className="gap-3 border-t border-line pt-3">
      {headerLine ? (
        <Text variant="caption" className="font-medium text-pretty" selectable>
          {headerLine}
        </Text>
      ) : null}
      {doc.summary.length > 0 ? (
        <View className="gap-1">
          <Text variant="caption" className="font-medium">
            {resumeHeadings.summary}
          </Text>
          {doc.summary.map((line) => (
            <Text key={line} variant="caption" tone="muted" selectable>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
      {doc.experience.map((exp) => (
        <View key={`${exp.title}-${exp.employer}-${exp.dates}`} className="gap-1">
          <Text variant="caption" className="font-medium">
            {[exp.title, exp.employer, exp.dates].filter(Boolean).join(' · ')}
          </Text>
          {exp.bullets.map((line) => (
            <Text key={line} variant="caption" tone="muted" selectable>
              {`• ${line}`}
            </Text>
          ))}
        </View>
      ))}
      {doc.projects.map((proj) => (
        <View key={`${proj.name}-${proj.detail}`} className="gap-1">
          <Text variant="caption" className="font-medium">
            {[proj.name, proj.detail].filter(Boolean).join(' · ')}
          </Text>
          {proj.bullets.map((line) => (
            <Text key={line} variant="caption" tone="muted" selectable>
              {`• ${line}`}
            </Text>
          ))}
        </View>
      ))}
      <CredentialSections document={doc} />
      {doc.skills.length > 0 ? (
        <View className="gap-1">
          <Text variant="caption" className="font-medium">
            {resumeHeadings.skills}
          </Text>
          {doc.skills.map((group) => (
            <Text key={group.label} variant="caption" tone="muted" selectable>
              {skillLine(group)}
            </Text>
          ))}
        </View>
      ) : null}
      <ResumeExport document={doc} company={`${company}-v${snapshot.version}`} />
    </View>
  );
}

/**
 * Collapsible list of immutable saved resume versions (`Applied`, `Saved`,
 * `Before rewrite`), each inspectable read-only and exportable.
 */
export function ResumeSnapshots({
  snapshots,
  sources,
  postingKeys,
  company,
}: {
  readonly snapshots?: ReadonlyArray<ResumeSnapshot> | null;
  readonly sources: ResumeSources;
  readonly postingKeys: ReadonlyArray<string>;
  readonly company: string;
}) {
  const [listOpen, setListOpen] = useState(false);
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const items = snapshots ?? [];
  if (items.length === 0) {
    return null;
  }
  const ordered = items.toReversed();
  return (
    <View className="gap-2 border-t border-line pt-4">
      <Button
        size="small"
        variant="quiet"
        className="self-start"
        aria-expanded={listOpen}
        onPress={() => setListOpen((open) => !open)}
      >
        {listOpen
          ? `Hide saved versions (${String(items.length)})`
          : `Saved versions (${String(items.length)})`}
      </Button>
      {listOpen ? (
        <View role="list" aria-label="Saved resume versions" className="gap-2">
          {ordered.map((snapshot) => {
            const expanded = openVersion === snapshot.version;
            return (
              <View
                key={snapshot.version}
                role="listitem"
                className="gap-2 rounded-control border border-line bg-surface-raised p-3"
              >
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text variant="caption" className="font-medium tabular-nums">
                    {`v${String(snapshot.version)} · ${reasonLabels[snapshot.reason]} · ${dayLabel(snapshot.savedAt)}`}
                  </Text>
                  <Button
                    size="compact"
                    variant="quiet"
                    aria-expanded={expanded}
                    onPress={() => setOpenVersion(expanded ? null : snapshot.version)}
                  >
                    {expanded ? 'Hide version' : 'View version'}
                  </Button>
                </View>
                {expanded ? (
                  <SnapshotDetail
                    snapshot={snapshot}
                    sources={sources}
                    postingKeys={postingKeys}
                    company={company}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
