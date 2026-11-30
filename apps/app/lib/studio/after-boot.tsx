import type { ComponentType } from 'react';
import { Suspense, lazy } from 'react';

/**
 * A studio component whose code loads behind a dynamic import, so it stays
 * out of the first screen of each page. The studio paints nothing until the
 * boot has read the local database, so the load starts when the route module
 * loads and runs beside the boot. The route passes the import and the name
 * of the component. It waits alone in its own Suspense boundary.
 */
export function afterBoot<Name extends string, Props extends object>(
  load: () => Promise<Record<Name, ComponentType<Props>>>,
  name: Name,
) {
  const loading = load();
  const Loaded = lazy(async () => {
    const module = await loading;
    const component: ComponentType<Props> = module[name];
    return { default: component };
  });
  function AfterBoot(props: Props) {
    return (
      <Suspense fallback={null}>
        <Loaded {...props} />
      </Suspense>
    );
  }
  return AfterBoot;
}
