import { ContactList } from '@features/public-page/components/contact-list';
import type { ContactLink } from '@features/public-page/components/contact-list';
import {
  PublicChat,
  PublicChatInput,
  column,
  usePublicChat,
} from '@features/public-page/components/public-chat';
import type {
  AskPublicChat,
  PublicPage,
} from '@features/public-page/components/public-page-source';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/** The page: the profile in one reading column, then the chat, then its input. */
function PageFrame({
  page,
  Link,
  chat,
  input,
}: {
  readonly page: PublicPage;
  readonly Link: ContactLink;
  readonly chat?: ReactNode;
  readonly input?: ReactNode;
}) {
  return (
    <View className="min-h-dvh bg-bg">
      <View role="main" className={cn(column, 'flex-1 gap-12 pt-12 pb-8 desktop:pt-24')}>
        <View className="gap-5">
          <View className="gap-2">
            <Text variant="heading" className="text-balance">
              {page.name}
            </Text>
            <Text variant="body" tone="muted" className="text-pretty">
              {page.headline}
            </Text>
          </View>
          <ContactList contact={page.contact} resume={page.resume} Link={Link} />
          <Text variant="body" className="max-w-lg text-pretty">
            {page.pitch}
          </Text>
        </View>
        {chat}
      </View>
      {input}
    </View>
  );
}

function PageWithChat({
  page,
  Link,
  ask,
}: {
  readonly page: PublicPage;
  readonly Link: ContactLink;
  readonly ask: AskPublicChat;
}) {
  const chat = usePublicChat(ask);
  return (
    <PageFrame
      page={page}
      Link={Link}
      chat={<PublicChat page={page} chat={chat} Link={Link} />}
      input={<PublicChatInput page={page} chat={chat} />}
    />
  );
}

/**
 * The page before the owner fills in a profile. It holds no chat and no
 * contact details, since there is nothing to answer from.
 */
function NotSetUp() {
  return (
    <View className="min-h-dvh bg-bg">
      <View role="main" className={cn(column, 'flex-1 pt-12 pb-8 desktop:pt-24')}>
        <View className="gap-2">
          <Text variant="heading" className="text-balance">
            This page is not set up
          </Text>
          <Text variant="body" tone="muted" className="text-pretty">
            The owner has not written a profile yet, so there is nothing to show or to ask about.
            Come back later.
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The public page: the profile and the public chat, for a visitor. It reads
 * no local database and opens no sync socket. The route's loader runs on the
 * server for each request and passes `page`, so the server renders the whole
 * page, and the chat works once the script loads. `page` holds nothing that
 * the owner marked "Private". With no profile, the page says that it is not
 * set up. With no `ask`, or while the chat does not answer, the page shows the
 * profile and no chat.
 */
export function PublicPageScreen({
  page,
  ask,
  Link,
}: {
  readonly page: PublicPage | null;
  readonly ask: AskPublicChat | null;
  readonly Link: ContactLink;
}) {
  if (!page) {
    return <NotSetUp />;
  }
  return ask && page.chat ? (
    <PageWithChat page={page} Link={Link} ask={ask} />
  ) : (
    <PageFrame page={page} Link={Link} />
  );
}
