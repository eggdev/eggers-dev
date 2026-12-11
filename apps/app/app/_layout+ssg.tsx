import '@/global.css';
import { publicPageHref } from '@features/public-page/gate';
import { AppBar } from '@repo/design-system/ui/app-bar';
import { Button } from '@repo/design-system/ui/button';
import { Notice } from '@repo/design-system/ui/notice';
import { Screen } from '@repo/design-system/ui/screen';
import { Text } from '@repo/design-system/ui/text';
import { SyncProvider } from '@repo/sync/ui/sync-provider';
import { Link, Slot, Stack, usePathname, useServerHeadInsertion } from 'one';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { retryBoot, useBoot } from '@/lib/boot';
import { bootScript } from '@/lib/boot-script';
import { registerNativeStyles } from '@/lib/native-styles';

registerNativeStyles();

/** The name of the product, in the title and the bar of each page outside the studio. */
const productName = 'Eggers.dev';

const description =
  'A profile and a knowledge bank of one person’s work. The public page answers questions from it.';

/**
 * The root HTML on the web. One reads `<html>`, `<head>` and `<body>` from
 * what the root layout returns, and only at the top, so the layout calls this
 * function and does not render it as a component. The `+ssg` suffix of this
 * file makes One write this document into each page at build time, so the
 * boot script runs before any module loads. Native has no document.
 *
 * `<html>` carries the `dark` class, so a page that runs no script shows the
 * dark scheme of a first visit. The boot script then keeps it or removes it
 * from the stored choice, before the first paint.
 *
 * `title` is null on the public page, whose route writes its own title, and
 * the rest of its head, from the owner's profile. Each other route is the
 * studio or an unknown address. Its document asks
 * search engines not to index it or follow its links, in the HTML that the
 * server sends, with no script.
 */
function rootHtml(children: ReactNode, title: string | null) {
  if (Platform.OS !== 'web') {
    return children;
  }
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="color-scheme" content="light dark" />
        {/* The build step writes the sync chunks into this text, so the page and the app differ in it. */}
        <script suppressHydrationWarning>{bootScript}</script>
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
        {title === null ? null : (
          <>
            <title>{title}</title>
            <meta name="description" content={description} />
            <meta name="robots" content="noindex, nofollow" />
          </>
        )}
      </head>
      <body className="bg-bg">{children}</body>
    </html>
  );
}

/** The rules that React Native for Web holds so far. Its types leave `getSheet` out. */
function nativeWebRules(): string {
  const getSheet: unknown = Reflect.get(StyleSheet, 'getSheet');
  if (typeof getSheet !== 'function') {
    return '';
  }
  const sheet: unknown = getSheet();
  return typeof sheet === 'object' && sheet && 'textContent' in sheet
    ? String(sheet.textContent)
    : '';
}

/**
 * The style rules of React Native for Web, in the HTML of a route that the
 * server renders. React Native for Web writes its rules, such as the flex
 * layout of each `View`, into the page only in the browser. Without them the
 * HTML lays out differently before the script runs, and the page shifts.
 * One adds the element at the end of `<head>`, after the Tailwind stylesheet.
 * The rules sit in a layer, so each Tailwind class still wins, as it does in
 * the browser. The browser adds its own sheet later, with another id.
 */
function ServerStyles() {
  useServerHeadInsertion(() => (
    <style id="react-native-stylesheet-server">{`@layer react-native-web{${nativeWebRules()}}`}</style>
  ));
  return null;
}

/**
 * The routes that a visitor opens. A visitor has no local database and no
 * sync session, so these routes render with no boot gate, no sync provider
 * and no app bar. Their server HTML then holds the page, not an empty body.
 * Each route matches its path exactly, so `/` is the public page alone.
 */
const publicRoutes: ReadonlySet<string> = new Set([publicPageHref]);

const isPublic = (pathname: string) => publicRoutes.has(pathname);

/**
 * The studio draws its own shell, so it renders without the bar of the app.
 * The prefix is written here, so the root layout does not load the studio gate.
 */
const studioPrefix = '/studio';

const isStudio = (pathname: string) =>
  pathname === studioPrefix || pathname.startsWith(`${studioPrefix}/`);

/**
 * The owner's app. Until it has read the local database, the page shows its
 * background and no route. The first frame of a screen is then its data, with
 * no loading state before it. The web renders the matched route under the
 * bar of the app, and the native app stacks its screens.
 */
function StudioRoot({ bar }: { readonly bar: boolean }) {
  const { loaded: pool, failure, reports } = useBoot();
  if (failure) {
    // A start that failed says why, and gives the person a way to try again.
    return (
      <Screen>
        <View className="items-start gap-4 px-4">
          <Text role="alert">{failure}</Text>
          <Button variant="primary" onPress={retryBoot}>
            Try again
          </Button>
        </View>
      </Screen>
    );
  }
  if (!pool) {
    return null;
  }
  return (
    <SyncProvider pool={pool}>
      {/* The pool left out data that does not fit this build. The person can act on that. */}
      {reports.length > 0 ? (
        <Notice>
          This version of the app could not read some data, and left it out. Update the app.
        </Notice>
      ) : null}
      {Platform.OS === 'web' ? (
        <>
          {bar ? (
            <AppBar>
              {/* The name of the product. It leads to the public page. */}
              <Link
                href={publicPageHref}
                className="-mx-2 rounded-control px-2 py-3 font-sans text-label font-semibold text-fg outline-none focus-visible:shadow-focus"
              >
                {productName}
              </Link>
            </AppBar>
          ) : null}
          <Slot />
        </>
      ) : (
        <Stack screenOptions={{ headerShown: false }} />
      )}
    </SyncProvider>
  );
}

/**
 * The root layout of the web and the native app. A public route renders
 * alone. Each other route waits for the local database: see `StudioRoot`.
 */
export default function Layout() {
  const pathname = usePathname();
  if (isPublic(pathname)) {
    return rootHtml(
      <>
        {Platform.OS === 'web' ? <ServerStyles /> : null}
        <Slot />
      </>,
      null,
    );
  }
  // Development-only design proposals draw their own shell and use sample data,
  // so they render without the outer app bar or sync provider.
  if (import.meta.env.DEV && pathname.startsWith('/proposals/')) {
    return rootHtml(<Slot />, productName);
  }
  const studio = isStudio(pathname);
  return rootHtml(<StudioRoot bar={!studio} />, studio ? 'Studio' : productName);
}
