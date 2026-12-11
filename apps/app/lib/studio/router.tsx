import { publicPageHref } from '@features/public-page/gate';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { Link, useFocusEffect, useNavigation, useRouter } from 'one';
import type { ComponentProps, ReactNode } from 'react';
import { Platform } from 'react-native';

import { PlaceScreen } from '@/lib/studio/place-screen';

/** One's link around one child, which takes the address and the press. */
function StudioLink({ href, replace, children }: ComponentProps<StudioRouter['Link']>) {
  return (
    <Link href={href} replace={replace} asChild>
      {children}
    </Link>
  );
}

/** One's link to a web address outside the app, in a new tab that cannot reach this one. */
function StudioExternalLink({
  href,
  className,
  children,
}: ComponentProps<StudioRouter['ExternalLink']>) {
  if (href === '/resume.pdf') {
    return Platform.OS === 'web' ? (
      <a href={href} className={className} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : null;
  }
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </Link>
  );
}

/**
 * Runs `run` when its screen loses the focus, which One's stack and tabs
 * report for back, a push and another tab. The focus effect starts again
 * with each new `run`, so the one that runs is the last one; a restart while
 * the screen still has the focus is not a leave, so it runs nothing.
 */
function OnLeave({ run }: ComponentProps<StudioRouter['OnLeave']>) {
  const navigation = useNavigation();
  useFocusEffect(
    () => () => {
      if (!navigation.isFocused()) {
        run();
      }
    },
    [navigation, run],
  );
  return null;
}

/** Gives the studio screens One's link, its navigation and the frame of a screen. */
export function StudioRouterRoot({ children }: { readonly children: ReactNode }) {
  const router = useRouter();
  const value: StudioRouter = {
    Link: StudioLink,
    navigate: (href) => router.navigate(href),
    OnLeave,
    ExternalLink: StudioExternalLink,
    publicPage: publicPageHref,
    PlaceScreen,
  };
  return <StudioRouterProvider router={value}>{children}</StudioRouterProvider>;
}
