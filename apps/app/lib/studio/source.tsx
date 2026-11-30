import { StudioSource, emptyStudio } from '@features/studio/components/studio-source';
import type { ReactNode } from 'react';
import { Suspense, lazy } from 'react';

/**
 * The sample source, in a development build only. `import.meta.env.DEV` is
 * false in a production build, so the bundler drops the import, and no
 * sample text or canned reply ships.
 */
const Sample = import.meta.env.DEV
  ? lazy(async () => {
      const module = await import('@/lib/sample/studio');
      return { default: module.SampleStudioSource };
    })
  : null;

/**
 * The source of the studio. A development build reads the sample source. A
 * production build reads the empty source, so each place shows its empty
 * state and the chat says that it is not connected. Each real feature
 * replaces its part of the empty source.
 */
export function StudioSourceRoot({ children }: { readonly children: ReactNode }) {
  if (!Sample) {
    return <StudioSource studio={emptyStudio}>{children}</StudioSource>;
  }
  return (
    <Suspense fallback={null}>
      <Sample>{children}</Sample>
    </Suspense>
  );
}
