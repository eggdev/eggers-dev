import { Tabs } from 'one';

import { StudioProvider } from '@/lib/proposals/studio-shell/studio';

/**
 * The studio shell on a device: the tab bar of the platform, with a native
 * stack in each tab other than Home. Each stack draws its own header, so the
 * tab bar hides its header for those tabs.
 *
 * The owner asked for `NativeTabs` from `one/native-tabs`. It needs the
 * native modules `react-native-bottom-tabs` and `@bottom-tabs/react-navigation`,
 * which this project does not install yet, so this file uses One's `Tabs`.
 * Moving to `NativeTabs` changes the import and adds an SF Symbol to each tab.
 */
export function StudioShellTabs() {
  return (
    <StudioProvider>
      <Tabs>
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="jobs" options={{ title: 'Jobs', headerShown: false }} />
        <Tabs.Screen name="bank" options={{ title: 'Bank', headerShown: false }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile', headerShown: false }} />
      </Tabs>
    </StudioProvider>
  );
}
