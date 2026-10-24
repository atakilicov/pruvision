/** Published by the import module through the outbox. */
export const IMPORT_VALIDATION_REQUESTED = 'import.ValidationRequested';
export const IMPORT_COMMIT_REQUESTED = 'import.CommitRequested';

export interface ImportJobEvent {
  jobId: string;
}
