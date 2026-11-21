import { StudioSource } from '@features/studio/components/studio-source';
import type { ChatMessage, Studio } from '@features/studio/components/studio-source';
import type { ReactNode } from 'react';
import { useState } from 'react';

/**
 * The sample source of the studio in a development build: the Home chat
 * with one canned reply. The reply is fixed text, not a model. The
 * knowledge bank and the jobs are real, so the reply never says that it
 * added to them or names a part of them. A production build never loads
 * this file.
 */

/** The reply to each message, until the Home chat can write to the bank. */
const notConnected =
  'The studio chat cannot add to your knowledge bank yet, so nothing was saved. To keep this, open the knowledge bank and add it to a project yourself.';

/** The sample studio. `say` adds a message from the owner and the canned reply. */
function useSampleStudio(): Studio {
  const [messages, setMessages] = useState<ReadonlyArray<ChatMessage>>([]);
  const [draft, setDraft] = useState('');
  const say = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    setMessages((list) => [
      ...list,
      { id: list.length, from: 'you', text: trimmed },
      { id: list.length + 1, from: 'app', text: notConnected },
    ]);
    setDraft('');
  };
  return { chat: { messages, draft, setDraft, say } };
}

/** Gives the studio screens the sample source. */
export function SampleStudioSource({ children }: { readonly children: ReactNode }) {
  return <StudioSource studio={useSampleStudio()}>{children}</StudioSource>;
}
