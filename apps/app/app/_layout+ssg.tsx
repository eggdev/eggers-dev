import '@/global.css';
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
 */
function rootHtml(children: ReactNode) {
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
        {/* kickoff: the name and the description of the product. */}
        <title>Clutch</title>
        <meta name="description" content="A local-first app that works offline and syncs." />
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
 */
const publicRoutes = ['/proposals/public-page'];

const isPublic = (pathname: string) =>
  publicRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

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
              {/* kickoff: the name of the product. It is the way home from each page. */}
              <Link
                href="/"
                className="-mx-2 rounded-control px-2 py-3 font-sans text-label font-semibold text-fg outline-none focus-visible:shadow-focus"
              >
                Clutch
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
    );
  }
  // A design proposal draws its own shell, so it renders without the bar.
  return rootHtml(<StudioRoot bar={!pathname.startsWith('/proposals/')} />);
}
