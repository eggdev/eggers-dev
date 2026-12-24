import * as ScreenModel from '@features/studio/model/jobs-screen';
import * as SelectField from '@features/studio/web/select-field';
import { button } from '@repo/design-system/ui/web/button';
import { combobox } from '@repo/design-system/ui/web/combobox';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import type * as Query from '@repo/jobs/types/studio-query';
import type { Html } from 'effect/ui/html';

const { Message, filtersOf } = ScreenModel;

type Msg = typeof Message.Type;

type FilterPatch = (typeof ScreenModel.action.cases.JobFilters.Type)['patch'];

export type ActiveFilter = {
  readonly id: string;
  readonly label: string;
  readonly clear: FilterPatch;
};

export function activeFiltersOf(
  filters: ReturnType<typeof filtersOf>,
): ReadonlyArray<ActiveFilter> {
  const active: ActiveFilter[] = [];
  if (filters.place) {
    active.push({ id: 'place', label: `City: ${filters.place}`, clear: { place: '' } });
  }
  if (filters.workplace) {
    active.push({
      id: 'workplace',
      label: `Workplace: ${filters.workplace === 'remote-us' ? 'Remote in the US' : filters.workplace}`,
      clear: { workplace: '' },
    });
  }
  if (filters.role) {
    active.push({ id: 'role', label: `Role: ${filters.role}`, clear: { role: '' } });
  }
  if (filters.skill) {
    active.push({ id: 'skill', label: `Skill: ${filters.skill}`, clear: { skill: '' } });
  }
  if (filters.payMin !== undefined) {
    active.push({
      id: 'payMin',
      label: `Salary from $${filters.payMin.toLocaleString('en-US')}`,
      clear: { payMin: '' },
    });
  }
  if (filters.payMax !== undefined) {
    active.push({
      id: 'payMax',
      label: `Salary up to $${filters.payMax.toLocaleString('en-US')}`,
      clear: { payMax: '' },
    });
  }
  if (filters.scoreMin !== undefined) {
    active.push({
      id: 'scoreMin',
      label: `Fit score ${filters.scoreMin}+`,
      clear: { scoreMin: '' },
    });
  }
  if (filters.scoreMax !== undefined) {
    active.push({
      id: 'scoreMax',
      label: `Fit score up to ${filters.scoreMax}`,
      clear: { scoreMax: '' },
    });
  }
  return active;
}

export const clearAllPatch: FilterPatch = {
  place: '',
  workplace: '',
  role: '',
  skill: '',
  payMin: '',
  payMax: '',
  scoreMin: '',
  scoreMax: '',
};

function facetOptions(values: ReadonlyArray<string>, current: string) {
  const options = [...new Set([...values, ...(current ? [current] : [])])].map((value) => ({
    value,
    label: value,
  }));
  return options.toSorted((a, b) => a.label.localeCompare(b.label));
}

function presetButton<M>(h: Html.H<M>, label: string, active: boolean, onPress: M | undefined) {
  return button(h, {
    variant: active ? 'secondary' : 'ghost',
    label,
    onPress,
    className: 'shrink-0',
  }).attr('aria-pressed', active ? 'true' : 'false');
}

export function filterPanel(
  h: Html.H<Msg>,
  filters: ReturnType<typeof filtersOf>,
  facets: Query.JobsFacets | null,
) {
  const salaryPresets: ReadonlyArray<{ label: string; payMin: number }> = [
    { label: '$100k+', payMin: 100_000 },
    { label: '$150k+', payMin: 150_000 },
    { label: '$200k+', payMin: 200_000 },
  ];
  const scorePresets: ReadonlyArray<{ label: string; scoreMin: number }> = [
    { label: '6+', scoreMin: 6 },
    { label: '7+', scoreMin: 7 },
    { label: '8+', scoreMin: 8 },
  ];
  return h.div.class('grid grid-cols-1 items-start gap-4 @md:grid-cols-2 @xl:grid-cols-3').children(
    h.div.class('flex flex-col gap-1.5').children(
      h.span.class('text-label').children('Workplace'),
      h.div
        .class('flex min-w-0 gap-1 overflow-x-auto')
        .attr('role', 'group')
        .attr('aria-label', 'Workplace')
        .children(
          [
            { value: '', label: 'Any' },
            { value: 'Remote', label: 'Remote' },
            { value: 'remote-us', label: 'Remote in the US' },
            { value: 'Hybrid', label: 'Hybrid' },
            { value: 'On-site', label: 'On-site' },
          ].map((option) =>
            button(h, {
              variant: filters.workplace === option.value ? 'secondary' : 'ghost',
              label: option.label,
              className: 'shrink-0',
              onPress:
                filters.workplace === option.value
                  ? undefined
                  : Message.FiltersChanged({ patch: { workplace: option.value } }),
            }),
          ),
        ),
    ),
    h.div.class('flex flex-col gap-1.5').children(
      combobox(h, {
        key: 'jobs-city',
        label: 'City',
        placeholder: 'Any city',
        searchPlaceholder: 'Search cities',
        options: facetOptions(facets?.places ?? [], filters.place),
        value: filters.place,
        onChange: (place) => Message.FiltersChanged({ patch: { place } }),
      }),
    ),
    h.div.class('flex flex-col gap-1.5').children(
      combobox(h, {
        key: 'jobs-role',
        label: 'Role',
        placeholder: 'Any role',
        searchPlaceholder: 'Search roles',
        options: facetOptions(facets?.roles ?? [], filters.role),
        value: filters.role,
        onChange: (role) => Message.FiltersChanged({ patch: { role } }),
      }),
    ),
    h.div.class('flex flex-col gap-1.5').children(
      combobox(h, {
        key: 'jobs-skill',
        label: 'Skill required',
        placeholder: 'Any skill',
        searchPlaceholder: 'Search skills',
        options: facetOptions(facets?.skills ?? [], filters.skill),
        value: filters.skill,
        onChange: (skill) => Message.FiltersChanged({ patch: { skill } }),
      }),
    ),
    h.div.class('flex flex-col gap-1.5').children(
      h.span.class('text-label').children('Salary (USD/year)'),
      h.div
        .class('flex flex-wrap gap-1')
        .children(
          salaryPresets.map((preset) =>
            presetButton(
              h,
              preset.label,
              filters.payMin === preset.payMin,
              filters.payMin === preset.payMin
                ? Message.FiltersChanged({ patch: { payMin: '' } })
                : Message.FiltersChanged({ patch: { payMin: String(preset.payMin) } }),
            ).key(`pay-${preset.payMin}`),
          ),
        ),
      h.div.class('grid grid-cols-2 gap-2').children(
        field(h, {
          htmlFor: h.id('jobs', 'pay-min'),
          label: 'Min',
          children: input(h)
            .attrs({ type: 'number', min: '0', step: '1000', placeholder: '100000' })
            .value(filters.payMin === undefined ? '' : String(filters.payMin))
            .on('change', ({ value }) => Message.FiltersChanged({ patch: { payMin: value } })),
        }),
        field(h, {
          htmlFor: h.id('jobs', 'pay-max'),
          label: 'Max',
          children: input(h)
            .attrs({ type: 'number', min: '0', step: '1000', placeholder: '200000' })
            .value(filters.payMax === undefined ? '' : String(filters.payMax))
            .on('change', ({ value }) => Message.FiltersChanged({ patch: { payMax: value } })),
        }),
      ),
    ),
    h.div.class('flex flex-col gap-1.5').children(
      h.span.class('text-label').children('Fit score'),
      h.div.class('flex flex-wrap gap-1').children(
        scorePresets.map((preset) =>
          presetButton(
            h,
            preset.label,
            filters.scoreMin === preset.scoreMin,
            filters.scoreMin === preset.scoreMin
              ? Message.FiltersChanged({ patch: { scoreMin: '' } })
              : Message.FiltersChanged({
                  patch: { scoreMin: String(preset.scoreMin) },
                }),
          ).key(`score-${preset.scoreMin}`),
        ),
      ),
      h.div.class('grid grid-cols-2 gap-2').children(
        SelectField.selectField(
          h,
          'Min',
          filters.scoreMin === undefined ? '' : String(filters.scoreMin),
          [
            { value: '', label: 'Any min' },
            ...globalThis.Array.from({ length: 10 }, (_, i) => ({
              value: String(i + 1),
              label: `${i + 1}+`,
            })),
          ],
          (scoreMin) => Message.FiltersChanged({ patch: { scoreMin } }),
        ),
        SelectField.selectField(
          h,
          'Max',
          filters.scoreMax === undefined ? '' : String(filters.scoreMax),
          [
            { value: '', label: 'Any max' },
            ...globalThis.Array.from({ length: 10 }, (_, i) => ({
              value: String(i + 1),
              label: `Up to ${i + 1}`,
            })),
          ],
          (scoreMax) => Message.FiltersChanged({ patch: { scoreMax } }),
        ),
      ),
    ),
  );
}
