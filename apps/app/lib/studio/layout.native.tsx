import { NativeTabs } from 'one/native-tabs';

import { StudioRouterRoot } from '@/lib/studio/router';
import { StudioSourceRoot } from '@/lib/studio/source';

/**
 * The studio shell on a device: the tab bar of the platform, with a native
 * stack in each tab other than Home. `NativeTabs` renders the system tab bar
 * through `react-native-bottom-tabs`, so each icon is a system symbol, and
 * the design-system `Icon` is not used here.
 */
export function StudioShell() {
  return (
    <StudioSourceRoot>
      <StudioRouterRoot>
        <NativeTabs>
          <NativeTabs.Screen
            name="index"
            options={{ title: 'Home', tabBarIcon: () => ({ sfSymbol: 'house' }) }}
          />
          <NativeTabs.Screen
            name="jobs"
            options={{ title: 'Jobs', tabBarIcon: () => ({ sfSymbol: 'briefcase' }) }}
          />
          <NativeTabs.Screen
            name="companies"
            options={{ title: 'Companies', tabBarIcon: () => ({ sfSymbol: 'building.2' }) }}
          />
          <NativeTabs.Screen
            name="bank"
            options={{ title: 'Bank', tabBarIcon: () => ({ sfSymbol: 'book' }) }}
          />
          <NativeTabs.Screen
            name="profile"
            options={{ title: 'Profile', tabBarIcon: () => ({ sfSymbol: 'person' }) }}
          />
        </NativeTabs>
      </StudioRouterRoot>
    </StudioSourceRoot>
  );
}
