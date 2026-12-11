import { publicPageHref } from '@features/public-page/gate';
import { studioPaths as paths } from '@features/studio/gate';
import { useFactCount } from '@repo/bank/ui/use-bank';
import type { IconName } from '@repo/design-system/ui/icon';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Panel, Shell, Sidebar, SidebarLink, SidebarOwner } from '@repo/design-system/ui/shell';
import { useFoundCount } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
import { Link, useRootNavigationState, useTabs } from 'one';
import type { Href, OneRouter } from 'one';
import { Suspense } from 'react';
import { View } from 'react-native';

/** The places, in the order of the sidebar and the tab bar. */
const places = [
  { tab: 'index', label: 'Home', short: 'Home', icon: 'home', root: paths.home },
  { tab: 'jobs', label: 'Jobs', short: 'Jobs', icon: 'jobs', root: paths.jobs },
  {
    tab: 'companies',
    label: 'Companies',
    short: 'Companies',
    icon: 'companies',
    root: paths.companies,
  },
  { tab: 'bank', label: 'Knowledge bank', short: 'Bank', icon: 'bank', root: paths.bank },
  { tab: 'profile', label: 'Profile', short: 'Profile', icon: 'profile', root: paths.profile },
] as const satisfies ReadonlyArray<{
  tab: string;
  label: string;
  short: string;
  icon: IconName;
  root: Href;
}>;

type Tab = (typeof places)[number]['tab'];
type State = OneRouter.ResultState;

/** The state of the tab navigator inside the root state. */
function tabsOf(state: State | undefined): State | undefined {
  if (!state) {
    return undefined;
  }
  if (state.type === 'tab') {
    return state;
  }
  for (const route of state.routes) {
    const found = tabsOf(route.state);
    if (found) {
      return found;
    }
  }
  return undefined;
}

const idOf = (params: object | undefined) =>
  params && 'id' in params && typeof params.id === 'string' ? params.id : undefined;

const tabPlaces = new Map<string, Href>([
  ['watching', paths.watching],
  ['add', paths.addJob],
  ['resume', paths.generalResume],
  ['linkedin', paths.linkedin],
  ['credentials', paths.credentials],
]);

/**
 * The address of the screen on top of a tab's stack, so a tab opens where the
 * owner left it. One's own tab address loses the folder of a nested route,
 * so the shell reads the stack itself.
 */
function topOf(tabs: State | undefined, tab: Tab): Href | undefined {
  const stack = tabs?.routes.find((route) => route.name === tab)?.state;
  const top = stack?.routes[stack.index ?? stack.routes.length - 1];
  if (!top) {
    return undefined;
  }
  const place = tabPlaces.get(top.name);
  if (place) {
    return place;
  }
  const id = idOf(top.params);
  if (!id) {
    return undefined;
  }
  if (top.name === '[id]/index') {
    return paths.job(id);
  }
  if (top.name === 'role/[id]') {
    return paths.role(id);
  }
  if (top.name === '[id]') {
    return tab === 'companies' ? paths.company(id) : paths.project(id);
  }
  return undefined;
}

/**
 * The frame of the studio shell on the web, around One's tab navigator. Each
 * tab stays mounted, hidden while another tab shows, so it keeps its stack,
 * its scroll and its draft. A hidden tab has `visibility: hidden`, which also
 * takes it out of the focus order and away from screen readers.
 *
 * Pressing the current place returns to the root of its stack, as a native
 * tab bar does. Each tab has its own Suspense boundary. A route loads its
 * code when the owner first opens it, and without the boundary the whole
 * shell would hide while it loads, and each panel would lose its scroll.
 */
export function StudioFrame() {
  const { screens } = useTabs();
  const tabs = tabsOf(useRootNavigationState());
  const name = useProfile()?.name.trim();
  const facts = useFactCount();
  const found = useFoundCount();
  const counts: Partial<Record<Tab, { short: string; long: string }>> = {
    jobs: { short: String(found), long: `${found} at Found` },
    bank: { short: String(facts), long: facts === 1 ? '1 fact' : `${facts} facts` },
  };
  const links = places.map((place) => {
    const selected = screens.some((screen) => screen.name === place.tab && screen.isFocused);
    const count = counts[place.tab];
    return {
      ...place,
      selected,
      count: count?.short,
      // The sidebar shows the count, so its links take their name from what they show. A tab hides the count, so its name says it.
      name: count ? `${place.short}, ${count.long}` : place.short,
      href: selected ? place.root : (topOf(tabs, place.tab) ?? place.root),
    };
  });
  return (
    <Shell>
      <Sidebar>
        {/* With no profile yet, the sidebar names the place instead of the owner. */}
        <SidebarOwner name={name || 'Studio'} />
        <Nav variant="side" aria-label="Places">
          {links.map((link) => (
            <Link key={link.tab} href={link.href} replace={link.selected} asChild>
              <NavItem
                label={link.label}
                icon={link.icon}
                count={link.count}
                selected={link.selected}
              />
            </Link>
          ))}
        </Nav>
        <View className="mt-auto">
          <Link href={publicPageHref} asChild>
            <SidebarLink label="View public page" icon="arrow-up-right" />
          </Link>
        </View>
      </Sidebar>
      <Panel>
        {screens.map((screen) => (
          <View
            key={screen.key}
            aria-hidden={!screen.isFocused}
            className={
              screen.isFocused
                ? 'absolute inset-0'
                : 'pointer-events-none invisible absolute inset-0'
            }
          >
            {/* A screen whose code still loads waits alone, so the other tabs keep their state. */}
            <Suspense fallback={null}>{screen.element}</Suspense>
          </View>
        ))}
      </Panel>
      <Nav variant="tab" aria-label="Places" className="desktop:hidden">
        {links.map((link) => (
          <Link key={link.tab} href={link.href} replace={link.selected} asChild>
            <NavItem
              label={link.short}
              icon={link.icon}
              selected={link.selected}
              aria-label={link.name}
            />
          </Link>
        ))}
      </Nav>
    </Shell>
  );
}
