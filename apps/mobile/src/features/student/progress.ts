import { useEffect, useState } from 'react';

import { useMe, useMyRecords, type ClassSession } from '@/lib/api/queries';
import { useLocalEvidence } from '@/lib/evidence/hooks';
import { windowViews, type WindowView } from '@/lib/evidence/matching';

/** Re-renders every `ms` so live screens follow the clock. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/**
 * What the student sees of one session's windows: the server record (valid
 * windows), this phone's answered evidence and what is still queued.
 */
export function useSessionProgress(session: ClassSession | undefined) {
  const me = useMe();
  const records = useMyRecords(session?.courseId);
  const local = useLocalEvidence(me.data?.userId, session?.id ?? '');
  const now = useNow(5000);
  const record = records.data?.items.find((r) => r.sessionId === session?.id);
  const windows: WindowView[] = session
    ? windowViews(session, {
        validWindows: record?.validWindows,
        local: local.results,
        pending: local.pending,
        now,
      })
    : [];
  const recorded = windows.filter((w) => w.state === 'ok').length;
  return { record, windows, recorded, pending: local.pending.length, refetch: records.refetch };
}
