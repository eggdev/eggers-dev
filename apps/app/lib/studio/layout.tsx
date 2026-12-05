import { Tabs } from 'one';

import { StudioFrame } from '@/lib/studio/frame';
import { StudioRouterRoot } from '@/lib/studio/router';
import { StudioSourceRoot } from '@/lib/studio/source';

/**
 * The navigator of the studio shell on the web. Each place is a tab, and each
 * tab other than Home holds a stack. One's tab navigator renders no bar of
 * its own on the web, so `StudioFrame` draws the sidebar, the panel and the
 * phone tab bar around the tabs. The native file uses the platform tab bar.
 */
export function StudioShell() {
  return (
    <StudioSourceRoot>
      <StudioRouterRoot>
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="jobs" />
          <Tabs.Screen name="companies" />
          <Tabs.Screen name="bank" />
          <Tabs.Screen name="profile" />
          <StudioFrame />
        </Tabs>
      </StudioRouterRoot>
    </StudioSourceRoot>
  );
}
