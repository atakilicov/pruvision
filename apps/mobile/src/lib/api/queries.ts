import type { Schema } from '@pruvision/contracts';
import { useQuery } from '@tanstack/react-query';

import { api, call } from './client';
import { isApiError } from './problem';

export type ClassSession = Schema<'SessionResponse'>;
export type AttendanceRecord = Schema<'RecordResponse'>;
export type RecordDetail = Schema<'RecordDetailResponse'>;
export type RecordStatus = AttendanceRecord['status'];
export type Notification = Schema<'NotificationResponse'>;
export type CourseAttendance = Schema<'CourseAttendanceResponse'>;
export type LiveSession = Schema<'SessionLiveResponse'>;
export type Course = Schema<'CourseResponse'>;
export type CoursePolicy = Schema<'CoursePolicyResponse'>;
export type CourseReport = Schema<'CourseReportResponse'>;
export type Room = Schema<'RoomResponse'>;
export type ClassroomDevice = Schema<'ClassroomDeviceResponse'>;

export const keys = {
  me: ['me'] as const,
  schedule: (from: string, to: string) => ['schedule', from, to] as const,
  sessions: (from: string, to: string) => ['sessions', from, to] as const,
  session: (id: string) => ['session', id] as const,
  live: (id: string) => ['session', id, 'live'] as const,
  plan: (id: string) => ['session', id, 'plan'] as const,
  qr: (id: string) => ['session', id, 'qr'] as const,
  sessionRecords: (id: string) => ['session', id, 'records'] as const,
  myAttendance: ['me', 'attendance'] as const,
  myRecords: (courseId?: string) => ['me', 'attendance', 'records', courseId ?? 'all'] as const,
  myRecord: (id: string) => ['me', 'attendance', 'record', id] as const,
  notifications: ['me', 'notifications'] as const,
  unread: ['me', 'notifications', 'unread'] as const,
  reviewQueue: (sessionId?: string) => ['review-queue', sessionId ?? 'all'] as const,
  record: (id: string) => ['record', id] as const,
  courses: ['courses'] as const,
  coursePolicy: (id: string) => ['course', id, 'policy'] as const,
  courseReport: (id: string) => ['course', id, 'report'] as const,
  rooms: ['rooms'] as const,
  device: (sessionId: string) => ['session', sessionId, 'device'] as const,
};

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => call(api.GET('/api/v1/me')) });
}

/** The lectures the person attends as a student (S01, S02). */
export function useMySchedule(from: Date, to: Date, refetchInterval?: number) {
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery({
    queryKey: keys.schedule(f, t),
    // The student screens show the lectures attended, not the ones the same person teaches.
    queryFn: () => call(api.GET('/api/v1/me/schedule', { params: { query: { from: f, to: t, as: 'STUDENT' } } })),
    refetchInterval,
  });
}

/** Sessions of the courses an instructor manages (I01). */
export function useSessions(from: Date, to: Date, refetchInterval?: number) {
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery({
    queryKey: keys.sessions(f, t),
    queryFn: () => call(api.GET('/api/v1/sessions', { params: { query: { from: f, to: t } } })),
    refetchInterval,
  });
}

export function useSession(id: string, refetchInterval?: number) {
  return useQuery({
    queryKey: keys.session(id),
    queryFn: () => call(api.GET('/api/v1/sessions/{id}', { params: { path: { id } } })),
    refetchInterval,
  });
}

export function useLive(id: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.live(id),
    queryFn: () => call(api.GET('/api/v1/sessions/{id}/live', { params: { path: { id } } })),
    enabled,
    refetchInterval: 5000,
  });
}

/** Records of a session; polls every 3 s while `pollWhile` holds (e.g. records still being evaluated). */
export function useSessionRecords(id: string, pollWhile?: (records: AttendanceRecord[]) => boolean) {
  return useQuery({
    queryKey: keys.sessionRecords(id),
    queryFn: () => call(api.GET('/api/v1/sessions/{id}/records', { params: { path: { id } } })),
    refetchInterval: (q) => (pollWhile && q.state.data && pollWhile(q.state.data) ? 3000 : false),
  });
}

export function useMyAttendance() {
  return useQuery({ queryKey: keys.myAttendance, queryFn: () => call(api.GET('/api/v1/me/attendance')) });
}

export function useMyRecords(courseId?: string) {
  return useQuery({
    queryKey: keys.myRecords(courseId),
    queryFn: () =>
      call(api.GET('/api/v1/me/attendance/records', { params: { query: { courseId, limit: 100 } } })),
  });
}

export function useMyRecord(id: string) {
  return useQuery({
    queryKey: keys.myRecord(id),
    queryFn: () => call(api.GET('/api/v1/me/attendance/records/{id}', { params: { path: { id } } })),
  });
}

export function useNotifications() {
  return useQuery({
    queryKey: keys.notifications,
    queryFn: () => call(api.GET('/api/v1/me/notifications', { params: { query: { limit: 50 } } })),
  });
}

export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: keys.unread,
    queryFn: () => call(api.GET('/api/v1/me/notifications/unread-count')),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useReviewQueue(sessionId?: string) {
  return useQuery({
    queryKey: keys.reviewQueue(sessionId),
    queryFn: () => call(api.GET('/api/v1/review-queue', { params: { query: { sessionId, limit: 100 } } })),
  });
}

export function useRecord(id: string) {
  return useQuery({
    queryKey: keys.record(id),
    queryFn: () => call(api.GET('/api/v1/records/{id}', { params: { path: { id } } })),
  });
}

export function useCourses() {
  return useQuery({
    queryKey: keys.courses,
    queryFn: () => call(api.GET('/api/v1/courses', { params: { query: { limit: 100 } } })),
  });
}

export function useCoursePolicy(courseId: string | undefined) {
  return useQuery({
    queryKey: keys.coursePolicy(courseId ?? ''),
    queryFn: () =>
      call(api.GET('/api/v1/courses/{courseId}/policy', { params: { path: { courseId: courseId! } } })),
    enabled: !!courseId,
  });
}

export function useCourseReport(courseId: string | undefined) {
  return useQuery({
    queryKey: keys.courseReport(courseId ?? ''),
    queryFn: () =>
      call(api.GET('/api/v1/reports/courses/{courseId}', { params: { path: { courseId: courseId! } } })),
    enabled: !!courseId,
  });
}

export function useRooms(enabled = true) {
  return useQuery({
    queryKey: keys.rooms,
    queryFn: () => call(api.GET('/api/v1/rooms', { params: { query: { limit: 100 } } })),
    enabled,
    staleTime: 5 * 60_000,
  });
}

/**
 * The Physical Master in the session's room (I10), every 5 s. `null` when the
 * room has none, so the screen can offer the Mobile Master instead.
 */
export function useClassroomDevice(sessionId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.device(sessionId),
    queryFn: async (): Promise<ClassroomDevice | null> => {
      try {
        return await call(api.GET('/api/v1/sessions/{id}/device', { params: { path: { id: sessionId } } }));
      } catch (e) {
        if (isApiError(e, 'NO_DEVICE_IN_ROOM')) return null;
        throw e;
      }
    },
    enabled,
    refetchInterval: 5000,
  });
}
