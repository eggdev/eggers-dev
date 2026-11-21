import { ChatInput } from '@repo/design-system/ui/chat-input';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { useRouter } from 'one';
import { useState } from 'react';

import { paths, useStudioShell } from '@/lib/proposals/studio-shell/studio';

/**
 * The chat input at the foot of each place other than Home: one quiet line
 * whose placeholder names the place. A message goes into the Home chat, and
 * the shell opens Home, where the reply shows.
 */
export function AgentFooter({ placeholder }: { readonly placeholder: string }) {
  const studio = useStudioShell();
  const router = useRouter();
  const [draft, setDraft] = useState('');
  const send = () => {
    if (!draft.trim()) {
      return;
    }
    studio.say(draft);
    setDraft('');
    router.navigate(paths.home);
  };
  return (
    <PanelFooter>
      <ChatInput
        size="compact"
        label="Message the studio"
        placeholder={placeholder}
        value={draft}
        onChangeText={(text) => setDraft(text)}
        onSend={() => send()}
        autoComplete="off"
        className="mx-auto w-full max-w-xl"
      />
    </PanelFooter>
  );
}
