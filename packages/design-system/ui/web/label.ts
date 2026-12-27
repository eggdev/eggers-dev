import type { LabelOptions } from '@repo/design-system/ui/field-options';
import { field } from '@repo/design-system/ui/styles/field';
import { preventDoubleSelection } from '@repo/design-system/ui/web/internal/label-selection';
import * as stylex from '@stylexjs/stylex';
import type { Html } from 'effect/ui/html';

export function label<M>(h: Html.H<M>, options: LabelOptions = {}) {
  return h.label
    .attr('for', options.htmlFor)
    .class(
      stylex.props(field.label, options.disabled && field.disabledLabel).className,
      options.className,
    )
    .onMount(preventDoubleSelection());
}
