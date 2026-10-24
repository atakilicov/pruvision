// Development data. People and rooms are the fictional ones of the RAD
// scenarios (SCN-01 – SCN-08). Every account uses DEV_PASSWORD.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type InstitutionRole,
} from '../src/generated/prisma/client.js';
import { PG_SESSION_OPTIONS } from '../src/shared/prisma/pg-session.js';
import { PasswordHasher } from '../src/modules/identity/password-hasher.js';

const DEV_PASSWORD = 'Pruvision2026';

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    options: PG_SESSION_OPTIONS,
  }),
});

async function upsertInstitution(slug: string, name: string) {
  const institution = await prisma.institution.upsert({
    where: { slug },
    update: { name },
    create: { slug, name },
  });
  await prisma.institutionSettings.upsert({
    where: { institutionId: institution.id },
    update: {},
    create: { institutionId: institution.id },
  });
  return institution;
}

async function upsertUser(
  email: string,
  fullName: string,
  passwordHash: string,
) {
  return prisma.userAccount.upsert({
    where: { email },
    update: { fullName },
    create: { email, fullName, passwordHash },
  });
}

async function upsertMembership(
  institutionId: string,
  userId: string,
  roles: InstitutionRole[],
  memberNumber?: string,
) {
  await prisma.membership.upsert({
    where: { institutionId_userId: { institutionId, userId } },
    update: { roles, status: 'ACTIVE' },
    create: { institutionId, userId, roles, status: 'ACTIVE', memberNumber },
  });
}

async function main() {
  const passwordHash = await new PasswordHasher().hash(DEV_PASSWORD);
  const demo = await upsertInstitution('demo', 'Demo Üniversitesi');
  const second = await upsertInstitution('ikinci', 'İkinci Üniversite');

  const superadmin = await upsertUser(
    'superadmin@pruvision.local',
    'Platform Yöneticisi',
    passwordHash,
  );
  await prisma.platformRoleAssignment.upsert({
    where: { userId_role: { userId: superadmin.id, role: 'SUPERADMIN' } },
    update: {},
    create: { userId: superadmin.id, role: 'SUPERADMIN' },
  });
  const systemAdmin = await upsertUser(
    'sysadmin@pruvision.local',
    'Sistem Yöneticisi',
    passwordHash,
  );
  await prisma.platformRoleAssignment.upsert({
    where: { userId_role: { userId: systemAdmin.id, role: 'SYSTEM_ADMIN' } },
    update: {},
    create: { userId: systemAdmin.id, role: 'SYSTEM_ADMIN' },
  });

  const people: [string, string, InstitutionRole[], string?][] = [
    ['ayse@demo.edu.tr', 'Ayşe Yılmaz', ['INSTITUTION_ADMIN']],
    ['kaya@demo.edu.tr', 'Dr. Mehmet Kaya', ['INSTRUCTOR']],
    ['aydin@demo.edu.tr', 'Dr. Selim Aydın', ['INSTRUCTOR']],
    ['elif@ogr.demo.edu.tr', 'Elif Demir', ['STUDENT'], '22COMP1001'],
    ['can@ogr.demo.edu.tr', 'Can Öztürk', ['STUDENT'], '22COMP1002'],
    ['zeynep@ogr.demo.edu.tr', 'Zeynep Arslan', ['STUDENT'], '22COMP1003'],
    ['mert@ogr.demo.edu.tr', 'Mert Şahin', ['STUDENT'], '22COMP1004'],
  ];
  for (const [email, fullName, roles, memberNumber] of people) {
    const user = await upsertUser(email, fullName, passwordHash);
    await upsertMembership(demo.id, user.id, roles, memberNumber);
  }

  // Member of two institutions: exercises institution selection (UC-01 step 3).
  const kaya = await prisma.userAccount.findUniqueOrThrow({
    where: { email: 'kaya@demo.edu.tr' },
  });
  await upsertMembership(second.id, kaya.id, ['INSTRUCTOR']);

  for (const [name, building, capacity] of [
    ['B-204', 'B', 60],
    ['B-112', 'B', 40],
    ['A-110', 'A', 80],
  ] as const) {
    await prisma.room.upsert({
      where: { institutionId_name: { institutionId: demo.id, name } },
      update: {},
      create: { institutionId: demo.id, name, building, capacity },
    });
  }

  // Term, holiday and courses of the RAD scenarios (SCN-01, SCN-04).
  const term = await prisma.term.upsert({
    where: {
      institutionId_name: { institutionId: demo.id, name: '2026-27 Güz' },
    },
    update: {},
    create: {
      institutionId: demo.id,
      name: '2026-27 Güz',
      startsOn: new Date('2026-09-28T00:00:00Z'),
      endsOn: new Date('2027-01-15T00:00:00Z'),
    },
  });
  await prisma.calendarException.upsert({
    where: {
      termId_date: { termId: term.id, date: new Date('2026-10-29T00:00:00Z') },
    },
    update: {},
    create: {
      institutionId: demo.id,
      termId: term.id,
      date: new Date('2026-10-29T00:00:00Z'),
      reason: 'Cumhuriyet Bayramı',
    },
  });
  const userId = async (email: string) =>
    (await prisma.userAccount.findUniqueOrThrow({ where: { email } })).id;
  // SCN-01: COMP4902 in B-204 with a Physical Master; SCN-04: MATH1101 in A-110 with the Mobile Master.
  const rooms = new Map(
    (await prisma.room.findMany({ where: { institutionId: demo.id } })).map(
      (r) => [r.name, r.id],
    ),
  );
  const courses: {
    code: string;
    title: string;
    instructor: string;
    students: string[];
    dayOfWeek: number;
    start: string;
    room: string;
    masterType: 'PHYSICAL' | 'MOBILE';
  }[] = [
    {
      code: 'COMP4902',
      title: 'Graduation Project I',
      instructor: 'kaya@demo.edu.tr',
      students: ['elif', 'can', 'mert'],
      dayOfWeek: 1,
      start: '09:00',
      room: 'B-204',
      masterType: 'PHYSICAL',
    },
    {
      code: 'MATH1101',
      title: 'Calculus I',
      instructor: 'aydin@demo.edu.tr',
      students: ['zeynep', 'elif'],
      dayOfWeek: 3,
      start: '13:00',
      room: 'A-110',
      masterType: 'MOBILE',
    },
  ];
  for (const {
    code,
    title,
    instructor,
    students,
    dayOfWeek,
    start,
    room,
    masterType,
  } of courses) {
    const course = await prisma.course.upsert({
      where: {
        institutionId_termId_code: {
          institutionId: demo.id,
          termId: term.id,
          code,
        },
      },
      update: {},
      create: { institutionId: demo.id, termId: term.id, code, title },
    });
    const instructorId = await userId(instructor);
    await prisma.courseInstructor.upsert({
      where: { courseId_userId: { courseId: course.id, userId: instructorId } },
      update: {},
      create: { courseId: course.id, userId: instructorId },
    });
    if (
      (await prisma.timetableSlot.count({ where: { courseId: course.id } })) ===
      0
    ) {
      const [hour, minute] = start.split(':').map(Number);
      await prisma.timetableSlot.create({
        data: {
          institutionId: demo.id,
          courseId: course.id,
          roomId: rooms.get(room)!,
          instructorUserId: instructorId,
          dayOfWeek,
          startTime: new Date(Date.UTC(1970, 0, 1, hour, minute)),
          endTime: new Date(Date.UTC(1970, 0, 1, hour, minute + 50)),
          masterType,
        },
      });
    }
    for (const student of students) {
      const studentUserId = await userId(`${student}@ogr.demo.edu.tr`);
      await prisma.enrollment.upsert({
        where: {
          courseId_studentUserId: { courseId: course.id, studentUserId },
        },
        update: {},
        create: { institutionId: demo.id, courseId: course.id, studentUserId },
      });
    }
  }

  console.log(
    `Seeded ${people.length + 1} accounts; password for all: ${DEV_PASSWORD}`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
