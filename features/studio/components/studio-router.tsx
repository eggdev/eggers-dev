import type { StudioHref } from '@features/studio/gate';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { createContext, use } from 'react';

/** An address on the web, outside the app. */
export type WebAddress = `https://${string}` | `http://${string}`;

/** A text as a web address, or undefined when it is not one. */
export function webAddressOf(text: string): WebAddress | undefined {
  const trimmed = text.trim();
  if (trimmed.startsWith('https://')) {
    return `https://${trimmed.slice('https://'.length)}`;
  }
  return trimmed.startsWith('http://') ? `http://${trimmed.slice('http://'.length)}` : undefined;
}

/** The props of the frame of one studio screen. */
export type PlaceScreenProps = {
  readonly title: string;
  /** The screen under this one in its stack. */
  readonly back?: { readonly label: string; readonly href: StudioHref };
  /** One action at the right of the header. */
  readonly action?: ReactNode;
  /** A row under the header that stays in view, such as the stages of the jobs. */
  readonly bar?: ReactNode;
  readonly footer: ReactNode;
  /** The key under which the screen keeps its scroll offset. */
  readonly scrollKey: string;
  readonly contentClassName?: string;
  /** Keeps the end of the content in view as it grows, as a chat does. */
  readonly stickToEnd?: boolean;
  /** Set false when the screen renders its own virtualized scroll container. */
  readonly scrollable?: boolean;
  readonly children: ReactNode;
};

/**
 * What the studio needs from the router of the app. Only the app may import
 * the router, so the app gives the screens its link, its navigation and the
 * frame of a screen, which differs on the web and on a device.
 */
export type StudioRouter = {
  /** The router's link. It renders its one child as a link to `href`. */
  readonly Link: ComponentType<{
    readonly href: StudioHref | '/';
    readonly replace?: boolean;
    readonly children: ReactElement;
  }>;
  readonly navigate: (href: StudioHref) => void;
  /**
   * Runs `run` when the owner leaves the screen it is in: back, another
   * screen or another tab. It renders nothing, and runs the `run` of its
   * last render.
   */
  readonly OnLeave: ComponentType<{ readonly run: () => void }>;
  /**
   * A link that leaves the app for a web address, such as a job posting. It
   * opens a new tab with `rel="noopener noreferrer"`, so the page it opens
   * cannot reach the studio. It is a plain anchor with the classes given,
   * since a press control inside it would drop `target` and `rel`.
   */
  readonly ExternalLink: ComponentType<{
    readonly href: WebAddress | '/resume.pdf';
    readonly className: string;
    readonly children: ReactNode;
  }>;
  /** The address of the public page, which leaves the studio. The app owns it. */
  readonly publicPage: '/';
  readonly PlaceScreen: ComponentType<PlaceScreenProps>;
};

const RouterContext = createContext<StudioRouter | null>(null);

export function StudioRouterProvider({
  router,
  children,
}: {
  readonly router: StudioRouter;
  readonly children: ReactNode;
}) {
  return <RouterContext value={router}>{children}</RouterContext>;
}

export function useStudioRouter(): StudioRouter {
  const router = use(RouterContext);
  if (!router) {
    throw new Error('Render the studio screens inside StudioRouterProvider.');
  }
  return router;
}
