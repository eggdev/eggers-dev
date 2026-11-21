import { publicPageHref } from '@features/public-page/gate';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { Link, useRouter } from 'one';
import type { ComponentProps, ReactNode } from 'react';

import { PlaceScreen } from '@/lib/studio/place-screen';

/** One's link around one child, which takes the address and the press. */
function StudioLink({ href, replace, children }: ComponentProps<StudioRouter['Link']>) {
  return (
    <Link href={href} replace={replace} asChild>
      {children}
    </Link>
  );
}

/** Gives the studio screens One's link, its navigation and the frame of a screen. */
export function StudioRouterRoot({ children }: { readonly children: ReactNode }) {
  const router = useRouter();
  const value: StudioRouter = {
    Link: StudioLink,
    navigate: (href) => router.navigate(href),
    publicPage: publicPageHref,
    PlaceScreen,
  };
  return <StudioRouterProvider router={value}>{children}</StudioRouterProvider>;
}
