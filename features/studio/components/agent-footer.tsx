import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { studioChatLimits } from '@repo/chat/contract/chat';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { View } from 'react-native';

/** The one line that stands beside a chat input while the studio chat is not connected. */
export function ChatOffline() {
  return (
    <Text variant="caption" tone="muted" role="status" className="text-pretty">
      The studio chat is not connected.
    </Text>
  );
}

/** The line that says a message is as long as one message may be, while it is. */
export function MessageFull({ draft }: { readonly draft: string }) {
  return draft.length >= studioChatLimits.message ? (
    <Text variant="caption" tone="muted" role="status" className="text-pretty">
      {`That is the most that one message holds, ${studioChatLimits.message} characters. Send the rest in another message.`}
    </Text>
  ) : null;
}

/**
 * The chat input at the foot of each place other than Home: one quiet line
 * whose placeholder names the place. A message goes into the Home chat, and
 * the shell opens Home, where the reply shows. While the chat is not
 * connected, the input is disabled and a line says why.
 */
export function AgentFooter({ placeholder }: { readonly placeholder: string }) {
  const { chat } = useStudio();
  const { navigate } = useStudioRouter();
  const [draft, setDraft] = useState('');
  const send = () => {
    if (!chat || !draft.trim()) {
      return;
    }
    chat.say(draft);
    setDraft('');
    navigate(studioPaths.home);
  };
  return (
    <PanelFooter>
      <View className="mx-auto w-full max-w-xl gap-2">
        {chat ? null : <ChatOffline />}
        <MessageFull draft={draft} />
        <ChatInput
          size="compact"
          label="Message the studio"
          placeholder={chat ? placeholder : 'Message the studio'}
          value={chat ? draft : ''}
          onChangeText={(text) => setDraft(text)}
          onSend={() => send()}
          disabled={!chat}
          maxLength={studioChatLimits.message}
          autoComplete="off"
        />
      </View>
    </PanelFooter>
  );
}
