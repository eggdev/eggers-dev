import type { IconName } from '@repo/design-system/ui/icon';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Panel, Shell, Sidebar, SidebarLink, SidebarOwner } from '@repo/design-system/ui/shell';
import { Link, useRootNavigationState, useTabs } from 'one';
import type { Href, OneRouter } from 'one';
import { View } from 'react-native';

import { owner } from '@/lib/proposals/app-shell-data';
import { paths, useStudioShell } from '@/lib/proposals/studio-shell/studio';

/** The four places, in the order of the sidebar and the tab bar. */
const places = [
  { tab: 'index', label: 'Home', short: 'Home', icon: 'home', root: paths.home },
  { tab: 'jobs', label: 'Jobs', short: 'Jobs', icon: 'jobs', root: paths.jobs },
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

/**
 * The address of the screen on top of a tab's stack, so a tab opens where the
 * owner left it. One's own tab address loses the folder of a nested route,
 * so the shell reads the stack itself.
 */
function topOf(tabs: State | undefined, tab: Tab): Href | undefined {
  const stack = tabs?.routes.find((route) => route.name === tab)?.state;
  const top = stack?.routes[stack.index ?? stack.routes.length - 1];
  if (top?.name === 'public') {
    return paths.publicPage;
  }
  const id = idOf(top?.params);
  if (!top || !id) {
    return undefined;
  }
  if (top.name === '[id]/index') {
    return paths.job(id);
  }
  if (top.name === '[id]/resume') {
    return paths.resume(id);
  }
  return top.name === '[id]' ? paths.project(id) : undefined;
}

/**
 * The frame of the studio shell on the web, around One's tab navigator. Each
 * tab stays mounted, hidden while another tab shows, so it keeps its stack,
 * its scroll and its draft. A hidden tab has `visibility: hidden`, which also
 * takes it out of the focus order and away from screen readers.
 *
 * Pressing the current place returns to the root of its stack, as a native
 * tab bar does.
 */
export function StudioFrame() {
  const { screens } = useTabs();
  const tabs = tabsOf(useRootNavigationState());
  const studio = useStudioShell();
  const counts: Partial<Record<Tab, { short: string; long: string }>> = {
    jobs: { short: String(studio.newJobs.length), long: `${studio.newJobs.length} new` },
    bank: { short: String(studio.factTotal), long: `${studio.factTotal} facts` },
  };
  const links = places.map((place) => {
    const selected = screens.some((screen) => screen.name === place.tab && screen.isFocused);
    const count = counts[place.tab];
    return {
      ...place,
      selected,
      count: count?.short,
      name: count ? `${place.label}, ${count.long}` : place.label,
      href: selected ? place.root : (topOf(tabs, place.tab) ?? place.root),
    };
  });
  return (
    <Shell>
      <Sidebar>
        <SidebarOwner name={owner.name} />
        <Nav variant="side" aria-label="Places">
          {links.map((link) => (
            <Link key={link.tab} href={link.href} replace={link.selected} asChild>
              <NavItem
                label={link.label}
                icon={link.icon}
                count={link.count}
                selected={link.selected}
                aria-label={link.name}
              />
            </Link>
          ))}
        </Nav>
        <View className="mt-auto">
          <Link href={paths.publicPage} asChild>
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
            {screen.element}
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
