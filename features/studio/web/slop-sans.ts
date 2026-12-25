import * as Screen from '@features/studio/model/slop-sans';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { Html } from 'effect/ui/html';

export const SlopSansToggle = Html.component(Screen.definition).make({
  ...Screen.logic,
  view: (h, { enabled }) =>
    switchControl(h, {
      key: 'slop-sans',
      label: 'Slop Sans',
      checked: enabled,
      onCheckedChange: (next) => Screen.Message.Toggled({ enabled: next }),
    }),
});
