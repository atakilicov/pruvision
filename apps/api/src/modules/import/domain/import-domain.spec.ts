import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTable } from '../parsing/table-parser.js';
import {
  checkMapping,
  headerKey,
  mapRow,
  proposeMapping,
} from './import-fields.js';
import { duplicateKey, parseRow } from './row-rules.js';

describe('mapping', () => {
  it('recognises Turkish and English headers', () => {
    expect(headerKey('Öğrenci No.')).toBe('ogrencino');
    expect(
      proposeMapping('USERS', [
        'Ad Soyad',
        'E-posta',
        'Öğrenci No',
        'Rol',
        'Not',
      ]),
    ).toEqual({
      'Ad Soyad': 'fullName',
      'E-posta': 'email',
      'Öğrenci No': 'memberNumber',
      Rol: 'roles',
      Not: null,
    });
    expect(proposeMapping('COURSES', ['term', 'code', 'title'])).toEqual({
      term: 'term',
      code: 'code',
      title: 'title',
    });
  });

  it('reports what is wrong with a mapping', () => {
    expect(
      checkMapping('USERS', ['a', 'b'], { a: 'email', b: 'email', c: 'nope' }),
    ).toEqual([
      { code: 'FIELD_MAPPED_TWICE', column: 'b', field: 'email' },
      { code: 'UNKNOWN_COLUMN', column: 'c' },
      { code: 'UNKNOWN_FIELD', column: 'c', field: 'nope' },
      { code: 'REQUIRED_FIELD_MISSING', field: 'fullName' },
      { code: 'REQUIRED_FIELD_MISSING', field: 'roles' },
    ]);
    expect(
      checkMapping('ENROLLMENTS', ['t', 'c'], { t: 'term', c: 'courseCode' }),
    ).toEqual([
      { code: 'REQUIRED_FIELD_MISSING', field: 'studentEmail|studentNumber' },
    ]);
  });

  it('maps a row and drops empty cells', () => {
    expect(
      mapRow(['A', 'B', 'C'], [' x ', '', 'z'], {
        A: 'email',
        B: 'fullName',
        C: null,
      }),
    ).toEqual({
      email: 'x',
    });
  });
});

describe('row rules', () => {
  it('parses users with Turkish role names', () => {
    expect(
      parseRow('USERS', {
        email: 'Elif@Uni.edu.tr',
        fullName: 'Elif',
        roles: 'Öğrenci; eğitmen',
      }),
    ).toEqual({
      row: {
        email: 'elif@uni.edu.tr',
        fullName: 'Elif',
        roles: ['STUDENT', 'INSTRUCTOR'],
        memberNumber: undefined,
      },
      errors: [],
    });
    expect(parseRow('USERS', { email: 'nope', roles: 'dean' }).errors).toEqual([
      { field: 'roles', code: 'INVALID_ROLE' },
      { field: 'email', code: 'INVALID_EMAIL' },
      { field: 'fullName', code: 'REQUIRED' },
    ]);
  });

  it('checks numbers and enrolment identity', () => {
    expect(
      parseRow('ROOMS', { name: 'B-204', capacity: '4.5' }).errors,
    ).toEqual([{ field: 'capacity', code: 'INVALID_NUMBER' }]);
    expect(
      parseRow('ENROLLMENTS', { term: 'Fall', courseCode: 'C1' }).errors,
    ).toEqual([{ field: 'studentEmail|studentNumber', code: 'REQUIRED' }]);
  });

  it('keys rows case-insensitively for duplicate detection', () => {
    const a = parseRow('COURSES', {
      term: 'Güz',
      code: 'comp4902',
      title: 'x',
    }).row;
    const b = parseRow('COURSES', {
      term: 'GÜZ',
      code: 'COMP4902',
      title: 'y',
    }).row;
    expect(duplicateKey('COURSES', a)).toBe(duplicateKey('COURSES', b));
  });
});

describe('parseTable', () => {
  it('reads CSV with semicolons and a BOM', async () => {
    const csv = Buffer.from(
      '﻿Ad Soyad;E-posta\r\nÇağla Işık;cagla@uni.edu.tr\r\n\r\n',
      'utf8',
    );
    expect(await parseTable(csv, 'CSV_FILE')).toEqual({
      headers: ['Ad Soyad', 'E-posta'],
      rows: [['Çağla Işık', 'cagla@uni.edu.tr']],
    });
  });

  it('reads the first XLSX sheet as text', async () => {
    const table = await parseTable(
      readFileSync('test/fixtures/import-users.xlsx'),
      'XLSX_FILE',
    );
    expect(table.headers).toEqual([
      'Ad Soyad',
      'E-posta',
      'Öğrenci No',
      'Rol',
      'Kayıt tarihi',
    ]);
    expect(table.rows[0]).toEqual([
      'Çağla Işık',
      'cagla@uni.edu.tr',
      '22001',
      'Öğrenci',
      '2026-09-21',
    ]);
    expect(table.rows[1][4]).toBe('');
  });

  it('rejects files without data rows', async () => {
    await expect(
      parseTable(Buffer.from('a,b\n'), 'CSV_FILE'),
    ).rejects.toMatchObject({ code: 'FILE_EMPTY' });
    await expect(
      parseTable(Buffer.from('not a zip'), 'XLSX_FILE'),
    ).rejects.toMatchObject({ code: 'FILE_UNREADABLE' });
  });
});
