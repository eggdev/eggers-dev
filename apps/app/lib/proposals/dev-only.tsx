import type { ComponentType } from 'react';
import { Suspense, lazy } from 'react';

/**
 * A route of a design proposal, for development builds only. The route file
 * passes `import.meta.env.DEV ? load : null` and the name of the component.
 * A production build reads the flag as false and drops the import, so the
 * proposal code never ships, and the route renders nothing. The props of the
 * route, such as the data of its loader, pass to the component.
 */
export function devOnly<Name extends string, Props extends object = object>(
  load: (() => Promise<Record<Name, ComponentType<Props>>>) | null,
  name: Name,
) {
  const Screen = load
    ? lazy(async () => {
        const module = await load();
        const component: ComponentType<Props> = module[name];
        return { default: component };
      })
    : null;
  function DevOnlyRoute(props: Props) {
    if (!Screen) {
      return null;
    }
    return (
      <Suspense fallback={null}>
        <Screen {...props} />
      </Suspense>
    );
  }
  return DevOnlyRoute;
}
