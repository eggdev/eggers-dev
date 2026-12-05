import { CompanyScreen } from '@features/studio/screens/company-screen';
import type { BoardResult } from '@features/studio/screens/company-screen';
import { boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import { useStudioCompanies } from '@repo/jobs/ui/studio-companies';
import { useFocusEffect } from 'one';
import { useState } from 'react';

import { readBoardOpenings } from '@/lib/studio/read-board-openings';

const initial: BoardResult = { status: 'loading', live: null };

export function CompanyPage({ id }: { readonly id: string }) {
  const company = useStudioCompanies().find((entry) => entry.id === id);
  const board = boardOf(company?.board?.url ?? '');
  const url = board ? boardUrlOf(board) : '';
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<BoardResult & { url: string }>({ ...initial, url });
  useFocusEffect(() => {
    if (!url) {
      return;
    }
    const controller = new AbortController();
    async function read() {
      setResult((last) => ({ url, status: 'loading', live: last.url === url ? last.live : null }));
      try {
        const live = await readBoardOpenings(url, controller.signal);
        if (!controller.signal.aborted) {
          setResult({ url, status: 'ready', live });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult((last) => ({ ...last, status: 'failed' }));
        }
      }
    }
    void read();
    return () => controller.abort();
  }, [url, attempt]);
  return (
    <CompanyScreen
      id={id}
      company={company}
      boardUrl={url}
      result={result.url === url ? result : initial}
      refresh={() => setAttempt((previous) => previous + 1)}
    />
  );
}
