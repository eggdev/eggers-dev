import { Tabs } from 'one';

import { StudioFrame } from '@/lib/proposals/studio-shell/frame';
import { StudioProvider } from '@/lib/proposals/studio-shell/studio';

/**
 * The navigator of the studio shell on the web. Each place is a tab, and each
 * tab other than Home holds a stack. One's tab navigator renders no bar of
 * its own on the web, so `StudioFrame` draws the sidebar, the panel and the
 * phone tab bar around the tabs. The native file uses the platform tab bar.
 */
export function StudioShellTabs() {
  return (
    <StudioProvider>
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="jobs" />
        <Tabs.Screen name="bank" />
        <Tabs.Screen name="profile" />
        <StudioFrame />
      </Tabs>
    </StudioProvider>
  );
}
