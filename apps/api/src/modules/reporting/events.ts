/** Published by the reporting module through the outbox. */
export const EXPORT_REQUESTED = 'reporting.ExportRequested';

export interface ExportRequestedEvent {
  exportId: string;
}
