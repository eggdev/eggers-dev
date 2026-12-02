import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { workplaces } from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import { hardStopLimits, payCurrencies } from '@repo/jobs/contract/hard-stops';
import { editPreferences } from '@repo/jobs/contract/jobs';
import { cleanList } from '@repo/jobs/contract/preferences';
import { usePreferences } from '@repo/jobs/ui/use-jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId } from 'react';
import { View } from 'react-native';

/*
 * The hard stops, which the owner fills in once: where they may work, whether
 * they need a visa sponsor, the lowest pay they take and the kinds of
 * workplace they take. A job that fails one is Skip before any model reads
 * it, with the reason. A posting that says nothing about a stop never fails
 * it. Each field saves itself, as every studio control does.
 */

/** The countries as the owner types them: separated by commas or new lines. */
const countriesOf = (text: string) => cleanList(text.split(/[,\n]/u));

/** A pay floor as typed: digits with or without separators, such as 120,000. '' is none. */
const floorOf = (text: string) => text.replaceAll(/[\s,._']/gu, '');

const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** Why a typed pay floor cannot be kept, or undefined. */
function floorProblem(text: string): string | undefined {
  const digits = floorOf(text);
  if (digits === '') {
    return undefined;
  }
  if (!/^\d+$/u.test(digits)) {
    return 'Type a yearly amount in whole numbers, such as 120,000.';
  }
  return Number(digits) > hardStopLimits.payFloor
    ? `Keep the floor to ${amount.format(hardStopLimits.payFloor)} or less.`
    : undefined;
}

const workplaceLabels: Record<Workplace, { label: string; hint: string }> = {
  Remote: { label: 'Remote jobs', hint: 'Work from anywhere you may work.' },
  Hybrid: { label: 'Hybrid jobs', hint: 'Some days in an office in one of your places.' },
  'On-site': { label: 'On-site jobs', hint: 'Every day in an office in one of your places.' },
};

/**
 * The hard stops. The places come from the preferences above: an on-site or
 * hybrid job must be in one of them, once there are any. With every
 * workplace on and every field empty, nothing is a stop.
 */
export function HardStops({ track }: { readonly track: (transactionId: string) => void }) {
  const preferences = usePreferences();
  const edit = useCommand(editPreferences);
  const currencyId = useId();
  const taken = preferences.workplaces.length === 0 ? workplaces : preferences.workplaces;
  const setWorkplace = (workplace: Workplace, on: boolean) => {
    const next = workplaces.filter((item) => (item === workplace ? on : taken.includes(item)));
    // Every kind taken is the same as none set: nothing stops a job for its workplace.
    track(edit({ workplaces: next.length === workplaces.length ? [] : next }));
  };
  return (
    <FormSection title="Hard stops">
      <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
        A job that fails one of these is Skip, with the reason, and no model rates it. A posting
        that says nothing about one never fails it. You can still open the job.
      </Text>
      <SavedField
        label="Countries where you may work"
        hint="Such as United States, Canada. A posting that asks for the right to work elsewhere is a stop. Leave it empty to skip this check."
        value={preferences.authorizedIn.join(', ')}
        storedOf={(text) => countriesOf(text).join(', ')}
        problemOf={(text) =>
          countriesOf(text).length > hardStopLimits.countries
            ? `Keep the list to ${hardStopLimits.countries} countries.`
            : undefined
        }
        save={(text) => track(edit({ authorizedIn: countriesOf(text) }))}
        autoComplete="off"
      />
      <Switch
        label="I need visa sponsorship"
        hint="A posting that says it does not sponsor is a stop."
        checked={preferences.needsSponsorship}
        onCheckedChange={(needsSponsorship) => track(edit({ needsSponsorship }))}
      />
      <View className="flex-row flex-wrap items-start gap-3">
        <View className="min-w-0 flex-1 basis-56">
          <SavedField
            label="Lowest yearly pay"
            hint="A job whose top yearly pay, in this currency, is below it is a stop. Leave it empty to skip this check."
            value={preferences.payFloor > 0 ? amount.format(preferences.payFloor) : ''}
            storedOf={(text) => {
              const digits = floorOf(text);
              return digits === '' || digits === '0' ? '' : amount.format(Number(digits));
            }}
            problemOf={floorProblem}
            save={(text) => track(edit({ payFloor: Number(floorOf(text) || '0') }))}
            inputMode="numeric"
            autoComplete="off"
          />
        </View>
        <View className="gap-1.5">
          <FieldLabel htmlFor={currencyId}>Currency</FieldLabel>
          <Select
            id={currencyId}
            value={preferences.payCurrency}
            options={payCurrencies.map((code) => ({ value: code, label: code }))}
            onChange={(code) => {
              const payCurrency = payCurrencies.find((item) => item === code);
              if (payCurrency) {
                track(edit({ payCurrency }));
              }
            }}
          />
        </View>
      </View>
      <View className="gap-3" role="group" aria-label="Workplaces you take">
        <Text variant="label">Workplaces you take</Text>
        {workplaces.map((workplace) => (
          <Switch
            key={workplace}
            label={workplaceLabels[workplace].label}
            hint={workplaceLabels[workplace].hint}
            checked={taken.includes(workplace)}
            // The last kind taken stays on: a job must be able to pass.
            disabled={taken.length === 1 && taken.includes(workplace)}
            onCheckedChange={(on) => setWorkplace(workplace, on)}
          />
        ))}
        <Text variant="caption" tone="muted" className="text-pretty">
          {preferences.places.length > 0
            ? `An on-site or hybrid job must be in one of your places: ${preferences.places.join(', ')}.`
            : 'Add places to accept under Preferences, and an on-site or hybrid job elsewhere is a stop.'}
        </Text>
      </View>
    </FormSection>
  );
}
