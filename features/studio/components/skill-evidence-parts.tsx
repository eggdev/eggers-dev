import {
  CitedFacts,
  skillShareLabel,
  statusWords,
  useFactsById,
} from '@features/studio/components/fit-checks-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { chip } from '@features/studio/components/technology-chips';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { EvidenceStatus, FitSkill } from '@repo/jobs/contract/fit-checks';
import type { Fit } from '@repo/jobs/contract/jobs';
import { View } from 'react-native';

/*
 * The skill evidence of a fit rating: each skill and technology of the
 * posting, found, unclear or missing, as chips by status, and the share
 * they make, as Lever's Talent Fit counts the skills with evidence.
 */

/** What a skill chip says after its name: its projects or its facts. */
function skillDetail(skill: FitSkill): string {
  if (skill.projectIds.length > 0) {
    return skill.projectIds.length === 1 ? '1 project' : `${skill.projectIds.length} projects`;
  }
  if (skill.factIds.length > 0) {
    return skill.factIds.length === 1 ? '1 fact' : `${skill.factIds.length} facts`;
  }
  return '';
}

/** The chips of the skills of one status. */
function SkillGroup({
  status,
  skills,
}: {
  readonly status: EvidenceStatus;
  readonly skills: ReadonlyArray<FitSkill>;
}) {
  if (skills.length === 0) {
    return null;
  }
  const label = { found: 'Found in your bank', unclear: 'Unclear', missing: 'Not in your bank' };
  return (
    <View className="gap-2">
      <Text variant="caption" tone="subtle">
        {label[status]}
      </Text>
      <View
        role="list"
        aria-label={`Skills: ${label[status]}`}
        className="flex-row flex-wrap gap-2"
      >
        {skills.map((skill) => {
          const detail = skillDetail(skill);
          return (
            <View
              role="listitem"
              key={skill.name}
              aria-label={`${skill.name}, ${statusWords[status]}${detail ? `, ${detail}` : ''}`}
              className={cn(
                chip,
                'gap-2 pr-3',
                status === 'missing'
                  ? 'border-dashed border-line-strong bg-transparent'
                  : 'border-line bg-surface',
                status === 'unclear' ? 'border-dashed' : '',
              )}
            >
              {status === 'missing' ? <Icon name="x" className="text-fg-subtle" /> : null}
              <Text
                variant="caption"
                tone={status === 'found' ? 'default' : 'muted'}
                className="font-medium"
              >
                {skill.name}
              </Text>
              {detail ? (
                <Text variant="caption" tone="subtle" className="tabular-nums">
                  {detail}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * The skill evidence: each skill and technology of the posting, found in
 * the bank (1), unclear (½) or missing (0), and the share they make. A
 * technology counts as found only when the owner confirmed it on a project.
 */
export function SkillEvidence({ fit }: { readonly fit: Fit }) {
  const facts = useFactsById();
  const skills = fit.skills ?? [];
  if (skills.length === 0) {
    return null;
  }
  const of = (status: EvidenceStatus) => skills.filter((skill) => skill.status === status);
  const unclear = of('unclear').filter((skill) => skill.factIds.length > 0);
  return (
    <View className="gap-3">
      <SectionTitle>Skill evidence</SectionTitle>
      <Text variant="caption" tone="muted" className="text-pretty tabular-nums">
        {`${skillShareLabel(skills)}. A skill found in your bank counts 1, an unclear one ½, a missing one 0.`}
      </Text>
      <SkillGroup status="found" skills={of('found')} />
      <SkillGroup status="unclear" skills={of('unclear')} />
      <SkillGroup status="missing" skills={of('missing')} />
      {unclear.length > 0 ? (
        <View className="gap-2">
          {unclear.map((skill) => (
            <View key={skill.name} className="gap-1.5">
              <Text variant="caption" className="font-medium">
                {`Near ${skill.name}`}
              </Text>
              <CitedFacts ids={skill.factIds} facts={facts} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
