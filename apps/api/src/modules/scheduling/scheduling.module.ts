import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { InstitutionModule } from '../institution/index.js';
import { PolicyModule } from '../policy/index.js';
import { CoursePolicyController } from './courses/course-policy.controller.js';
import { CoursePolicyService } from './courses/course-policy.service.js';
import { CoursesController } from './courses/courses.controller.js';
import { CoursesRepository } from './courses/courses.repository.js';
import { CoursesService } from './courses/courses.service.js';
import { EnrollmentsController } from './enrollments/enrollments.controller.js';
import { EnrollmentsRepository } from './enrollments/enrollments.repository.js';
import { EnrollmentsService } from './enrollments/enrollments.service.js';
import { RoomsController } from './rooms/rooms.controller.js';
import { RoomsRepository } from './rooms/rooms.repository.js';
import { RoomsService } from './rooms/rooms.service.js';
import { CatalogImport } from './imports/catalog-import.js';
import { CatalogSync } from './imports/catalog-sync.js';
import { SchedulingFacade } from './scheduling-facade.js';
import { SessionPrismaRepository } from './sessions/infrastructure/session.prisma-repository.js';
import { SessionQueries } from './sessions/infrastructure/session.queries.js';
import { SessionRepository } from './sessions/infrastructure/session.repository.js';
import { SessionClock } from './sessions/session-clock.js';
import { SessionLifecycle } from './sessions/session-lifecycle.js';
import { SessionsController } from './sessions/sessions.controller.js';
import { SessionsService } from './sessions/sessions.service.js';
import { TermsController } from './terms/terms.controller.js';
import { TermsRepository } from './terms/terms.repository.js';
import { TermsService } from './terms/terms.service.js';
import { RoomTimetableController } from './timetable/room-timetable.controller.js';
import { TimetableController } from './timetable/timetable.controller.js';
import { TimetableRepository } from './timetable/timetable.repository.js';
import { TimetableService } from './timetable/timetable.service.js';

/** Terms, rooms, courses, enrolments, timetable and sessions (NFR-M2). */
@Module({
  imports: [IdentityModule, InstitutionModule, PolicyModule],
  controllers: [
    TermsController,
    RoomsController,
    CoursesController,
    CoursePolicyController,
    EnrollmentsController,
    TimetableController,
    RoomTimetableController,
    SessionsController,
  ],
  providers: [
    TermsService,
    TermsRepository,
    RoomsService,
    RoomsRepository,
    CoursesService,
    CoursesRepository,
    CoursePolicyService,
    EnrollmentsService,
    EnrollmentsRepository,
    TimetableService,
    TimetableRepository,
    SessionsService,
    SessionLifecycle,
    SessionClock,
    SessionQueries,
    { provide: SessionRepository, useClass: SessionPrismaRepository },
    SchedulingFacade,
    CatalogImport,
    CatalogSync,
  ],
  exports: [SchedulingFacade, CatalogImport, CatalogSync],
})
export class SchedulingModule {}
