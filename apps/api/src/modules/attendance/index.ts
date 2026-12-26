// Public API of the attendance module.
export { AttendanceModule } from './attendance.module.js';
export * from './events.js';
export {
  AttendanceStatistics,
  type RecordOutcome,
  type SessionOutcome,
  type StatusCounts,
} from './statistics/attendance-statistics.js';
export {
  AttendanceRetention,
  type RetentionCutoffs,
  type RetentionOutcome,
} from './statistics/attendance-retention.js';
export type { AttendanceStatus } from './domain/evaluation.js';
