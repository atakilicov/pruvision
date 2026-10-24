import { describe, expect, it } from 'vitest';
import { toCsv } from '../../../shared/csv/csv.js';
import { tally } from '../domain/attendance-tally.js';
import type { CourseReport } from '../reports/report-builder.js';
import { writePdf } from './pdf-writer.js';
import { courseDocument } from './report-document.js';

const report: CourseReport = {
  course: {
    id: 'c1',
    code: 'COMP4902',
    title: 'Bitirme Projesi',
    termId: 't1',
    department: 'Bilgisayar Mühendisliği',
  },
  filter: { courseId: 'c1' },
  minAttendanceRatio: 0.7,
  sessions: [
    {
      id: 's1',
      courseId: 'c1',
      startsAt: new Date('2026-10-20T06:00:00Z'),
      endsAt: new Date('2026-10-20T07:50:00Z'),
      state: 'ENDED',
      counts: { VERIFIED: 1, REJECTED: 1 },
    },
  ],
  students: [
    {
      userId: 'u1',
      fullName: 'Çağla Işık',
      memberNumber: '22COMP1001',
      tally: tally({ VERIFIED: 1 }),
      belowThreshold: false,
    },
    {
      userId: 'u2',
      fullName: 'Şükrü Öğüt',
      memberNumber: '=22COMP1002',
      tally: tally({ REJECTED: 1 }),
      belowThreshold: true,
    },
  ],
  totals: tally({ VERIFIED: 1, REJECTED: 1 }),
};

const context = {
  locale: 'TR' as const,
  timeZone: 'Europe/Istanbul',
  generatedAt: new Date('2026-10-24T09:00:00Z'),
};

describe('course report files', () => {
  it('lays out the student table in the institution language and time zone', () => {
    const doc = courseDocument(report, context);
    expect(doc.meta).toContainEqual(['Asgari devam oranı', '%70,0']);
    expect(doc.tables[1].rows[0][0]).toBe('20.10.2026 09:00');
    const csv = toCsv([doc.tables[0].headers, ...doc.tables[0].rows]);
    expect(csv.split('\r\n')).toEqual([
      '﻿Öğrenci no,Ad soyad,Katıldı,Katılmadı,Karar bekliyor,Devam oranı,Asgarinin altında',
      '22COMP1001,Çağla Işık,1,0,0,"%100,0",Hayır',
      '\'=22COMP1002,Şükrü Öğüt,0,1,0,"%0,0",Evet',
      '',
    ]);
  });

  it('renders a PDF', async () => {
    const pdf = await writePdf(
      courseDocument(report, context),
      (p, n) => `Sayfa ${p} / ${n}`,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(5000);
  });
});
