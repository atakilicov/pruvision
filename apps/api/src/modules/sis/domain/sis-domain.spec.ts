import { normaliseBaseUrl } from './base-url.js';
import { MAX_ATTEMPTS, retryDelayMs } from './delivery.js';
import { assertEmailTemplate, studentEmail } from './email-template.js';
import { courseCodeFor, parseSectionKey, sectionKey } from './section-key.js';
import { buildSnapshot, type SnapshotInput } from './snapshot.js';
import {
  countWithdrawals,
  courseTitle,
  listedStudents,
  needsConfirmation,
} from './sync-plan.js';

describe('section key (sis-integration §2)', () => {
  it('is built and parsed the same way on both sides', () => {
    const key = sectionKey('COMP4902', 'Fall', 2026, 1);
    expect(key).toBe('COMP4902|Fall|2026|1');
    expect(parseSectionKey(key)).toEqual({
      key,
      courseCode: 'COMP4902',
      semester: 'Fall',
      year: 2026,
      sectionId: 1,
    });
    expect(parseSectionKey('COMP4902|Fall|2026')).toBeNull();
    expect(parseSectionKey('COMP4902|Fall|x|1')).toBeNull();
    expect(parseSectionKey('|Fall|2026|1')).toBeNull();
  });

  it('names the default course after the section', () => {
    expect(courseCodeFor({ courseCode: 'COMP4902', sectionId: 1 })).toBe(
      'COMP4902-01',
    );
    expect(courseCodeFor({ courseCode: 'MATH1101', sectionId: 12 })).toBe(
      'MATH1101-12',
    );
  });
});

describe('SIS address', () => {
  it('drops the API path and a trailing slash', () => {
    expect(
      normaliseBaseUrl('https://edu.example.edu.tr/api/integration/v1/', false),
    ).toBe('https://edu.example.edu.tr');
    expect(normaliseBaseUrl(' https://example.edu.tr/edumetrics ', false)).toBe(
      'https://example.edu.tr/edumetrics',
    );
  });

  it('accepts only public HTTPS hosts in production', () => {
    for (const url of [
      'http://edu.example.edu.tr',
      'https://localhost',
      'https://127.0.0.1',
      'https://10.1.2.3',
      'https://192.168.1.5:8443',
      'https://172.20.0.1',
      'https://169.254.169.254',
      'https://[::1]',
      'https://user:pw@edu.example.edu.tr',
      'https://edu.example.edu.tr/?a=1',
      'file:///etc/passwd',
      'nonsense',
    ]) {
      expect(() => normaliseBaseUrl(url, false), url).toThrow(
        expect.objectContaining({ code: 'SIS_BASE_URL_INVALID' }),
      );
    }
    expect(normaliseBaseUrl('http://127.0.0.1:8080', true)).toBe(
      'http://127.0.0.1:8080',
    );
  });
});

describe('student e-mail template', () => {
  it('builds a lower-case address from the number', () => {
    expect(studentEmail('{studentNo}@ogr.demo.edu.tr', ' 22COMP1035 ')).toBe(
      '22comp1035@ogr.demo.edu.tr',
    );
  });

  it('needs the placeholder exactly once and a domain', () => {
    expect(() =>
      assertEmailTemplate('{studentNo}@ogr.demo.edu.tr'),
    ).not.toThrow();
    for (const template of [
      'ogrenci@demo.edu.tr',
      '{studentNo}',
      '{studentNo}@{studentNo}.edu.tr',
      '{studentno}@demo.edu.tr',
    ]) {
      expect(() => assertEmailTemplate(template), template).toThrow(
        expect.objectContaining({ code: 'SIS_EMAIL_TEMPLATE_INVALID' }),
      );
    }
  });
});

describe('attendance snapshot (sis-integration §5)', () => {
  const at = (time: string) => new Date(`2026-10-26T${time}Z`);
  const K1 = 'COMP4902|Fall|2026|1';
  const K2 = 'COMP4902|Fall|2026|2';
  const input = (overrides: Partial<SnapshotInput> = {}): SnapshotInput => ({
    revision: 3,
    state: 'ENDED',
    startsAt: at('07:30:00.000'),
    endsAt: at('09:20:00.000'),
    masterType: 'PHYSICAL',
    roomName: 'B-204',
    sectionKeys: [K2, K1],
    outcomes: [
      {
        studentUserId: 'u1',
        status: 'VERIFIED',
        decidedAt: at('09:20:04.512'),
        anonymised: false,
      },
      {
        studentUserId: 'u2',
        status: 'MANUALLY_APPROVED',
        decidedAt: at('10:00:00'),
        anonymised: false,
      },
      {
        studentUserId: 'u3',
        status: 'REJECTED',
        decidedAt: null,
        anonymised: false,
      },
      {
        studentUserId: 'u4',
        status: 'REVIEW_REQUIRED',
        decidedAt: at('09:20:04'),
        anonymised: false,
      },
    ],
    sections: new Map([
      ['u1', { sectionKey: K1, studentNo: '22COMP1035' }],
      ['u2', { sectionKey: K2, studentNo: '22COMP1001' }],
      ['u3', { sectionKey: K1, studentNo: '22COMP1040' }],
      ['u4', { sectionKey: K2, studentNo: '22COMP1002' }],
    ]),
    ...overrides,
  });

  it('maps every status and never turns a review into an absence', () => {
    const result = buildSnapshot(input());
    expect(result).toEqual({
      ready: true,
      skipped: 0,
      body: {
        revision: 3,
        sectionKeys: [K1, K2],
        startsAt: '2026-10-26T07:30:00Z',
        endsAt: '2026-10-26T09:20:00Z',
        state: 'ENDED',
        masterType: 'PHYSICAL',
        roomName: 'B-204',
        records: [
          {
            studentNo: '22COMP1001',
            sectionKey: K2,
            status: 'PRESENT',
            pvStatus: 'MANUALLY_APPROVED',
            decidedAt: '2026-10-26T10:00:00Z',
          },
          {
            studentNo: '22COMP1002',
            sectionKey: K2,
            status: 'UNDER_REVIEW',
            pvStatus: 'REVIEW_REQUIRED',
            decidedAt: '2026-10-26T09:20:04Z',
          },
          {
            studentNo: '22COMP1035',
            sectionKey: K1,
            status: 'PRESENT',
            pvStatus: 'VERIFIED',
            decidedAt: '2026-10-26T09:20:04Z',
          },
          {
            studentNo: '22COMP1040',
            sectionKey: K1,
            status: 'ABSENT',
            pvStatus: 'REJECTED',
          },
        ],
      },
    });
  });

  it('waits while a record is still pending', () => {
    const outcomes = [
      ...input().outcomes,
      {
        studentUserId: 'u1',
        status: 'PENDING' as const,
        decidedAt: null,
        anonymised: false,
      },
    ];
    expect(buildSnapshot(input({ outcomes }))).toEqual({ ready: false });
  });

  it('leaves out students without a SIS section, anonymised records and repeated numbers', () => {
    const base = input();
    const result = buildSnapshot(
      input({
        outcomes: [
          ...base.outcomes,
          {
            studentUserId: 'guest',
            status: 'VERIFIED',
            decidedAt: null,
            anonymised: false,
          },
          {
            studentUserId: 'random-id',
            status: 'PENDING',
            decidedAt: null,
            anonymised: true,
          },
          {
            studentUserId: 'moved',
            status: 'VERIFIED',
            decidedAt: null,
            anonymised: false,
          },
          {
            studentUserId: 'twin',
            status: 'REJECTED',
            decidedAt: null,
            anonymised: false,
          },
        ],
        sections: new Map([
          ...base.sections,
          // In a section the course is no longer linked to.
          [
            'moved',
            { sectionKey: 'COMP4902|Fall|2026|9', studentNo: '22COMP1999' },
          ],
          ['twin', { sectionKey: K1, studentNo: '22COMP1035' }],
        ]),
      }),
    );
    expect(result.ready && result.skipped).toBe(4);
    expect(result.ready && result.body.records.length).toBe(4);
  });

  it('sends a cancelled session without records', () => {
    const result = buildSnapshot(input({ state: 'CANCELLED', roomName: null }));
    expect(result).toMatchObject({
      ready: true,
      body: { state: 'CANCELLED', roomName: null, records: [] },
    });
  });
});

describe('delivery back-off (sis-integration §6)', () => {
  it('doubles from one minute up to six hours', () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([
      60_000, 120_000, 240_000, 480_000,
    ]);
    expect(retryDelayMs(10)).toBe(6 * 3_600_000);
    expect(retryDelayMs(MAX_ATTEMPTS)).toBe(6 * 3_600_000);
  });
});

describe('sync plan (sis-integration §7)', () => {
  const sections = [
    {
      key: 'COMP4902|Fall|2026|2',
      students: [
        { studentNo: 'A', status: 'ACTIVE' as const },
        { studentNo: 'D', status: 'DROPPED' as const },
      ],
    },
    {
      key: 'COMP4902|Fall|2026|1',
      students: [
        { studentNo: 'A', status: 'ACTIVE' as const },
        { studentNo: 'G', status: 'GRADUATE' as const },
      ],
    },
  ];

  it('lists each student once, without dropped ones', () => {
    expect([...listedStudents(sections)]).toEqual([
      ['A', 'COMP4902|Fall|2026|1'],
      ['G', 'COMP4902|Fall|2026|1'],
    ]);
  });

  it('counts students who are no longer listed, also of sections that disappeared', () => {
    const current = [
      { courseId: 'c1', studentNo: 'A' },
      { courseId: 'c1', studentNo: 'D' },
      { courseId: 'c2', studentNo: 'X' },
    ];
    expect(
      countWithdrawals(current, new Map([['c1', listedStudents(sections)]])),
    ).toBe(2);
  });

  it('asks for confirmation above 20 % and at least ten withdrawals', () => {
    expect(needsConfirmation(9, 10)).toBe(false);
    expect(needsConfirmation(10, 50)).toBe(false);
    expect(needsConfirmation(11, 50)).toBe(true);
    expect(needsConfirmation(10, 40)).toBe(true);
    expect(needsConfirmation(0, 0)).toBe(false);
  });

  it('titles a course in the institution language, with fallbacks', () => {
    const section = {
      courseCode: 'COMP4902',
      nameEN: 'Graduation Project I',
      nameTR: 'Bitirme Projesi I',
    };
    expect(courseTitle(section, 'TR')).toBe('Bitirme Projesi I');
    expect(courseTitle(section, 'EN')).toBe('Graduation Project I');
    expect(courseTitle({ ...section, nameTR: null }, 'TR')).toBe(
      'Graduation Project I',
    );
    expect(
      courseTitle({ courseCode: 'X1', nameEN: ' ', nameTR: null }, 'EN'),
    ).toBe('X1');
  });
});
