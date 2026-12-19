import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import {
  careerDirectionLimits,
  careerPriorities,
  careerPriorityLabels,
  companyStageLabels,
  companyStages,
} from '@repo/jobs/contract/career-direction';
import type { CareerPriority, CompanyStage } from '@repo/jobs/contract/career-direction';
import { editPreferences } from '@repo/jobs/contract/jobs';
import { usePreferences } from '@repo/jobs/ui/use-jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

/**
 * Two-sided career direction controls: the problems the owner wants to solve,
 * 3–5 year direction, sustainable work pace, preferred company stages, and
 * ranked priorities fed to quick triage and deep fit ratings.
 */
export function CareerDirectionSection({
  track,
}: {
  readonly track: (transactionId: string) => void;
}) {
  const preferences = usePreferences();
  const edit = useCommand(editPreferences);

  const toggleStage = (stage: CompanyStage) => {
    const has = preferences.targetStages.includes(stage);
    const next = has
      ? preferences.targetStages.filter((item) => item !== stage)
      : companyStages.filter((item) => item === stage || preferences.targetStages.includes(item));
    track(edit({ targetStages: next }));
  };

  const togglePriority = (priority: CareerPriority) => {
    const has = preferences.priorities.includes(priority);
    const next = has
      ? preferences.priorities.filter((item) => item !== priority)
      : [...preferences.priorities, priority];
    track(edit({ priorities: next }));
  };

  const promotePriority = (priority: CareerPriority) => {
    const idx = preferences.priorities.indexOf(priority);
    if (idx <= 0) {
      return;
    }
    const next = [...preferences.priorities];
    const above = next[idx - 1];
    if (above) {
      next[idx - 1] = priority;
      next[idx] = above;
      track(edit({ priorities: next }));
    }
  };

  return (
    <FormSection title="Career direction">
      <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
        What makes a role right for you, beyond whether you can do the work. Triage and fit ratings
        weigh this alongside your bank.
      </Text>
      <SavedField
        label="Problems you want to work on"
        hint="Such as developer tools, reliable distributed storage, or zero-to-one product systems."
        value={preferences.targetProblems}
        storedOf={(text) => text.trim()}
        maxLength={careerDirectionLimits.problems}
        multiline
        save={(targetProblems) => track(edit({ targetProblems }))}
      />
      <SavedField
        label="Career direction (3–5 years)"
        hint="Where you want this role to take you."
        value={preferences.careerDirection}
        storedOf={(text) => text.trim()}
        maxLength={careerDirectionLimits.direction}
        multiline
        save={(careerDirection) => track(edit({ careerDirection }))}
      />
      <SavedField
        label="Hours, pressure, and work pace"
        hint="What workload and urgency feel sustainable for you."
        value={preferences.workPace}
        storedOf={(text) => text.trim()}
        maxLength={careerDirectionLimits.pace}
        multiline
        save={(workPace) => track(edit({ workPace }))}
      />
      <View className="gap-2">
        <Text variant="label">Preferred company stages</Text>
        <View
          role="group"
          aria-label="Preferred company stages"
          className="flex-row flex-wrap gap-2"
        >
          {companyStages.map((stage) => {
            const selected = preferences.targetStages.includes(stage);
            return (
              <Button
                key={stage}
                size="compact"
                variant={selected ? 'primary' : 'quiet'}
                aria-pressed={selected}
                onPress={() => toggleStage(stage)}
              >
                {companyStageLabels[stage]}
              </Button>
            );
          })}
        </View>
      </View>
      <View className="gap-2">
        <Text variant="label">Ranked priorities</Text>
        <Text variant="caption" tone="muted" className="text-pretty">
          Pick what matters in order, and promote items higher when one outweighs another.
        </Text>
        <View role="group" aria-label="Career priorities" className="flex-row flex-wrap gap-2">
          {careerPriorities.map((priority) => {
            const rank = preferences.priorities.indexOf(priority);
            const selected = rank !== -1;
            return (
              <Button
                key={priority}
                size="compact"
                variant={selected ? 'primary' : 'quiet'}
                aria-pressed={selected}
                onPress={() => togglePriority(priority)}
              >
                {selected
                  ? `${String(rank + 1)}. ${careerPriorityLabels[priority]}`
                  : careerPriorityLabels[priority]}
              </Button>
            );
          })}
        </View>
        {preferences.priorities.length > 1 ? (
          <View className="flex-row flex-wrap gap-2 pt-1">
            {preferences.priorities.slice(1).map((priority) => (
              <Button
                key={`up-${priority}`}
                size="compact"
                variant="quiet"
                onPress={() => promotePriority(priority)}
              >
                {`Move ${careerPriorityLabels[priority]} higher`}
              </Button>
            ))}
          </View>
        ) : null}
      </View>
    </FormSection>
  );
}
