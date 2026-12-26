// Keeping what is on screen current without the user pulling to refresh.
// React Query refetches stale queries when the app comes to the front (wired
// to AppState in src/app/_layout.tsx); these hooks cover the two cases that
// does not: a tab or screen that stays mounted and is shown again, and data
// that changes because a session ended.

import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import type { ClassSession } from './queries';

/**
 * Refetches what is stale under `queryKeys` whenever the screen is shown
 * again (tab chosen, detail screen closed). Pass a constant list.
 */
export function useRefreshOnFocus(queryKeys: readonly QueryKey[]) {
  const qc = useQueryClient();
  const shown = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // The first focus is the mount, which fetches by itself.
      if (!shown.current) {
        shown.current = true;
        return;
      }
      for (const queryKey of queryKeys) void qc.refetchQueries({ queryKey, type: 'active', stale: true });
    }, [qc, queryKeys]),
  );
}

/** Lists of sessions and single sessions, not what hangs below one (live, plan, records …). */
function isSessionQuery(key: QueryKey): boolean {
  return key[0] === 'schedule' || key[0] === 'sessions' || (key[0] === 'session' && key.length === 2);
}

/**
 * Calls `onEnded` when a session this app has seen in another state comes
 * back as ENDED, from any screen's query. What depends on the end (records,
 * attendance figures) is evaluated by the server then and can be read again.
 */
export function useSessionEnd(onEnded: () => void) {
  const qc = useQueryClient();
  const latest = useRef(onEnded);
  useEffect(() => {
    latest.current = onEnded;
  });
  useEffect(() => {
    const states = new Map<string, ClassSession['state']>();
    return qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success' || !isSessionQuery(event.query.queryKey)) return;
      const data = event.query.state.data as ClassSession | ClassSession[] | undefined;
      let ended = false;
      for (const s of Array.isArray(data) ? data : data ? [data] : []) {
        const before = states.get(s.id);
        if (s.state === 'ENDED' && before !== undefined && before !== 'ENDED') ended = true;
        states.set(s.id, s.state);
      }
      if (ended) latest.current();
    });
  }, [qc]);
}
