import { StudioSource } from '@features/studio/components/studio-source';
import type { ReactNode } from 'react';

import { useHomeChat } from '@/lib/studio/home-chat';

/**
 * The source of the studio: the Home chat, the same in each build. With no
 * model key the chat is not connected, so the input says so and the canned
 * actions open their screens. No build holds a canned reply.
 */
export function StudioSourceRoot({ children }: { readonly children: ReactNode }) {
  return <StudioSource studio={useHomeChat()}>{children}</StudioSource>;
}
