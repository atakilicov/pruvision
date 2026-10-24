import { DateTime } from 'luxon';
import type {
  CourseReport,
  InstitutionReport,
} from '../reports/report-builder.js';

export type Locale = 'TR' | 'EN';

export interface ReportTable {
  title: string;
  headers: string[];
  /** Relative column widths for the PDF. */
  widths: number[];
  rows: (string | number | null)[][];
}

/** A report laid out once, then written as CSV (first table) or PDF (all tables). */
export interface ReportDocument {
  title: string;
  /** Label/value lines under the title. */
  meta: [string, string][];
  tables: ReportTable[];
  /** Footnote explaining the ratio. */
  note: string;
}

const LABELS = {
  TR: {
    courseReport: 'Ders yoklama raporu',
    institutionReport: 'Kurum yoklama raporu',
    course: 'Ders',
    period: 'Dönem',
    allSessions: 'Tüm oturumlar',
    minimum: 'Asgari devam oranı',
    generated: 'Oluşturulma',
    filter: 'Filtre',
    none: 'Yok',
    students: 'Öğrenciler',
    sessions: 'Oturumlar',
    courses: 'Dersler',
    studentNumber: 'Öğrenci no',
    fullName: 'Ad soyad',
    attended: 'Katıldı',
    absent: 'Katılmadı',
    open: 'Karar bekliyor',
    ratio: 'Devam oranı',
    below: 'Asgarinin altında',
    yes: 'Evet',
    no: 'Hayır',
    date: 'Tarih',
    verified: 'Doğrulandı',
    approved: 'Elle onaylandı',
    review: 'İncelemede',
    rejected: 'Reddedildi',
    code: 'Ders kodu',
    title: 'Ders adı',
    department: 'Bölüm',
    held: 'Yapılan oturum',
    studentCount: 'Öğrenci',
    belowCount: 'Asgarinin altındaki öğrenci',
    total: 'Toplam',
    note: 'Devam oranı yalnızca karara bağlanmış kayıtları sayar: doğrulanan ve elle onaylanan kayıtlar / (bunlar + reddedilenler). Eksik kanıt tek başına devamsızlık sayılmaz; inceleme bekleyen kayıtlar orana katılmaz.',
  },
  EN: {
    courseReport: 'Course attendance report',
    institutionReport: 'Institution attendance report',
    course: 'Course',
    period: 'Period',
    allSessions: 'All sessions',
    minimum: 'Minimum attendance ratio',
    generated: 'Generated',
    filter: 'Filter',
    none: 'None',
    students: 'Students',
    sessions: 'Sessions',
    courses: 'Courses',
    studentNumber: 'Student number',
    fullName: 'Full name',
    attended: 'Attended',
    absent: 'Absent',
    open: 'Undecided',
    ratio: 'Attendance ratio',
    below: 'Below minimum',
    yes: 'Yes',
    no: 'No',
    date: 'Date',
    verified: 'Verified',
    approved: 'Manually approved',
    review: 'Under review',
    rejected: 'Rejected',
    code: 'Course code',
    title: 'Course title',
    department: 'Department',
    held: 'Sessions held',
    studentCount: 'Students',
    belowCount: 'Students below minimum',
    total: 'Total',
    note: 'The attendance ratio counts decided records only: verified and manually approved records / (those + rejected records). Missing evidence alone is not counted as absence; records under review are left out of the ratio.',
  },
} as const;

export interface DocumentContext {
  locale: Locale;
  timeZone: string;
  generatedAt: Date;
}

export function courseDocument(
  report: CourseReport,
  context: DocumentContext,
): ReportDocument {
  const t = LABELS[context.locale];
  const f = formatters(context);
  const { course, filter } = report;
  return {
    title: t.courseReport,
    meta: [
      [t.course, `${course.code} · ${course.title}`],
      [
        t.period,
        filter.from || filter.to
          ? `${filter.from ? f.date(filter.from) : '…'} – ${filter.to ? f.date(filter.to) : '…'}`
          : t.allSessions,
      ],
      [t.minimum, f.percent(report.minAttendanceRatio)],
      [t.ratio, f.percent(report.totals.ratio)],
      [t.generated, f.dateTime(context.generatedAt)],
    ],
    tables: [
      {
        title: t.students,
        headers: [
          t.studentNumber,
          t.fullName,
          t.attended,
          t.absent,
          t.open,
          t.ratio,
          t.below,
        ],
        widths: [1.3, 2.6, 0.9, 0.9, 1.1, 1, 1],
        rows: report.students.map((s) => [
          s.memberNumber,
          s.fullName,
          s.tally.attended,
          s.tally.absent,
          s.tally.open,
          f.percent(s.tally.ratio),
          s.belowThreshold ? t.yes : t.no,
        ]),
      },
      {
        title: t.sessions,
        headers: [t.date, t.verified, t.approved, t.review, t.rejected],
        widths: [2, 1, 1.2, 1, 1],
        rows: report.sessions.map((s) => [
          f.dateTime(s.startsAt),
          s.counts.VERIFIED ?? 0,
          s.counts.MANUALLY_APPROVED ?? 0,
          (s.counts.REVIEW_REQUIRED ?? 0) + (s.counts.PENDING ?? 0),
          s.counts.REJECTED ?? 0,
        ]),
      },
    ],
    note: t.note,
  };
}

export function institutionDocument(
  report: InstitutionReport,
  context: DocumentContext & { filterLabel: string | null },
): ReportDocument {
  const t = LABELS[context.locale];
  const f = formatters(context);
  return {
    title: t.institutionReport,
    meta: [
      [t.filter, context.filterLabel ?? t.none],
      [t.minimum, f.percent(report.minAttendanceRatio)],
      [t.ratio, f.percent(report.totals.tally.ratio)],
      [t.generated, f.dateTime(context.generatedAt)],
    ],
    tables: [
      {
        title: t.courses,
        headers: [
          t.code,
          t.title,
          t.department,
          t.held,
          t.studentCount,
          t.attended,
          t.absent,
          t.open,
          t.ratio,
          t.belowCount,
        ],
        widths: [1, 2.2, 1.4, 0.8, 0.8, 0.8, 0.8, 0.9, 0.9, 1],
        rows: [
          ...report.courses.map((c) => [
            c.course.code,
            c.course.title,
            c.course.department,
            c.sessionsHeld,
            c.students,
            c.tally.attended,
            c.tally.absent,
            c.tally.open,
            f.percent(c.tally.ratio),
            c.studentsBelowThreshold,
          ]),
          [
            t.total,
            null,
            null,
            report.totals.sessionsHeld,
            null,
            report.totals.tally.attended,
            report.totals.tally.absent,
            report.totals.tally.open,
            f.percent(report.totals.tally.ratio),
            report.totals.studentsBelowThreshold,
          ],
        ],
      },
    ],
    note: t.note,
  };
}

function formatters({ locale, timeZone }: DocumentContext) {
  const lang = locale === 'TR' ? 'tr' : 'en-GB';
  const percent = new Intl.NumberFormat(lang, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const inZone = (d: Date) =>
    DateTime.fromJSDate(d, { zone: timeZone }).setLocale(lang);
  return {
    percent: (ratio: number | null) =>
      ratio === null ? '–' : percent.format(ratio),
    date: (d: Date) => inZone(d).toFormat('dd.MM.yyyy'),
    dateTime: (d: Date) => inZone(d).toFormat('dd.MM.yyyy HH:mm'),
  };
}
