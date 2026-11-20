import { AppBar } from '@repo/design-system/ui/app-bar';
import { Button } from '@repo/design-system/ui/button';
import { Screen } from '@repo/design-system/ui/screen';
import { Text } from '@repo/design-system/ui/text';
import { useParams } from 'one';
import { useState } from 'react';
import { View } from 'react-native';

import { Companion } from '@/lib/proposals/app-shell-companion';
import type { Place } from '@/lib/proposals/app-shell-data';
import { FrontDoor } from '@/lib/proposals/app-shell-front-door';
import { placeOrder } from '@/lib/proposals/app-shell-places';
import { Workbench } from '@/lib/proposals/app-shell-workbench';
import { ProposalPicker } from '@/lib/proposals/proposal-picker';

/**
 * The prototype of the app shell proposal, docs/design/proposals/app-shell.md.
 * It shows one direction at a time, full size, under the picker. The address
 * keeps the choice: `?v=2` opens the second direction, and `&place=jobs`
 * opens a place other than Home. `?d=today` shows the template home screen,
 * the baseline, outside the picker. Development builds only: the route
 * `app/proposals/app-shell.tsx` loads this file.
 */

const variants = [
  { name: 'Workbench', Shell: Workbench },
  { name: 'Front door', Shell: FrontDoor },
  { name: 'Companion', Shell: Companion },
] as const;

// A no-break space keeps a two-word name on one line in the pill at phone width.
const names = variants.map((variant) => variant.name.replace(' ', '\u00A0'));

/** Today: the home screen of the template, under its app bar. The baseline. */
function Today() {
  return (
    <View className="min-h-0 flex-1 bg-bg">
      <AppBar>
        <Text variant="label" className="py-3 font-semibold">
          Clutch
        </Text>
      </AppBar>
      <Screen>
        <View className="items-start gap-4 px-4">
          <View className="gap-2">
            <Text variant="heading">Clutch</Text>
            <Text tone="muted">
              Notes that work offline. Each change shows at once and reaches your other devices in
              the background.
            </Text>
          </View>
          <Button variant="primary">Open notes</Button>
        </View>
      </Screen>
    </View>
  );
}

/** Writes the chosen direction into the address, so a reload keeps it. */
function remember(index: number) {
  const url = new URL(window.location.href);
  url.searchParams.set('v', String(index + 1));
  window.history.replaceState(null, '', url);
}

export function AppShellProposal() {
  const params = useParams<{ v?: string; d?: string; place?: string }>();
  const first = Number(params.v ?? 1) - 1;
  const [active, setActive] = useState(variants[first] ? first : 0);
  const [mount, setMount] = useState(0);
  const place: Place = placeOrder.find((item) => item === params.place) ?? 'home';
  if (params.d === 'today') {
    return (
      <View className="h-dvh bg-bg">
        <Today />
      </View>
    );
  }
  const { Shell } = variants[active];
  return (
    <View className="h-dvh bg-bg">
      {/* Each direction fills the foot of a phone screen, so the picker sits at the top. This band keeps it off the work. */}
      <View aria-hidden className="h-21 shrink-0 border-b border-line" />
      <Shell key={`${active}-${mount}`} initialPlace={place} />
      <ProposalPicker
        names={names}
        active={active}
        position="top"
        onSelect={(index) => {
          setActive(index);
          remember(index);
        }}
        onReplay={() => setMount(mount + 1)}
      />
    </View>
  );
}
