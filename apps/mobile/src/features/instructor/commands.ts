// Session commands (UC-06, UC-07). Each sends the version the instructor saw
// (If-Match); a concurrent change answers 412 and the screen reloads.

import type { Schema } from '@pruvision/contracts';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api, call } from '@/lib/api/client';
import { keys, type ClassSession } from '@/lib/api/queries';

export function useSessionCommands(session: ClassSession | undefined) {
  const qc = useQueryClient();

  const run = useCallback(
    async (request: (id: string, header: { 'If-Match': string }) => Promise<ClassSession>) => {
      if (!session) throw new Error('No session');
      try {
        const updated = await request(session.id, { 'If-Match': `"${session.version}"` });
        qc.setQueryData(keys.session(session.id), updated);
        return updated;
      } finally {
        void qc.invalidateQueries({ queryKey: ['sessions'] });
        void qc.invalidateQueries({ queryKey: keys.session(session.id) });
      }
    },
    [qc, session],
  );

  return {
    start: (masterType?: ClassSession['masterType']) =>
      run((id, header) =>
        call(api.POST('/api/v1/sessions/{id}/start', { params: { path: { id }, header }, body: { masterType } })),
      ),
    pause: () => run((id, header) => call(api.POST('/api/v1/sessions/{id}/pause', { params: { path: { id }, header } }))),
    resume: () => run((id, header) => call(api.POST('/api/v1/sessions/{id}/resume', { params: { path: { id }, header } }))),
    end: () => run((id, header) => call(api.POST('/api/v1/sessions/{id}/end', { params: { path: { id }, header } }))),
    cancel: (reason: string) =>
      run((id, header) =>
        call(api.POST('/api/v1/sessions/{id}/cancel', { params: { path: { id }, header }, body: { reason } })),
      ),
    update: (patch: Schema<'UpdateSessionDto'>) =>
      run((id, header) => call(api.PATCH('/api/v1/sessions/{id}', { params: { path: { id }, header }, body: patch }))),
  };
}

/**
 * A decision changed these records: the review queue, the class list and the
 * live counts of their sessions, and the report of their courses are stale.
 */
export function invalidateDecided(
  qc: QueryClient,
  records: { recordId: string; sessionId: string; courseId?: string | null }[],
) {
  void qc.invalidateQueries({ queryKey: ['review-queue'] });
  for (const recordId of new Set(records.map((r) => r.recordId))) {
    void qc.invalidateQueries({ queryKey: keys.record(recordId) });
  }
  for (const sessionId of new Set(records.map((r) => r.sessionId))) {
    void qc.invalidateQueries({ queryKey: keys.sessionRecords(sessionId) });
    void qc.invalidateQueries({ queryKey: keys.live(sessionId) });
  }
  for (const courseId of new Set(records.map((r) => r.courseId))) {
    if (courseId) void qc.invalidateQueries({ queryKey: keys.courseReport(courseId) });
  }
}

/** I09: mark one student present or absent by hand, with a reason. */
export function useMarkRecord() {
  const qc = useQueryClient();
  return useCallback(
    async (
      record: { recordId: string; sessionId: string; courseId?: string | null; version: number },
      present: boolean,
      reason: string,
    ) => {
      try {
        return await call(
          api.POST('/api/v1/records/{id}/marks', {
            params: { path: { id: record.recordId }, header: { 'If-Match': `"${record.version}"` } },
            body: { present, reason },
          }),
        );
      } finally {
        invalidateDecided(qc, [record]);
      }
    },
    [qc],
  );
}

/** I10: commands for the Physical Master in the session's room. */
export function useDeviceCommand(sessionId: string) {
  const qc = useQueryClient();
  return useCallback(
    async (command: 'resync' | 'reboot' | 'identify') => {
      try {
        return await call(
          api.POST('/api/v1/sessions/{id}/device/commands/{command}', {
            params: { path: { id: sessionId, command } },
          }),
        );
      } finally {
        void qc.invalidateQueries({ queryKey: keys.device(sessionId) });
      }
    },
    [qc, sessionId],
  );
}
