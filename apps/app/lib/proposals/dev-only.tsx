import type { ComponentType } from 'react';
import { Suspense, lazy } from 'react';

/**
 * A route of a design proposal, for development builds only. The route file
 * passes `import.meta.env.DEV ? load : null` and the name of the component.
 * A production build reads the flag as false and drops the import, so the
 * proposal code never ships, and the route renders nothing.
 */
export function devOnly<Name extends string>(
  load: (() => Promise<Record<Name, ComponentType>>) | null,
  name: Name,
) {
  const Screen = load
    ? lazy(async () => {
        const module = await load();
        const component: ComponentType = module[name];
        return { default: component };
      })
    : null;
  function DevOnlyRoute() {
    if (!Screen) {
      return null;
    }
    return (
      <Suspense fallback={null}>
        <Screen />
      </Suspense>
    );
  }
  return DevOnlyRoute;
}
