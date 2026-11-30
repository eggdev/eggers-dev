import { openNotes } from '@features/notes/gate';
import { NotesScreen } from '@features/notes/screens/notes-screen';
import { generalSpaceId } from '@repo/access/contract/access';
import { notesOf } from '@repo/notes/contract/notes';
import { useLoad } from '@repo/sync/ui/sync-provider';
import { useParams, useRouter } from 'one';
import { Suspense, use } from 'react';

/** The load of each space that a cold deep link opened, so each space loads once. */
const coldLoads = new Map<string, Promise<boolean>>();

/**
 * The plain fallback of a cold deep link, such as a journey that opens
 * `/notes`. The gate loads the space before it navigates. A cold link skips
 * the gate, so the route loads the space before the screen renders.
 */
function useColdLoad(spaceId: string) {
  const load = useLoad();
  let loading = coldLoads.get(spaceId);
  if (!loading) {
    loading = load(notesOf, spaceId);
    coldLoads.set(spaceId, loading);
  }
  use(loading);
}

function Space({ spaceId }: { readonly spaceId: string }) {
  const router = useRouter();
  const load = useLoad();
  useColdLoad(spaceId);
  return (
    <NotesScreen
      spaceId={spaceId}
      onOpen={(id) => openNotes({ navigate: (href) => router.push(href), load }, id)}
    />
  );
}

/** The notes of one space. In the app, only its gate, `openNotes`, navigates here. */
export default function Notes() {
  const { space } = useParams<{ space?: string }>();
  const spaceId = typeof space === 'string' && space ? space : generalSpaceId;
  return (
    <Suspense fallback={null}>
      <Space spaceId={spaceId} />
    </Suspense>
  );
}
