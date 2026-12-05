import { CompanyScreen } from '@features/studio/screens/company-screen';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import { useStudioCompanies } from '@repo/jobs/ui/studio-companies';
import { useFocusEffect } from 'one';
import { useState } from 'react';

import { readBoardOpenings } from '@/lib/studio/read-board-openings';

export function CompanyPage({ id }: { readonly id: string }) {
  const company = useStudioCompanies().find((entry) => entry.id === id);
  const board = boardOf(company?.board?.url ?? '');
  const url = board ? boardUrlOf(board) : '';
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; value: BoardOpenings | 'failed' } | null>(
    null,
  );
  useFocusEffect(() => {
    if (!url) {
      return;
    }
    const controller = new AbortController();
    async function read() {
      setResult(null);
      let value: BoardOpenings | 'failed';
      try {
        value = await readBoardOpenings(url, controller.signal);
      } catch {
        value = 'failed';
      }
      if (!controller.signal.aborted) {
        setResult({ url, value });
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
      result={result?.url === url ? result.value : null}
      refresh={() => setAttempt((previous) => previous + 1)}
    />
  );
}
