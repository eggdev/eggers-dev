import { StrongFreshMark } from '@features/studio/components/job-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { CompanyNote } from '@repo/jobs/contract/company-rules';
import type {
  EvidenceStatus,
  FitGrade,
  FitQualification,
  FitSkill,
  GapType,
  LevelVerdict,
} from '@repo/jobs/contract/fit-checks';
import { skillShareOf } from '@repo/jobs/contract/fit-checks';
import type { Fit } from '@repo/jobs/contract/jobs';
import { useRecords } from '@repo/sync/ui/sync-provider';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/*
 * The checks of a fit rating past its score: the hard stops, the grade of
 * the qualifications, each required and preferred qualification with the
 * facts behind it, the skill evidence, the level, the type of each gap and
 * the companies' own application rules. A fact shows as the bank's own
 * sentence, read from the bank, never as text the model wrote.
 */

/** The bank's facts with text, by ID. */
export function useFactsById(): ReadonlyMap<string, Fact> {
  return new Map(
    useRecords(factRecord)
      .filter((fact) => fact.text.trim() !== '')
      .map((fact) => [fact.id, fact]),
  );
}

/** The facts behind a line, each as the bank's own sentence, under a rule. */
export function CitedFacts({
  ids,
  facts,
}: {
  readonly ids: ReadonlyArray<string>;
  readonly facts: ReadonlyMap<string, Fact>;
}) {
  const cited = ids.flatMap((id) => {
    const fact = facts.get(id);
    return fact ? [fact] : [];
  });
  return cited.map((fact) => (
    <Text
      key={fact.id}
      variant="caption"
      tone="muted"
      className="border-l-2 border-line pl-3 text-pretty"
    >
      {fact.text.trim()}
    </Text>
  ));
}

/** What a grade means, in plain words. */
const gradeSentences: Record<FitGrade, string> = {
  A: 'Every required qualification and most preferred ones show in your bank.',
  B: 'Every required qualification shows in your bank, and few preferred ones.',
  C: 'Most required qualifications show in your bank, not all of them.',
  D: 'Fewer than half of the required qualifications show in your bank.',
};

const levelWords: Record<LevelVerdict, string> = {
  match: 'Level matches',
  under: 'Under the level',
  over: 'Over the level',
};

/** One quiet pill of a check, such as "Grade B". */
function CheckPill({ children }: { readonly children: string }) {
  return (
    <View className="shrink-0 flex-row items-center rounded-pill border border-line px-2">
      <Text variant="caption" className="font-medium tabular-nums">
        {children}
      </Text>
    </View>
  );
}

/** The skill evidence as a whole percent, such as "Skills 75%". */
export function skillShareLabel(skills: ReadonlyArray<FitSkill>): string {
  const share = skillShareOf(skills);
  return share === undefined ? '' : `Skills ${Math.round(share * 100)}%`;
}

/** The pills of the checks of a rating: strong and fresh, the grade, the skills and the level. */
export function CheckPills({ fit, strong }: { readonly fit: Fit; readonly strong: boolean }) {
  const skills = skillShareLabel(fit.skills ?? []);
  const quickConfidence = fit.confidence ?? 0;
  const quickLabel = quickConfidence > 0 ? `Quick screen · ${quickConfidence}%` : 'Quick screen';
  const quickPill = fit.depth === 'quick' ? [quickLabel] : [];
  const pills = [
    ...quickPill,
    ...(fit.grade ? [`Grade ${fit.grade}`] : []),
    ...(skills ? [skills] : []),
    ...(fit.level ? [levelWords[fit.level]] : []),
  ];
  if (!strong && pills.length === 0) {
    return null;
  }
  return (
    <View className="flex-row flex-wrap items-center gap-2" aria-label="Checks of this rating">
      {strong ? <StrongFreshMark /> : null}
      {pills.map((pill) => (
        <CheckPill key={pill}>{pill}</CheckPill>
      ))}
    </View>
  );
}

export const statusWords: Record<EvidenceStatus, string> = {
  found: 'Found',
  unclear: 'Unclear',
  missing: 'Missing',
};

/**
 * The status of a qualification as a short word, with a mark that does not
 * rely on color: a full dot for found, an empty one for unclear, a cross for
 * missing.
 */
function StatusMark({ status }: { readonly status: EvidenceStatus }) {
  return (
    <View className="w-20 shrink-0 flex-row items-center gap-1.5 pt-0.5">
      {status === 'missing' ? (
        <Icon name="x" className="text-fg-subtle" />
      ) : (
        <View
          className={cn(
            'mx-1 size-2 rounded-pill border border-fg',
            status === 'found' ? 'bg-fg' : 'border-fg-subtle bg-transparent',
          )}
        />
      )}
      <Text
        variant="caption"
        tone={status === 'found' ? 'default' : 'muted'}
        className="font-medium"
      >
        {statusWords[status]}
      </Text>
    </View>
  );
}

/** One group of points, required, preferred or responsibilities, each with its status and facts. */
function QualificationGroup({
  title,
  items,
  facts,
  listLabel,
}: {
  readonly title: string;
  readonly items: ReadonlyArray<Omit<FitQualification, 'kind'>>;
  readonly facts: ReadonlyMap<string, Fact>;
  readonly listLabel?: string;
}) {
  if (items.length === 0) {
    return null;
  }
  const found = items.filter((item) => item.status === 'found').length;
  return (
    <View className="gap-2">
      <Text variant="caption" tone="subtle" className="tabular-nums">
        {`${title}: ${found} of ${items.length} found`}
      </Text>
      <View role="list" aria-label={listLabel ?? `${title} qualifications`} className="gap-3">
        {items.map((item) => (
          <View
            key={item.text}
            role="listitem"
            aria-label={`${item.text}: ${statusWords[item.status]}`}
            className="flex-row items-start gap-3"
          >
            <StatusMark status={item.status} />
            <View className="min-w-0 flex-1 gap-1.5">
              <Text variant="label" className="font-normal text-pretty">
                {item.text}
              </Text>
              <CitedFacts ids={item.factIds} facts={facts} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The title of the section, by what the rating holds. */
function qualificationsTitle(qualifications: number, duties: number): string {
  if (duties === 0) {
    return 'Qualifications';
  }
  return qualifications === 0 ? 'Responsibilities' : 'Qualifications and responsibilities';
}

/**
 * The qualifications of the posting, required first, then preferred, each
 * found, unclear or missing with the facts behind it, and the grade, then
 * its responsibilities the same way. A missing required one caps the score;
 * a missing preferred one or a responsibility does not. A rating from
 * before the responsibilities shows none.
 */
export function Qualifications({ fit }: { readonly fit: Fit }) {
  const facts = useFactsById();
  const items = fit.qualifications ?? [];
  const duties = fit.duties ?? [];
  if (items.length === 0 && duties.length === 0) {
    return null;
  }
  const required = items.filter((item) => item.kind === 'required');
  const missing = required.some((item) => item.status === 'missing');
  return (
    <View className="gap-3">
      <SectionTitle>{qualificationsTitle(items.length, duties.length)}</SectionTitle>
      {fit.grade ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          {`Grade ${fit.grade}. ${gradeSentences[fit.grade]}${missing ? ' A missing required qualification caps the score.' : ''}`}
        </Text>
      ) : null}
      <QualificationGroup title="Required" items={required} facts={facts} />
      <QualificationGroup
        title="Preferred"
        items={items.filter((item) => item.kind === 'preferred')}
        facts={facts}
      />
      <QualificationGroup
        title="Responsibilities"
        listLabel="Responsibilities"
        items={duties}
        facts={facts}
      />
    </View>
  );
}

/** The type of a gap, as Microsoft's recruiters see it. */
const gapTypeWords: Record<GapType, string> = {
  title: 'Missing title',
  skill: 'Missing skill',
  experience: 'Mismatched experience',
  other: 'Gap',
};

/** The gaps, each with its type. A rating from before the types reads each as a plain gap. */
export function TypedGaps({ fit }: { readonly fit: Fit }) {
  if (fit.gaps.length === 0) {
    return null;
  }
  return (
    <View className="gap-3">
      <SectionTitle>Gaps</SectionTitle>
      <View role="list" className="gap-3">
        {fit.gaps.map((gap, index) => {
          const type = fit.gapTypes?.[index] ?? 'other';
          return (
            <View key={gap} role="listitem" className="gap-0.5">
              {type === 'other' ? null : (
                <Text variant="caption" tone="subtle" className="font-medium">
                  {gapTypeWords[type]}
                </Text>
              )}
              <Text variant="label" className="font-normal text-pretty">
                {gap}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * A rating that a hard stop ended: Skip, each reason, and where to change
 * the hard stops. No model read the job. The job stays open to read.
 */
export function StoppedFit({ fit, action }: { readonly fit: Fit; readonly action: ReactNode }) {
  const stops = fit.stops ?? [];
  return (
    <View
      role="status"
      aria-label="Skip: a hard stop rules this job out"
      className="gap-3 rounded-surface border border-line bg-surface-raised p-4"
    >
      <View className="gap-1">
        <Text variant="label">Skip · a hard stop rules this job out</Text>
        <Text variant="caption" tone="muted" className="text-pretty">
          The studio checked your hard stops before any model read the posting.
        </Text>
      </View>
      <View role="list" aria-label="Hard stops this job fails" className="gap-2">
        {stops.map((stop) => (
          <Text
            key={stop.text}
            role="listitem"
            variant="label"
            className="border-l-2 border-line-strong pl-3 font-normal text-pretty"
          >
            {stop.text}
          </Text>
        ))}
      </View>
      {action}
    </View>
  );
}

/** The companies' own application rules for this job, and the owner's applications against them. */
export function CompanyNotes({ notes }: { readonly notes: ReadonlyArray<CompanyNote> }) {
  if (notes.length === 0) {
    return null;
  }
  return (
    <View className="gap-3">
      <SectionTitle>Before you apply</SectionTitle>
      <View role="list" aria-label="Application rules" className="gap-2">
        {notes.map((note) => (
          <Text
            key={note.text}
            role="listitem"
            variant="caption"
            tone={note.warn ? 'danger' : 'muted'}
            className="text-pretty"
          >
            {note.text}
          </Text>
        ))}
      </View>
    </View>
  );
}
