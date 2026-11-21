import { Suspense, lazy } from 'react';
import { View } from 'react-native';

/**
 * The Workbench direction of the app shell proposal,
 * docs/design/proposals/app-shell.md, kept as the one comparison for the
 * studio shell at /proposals/app-shell. It is for development only. A
 * production build reads `import.meta.env.DEV` as false, drops the import,
 * and leaves an empty page.
 */
const Workbench = import.meta.env.DEV
  ? lazy(async () => {
      const module = await import('@/lib/proposals/app-shell-workbench');
      return { default: module.Workbench };
    })
  : null;

export default function WorkbenchRoute() {
  if (!Workbench) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <View className="h-dvh bg-bg">
        <Workbench initialPlace="home" />
      </View>
    </Suspense>
  );
}
