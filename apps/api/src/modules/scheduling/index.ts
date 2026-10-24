// Public API of the scheduling module. Other modules import only from here.
export { SchedulingModule } from './scheduling.module.js';
export {
  SchedulingFacade,
  type CourseSummary,
  type RoomScheduleEntry,
  type RoomSummary,
  type SessionContext,
  type SessionStateCounts,
  type SessionSummary,
} from './scheduling-facade.js';
export * from './events.js';
export {
  CatalogImport,
  catalogKey,
  type CatalogLookups,
  type CatalogOutcome,
  type ImportedCourse,
  type ImportedRoom,
} from './imports/catalog-import.js';
