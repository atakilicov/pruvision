/** Names of PRUVISION import fields as the admin reads them (W05). */
export const FIELD_LABELS: Record<string, string> = {
  email: 'E-mail',
  fullName: 'Full name',
  roles: 'Roles',
  memberNumber: 'Member number',
  name: 'Room name',
  building: 'Building',
  capacity: 'Seats',
  term: 'Term',
  code: 'Course code',
  title: 'Course title',
  department: 'Department',
  instructorEmails: 'Instructor e-mails',
  courseCode: 'Course code',
  studentEmail: 'Student e-mail',
  studentNumber: 'Student number',
};

export const ENTITY_LABELS = {
  USERS: 'People',
  COURSES: 'Courses',
  ROOMS: 'Rooms',
  ENROLLMENTS: 'Enrolments',
} as const;

/** Row problems (import/domain/row-rules.ts and the resolver). */
const PROBLEMS: Record<string, string> = {
  REQUIRED: 'is missing',
  TOO_LONG: 'is too long',
  INVALID_EMAIL: 'is not an e-mail address',
  INVALID_ROLE: 'has an unknown role',
  INVALID_NUMBER: 'is not a valid number',
  DUPLICATE_IN_FILE: 'Appears earlier in the file',
  TERM_NOT_FOUND: 'Unknown term',
  COURSE_NOT_FOUND: 'Unknown course in this term',
  STUDENT_NOT_FOUND: 'Unknown student',
  STUDENT_MISMATCH: 'E-mail and student number belong to different people',
  INSTRUCTOR_NOT_FOUND: 'Unknown instructor',
  MEMBER_NUMBER_TAKEN: 'The member number belongs to someone else',
};

export function problemText(error: { field: string; code: string }): string {
  const text = PROBLEMS[error.code] ?? error.code;
  if (error.field === '*' || /^[A-Z]/.test(text)) return text;
  const field = error.field
    .split('|')
    .map((f) => FIELD_LABELS[f] ?? f)
    .join(' or ');
  return `${field} ${text}`;
}

/** Messages of import-level failures. */
export const FAILURES: Record<string, string> = {
  FILE_TYPE_NOT_SUPPORTED: 'Upload a .csv or .xlsx file.',
  FILE_UNREADABLE: 'The file could not be read as CSV or Excel.',
  FILE_EMPTY: 'The file needs a header row and at least one data row.',
  TOO_MANY_ROWS: 'An import can hold at most 20,000 rows. Split the file.',
  FILE_REQUIRED: 'Choose a file.',
};

export const IMPORT_STATUS = {
  UPLOADED: { label: 'Uploaded', tone: 'gray' },
  MAPPING_PROPOSED: { label: 'Map columns', tone: 'blue' },
  VALIDATING: { label: 'Checking', tone: 'blue' },
  VALIDATED: { label: 'Ready to commit', tone: 'blue' },
  COMMITTING: { label: 'Importing', tone: 'blue' },
  COMMITTED: { label: 'Imported', tone: 'green' },
  FAILED: { label: 'Failed', tone: 'red' },
  CANCELLED: { label: 'Cancelled', tone: 'gray' },
} as const;
