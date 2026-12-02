import { useEffect, useState, useSyncExternalStore } from 'react';

import { collector } from './collector';
import type { LocalResult } from './matching';
import * as store from './store';

export function useCollector() {
  return useSyncExternalStore(collector.subscribe, collector.getState);
}

/** Queued items and recent results of one session on this phone (S03). */
export function useLocalEvidence(userId: string | undefined, sessionId: string) {
  const { version } = useCollector();
  const [data, setData] = useState<{ pending: store.QueuedItem[]; results: LocalResult[] }>({
    pending: [],
    results: [],
  });
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void Promise.all([store.pending(userId, sessionId), store.results(userId, sessionId)]).then(([pending, results]) => {
      if (live) setData({ pending, results });
    });
    return () => {
      live = false;
    };
  }, [userId, sessionId, version]);
  return data;
}
