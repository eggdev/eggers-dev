import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import type { Html } from 'effect/ui/html';

export const fieldLayout = 'flex min-w-0 flex-col gap-1.5 text-label';

export function selectField<M>(
  h: Html.H<M>,
  fieldLabel: string,
  value: string,
  children: ReadonlyArray<{ readonly value: string; readonly label: string }>,
  change: (value: string) => M | undefined,
  disabled = false,
) {
  const id = h.id('select', fieldLabel);
  return h.div.class(fieldLayout).children(
    uiLabel(h, { htmlFor: id }).children(fieldLabel),
    nativeSelect(h, {
      value,
      children,
      onChange: change,
      disabled,
      attrs: { id, 'aria-label': fieldLabel },
    }),
  );
}
