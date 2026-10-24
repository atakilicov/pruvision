export type ImportEntityType = 'USERS' | 'COURSES' | 'ROOMS' | 'ENROLLMENTS';

export interface FieldSpec {
  key: string;
  required: boolean;
  /** Header spellings recognised when proposing a mapping (after `headerKey`). */
  synonyms: string[];
}

/** PRUVISION fields per entity (UC-13 step 3). JSON imports use the keys directly. */
export const IMPORT_FIELDS: Record<ImportEntityType, FieldSpec[]> = {
  USERS: [
    {
      key: 'email',
      required: true,
      synonyms: ['email', 'eposta', 'mail', 'emailaddress', 'epostaadresi'],
    },
    {
      key: 'fullName',
      required: true,
      synonyms: [
        'fullname',
        'name',
        'adsoyad',
        'adisoyadi',
        'adsoyadi',
        'isim',
      ],
    },
    {
      key: 'roles',
      required: true,
      synonyms: ['roles', 'role', 'rol', 'roller'],
    },
    {
      key: 'memberNumber',
      required: false,
      synonyms: [
        'membernumber',
        'studentnumber',
        'studentno',
        'number',
        'ogrencino',
        'ogrencinumarasi',
        'numara',
        'sicilno',
        'personelno',
      ],
    },
  ],
  ROOMS: [
    {
      key: 'name',
      required: true,
      synonyms: [
        'name',
        'room',
        'roomname',
        'derslik',
        'sinif',
        'salon',
        'oda',
      ],
    },
    {
      key: 'building',
      required: false,
      synonyms: ['building', 'bina', 'blok'],
    },
    { key: 'capacity', required: false, synonyms: ['capacity', 'kapasite'] },
  ],
  COURSES: [
    {
      key: 'term',
      required: true,
      synonyms: ['term', 'termname', 'donem', 'yariyil'],
    },
    {
      key: 'code',
      required: true,
      synonyms: ['code', 'coursecode', 'derskodu', 'kod'],
    },
    {
      key: 'title',
      required: true,
      synonyms: ['title', 'coursetitle', 'coursename', 'dersadi', 'baslik'],
    },
    {
      key: 'department',
      required: false,
      synonyms: ['department', 'bolum', 'birim'],
    },
    {
      key: 'instructorEmails',
      required: false,
      synonyms: [
        'instructoremails',
        'instructoremail',
        'instructor',
        'instructors',
        'ogretimuyesi',
        'egitmen',
        'egitmeneposta',
        'ogretimuyesieposta',
      ],
    },
  ],
  ENROLLMENTS: [
    {
      key: 'term',
      required: true,
      synonyms: ['term', 'termname', 'donem', 'yariyil'],
    },
    {
      key: 'courseCode',
      required: true,
      synonyms: ['coursecode', 'derskodu', 'course', 'ders'],
    },
    {
      key: 'studentEmail',
      required: false,
      synonyms: [
        'studentemail',
        'email',
        'eposta',
        'ogrencieposta',
        'ogrenciepostasi',
      ],
    },
    {
      key: 'studentNumber',
      required: false,
      synonyms: [
        'studentnumber',
        'studentno',
        'ogrencino',
        'ogrencinumarasi',
        'numara',
      ],
    },
  ],
};

/** Enrolments identify the student by e-mail or number; at least one must be mapped. */
const ONE_OF: Partial<Record<ImportEntityType, string[]>> = {
  ENROLLMENTS: ['studentEmail', 'studentNumber'],
};

/** Source column → PRUVISION field, or null for a column that is ignored. */
export type ColumnMapping = Record<string, string | null>;

/** "Öğrenci No." → "ogrencino" */
export function headerKey(header: string): string {
  return header
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** UC-13 step 3: each field goes to the first column whose header it recognises. */
export function proposeMapping(
  entity: ImportEntityType,
  headers: string[],
): ColumnMapping {
  const mapping: ColumnMapping = Object.fromEntries(
    headers.map((h) => [h, null]),
  );
  const taken = new Set<string>();
  for (const field of IMPORT_FIELDS[entity]) {
    const header = headers.find(
      (h) =>
        mapping[h] === null &&
        !taken.has(field.key) &&
        (headerKey(h) === headerKey(field.key) ||
          field.synonyms.includes(headerKey(h))),
    );
    if (header) {
      mapping[header] = field.key;
      taken.add(field.key);
    }
  }
  return mapping;
}

export interface MappingViolation {
  code:
    | 'UNKNOWN_COLUMN'
    | 'UNKNOWN_FIELD'
    | 'FIELD_MAPPED_TWICE'
    | 'REQUIRED_FIELD_MISSING';
  column?: string;
  field?: string;
}

export function checkMapping(
  entity: ImportEntityType,
  headers: string[],
  mapping: ColumnMapping,
): MappingViolation[] {
  const fields = new Set(IMPORT_FIELDS[entity].map((f) => f.key));
  const violations: MappingViolation[] = [];
  const used = new Set<string>();
  for (const [column, field] of Object.entries(mapping)) {
    if (!headers.includes(column))
      violations.push({ code: 'UNKNOWN_COLUMN', column });
    if (field === null) continue;
    if (!fields.has(field))
      violations.push({ code: 'UNKNOWN_FIELD', column, field });
    else if (used.has(field))
      violations.push({ code: 'FIELD_MAPPED_TWICE', column, field });
    used.add(field);
  }
  for (const field of IMPORT_FIELDS[entity]) {
    if (field.required && !used.has(field.key)) {
      violations.push({ code: 'REQUIRED_FIELD_MISSING', field: field.key });
    }
  }
  const oneOf = ONE_OF[entity];
  if (oneOf && !oneOf.some((f) => used.has(f))) {
    violations.push({ code: 'REQUIRED_FIELD_MISSING', field: oneOf.join('|') });
  }
  return violations;
}

/** Applies the mapping to one source row: field → trimmed text (empty cells left out). */
export function mapRow(
  headers: string[],
  cells: string[],
  mapping: ColumnMapping,
): Record<string, string> {
  const values: Record<string, string> = {};
  headers.forEach((header, i) => {
    const field = mapping[header];
    const value = (cells[i] ?? '').trim();
    if (field && value !== '') values[field] = value;
  });
  return values;
}
