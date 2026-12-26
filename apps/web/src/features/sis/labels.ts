/** Error codes of calls to the SIS (sdd/sis-integration.md §3), as the admin reads them. */
const ERRORS: Record<string, string> = {
  API_KEY_INVALID: 'The SIS does not accept the API key. Create a new key there and enter it here.',
  SCOPE_MISSING: 'The API key may not do this. It needs the scopes catalog.read and attendance.write.',
  TERM_NOT_FOUND: 'The SIS no longer has a linked term.',
  SECTION_NOT_FOUND: 'The SIS no longer has this section. Run a synchronisation, then retry.',
  PAYLOAD_INVALID: 'The SIS did not accept the data.',
  RATE_LIMITED: 'The SIS asked to slow down. It is tried again later.',
  TIMEOUT: 'The SIS did not answer in time.',
  NETWORK_ERROR: 'The SIS could not be reached. Check the address.',
  BAD_RESPONSE: 'The address answered, but not like the SIS. Check the address.',
  CATALOG_CHANGED: 'The section list changed while it was read. Try again.',
  SIS_NOT_CONFIGURED: 'Save the connection first.',
  SUPERSEDED: 'A newer run replaced this one.',
  INTERRUPTED: 'The server restarted during the run. Start it again.',
  INTERNAL_ERROR: 'Something went wrong on our side.',
};

export function sisError(code: string | null | undefined): string {
  if (!code) return '';
  return ERRORS[code] ?? `The SIS answered with an error (${code}).`;
}

/** What a run could not do (SyncIssue.code). */
const ISSUES: Record<string, string> = {
  NO_LINKED_TERMS: 'No term is linked yet, so there was nothing to synchronise.',
  INSTRUCTOR_EMAIL_INVALID: 'The instructor of this section has no e-mail address in the SIS',
  MEMBER_NUMBER_MISMATCH: 'The address of this student belongs to a member with another number',
  MEMBER_NUMBER_TAKEN: 'This number belongs to another member',
  MEMBER_INACTIVE: 'This member is deactivated here and was left out',
  STUDENT_NO_INVALID: 'No e-mail address can be built from this student number',
  ALREADY_MEMBER: 'This person is a member already',
  COURSE_CODE_TAKEN: 'The course code is used by an archived or another course',
  COURSE_ARCHIVED: 'The course of this section is archived here',
  SLOT_INSTRUCTOR_OUTDATED: 'The timetable of this course still names a former instructor',
  SECTION_REMOVED_COURSE_KEPT:
    'The SIS no longer lists this section; its course was kept because it has sessions or was made by hand',
};

export function issueLabel(code: string): string {
  return ISSUES[code] ?? code;
}

export const RUN_STATUS = {
  RUNNING: { label: 'Running', tone: 'blue' },
  COMPLETED: { label: 'Completed', tone: 'green' },
  FAILED: { label: 'Failed', tone: 'red' },
  NEEDS_CONFIRMATION: { label: 'Waiting for you', tone: 'orange' },
} as const;

export const PUSH_STATUS = {
  PENDING: { label: 'Waiting', tone: 'gray' },
  DELIVERED: { label: 'Sent', tone: 'green' },
  FAILED: { label: 'Failed', tone: 'red' },
} as const;
