import type { ImportEntityType } from './import-fields.js';

export type InstitutionRole = 'STUDENT' | 'INSTRUCTOR' | 'INSTITUTION_ADMIN';

export interface RowError {
  field: string;
  code: string;
}

export type UserRow = {
  email: string;
  fullName: string;
  roles: InstitutionRole[];
  memberNumber?: string;
};
export type RoomRow = { name: string; building?: string; capacity?: number };
export type CourseRow = {
  term: string;
  code: string;
  title: string;
  department?: string;
  instructorEmails: string[];
};
export type EnrollmentRow = {
  term: string;
  courseCode: string;
  studentEmail?: string;
  studentNumber?: string;
};

export type ParsedRow = UserRow | RoomRow | CourseRow | EnrollmentRow;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIST_SEPARATOR = /[;,|]/;

const ROLE_NAMES: Record<string, InstitutionRole> = {
  student: 'STUDENT',
  ogrenci: 'STUDENT',
  instructor: 'INSTRUCTOR',
  egitmen: 'INSTRUCTOR',
  ogretimuyesi: 'INSTRUCTOR',
  akademisyen: 'INSTRUCTOR',
  institutionadmin: 'INSTITUTION_ADMIN',
  admin: 'INSTITUTION_ADMIN',
  yonetici: 'INSTITUTION_ADMIN',
  kurumyoneticisi: 'INSTITUTION_ADMIN',
};

function key(value: string): string {
  return value
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '');
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(LIST_SEPARATOR)
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Syntactic checks of one mapped row (UC-13 step 4). Whether terms, courses
 * and people exist is checked afterwards against the institution's data.
 */
export function parseRow(
  entity: ImportEntityType,
  v: Record<string, string>,
): { row: ParsedRow; errors: RowError[] } {
  const errors: RowError[] = [];
  const required = (field: string, max: number): string => {
    const value = v[field];
    if (!value) errors.push({ field, code: 'REQUIRED' });
    else if (value.length > max) errors.push({ field, code: 'TOO_LONG' });
    return value ?? '';
  };
  const optional = (field: string, max: number): string | undefined => {
    const value = v[field];
    if (value && value.length > max) errors.push({ field, code: 'TOO_LONG' });
    return value;
  };
  const email = (field: string, value: string | undefined) => {
    if (value && !EMAIL.test(value))
      errors.push({ field, code: 'INVALID_EMAIL' });
    return value?.toLowerCase();
  };

  switch (entity) {
    case 'USERS': {
      const roles: InstitutionRole[] = [];
      for (const name of list(v.roles)) {
        const role = ROLE_NAMES[key(name)];
        if (role) roles.push(role);
        else errors.push({ field: 'roles', code: 'INVALID_ROLE' });
      }
      if (!v.roles) errors.push({ field: 'roles', code: 'REQUIRED' });
      const row: UserRow = {
        email: email('email', required('email', 254)) ?? '',
        fullName: required('fullName', 200),
        roles: [...new Set(roles)],
        memberNumber: optional('memberNumber', 64),
      };
      return { row, errors };
    }
    case 'ROOMS': {
      let capacity: number | undefined;
      if (v.capacity !== undefined) {
        capacity = Number(v.capacity);
        if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000) {
          errors.push({ field: 'capacity', code: 'INVALID_NUMBER' });
          capacity = undefined;
        }
      }
      return {
        row: {
          name: required('name', 120),
          building: optional('building', 120),
          capacity,
        },
        errors,
      };
    }
    case 'COURSES': {
      const instructorEmails = list(v.instructorEmails).map((e) =>
        email('instructorEmails', e)!,
      );
      return {
        row: {
          term: required('term', 120),
          code: required('code', 32),
          title: required('title', 200),
          department: optional('department', 120),
          instructorEmails: [...new Set(instructorEmails)],
        },
        errors,
      };
    }
    case 'ENROLLMENTS': {
      if (!v.studentEmail && !v.studentNumber) {
        errors.push({ field: 'studentEmail|studentNumber', code: 'REQUIRED' });
      }
      return {
        row: {
          term: required('term', 120),
          courseCode: required('courseCode', 32),
          studentEmail: email('studentEmail', v.studentEmail),
          studentNumber: optional('studentNumber', 64),
        },
        errors,
      };
    }
  }
}

/** Rows with the same key in one file: the later ones are invalid (DUPLICATE_IN_FILE). */
export function duplicateKey(entity: ImportEntityType, row: ParsedRow): string {
  const k = (s: string | undefined) => (s ?? '').toLocaleLowerCase('tr');
  switch (entity) {
    case 'USERS':
      return k((row as UserRow).email);
    case 'ROOMS':
      return k((row as RoomRow).name);
    case 'COURSES': {
      const r = row as CourseRow;
      return `${k(r.term)}|${k(r.code)}`;
    }
    case 'ENROLLMENTS': {
      const r = row as EnrollmentRow;
      return `${k(r.term)}|${k(r.courseCode)}|${k(r.studentEmail ?? r.studentNumber)}`;
    }
  }
}
